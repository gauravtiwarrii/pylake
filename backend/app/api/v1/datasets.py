import logging
import mimetypes
import re
import tempfile
from pathlib import Path, PurePosixPath
from typing import BinaryIO, Literal
from urllib.parse import quote, urljoin, urlsplit
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.v1.workspaces import membership, require_role
from app.core.audit import record_audit
from app.core.config import get_settings
from app.core.db import get_db
from app.models.entities import Dataset, DatasetStatus, User, WorkspaceRole
from app.schemas.datasets import DatasetListResponse, DatasetResponse, PreviewResponse
from app.services.catalog import ensure_dataset_asset
from app.services import trust as trust_service
from app.services.ingestion import detect_format, inspect_file, preview_file, sanitize_filename
from app.services.lakehouse import ensure_bronze_version
from app.storage.factory import get_storage

logger = logging.getLogger("pylake.datasets")

router = APIRouter(prefix="/workspaces", tags=["datasets"])

# ---------------------------------------------------------------------------
# Pydantic schemas for the new direct-upload endpoints
# ---------------------------------------------------------------------------

_SAFE_NAME_RE = re.compile(r"[^\w.\- ()]")
_MAX_FILENAME_BYTES = 255
_HF_REPO_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,95}/[A-Za-z0-9][A-Za-z0-9._-]{0,95}$")
_HF_ALLOWED_DOWNLOAD_HOSTS = frozenset({
    "huggingface.co",
    "cdn-lfs.huggingface.co",
    "cas-bridge.xethub.hf.co",
    "cas-server.xethub.hf.co",
    "transfer.xethub.hf.co",
})
_HF_TIMEOUT = httpx.Timeout(connect=5, read=20, write=10, pool=5)
_HF_MAX_REDIRECTS = 4
_HF_SHA_RE = re.compile(r"^[A-Fa-f0-9]{7,64}$")
_HF_SUPPORTED_SUFFIXES = {".csv", ".json", ".parquet", ".xlsx"}


class UploadUrlRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=_MAX_FILENAME_BYTES)
    size_bytes: int = Field(..., gt=0)
    content_type: str = Field(..., min_length=1, max_length=200)


class UploadUrlResponse(BaseModel):
    dataset_id: UUID
    upload_url: str
    method: str = "PUT"
    headers: dict[str, str]
    expires_in: int


class UploadConfigResponse(BaseModel):
    direct_upload: bool
    max_upload_size_bytes: int


class HFDatasetImportRequest(BaseModel):
    repo_id: str = Field(..., min_length=3, max_length=193, pattern=_HF_REPO_RE.pattern)
    filename: str = Field(..., min_length=1, max_length=500)
    revision: str | None = Field(default=None, min_length=7, max_length=64, pattern=_HF_SHA_RE.pattern)
    name: str | None = Field(default=None, max_length=200)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def get_dataset(db: Session, workspace_id: UUID, dataset_id: UUID) -> Dataset:
    dataset = db.query(Dataset).filter(
        Dataset.id == dataset_id,
        Dataset.workspace_id == workspace_id,
    ).first()
    if not dataset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found")
    return dataset


def copy_object_to_temp(storage, key: str, suffix: str = "") -> tuple[tempfile.TemporaryDirectory, Path]:
    directory = tempfile.TemporaryDirectory(prefix="pylake-")
    path = Path(directory.name) / f"dataset{suffix}"
    with storage.download(key) as source:
        with path.open("wb") as target:
            while True:
                chunk = source.read(1024 * 1024)
                if not chunk:
                    break
                target.write(chunk)
    return directory, path


