"""Versioned SQL outputs from an explicit upstream node in the same run."""

import threading
from typing import Literal
from uuid import UUID, uuid5

import sqlglot
from sqlglot import exp

import duckdb
import polars as pl
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.engines.duckdb_engine import isolated_connection
from app.engines.query_validator import validate_read_only_sql
from app.models.entities import (
    Dataset,
    DatasetStatus,
    DatasetVersion,
    LakehouseLayer,
    LakehouseTable,
    LakehouseVersionStatus,
    PipelineStep,
    PipelineStepRun,
    StepStatus,
    StorageObject,
)
from app.services.catalog import ensure_dataset_asset, ensure_table_asset
from app.services.lakehouse import (
    checksum_file,
    copy_source_to_temp,
    frame_schema,
    read_source,
    write_parquet,
)
from app.services.lineage import record_lineage


class Projection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    sql: str = Field(min_length=1, max_length=16000)
    input_step: str = Field(min_length=1, max_length=100)
    output_name: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,99}$")
    target_layer: Literal["SILVER", "GOLD"]


def empty_source(schema: dict) -> pl.DataFrame:
    types = {
        str(dtype): dtype
        for dtype in (
            pl.String,
            pl.Int8,
            pl.Int16,
            pl.Int32,
            pl.Int64,
            pl.UInt8,
            pl.UInt16,
            pl.UInt32,
            pl.UInt64,
            pl.Float32,
            pl.Float64,
            pl.Boolean,
            pl.Date,
            pl.Time,
            pl.Null,
        )
    }
    columns = {}
    for column in schema.get("columns", []):
        name = column["type"]
        dtype = pl.Datetime if name.startswith("Datetime") else types.get(name)
        if dtype is None:
            raise ValueError("The input schema contains an unsupported type")
        columns[column["name"]] = dtype
    if not columns:
        raise ValueError("The selected source has no schema")
    return pl.DataFrame(schema=columns)


def approved_relations(sql: str) -> list[str]:
    tables, _ = validate_read_only_sql(sql)
    expression = sqlglot.parse_one(sql, dialect="duckdb")
    if any(w.args.get("recursive") for w in expression.find_all(exp.With)):
        raise ValueError("Recursive projections are unsupported")
    if any(
        not isinstance(t.this, exp.Identifier) for t in expression.find_all(exp.Table)
    ):
        raise ValueError("Projection sources must be named workspace relations")
    if any(isinstance(f, exp.Anonymous) for f in expression.find_all(exp.Func)):
        raise ValueError("Projection SQL uses an unsupported function")
    return tables


def preflight_query(db, workspace_id, sql: str) -> list[str]:
    from app.engines.catalog_resolver import resolve_catalog

    tables = approved_relations(sql)
    versions = resolve_catalog(db, workspace_id, tables)
    with isolated_connection() as connection:
        for name, version in versions.items():
            connection.register(
                name, empty_source(version.schema_json or {}).to_arrow()
            )
        connection.execute("SET enable_external_access=false")
        connection.execute("SET lock_configuration=true")
        try:
            connection.execute("DESCRIBE " + sql.strip().removesuffix(";"))
        except duckdb.Error as error:
            raise ValueError("Query does not match the workspace schema") from error
    return tables


def project(
    config: Projection, frame: pl.DataFrame, *, validate_only: bool
) -> pl.DataFrame:
    tables = approved_relations(config.sql)
    if {name.lower() for name in tables} != {"input_rows"}:
        raise ValueError("Reference the approved upstream node as input_rows")
    settings = get_settings()
    sql = config.sql.strip().removesuffix(";")
    limit = 0 if validate_only else settings.workflow_max_output_rows + 1
    if frame.estimated_size() > settings.max_upload_size_bytes:
        raise ValueError("Workflow input exceeds the configured size limit")
    with isolated_connection() as conn:
        conn.register("input_rows", frame.to_arrow())
        conn.execute("SET enable_external_access=false")
        conn.execute("SET lock_configuration=true")
        timeout = threading.Timer(settings.sql_query_timeout_seconds, conn.interrupt)
        timeout.start()
        try:
            result = conn.execute(
                f"SELECT * FROM ({sql}) AS projected LIMIT {limit}"
            ).to_arrow_table()
        except duckdb.Error as error:
            raise ValueError(
                "Projection SQL could not be bound or executed against its input schema"
            ) from error
        finally:
            timeout.cancel()
    if (
        result.num_rows > settings.workflow_max_output_rows
        or result.nbytes > settings.max_upload_size_bytes
    ):
        raise ValueError("Workflow output exceeds the configured limit")
    return pl.from_arrow(result)


