from urllib.parse import quote
from functools import lru_cache

import httpx
import jwt

from app.core.config import get_settings


@lru_cache(maxsize=4)
def _key_client(url: str, secret: str) -> jwt.PyJWKClient:
    headers = {"Authorization": f"Bearer {secret}"} if secret else {}
    return jwt.PyJWKClient(url, headers=headers, timeout=5)


def verify_clerk_token(token: str) -> dict | None:
    settings = get_settings()
    if settings.clerk_jwks_url:
        client = _key_client(settings.clerk_jwks_url, "")
    elif settings.clerk_secret_key:
        client = _key_client("https://api.clerk.com/v1/jwks", settings.clerk_secret_key)
    else:
        return None
    try:
        key = client.get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            key.key,
            algorithms=["RS256"],
            issuer=settings.clerk_issuer or None,
            audience=settings.clerk_audience or None,
            options={"require": ["exp", "nbf", "sub", "sid"]},
        )
    except jwt.PyJWTError:
        return None
    parties = {p.strip() for p in settings.clerk_authorized_party.split(",") if p.strip()}
    if parties and claims.get("azp") not in parties:
        return None
    if not claims["sub"] or not claims["sid"] or claims.get("sts") == "pending":
        return None
    return claims


def clerk_profile(claims: dict) -> tuple[str, str]:
    """Read trusted session claims or fetch the verified primary email on first sign-in."""
    email = claims.get("email")
    name = claims.get("name") or " ".join(filter(None, (
        claims.get("first_name"), claims.get("last_name"),
    )))
    if claims.get("email_verified") is True and isinstance(email, str) and email.strip():
        return email.strip().lower(), name or email
    secret = get_settings().clerk_secret_key
    if secret:
        response = httpx.get("https://api.clerk.com/v1/users/" + quote(claims["sub"], safe=""),
                             headers={"Authorization": f"Bearer {secret}"}, timeout=5)
        response.raise_for_status()
        profile = response.json()
        for address in profile["email_addresses"]:
            if (address["id"] == profile["primary_email_address_id"]
                    and (address.get("verification") or {}).get("status") == "verified"):
                email = address["email_address"].strip().lower()
                name = " ".join(filter(None, (profile.get("first_name"), profile.get("last_name"))))
                return email, name or email
    return "", ""