def _run_ingestion(
    db: Session,
    storage,
    dataset: Dataset,
    workspace_id: UUID,
    user_id: UUID,
) -> None:
    """Download from storage, inspect, and update dataset status/schema in-place.

    Called by both the multipart and direct-upload paths.  ``dataset`` is
    already persisted with a valid ``storage_key`` and
    ``ingestion_status=PENDING`` (or VALIDATING) before this is called.

    On success the dataset is left with ``COMPLETED`` status.
    On failure the dataset is left with ``FAILED`` status and the caller
    should *not* re-raise (the error is recorded on the model).
    """
    temp_dir: tempfile.TemporaryDirectory | None = None
    try:
        dataset.ingestion_status = DatasetStatus.PROCESSING
        db.commit()

        temp_dir, temp_path = copy_object_to_temp(
            storage, dataset.storage_key, f".{dataset.file_format}"
        )
        schema = inspect_file(temp_path, dataset.file_format)
        dataset.schema_json = schema
        dataset.row_count = int(schema["row_count"])
        dataset.column_count = int(schema["column_count"])
        dataset.ingestion_status = DatasetStatus.COMPLETED
        dataset.ingestion_error = None
        db.commit()

        try:
            ensure_bronze_version(db, storage, dataset, user_id)
            asset = ensure_dataset_asset(db, workspace_id, dataset)
            trust_service.compute_trust_best_effort(db, storage, workspace_id, asset, "INGESTION", user_id)
        except Exception:
            logger.exception("Failed to create Bronze lakehouse version for dataset %s", dataset.id)

        db.refresh(dataset)
    except Exception as exc:
        logger.exception("Dataset %s ingestion failed", dataset.id)
        dataset.ingestion_status = DatasetStatus.FAILED
        dataset.ingestion_error = str(exc)[:1000] or "Ingestion failed"
        db.commit()
        if storage.exists(dataset.storage_key):
            storage.delete(dataset.storage_key)
        record_audit(db, workspace_id, user_id, "DATASET_DELETED", "dataset", dataset.id)
    finally:
        if temp_dir:
            temp_dir.cleanup()


def _validate_upload_params(
    filename: str,
    size_bytes: int,
    settings,
) -> tuple[str, str]:
    """Sanitize filename and validate extension + size.

    Returns ``(format_name, suffix)`` or raises HTTPException.
    """
    safe_name = sanitize_filename(filename)
    suffix = Path(safe_name).suffix.lower()
    allowed = {".csv", ".json", ".ndjson", ".parquet", ".xlsx"}
    if suffix not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Allowed: CSV, JSON, NDJSON, Parquet, XLSX.",
        )
    if size_bytes > settings.max_upload_size_bytes:
        limit_mb = settings.max_upload_size_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File exceeds the {limit_mb} MB upload limit.",
        )
    return safe_name, suffix


def _hf_json(url: str, params: dict[str, str | int] | None = None) -> dict | list:
    try:
        with httpx.Client(timeout=_HF_TIMEOUT, follow_redirects=False) as client:
            response = client.get(url, params=params)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPStatusError as error:
        upstream_status = error.response.status_code
        logger.warning("Hugging Face metadata request failed status=%s", upstream_status)
        if upstream_status == status.HTTP_404_NOT_FOUND:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hugging Face dataset not found") from error
        if upstream_status in {status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN}:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Dataset is not publicly accessible") from error
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face metadata is temporarily unavailable") from error
    except (httpx.TimeoutException, httpx.RequestError) as error:
        logger.warning("Hugging Face metadata request failed error=%s", type(error).__name__)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face metadata is temporarily unavailable") from error
    except ValueError as error:
        logger.warning("Hugging Face metadata response was not valid JSON")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned invalid metadata") from error


def _dataset_repo_url(repo_id: str) -> str:
    if not _HF_REPO_RE.fullmatch(repo_id):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Invalid Hugging Face dataset ID")
    return f"https://huggingface.co/datasets/{quote(repo_id, safe='/')}"


