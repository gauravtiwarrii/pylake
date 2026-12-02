import hashlib
import json
import logging
import secrets
from base64 import urlsafe_b64decode
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from app.core.config import get_settings

logger = logging.getLogger("pylake.clerk")

password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    try:
        return password_hasher.verify(hashed_password, password)
    except VerifyMismatchError:
        return False


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def create_session_token() -> str:
    return secrets.token_urlsafe(32)


def create_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def session_expiry() -> datetime:
    settings = get_settings()
    return datetime.now(timezone.utc) + timedelta(hours=settings.session_ttl_hours)


# ---------------------------------------------------------------------------
# Clerk JWT verification (Stage 1 — dual-run)
#
# Strategy: decode-and-verify the Clerk session JWT using the Clerk backend
# SDK when available, or fall back to a lightweight manual RS256 verification
# using the JWKS endpoint. If neither CLERK_SECRET_KEY nor
# CLERK_JWKS_URL is configured the function returns None immediately so the
# caller can skip to the existing cookie path.
#
# This module intentionally does NOT auto-create users (that is Stage 2).
# It only extracts the `sub` claim (Clerk user ID) from a valid token.
# ---------------------------------------------------------------------------

def _b64_decode(segment: str) -> bytes:
    """Decode a URL-safe base64 segment without padding requirement."""
    padding = 4 - len(segment) % 4
    return urlsafe_b64decode(segment + "=" * (padding % 4))


def _decode_jwt_claims_unverified(token: str) -> dict:
    """Extract claims from the JWT payload WITHOUT verifying the signature.

    Used only to read `sub`, `iss`, and `exp` before we verify the signature
    via the JWKS endpoint or the Clerk SDK. Never trust these claims without
    the subsequent signature check.
    """
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Not a JWT: expected 3 dot-separated segments")
    return json.loads(_b64_decode(parts[1]))


def verify_clerk_token(token: str) -> str | None:
    """Verify a Clerk-issued JWT and return the Clerk user ID (`sub` claim).

    Returns the ``sub`` string on success, or ``None`` if:
    - Clerk is not configured (no CLERK_SECRET_KEY / CLERK_JWKS_URL).
    - The token is structurally invalid.
    - Signature verification fails.
    - The token is expired.

    Logs a DEBUG message on expected non-errors (not configured), and a
    WARNING on unexpected failures so they surface in observability without
    leaking token details.
    """
    settings = get_settings()

    # --- Fast-path: Clerk not configured ---------------------------------
    if not settings.clerk_secret_key and not settings.clerk_jwks_url:
        logger.debug("Clerk not configured; skipping Clerk token verification")
        return None

    try:
        # Preferred path: use the official Clerk Python SDK if installed.
        # This handles JWKS caching, clock skew, and algorithm negotiation.
        try:
            from clerk_backend_api import Clerk  # type: ignore[import]
            from clerk_backend_api.jwks_helpers import (  # type: ignore[import]
                AuthenticateRequestOptions,
                VerifyTokenOptions,
            )

            clerk_client = Clerk(bearer_auth=settings.clerk_secret_key or "")
            # verify_token raises on any failure
            payload = clerk_client.jwks.verify_token(
                token,
                VerifyTokenOptions(
                    authorized_parties=list(
                        filter(None, (settings.clerk_authorized_party or "").split(","))
                    ),
                ),
            )
            sub = payload.get("sub")
            if not sub or not isinstance(sub, str):
                logger.warning("Clerk token verified but missing/invalid sub claim")
                return None
            return sub

        except ImportError:
            # SDK not installed — fall back to manual JWKS verification.
            pass

        # Fallback path: manual RS256 verification via JWKS.
        # Requires PyJWT and cryptography packages.
        try:
            import jwt as pyjwt  # type: ignore[import]
            import urllib.request

            jwks_url = settings.clerk_jwks_url
            if not jwks_url:
                # Derive from secret key prefix if URL not set explicitly.
                # Clerk JWKS URL format: https://<frontend_api>/.well-known/jwks.json
                # Without frontend_api we cannot construct this — bail out.
                logger.debug(
                    "CLERK_JWKS_URL not set and clerk_backend_api SDK not installed; "
                    "cannot verify Clerk token"
                )
                return None

            with urllib.request.urlopen(jwks_url, timeout=5) as resp:  # noqa: S310
                jwks = json.loads(resp.read())

            # Decode header to get the key ID
            header_segment = token.split(".")[0]
            header = json.loads(_b64_decode(header_segment))
            kid = header.get("kid")

            # Find the matching key
            key_data = next(
                (k for k in jwks.get("keys", []) if k.get("kid") == kid),
                None,
            )
            if key_data is None:
                logger.warning("Clerk JWKS: no key found for kid=%s", kid)
                return None

            from jwt.algorithms import RSAAlgorithm  # type: ignore[import]

            public_key = RSAAlgorithm.from_jwk(json.dumps(key_data))
            authorized_parties = list(
                filter(None, (settings.clerk_authorized_party or "").split(","))
            )
            options = {"verify_exp": True}
            payload = pyjwt.decode(
                token,
                public_key,
                algorithms=["RS256"],
                options=options,
                audience=authorized_parties or None,
            )
            sub = payload.get("sub")
            if not sub or not isinstance(sub, str):
                logger.warning("Clerk token (manual JWKS) missing/invalid sub claim")
                return None
            return sub

        except ImportError:
            logger.debug(
                "PyJWT not installed; cannot verify Clerk token via JWKS fallback"
            )
            return None

    except Exception:  # noqa: BLE001
        # Any verification failure (expired, bad sig, malformed) is expected
        # for the many requests that arrive with the old cookie — log at DEBUG
        # only. A real attacker probing bad tokens would drown out WARNING logs.
        logger.debug("Clerk token verification failed", exc_info=True)
        return None