def materialize_projection(db: Session, storage, workspace_id, run_id, user_id, step):
    config = Projection.model_validate(step.configuration_json)
    if config.input_step not in step.dependencies_json:
        raise ValueError("The projection input must be a direct dependency")
    upstream = (
        db.query(PipelineStepRun)
        .join(PipelineStep, PipelineStep.id == PipelineStepRun.pipeline_step_id)
        .filter(
            PipelineStepRun.pipeline_run_id == run_id,
            PipelineStep.pipeline_id == step.pipeline_id,
            PipelineStep.step_key == config.input_step,
            PipelineStepRun.status == StepStatus.SUCCEEDED,
        )
        .one()
    )
    metadata = upstream.output_metadata_json
    source = (
        db.query(DatasetVersion)
        .join(Dataset)
        .filter(Dataset.workspace_id == workspace_id)
    )
    if metadata.get("version_id"):
        source = source.filter(DatasetVersion.id == UUID(metadata["version_id"]))
    else:
        source = source.filter(
            Dataset.id == UUID(metadata["dataset_id"]),
            DatasetVersion.storage_key == Dataset.storage_key,
        )
    version = source.order_by(DatasetVersion.version_number.desc()).first()
    if not version or version.file_size_bytes > get_settings().max_upload_size_bytes:
        raise ValueError(
            "Source version unavailable or exceeds the workflow input limit"
        )
    dataset_id, table_id = uuid5(step.id, "dataset"), uuid5(step.id, "table")
    layer = LakehouseLayer(config.target_layer)
    key = f"workspaces/{workspace_id}/{layer.value.lower()}/{dataset_id}/pipeline-runs/{run_id}/{step.id}.parquet"
    existing = (
        db.query(DatasetVersion)
        .filter_by(dataset_id=dataset_id, storage_key=key)
        .first()
    )
    if existing:
        return {
            "version_id": str(existing.id),
            "dataset_id": str(dataset_id),
            "row_count": existing.row_count,
        }
    directory, source_path = copy_source_to_temp(
        storage, version.storage_key, "." + version.file_format
    )
    with directory:
        frame = project(
            config, read_source(source_path, version.file_format), validate_only=False
        )
        path = source_path.parent / "result.parquet"
        write_parquet(frame, path)
        size, checksum, schema = (
            path.stat().st_size,
            checksum_file(path),
            frame_schema(frame),
        )
        dataset = (
            db.query(Dataset)
            .filter_by(id=dataset_id, workspace_id=workspace_id)
            .with_for_update()
            .first()
        )
        if dataset and dataset.name != config.output_name:
            raise ValueError("Renaming a published output requires a new pipeline node")
        if not dataset:
            occupied = (
                db.query(LakehouseTable.id)
                .filter(
                    LakehouseTable.workspace_id == workspace_id,
                    func.lower(LakehouseTable.name) == config.output_name.lower(),
                )
                .first()
            )
            if occupied:
                raise ValueError("The workflow output name is already in use")
            original = db.get(Dataset, version.dataset_id)
            dataset = Dataset(
                id=dataset_id,
                workspace_id=workspace_id,
                name=config.output_name,
                uploaded_by=user_id,
                original_filename=config.output_name + ".parquet",
                file_format="parquet",
                mime_type="application/vnd.apache.parquet",
                storage_backend=original.storage_backend,
                ingestion_status=DatasetStatus.COMPLETED,
            )
            db.add_all(
                [
                    dataset,
                    LakehouseTable(
                        id=table_id,
                        workspace_id=workspace_id,
                        name=config.output_name,
                        current_layer=layer,
                    ),
                ]
            )
        table = (
            db.get(LakehouseTable, table_id)
            if dataset.id and dataset.storage_key
            else None
        )
        if table:
            table.current_layer = layer
        dataset.storage_key, dataset.file_size_bytes, dataset.schema_json = (
            key,
            size,
            schema,
        )
        dataset.row_count, dataset.column_count = frame.shape
        db.flush()
        number = (
            db.query(func.max(DatasetVersion.version_number))
            .filter_by(dataset_id=dataset_id)
            .scalar()
            or 0
        )
        output = DatasetVersion(
            dataset_id=dataset_id,
            lakehouse_table_id=table_id,
            version_number=number + 1,
            layer=layer,
            storage_key=key,
            schema_json=schema,
            row_count=frame.height,
            column_count=frame.width,
            file_size_bytes=size,
            file_format="parquet",
            checksum=checksum,
            created_by=user_id,
            status=LakehouseVersionStatus.COMPLETED,
        )
        db.add(output)
        db.flush()
        with path.open("rb") as content:
            storage.upload(key, content, dataset.mime_type)
        db.add(
            StorageObject(
                workspace_id=workspace_id,
                dataset_id=dataset_id,
                version_id=output.id,
                layer=layer,
                storage_key=key,
                file_size_bytes=size,
                checksum=checksum,
            )
        )
        ensure_dataset_asset(db, workspace_id, dataset)
        asset = ensure_table_asset(db, workspace_id, db.get(LakehouseTable, table_id))
        source_asset = ensure_dataset_asset(
            db, workspace_id, db.get(Dataset, version.dataset_id)
        )
        record_lineage(
            db,
            workspace_id,
            "PIPELINE_MATERIALIZE",
            "DATASET_VERSION",
            str(version.id),
            "DATASET_VERSION",
            str(output.id),
            source_asset_id=source_asset.id,
            target_asset_id=asset.id,
            execution_status="SUCCESS",
            execution_id=str(run_id),
        )
        return {
            "dataset_id": str(dataset_id),
            "version_id": str(output.id),
            "row_count": frame.height,
            "layer": layer.value,
        }