def _dataset_info(repo_id: str) -> dict:
    result = _hf_json(f"https://huggingface.co/api/datasets/{quote(repo_id, safe='/')}")
    if not isinstance(result, dict):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned invalid dataset metadata")
    gated = result.get("gated")
    if gated not in (None, False, "", "false"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Gated datasets cannot be imported")
    if result.get("private") is True:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Private datasets cannot be imported")
    if not isinstance(result.get("sha"), str) or not _HF_SHA_RE.fullmatch(result["sha"]):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned invalid revision metadata")
    return result


def _dataset_tree(repo_id: str, revision: str) -> list:
    tree = _hf_json(
        f"https://huggingface.co/api/datasets/{quote(repo_id, safe='/')}/tree/{quote(revision, safe='')}",
        {"recursive": "true", "expand": "false"},
    )
    if not isinstance(tree, list):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned an invalid file listing")
    return tree


def _safe_hf_redirect(current_url: str, location: str) -> str:
    try:
        target = urljoin(current_url, location)
        parsed = urlsplit(target)
        port = parsed.port
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned an unsafe download redirect") from error
    if (
        parsed.scheme != "https"
        or parsed.hostname not in _HF_ALLOWED_DOWNLOAD_HOSTS
        or parsed.username is not None
        or parsed.password is not None
        or port not in (None, 443)
    ):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned an unsafe download redirect")
    return target


def _download_hf_file(repo_id: str, revision: str, filename: str, max_bytes: int) -> tuple[BinaryIO, int]:
    repo_path = quote(repo_id, safe="/")
    revision_path = quote(revision, safe="")
    file_path = quote(filename, safe="/")
    current_url = f"https://huggingface.co/datasets/{repo_path}/resolve/{revision_path}/{file_path}"
    spool = tempfile.SpooledTemporaryFile(max_size=1024 * 1024, mode="w+b")
    try:
        with httpx.Client(timeout=_HF_TIMEOUT, follow_redirects=False) as client:
            for redirect_count in range(_HF_MAX_REDIRECTS + 1):
                with client.stream("GET", current_url, headers={"Accept-Encoding": "identity"}) as response:
                    if response.is_redirect:
                        if redirect_count >= _HF_MAX_REDIRECTS:
                            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Too many Hugging Face download redirects")
                        location = response.headers.get("location")
                        if not location:
                            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned an invalid download redirect")
                        current_url = _safe_hf_redirect(current_url, location)
                        continue
                    response.raise_for_status()
                    content_length = response.headers.get("content-length")
                    if content_length:
                        try:
                            declared_size = int(content_length)
                        except ValueError as error:
                            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned invalid file size metadata") from error
                        if declared_size > max_bytes:
                            raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="Hugging Face file exceeds the configured upload limit")
                    total = 0
                    for chunk in response.iter_bytes(64 * 1024):
                        total += len(chunk)
                        if total > max_bytes:
                            raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="Hugging Face file exceeds the configured upload limit")
                        spool.write(chunk)
                    if total == 0:
                        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Hugging Face file is empty")
                    spool.seek(0)
                    return spool, total
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face download did not complete")
    except httpx.HTTPStatusError as error:
        spool.close()
        upstream_status = error.response.status_code
        logger.warning("Hugging Face file download failed status=%s", upstream_status)
        if upstream_status == status.HTTP_404_NOT_FOUND:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hugging Face dataset file not found") from error
        if upstream_status in {status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN}:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Dataset file is not publicly accessible") from error
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face file download is temporarily unavailable") from error
    except (httpx.TimeoutException, httpx.RequestError) as error:
        spool.close()
        logger.warning("Hugging Face file download failed error=%s", type(error).__name__)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face file download is temporarily unavailable") from error
    except Exception:
        spool.close()
        raise


def _safe_dataset_filename(filename: str) -> str:
    path = PurePosixPath(filename)
    if (
        "\\" in filename
        or path.is_absolute()
        or path.as_posix() != filename
        or any(part in {"", ".", ".."} for part in path.parts)
    ):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Invalid dataset filename")
    safe_name = sanitize_filename(path.name)
    if Path(safe_name).suffix.lower() not in _HF_SUPPORTED_SUFFIXES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only CSV, JSON, Parquet, and XLSX files can be imported")
    return safe_name


def _list_importable_files(tree: list, max_bytes: int) -> list[dict]:
    files = []
    for item in tree:
        if not isinstance(item, dict) or item.get("type") != "file":
            continue
        filename = item.get("path")
        if not isinstance(filename, str):
            continue
        suffix = Path(filename).suffix.lower()
        if suffix not in _HF_SUPPORTED_SUFFIXES:
            continue
        try:
            _safe_dataset_filename(filename)
        except HTTPException:
            continue
        size = item.get("size")
        files.append({
            "path": filename,
            "format": suffix[1:],
            "size_bytes": size if isinstance(size, int) and size >= 0 else None,
            "importable": not isinstance(size, int) or size <= max_bytes,
        })
    return files


