import os
from uuid import uuid4

import httpx
import pytest

from app.storage.minio import MinIOStorage

_REQUIRED_SETTINGS = (
    "PYLAKE_TEST_S3_ENDPOINT",
    "PYLAKE_TEST_S3_ACCESS_KEY",
    "PYLAKE_TEST_S3_SECRET_KEY",
    "PYLAKE_TEST_S3_BUCKET",
)

pytestmark = pytest.mark.skipif(
    not all(os.getenv(name) for name in _REQUIRED_SETTINGS),
    reason="S3-compatible integration settings are not configured",
)


def test_minio_presigned_upload_and_object_lifecycle():
    endpoint = os.environ["PYLAKE_TEST_S3_ENDPOINT"]
    bucket = os.environ["PYLAKE_TEST_S3_BUCKET"]
    content_type = "text/csv"
    payload = b"id,value\n1,verified\n"
    key = f"integration/{uuid4()}.csv"
    storage = MinIOStorage(
        endpoint="",
        endpoint_url=endpoint,
        access_key=os.environ["PYLAKE_TEST_S3_ACCESS_KEY"],
        secret_key=os.environ["PYLAKE_TEST_S3_SECRET_KEY"],
        bucket=bucket,
        secure=endpoint.startswith("https://"),
        region="us-east-1",
    )

    assert storage.healthcheck()
    upload_url = storage.generate_presigned_put(key, content_type, expires=300)
    try:
        response = httpx.put(
            upload_url,
            content=payload,
            headers={"Content-Type": content_type},
            timeout=15,
        )
        assert response.status_code == 200, response.text
        assert storage.exists(key)
        assert storage.get_metadata(key) == {
            "size": len(payload),
            "content_type": content_type,
        }
        stream = storage.download(key)
        try:
            assert stream.read() == payload
        finally:
            stream.close()
    finally:
        storage.delete(key)

    assert not storage.exists(key)
