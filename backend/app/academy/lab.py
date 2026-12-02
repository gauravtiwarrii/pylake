"""Execute the learner's projection against bounded fixtures and the native worker."""

from io import BytesIO
from uuid import UUID, uuid4, uuid5

import polars as pl
import sqlglot
from fastapi import HTTPException
from sqlglot import exp
from sqlglot.errors import SqlglotError

from app.academy.curriculum import COLUMNS, INTRO, RECEIVING, ROWS, exercise
from app.api.v1.workspaces import membership
from app.core.config import get_settings
from app.models.entities import (
    Dataset,
    DatasetStatus,
    DatasetVersion,
    LakehouseLayer,
    Pipeline,
    PipelineRun,
    PipelineStatus,
    PipelineStep,
    PipelineStepRun,
    RunStatus,
    StepStatus,
    Workspace,
    WorkspaceMember,
    WorkspaceRole,
    utcnow,
)
from app.services.lakehouse import ensure_bronze_version, frame_schema
from app.services.workflow_materialization import Projection, project
from app.storage.factory import get_storage


def frame(rows):
    return pl.DataFrame(
        rows,
        schema=dict(zip(COLUMNS, (pl.Int64, pl.String, pl.Int64, pl.Int64))),
        orient="row",
    )


ALLOWED = set(
    """select from table identifier column alias star literal distinct subquery tablealias
group where having order ordered limit count sum min max avg mul add sub div gt gte lt lte eq neq is
null and or not paren neg""".split()
)


def projection(sql, slug):
    try:
        statements = sqlglot.parse(sql, dialect="duckdb")
        if len(statements) != 1 or not isinstance(statements[0], exp.Select):
            raise ValueError()
        query = statements[0]
        tables = list(query.find_all(exp.Table))
        if (
            len(tables) != 1
            or tables[0].name.lower() != "orders"
            or tables[0].db
            or tables[0].catalog
        ):
            raise ValueError()
        if any(node.key not in ALLOWED for node in query.walk()):
            raise ValueError()
        tables[0].set("this", exp.to_identifier("input_rows"))
        if not tables[0].alias:
            tables[0].set("alias", exp.TableAlias(this=exp.to_identifier("orders")))
        return Projection(
            input_step="source",
            target_layer="GOLD",
            output_name="regional_" + exercise(slug)["metric"],
            sql=query.sql(dialect="duckdb"),
        )
    except (ValueError, SqlglotError, RecursionError) as error:
        raise HTTPException(
            400,
            "Use a single SELECT over orders. Filtering, aggregates and nested SELECTs are supported.",
        ) from error


def matches(result, rows, slug):
    metric = exercise(slug)["metric"]
    if (
        set(result.columns) != {"region", metric}
        or not result.schema[metric].is_numeric()
    ):
        return False
    totals = {}
    for _, region, quantity, price in (rows if slug == RECEIVING else set(rows)):
        if slug == RECEIVING:
            totals[region] = totals.get(region, 0) + int(quantity is None)
        elif quantity and quantity > 0:
            totals[region] = totals.get(region, 0) + (
                quantity * price if slug == INTRO else 1
            )
    return (
        len(result) == len(totals)
        and dict(result.select("region", metric).iter_rows()) == totals
    )


def practice(sql, slug, submit):
    config = projection(sql, slug)
    hidden = [
        (8, "North", 2, 5),
        (8, "North", 2, 5),
        (9, "North", 2, 5),
        (10, "North", -1, 2),
        (11, "West", 0, 6),
        (12, "West", 4, 3),
        (13, "South", None, 1),
    ]
    if slug == RECEIVING:
        hidden.extend([(13, "South", None, 1), (14, "South", 0, 5)])
    try:
        visible = project(config, frame(ROWS), validate_only=False)
        passed = (
            submit
            and matches(visible, ROWS, slug)
            and matches(
                project(config, frame(hidden), validate_only=False), hidden, slug
            )
        )
    except (ValueError, pl.exceptions.PolarsError) as error:
        raise HTTPException(
            400,
            "The query could not run. Check column names, grouping and result types.",
        ) from error
    return {"columns": visible.columns, "rows": visible.rows(), "passed": passed}


def provision_workspace(db, enrollment):
    workspace = Workspace(
        id=uuid5(enrollment.id, "workspace"),
        name="Academy · " + exercise(enrollment.course)["title"],
        slug="academy-" + enrollment.id.hex,
        owner_id=enrollment.user_id,
    )
    db.add(workspace)
    db.flush()
    db.add(
        WorkspaceMember(
            workspace_id=workspace.id,
            user_id=enrollment.user_id,
            role=WorkspaceRole.OWNER,
        )
    )
    enrollment.workspace_id = workspace.id
    return workspace


def provision(db, enrollment):
    storage = get_storage()
    workspace = provision_workspace(db, enrollment)
    dataset_id = uuid5(enrollment.id, "orders")
    key = (
        f"workspaces/{workspace.id}/bronze/{dataset_id}/versions/1/data/orders.parquet"
    )
    orders = frame(ROWS)
    content = BytesIO()
    orders.write_parquet(content)
    dataset = Dataset(
        id=dataset_id,
        workspace_id=workspace.id,
        uploaded_by=enrollment.user_id,
        name="orders",
        original_filename="orders.parquet",
        file_format="parquet",
        mime_type="application/vnd.apache.parquet",
        file_size_bytes=content.tell(),
        storage_backend=get_settings().storage_backend,
        storage_key=key,
        schema_json=frame_schema(orders),
        row_count=orders.height,
        column_count=orders.width,
        ingestion_status=DatasetStatus.COMPLETED,
    )
    content.seek(0)
    storage.upload(key, content, dataset.mime_type)
    db.add(dataset)
    db.flush()
    ensure_bronze_version(db, storage, dataset, enrollment.user_id, commit=False)
    enrollment.workspace_id, enrollment.dataset_id = workspace.id, dataset_id


