"""Clerk-style signed session tokens for integration tests, with a local signing key."""
from functools import lru_cache
from time import time

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa


@lru_cache(maxsize=1)
def signing_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def bearer(email, name="Test User", *, subject=None):
    now = int(time())
    claims = {
        "sub": subject or "user_" + email,
        "sid": "sess_test",
        "email": email,
        "email_verified": True,
        "name": name,
        "nbf": now - 1,
        "exp": now + 3600,
    }
    token = jwt.encode(claims, signing_key(), algorithm="RS256", headers={"kid": "test-key"})
    return {"Authorization": f"Bearer {token}"}


def provision(client, email, name="Test User"):
    response = client.get("/api/v1/auth/me", headers=bearer(email, name))
    response.raise_for_status()
    return response


def sign_in(client, email):
    client.headers.update(bearer(email))
    return client.get("/api/v1/auth/me")


def current_headers(client):
    return {"Authorization": client.headers["Authorization"]}