@router.get("/{workspace_id}/datasets/huggingface/search")
def search_huggingface_datasets(
    workspace_id: UUID,
    search: str = Query(min_length=1, max_length=100),
    limit: int = Query(default=10, ge=1, le=20),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    membership(db, workspace_id, user.id)
    if not search.strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Enter a dataset search term")
    result = _hf_json(
        "https://huggingface.co/api/datasets",
        {"search": search.strip(), "limit": limit, "full": "true", "cardData": "true"},
    )
    if not isinstance(result, list):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned invalid search results")
    items = []
    for item in result[:limit]:
        if not isinstance(item, dict) or item.get("private") is True:
            continue
        repo_id = item.get("id")
        if not isinstance(repo_id, str) or not _HF_REPO_RE.fullmatch(repo_id):
            continue
        card = item.get("cardData") if isinstance(item.get("cardData"), dict) else {}
        tags = item.get("tags")
        items.append({
            "repo_id": repo_id,
            "description": card.get("description"),
            "license": card.get("license"),
            "downloads": item.get("downloads"),
            "likes": item.get("likes"),
            "gated": item.get("gated") not in (None, False, "", "false"),
            "sha": item.get("sha"),
            "tags": [tag for tag in tags if isinstance(tag, str)][:20] if isinstance(tags, list) else [],
        })
    return {"items": items}


@router.get("/{workspace_id}/datasets/huggingface/files")
def list_huggingface_dataset_files(
    workspace_id: UUID,
    repo_id: str = Query(min_length=3, max_length=193, pattern=_HF_REPO_RE.pattern),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    membership(db, workspace_id, user.id)
    info = _dataset_info(repo_id)
    files = _list_importable_files(
        _dataset_tree(repo_id, info["sha"]),
        get_settings().max_upload_size_bytes,
    )
    card = info.get("cardData") if isinstance(info.get("cardData"), dict) else {}
    return {
        "repo_id": repo_id,
        "revision": info["sha"],
        "license": card.get("license"),
        "files": files[:50],
        "files_truncated": len(files) > 50,
    }


@router.get("/{workspace_id}/datasets/huggingface/preview")
def preview_huggingface_dataset(
    workspace_id: UUID,
    repo_id: str = Query(min_length=3, max_length=193, pattern=_HF_REPO_RE.pattern),
    config: str | None = Query(default=None, max_length=100),
    split: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=10, ge=1, le=20),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    membership(db, workspace_id, user.id)
    info = _dataset_info(repo_id)
    splits_result = _hf_json(
        "https://datasets-server.huggingface.co/splits",
        {"dataset": repo_id, "revision": info["sha"]},
    )
    splits = splits_result.get("splits") if isinstance(splits_result, dict) else None
    if not isinstance(splits, list) or not splits:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Hugging Face has no previewable dataset split")
    selection = next(
        (
            item for item in splits
            if isinstance(item, dict)
            and isinstance(item.get("config"), str)
            and isinstance(item.get("split"), str)
            and (config is None or item.get("config") == config)
            and (split is None or item.get("split") == split)
        ),
        None,
    )
    if selection is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requested dataset config or split was not found")
    rows_result = _hf_json(
        "https://datasets-server.huggingface.co/rows",
        {
            "dataset": repo_id,
            "revision": info["sha"],
            "config": selection["config"],
            "split": selection["split"],
            "offset": 0,
            "length": limit,
        },
    )
    rows = rows_result.get("rows") if isinstance(rows_result, dict) else None
    if not isinstance(rows, list):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Hugging Face returned an invalid row preview")
    return {
        "repo_id": repo_id,
        "license": (info.get("cardData") or {}).get("license") if isinstance(info.get("cardData"), dict) else None,
        "config": selection["config"],
        "split": selection["split"],
        "features": rows_result.get("features", []) if isinstance(rows_result.get("features", []), list) else [],
        "rows": [item.get("row") for item in rows[:limit] if isinstance(item, dict) and isinstance(item.get("row"), dict)],
        "num_rows_total": rows_result.get("num_rows_total"),
    }


@router.post(
    "/{workspace_id}/datasets/huggingface/import",
    response_model=DatasetResponse,
    status_code=status.HTTP_201_CREATED,
)
def import_huggingface_dataset_file(
    workspace_id: UUID,
    payload: HFDatasetImportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Dataset:
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    _dataset_repo_url(payload.repo_id)
    safe_filename = _safe_dataset_filename(payload.filename)
    info = _dataset_info(payload.repo_id)
    revision = payload.revision or info["sha"]
    tree = _dataset_tree(payload.repo_id, revision)
    selected_file = next(
        (
            item for item in tree
            if isinstance(item, dict) and item.get("path") == payload.filename and item.get("type") == "file"
        ),
        None,
    )
    if selected_file is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset file is not present in the public repository")
    settings = get_settings()
    file_size = selected_file.get("size")
    if isinstance(file_size, int) and file_size > settings.max_upload_size_bytes:
        raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="Hugging Face file exceeds the configured upload limit")
    source, size = _download_hf_file(payload.repo_id, revision, payload.filename, settings.max_upload_size_bytes)
    try:
        try:
            signature = source.read(8192)
            source.seek(0)
            source.seek(max(0, size - 4))
            tail_signature = source.read(4)
            source.seek(0)
            mime_type = mimetypes.guess_type(safe_filename)[0] or "application/octet-stream"
            format_name, mime_type = detect_format(safe_filename, mime_type, signature + tail_signature)
        except ValueError as error:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)) from error

        card = info.get("cardData") if isinstance(info.get("cardData"), dict) else {}
        license_name = card.get("license") if isinstance(card.get("license"), str) else "not declared"
        description = (
            f"Imported from https://huggingface.co/datasets/{payload.repo_id} at revision {revision}, file {payload.filename}. "
            f"Source license: {license_name}. Review the source dataset card before redistribution."
        )
        dataset_name = (payload.name or "").strip() or Path(safe_filename).stem
        dataset = Dataset(
            workspace_id=workspace_id,
            uploaded_by=user.id,
            name=dataset_name[:200],
            original_filename=safe_filename,
            description=description,
            file_format=format_name,
            mime_type=mime_type,
            file_size_bytes=size,
            storage_backend=settings.storage_backend.lower(),
            storage_key="",
            ingestion_status=DatasetStatus.PENDING,
        )
        db.add(dataset)
        db.flush()
        dataset.storage_key = f"workspaces/{workspace_id}/datasets/{dataset.id}/{safe_filename}"
        db.commit()
        try:
            storage = get_storage()
            dataset.ingestion_status = DatasetStatus.VALIDATING
            db.commit()
            storage.upload(dataset.storage_key, source, mime_type)
        except Exception as error:
            logger.exception("Hugging Face dataset import upload failed dataset=%s", dataset.id)
            dataset.ingestion_status = DatasetStatus.FAILED
            dataset.ingestion_error = "Could not store imported Hugging Face dataset"
            db.commit()
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not store imported Hugging Face dataset") from error

        _run_ingestion(db, storage, dataset, workspace_id, user.id)
        db.refresh(dataset)
        if dataset.ingestion_status != DatasetStatus.COMPLETED:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Imported file failed PyLake validation",
            )
        record_audit(db, workspace_id, user.id, "DATASET_IMPORTED_FROM_HUGGINGFACE", "dataset", dataset.id)
        db.commit()
        return dataset
    finally:
        source.close()