def received_source(db, enrollment):
    """Use only the learner's own latest orders.csv from their assigned workspace."""
    if not enrollment.workspace_id:
        raise HTTPException(409, "Create your receiving workspace and upload orders.csv first.")
    membership(db, enrollment.workspace_id, enrollment.user_id)
    dataset = db.query(Dataset).filter_by(
        workspace_id=enrollment.workspace_id, uploaded_by=enrollment.user_id,
        original_filename="orders.csv", file_format="csv", ingestion_status=DatasetStatus.COMPLETED,
    ).order_by(Dataset.created_at.desc(), Dataset.id.desc()).first()
    if not dataset or dataset.file_size_bytes > 4096:
        raise HTTPException(409, "Upload the supplied orders.csv into your receiving workspace.")
    storage = get_storage()
    if storage.exists(dataset.storage_key):
        with storage.download(dataset.storage_key) as source:
            content = source.read(4097)
        if len(content) <= 4096:
            try:
                delivered = pl.read_csv(BytesIO(content))
                if delivered.columns == COLUMNS and delivered.sort(COLUMNS).equals(frame(ROWS).sort(COLUMNS)):
                    return dataset.id
            except pl.exceptions.PolarsError:
                pass
    raise HTTPException(409, "The delivered file differs from the practice source. Upload a fresh copy of orders.csv.")


def queue(db, enrollment):
    if not enrollment.passed_sql:
        raise HTTPException(409, "Pass the SQL exercise before starting the pipeline.")
    previous = db.get(PipelineRun, enrollment.run_id) if enrollment.run_id else None
    if previous and (
        enrollment.lab_passed_at
        or previous.status in (RunStatus.SUCCEEDED, RunStatus.RUNNING, RunStatus.QUEUED)
    ):
        return previous
    if enrollment.course == RECEIVING:
        enrollment.dataset_id = received_source(db, enrollment)
    elif not enrollment.workspace_id:
        provision(db, enrollment)
    if not enrollment.dataset_id:
        raise HTTPException(
            409, "The source dataset was removed from the lab workspace."
        )
    config = projection(enrollment.passed_sql, enrollment.course)
    run_id = uuid4()
    pipeline = Pipeline(
        name=f"{config.output_name} ({run_id.hex[:12]})",
        workspace_id=enrollment.workspace_id,
        status=PipelineStatus.ACTIVE,
        created_by=enrollment.user_id,
    )
    db.add(pipeline)
    db.flush()
    for index, (key, kind, settings, dependencies) in enumerate(
        [
            (
                "source",
                "SOURCE_DATASET",
                {"dataset_id": str(enrollment.dataset_id)},
                [],
            ),
            ("publish", "MATERIALIZE", config.model_dump(), ["source"]),
        ],
        start=1,
    ):
        db.add(
            PipelineStep(
                pipeline_id=pipeline.id,
                step_key=key,
                name=key.title(),
                step_type=kind,
                configuration_json=settings,
                dependencies_json=dependencies,
                execution_order=index,
            )
        )
    run = PipelineRun(
        id=run_id,
        pipeline_id=pipeline.id,
        workspace_id=enrollment.workspace_id,
        triggered_by=enrollment.user_id,
    )
    db.add(run)
    db.flush()
    enrollment.run_id = run.id
    return run


def verify_output(db, enrollment):
    run = db.get(PipelineRun, enrollment.run_id) if enrollment.run_id else None
    if not run or run.status != RunStatus.SUCCEEDED:
        raise HTTPException(
            409,
            "A successful worker run is required. Refresh the run status and retry.",
        )
    step = (
        db.query(PipelineStepRun)
        .join(PipelineStep)
        .filter(
            PipelineStepRun.pipeline_run_id == run.id,
            PipelineStep.step_key == "publish",
            PipelineStepRun.status == StepStatus.SUCCEEDED,
        )
        .first()
    )
    version_id = (step.output_metadata_json if step else {}).get("version_id")
    version = (
        db.query(DatasetVersion)
        .join(Dataset)
        .filter(
            DatasetVersion.id == UUID(version_id),
            Dataset.workspace_id == enrollment.workspace_id,
            DatasetVersion.layer == LakehouseLayer.GOLD,
        )
        .first()
        if version_id
        else None
    )
    if not version or version.file_size_bytes > get_settings().max_upload_size_bytes:
        raise HTTPException(409, "The published Gold version is unavailable.")
    storage = get_storage()
    if not storage.exists(version.storage_key):
        raise HTTPException(409, "The published Gold file is unavailable.")
    with storage.download(version.storage_key) as content:
        result = pl.read_parquet(content.read())
    if not matches(result, ROWS, enrollment.course):
        raise HTTPException(
            409, "The published rows differ from the regional reference totals."
        )
    enrollment.lab_passed_at = enrollment.lab_passed_at or utcnow()
    return {"columns": result.columns, "rows": result.rows(), "version_id": version.id}
