from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import sha256, verify_clerk_token
from app.models.entities import AuthSession, User


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """Resolve the authenticated User for the current request.

    Authentication order (dual-run Stage 1):
    1. Try the existing pylake_session cookie path. This is the primary path
       and must work exactly as before for every currently-logged-in user.
    2. If no valid pylake_session cookie exists, check for a Clerk JWT in the
       Authorization header (Bearer token). If Clerk verification succeeds,
       look up the User by clerk_user_id.

    Stage 1 constraint: if a valid Clerk JWT is presented but no local User
    record has a matching clerk_user_id yet, the request is rejected with 401.
    Auto-creation of local users from Clerk identities is deferred to Stage 2.
    """

    # ------------------------------------------------------------------
    # Path 1: existing cookie-based session (unchanged behaviour)
    # ------------------------------------------------------------------
    token = request.cookies.get("pylake_session")
    if token:
        session = db.query(AuthSession).filter(
            AuthSession.token_hash == sha256(token),
        ).first()
        if session:
            expires_at = session.expires_at
            if expires_at.tzinfo is None:
                expires_at = expires_at.replace(tzinfo=timezone.utc)
            else:
                expires_at = expires_at.astimezone(timezone.utc)
            if expires_at > datetime.now(timezone.utc):
                # Valid, non-expired session — apply CSRF check for mutations.
                if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
                    csrf_header = request.headers.get("X-CSRF-Token")
                    if not csrf_header or session.csrf_token_hash != sha256(csrf_header):
                        raise HTTPException(
                            status_code=status.HTTP_403_FORBIDDEN,
                            detail="CSRF validation failed",
                        )
                user = db.query(User).filter(
                    User.id == session.user_id, User.is_active.is_(True)
                ).first()
                if user:
                    return user

    # ------------------------------------------------------------------
    # Path 2: Clerk JWT (Bearer token in Authorization header)
    # Only reached if there is no valid pylake_session cookie.
    # ------------------------------------------------------------------
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        clerk_jwt = auth_header[len("Bearer "):]
        clerk_user_id = verify_clerk_token(clerk_jwt)
        if clerk_user_id:
            user = db.query(User).filter(
                User.clerk_user_id == clerk_user_id,
                User.is_active.is_(True),
            ).first()
            if user:
                return user
            # Valid Clerk token, but no local user linked yet — Stage 2 will
            # handle provisioning. For now, fall through to 401.

    # ------------------------------------------------------------------
    # Neither path succeeded
    # ------------------------------------------------------------------
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required",
    )