# ---------------------------------------------------------------------------
# Existing multipart upload — unchanged behaviour
# ---------------------------------------------------------------------------

@router.post(
    "/{workspace_id}/datasets/upload",
    response_model=DatasetResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_dataset(
    workspace_id: UUID,
    file: UploadFile = File(...),
    name: str | None = Form(default=None, max_length=200),
    description: str | None = Form(default=None, max_length=1000),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Dataset:
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    settings = get_settings()
    filename = sanitize_filename(file.filename or "dataset")
    suffix = Path(filename).suffix.lower()
    if suffix not in {".csv", ".json", ".parquet", ".xlsx"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format",
        )

    try:
        file.file.seek(0, 2)
        size = file.file.tell()
        file.file.seek(0)
    except Exception as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to inspect upload",
        ) from error
    if size <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Empty files are not allowed",
        )
    if size > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Upload exceeds the configured size limit",
        )

    signature = file.file.read(8192)
    file.file.seek(0)
    file.file.seek(max(0, size - 4))
    tail_signature = file.file.read(4)
    file.file.seek(0)
    combined_signature = signature + tail_signature
    try:
        format_name, mime_type = detect_format(filename, file.content_type or "", combined_signature)
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)) from error

    dataset = Dataset(
        workspace_id=workspace_id,
        uploaded_by=user.id,
        name=(name or Path(filename).stem).strip()[:200],
        original_filename=filename,
        description=description.strip() if description else None,
        file_format=format_name,
        mime_type=mime_type,
        file_size_bytes=size,
        storage_backend=settings.storage_backend.lower(),
        storage_key="",
        ingestion_status=DatasetStatus.PENDING,
    )
    db.add(dataset)
    db.flush()
    dataset.storage_key = f"workspaces/{workspace_id}/datasets/{dataset.id}/{filename}"
    db.commit()
    record_audit(db, workspace_id, user.id, "DATASET_UPLOADED", "dataset", dataset.id)
    db.commit()
    db.refresh(dataset)

    storage = get_storage()
    temp_dir: tempfile.TemporaryDirectory | None = None
    try:
        dataset.ingestion_status = DatasetStatus.VALIDATING
        db.commit()
        storage.upload(dataset.storage_key, file.file, mime_type)
        _run_ingestion(db, storage, dataset, workspace_id, user.id)
    except Exception:
        # _run_ingestion handles its own exception recording; re-raise only if
        # the error occurred before _run_ingestion (e.g. the upload itself failed).
        logger.exception("Dataset %s upload phase failed", dataset.id)
        if dataset.ingestion_status not in {DatasetStatus.FAILED}:
            dataset.ingestion_status = DatasetStatus.FAILED
            dataset.ingestion_error = "Upload failed before ingestion"
            db.commit()
    finally:
        if temp_dir:
            temp_dir.cleanup()
    return dataset


