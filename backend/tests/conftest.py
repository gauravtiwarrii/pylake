import json

import jwt
import pytest

from app.core.config import get_settings
from clerk_sessions import signing_key


@pytest.fixture(autouse=True)
def clerk_test_keys(monkeypatch):
    # All bearer requests still run through the production signature/claims verifier.
    settings = get_settings()
    monkeypatch.setattr(settings, "clerk_jwks_url", "https://clerk.invalid/.well-known/jwks.json")
    monkeypatch.setattr(settings, "clerk_issuer", "https://pylake.test")
    monkeypatch.setattr(settings, "clerk_audience", "pylake-api")
    monkeypatch.setattr(settings, "clerk_authorized_party", "https://app.pylake.test")
    monkeypatch.setattr(settings, "clerk_secret_key", "")
    key = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(signing_key().public_key()))
    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", lambda self: {"keys": [dict(key, kid="test-key")]})