# ---------------------------------------------------------------------------
# Direct-upload endpoints (presigned PUT)
# ---------------------------------------------------------------------------

@router.get(
    "/{workspace_id}/datasets/upload-config",
    response_model=UploadConfigResponse,
)
def upload_config(
    workspace_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UploadConfigResponse:
    """Return whether direct-to-storage upload is enabled and the size limit."""
    membership(db, workspace_id, user.id)
    settings = get_settings()
    return UploadConfigResponse(
        direct_upload=settings.direct_upload_enabled,
        max_upload_size_bytes=settings.max_upload_size_bytes,
    )


@router.post(
    "/{workspace_id}/datasets/upload-url",
    response_model=UploadUrlResponse,
    status_code=status.HTTP_201_CREATED,
)
def request_upload_url(
    workspace_id: UUID,
    payload: UploadUrlRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UploadUrlResponse:
    """Create a dataset record and return a presigned PUT URL for direct upload.

    The client PUTs directly to the cross-origin storage URL, whose short-lived
    signature authorizes the upload, then calls
    ``POST .../datasets/{dataset_id}/upload-complete`` to trigger ingestion.
    """
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    settings = get_settings()

    if not settings.direct_upload_enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Direct upload is not enabled on this server.",
        )

    safe_name, suffix = _validate_upload_params(
        payload.filename, payload.size_bytes, settings
    )

    # Map extension to format/mime — reuse detect_format with an empty signature
    # (we can't read the file here; signature checks happen at complete time).
    _FORMAT_MAP = {
        ".csv": ("csv", "text/csv"),
        ".json": ("json", "application/json"),
        ".ndjson": ("json", "application/json"),
        ".parquet": ("parquet", "application/vnd.apache.parquet"),
        ".xlsx": ("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    }
    format_name, mime_type = _FORMAT_MAP[suffix]

    # Server-generated, workspace-scoped object key — never accepted from the client.
    upload_uuid = uuid4()
    storage_key = f"workspaces/{workspace_id}/bronze/uploads/{upload_uuid}/{safe_name}"

    dataset = Dataset(
        workspace_id=workspace_id,
        uploaded_by=user.id,
        name=Path(safe_name).stem.strip()[:200],
        original_filename=safe_name,
        file_format=format_name,
        mime_type=mime_type,
        file_size_bytes=payload.size_bytes,
        storage_backend=settings.storage_backend.lower(),
        storage_key=storage_key,
        ingestion_status=DatasetStatus.PENDING,
    )
    db.add(dataset)
    db.flush()
    db.commit()
    record_audit(db, workspace_id, user.id, "DATASET_UPLOAD_URL_REQUESTED", "dataset", dataset.id)
    db.commit()
    db.refresh(dataset)

    storage = get_storage()
    try:
        upload_url = storage.generate_presigned_put(
            storage_key,
            content_type=mime_type,
            expires=settings.direct_upload_url_ttl_seconds,
        )
    except NotImplementedError:
        # Roll back the pending record so it doesn't litter the DB.
        db.delete(dataset)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Direct upload is not supported by the configured storage backend.",
        )
    except Exception:
        db.delete(dataset)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Storage is temporarily unavailable. Please try again.",
        )

    return UploadUrlResponse(
        dataset_id=dataset.id,
        upload_url=upload_url,
        method="PUT",
        headers={"Content-Type": mime_type},
        expires_in=settings.direct_upload_url_ttl_seconds,
    )


@router.post(
    "/{workspace_id}/datasets/{dataset_id}/upload-complete",
    response_model=DatasetResponse,
)
def upload_complete(
    workspace_id: UUID,
    dataset_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Dataset:
    """Verify the uploaded object and run ingestion/schema detection.

    Call this after the client has successfully PUT the file to the presigned URL.
    """
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    settings = get_settings()

    dataset = get_dataset(db, workspace_id, dataset_id)

    if dataset.ingestion_status != DatasetStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Dataset is not in a pending state. It may have already been processed or failed.",
        )

    storage = get_storage()

    # HEAD the object to confirm it was actually uploaded.
    try:
        meta = storage.head(dataset.storage_key)
    except FileNotFoundError:
        dataset.ingestion_status = DatasetStatus.FAILED
        dataset.ingestion_error = "Object not found in storage after upload."
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Uploaded object was not found in storage. The upload may have failed or the URL expired.",
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Storage is temporarily unavailable. Please try again.",
        )

    actual_size = meta["size"]
    max_bytes = settings.max_upload_size_bytes

    # Guard against oversized objects that slipped past the client-side check.
    if actual_size > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        storage.delete(dataset.storage_key)
        dataset.ingestion_status = DatasetStatus.FAILED
        dataset.ingestion_error = f"Object size {actual_size} exceeds the {limit_mb} MB limit."
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Uploaded file exceeds the {limit_mb} MB limit.",
        )

    # Reject a size that differs by more than 1 % from what was declared (guards
    # against a client PUT-ing a different file than it declared).
    declared = dataset.file_size_bytes
    tolerance = max(1024, int(declared * 0.01))
    if abs(actual_size - declared) > tolerance:
        storage.delete(dataset.storage_key)
        dataset.ingestion_status = DatasetStatus.FAILED
        dataset.ingestion_error = (
            f"Actual size {actual_size} differs from declared size {declared}."
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Uploaded file size does not match the declared size.",
        )

    # Update the stored size to the verified actual size.
    dataset.file_size_bytes = actual_size
    dataset.ingestion_status = DatasetStatus.VALIDATING
    db.commit()

    record_audit(db, workspace_id, user.id, "DATASET_UPLOADED", "dataset", dataset.id)
    db.commit()

    _run_ingestion(db, storage, dataset, workspace_id, user.id)
    db.refresh(dataset)
    return dataset


# ---------------------------------------------------------------------------
# Remaining dataset endpoints — unchanged
# ---------------------------------------------------------------------------

@router.get("/{workspace_id}/datasets", response_model=DatasetListResponse)
def list_datasets(
    workspace_id: UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    search: str | None = Query(default=None, max_length=200),
    file_format: str | None = Query(default=None, max_length=20),
    ingestion_status: DatasetStatus | None = Query(default=None),
    sort: Literal["newest", "oldest", "name", "size"] = Query(default="newest"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DatasetListResponse:
    membership(db, workspace_id, user.id)
    query = db.query(Dataset).filter(Dataset.workspace_id == workspace_id)
    if search:
        query = query.filter(Dataset.name.ilike(f"%{search}%"))
    if file_format:
        query = query.filter(Dataset.file_format == file_format.lower())
    if ingestion_status:
        query = query.filter(Dataset.ingestion_status == ingestion_status)
    order = {
        "newest": Dataset.created_at.desc(),
        "oldest": Dataset.created_at.asc(),
        "name": Dataset.name.asc(),
        "size": Dataset.file_size_bytes.desc(),
    }[sort]
    total = query.count()
    items = (
        query.order_by(order, Dataset.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return DatasetListResponse(
        items=[DatasetResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{workspace_id}/datasets/{dataset_id}", response_model=DatasetResponse)
def get_dataset_metadata(
    workspace_id: UUID,
    dataset_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Dataset:
    membership(db, workspace_id, user.id)
    return get_dataset(db, workspace_id, dataset_id)


@router.get("/{workspace_id}/datasets/{dataset_id}/status", response_model=DatasetResponse)
def get_dataset_status(
    workspace_id: UUID,
    dataset_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Dataset:
    membership(db, workspace_id, user.id)
    return get_dataset(db, workspace_id, dataset_id)


@router.get("/{workspace_id}/datasets/{dataset_id}/schema")
def get_dataset_schema(
    workspace_id: UUID,
    dataset_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    membership(db, workspace_id, user.id)
    dataset = get_dataset(db, workspace_id, dataset_id)
    return dataset.schema_json or {
        "format": dataset.file_format,
        "columns": [],
        "row_count": dataset.row_count,
        "column_count": dataset.column_count,
    }


@router.get("/{workspace_id}/datasets/{dataset_id}/preview", response_model=PreviewResponse)
def preview_dataset(
    workspace_id: UUID,
    dataset_id: UUID,
    limit: int = Query(default=100, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    membership(db, workspace_id, user.id)
    dataset = get_dataset(db, workspace_id, dataset_id)
    if dataset.ingestion_status != DatasetStatus.COMPLETED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Dataset is not ready for preview",
        )
    storage = get_storage()
    temp_dir, temp_path = copy_object_to_temp(
        storage, dataset.storage_key, f".{dataset.file_format}"
    )
    try:
        preview = preview_file(temp_path, dataset.file_format, limit)
        preview["row_count"] = dataset.row_count or preview["row_count"]
        return preview
    finally:
        temp_dir.cleanup()


@router.get("/{workspace_id}/datasets/{dataset_id}/download")
def download_dataset(
    workspace_id: UUID,
    dataset_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> StreamingResponse:
    membership(db, workspace_id, user.id)
    dataset = get_dataset(db, workspace_id, dataset_id)
    storage = get_storage()
    try:
        source = storage.download(dataset.storage_key)
    except FileNotFoundError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored dataset not found",
        ) from error

    def stream():
        try:
            while True:
                chunk = source.read(1024 * 1024)
                if not chunk:
                    break
                yield chunk
        finally:
            source.close()

    return StreamingResponse(
        stream(),
        media_type=dataset.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{dataset.original_filename}"'
        },
    )


@router.delete("/{workspace_id}/datasets/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(
    workspace_id: UUID,
    dataset_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    dataset = get_dataset(db, workspace_id, dataset_id)
    storage = get_storage()
    if storage.exists(dataset.storage_key):
        storage.delete(dataset.storage_key)
    db.delete(dataset)
    db.commit()
