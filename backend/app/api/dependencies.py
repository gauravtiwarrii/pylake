"""FastAPI dependency for resolving the authenticated User via Clerk JWT.

Stage 2 cutover: cookie-based session auth has been removed. All requests
must present a valid Clerk JWT as a Bearer token in the Authorization header.

Auto-provisioning on first sign-in
-----------------------------------
When a valid Clerk JWT is presented and no local User row has a matching
clerk_user_id yet, we:
  1. Try to match an existing local User by the email in the Clerk JWT claims.
     This handles invited existing users who have set up a Clerk account —
     their Clerk identity is linked to their existing local row.
  2. If no email match exists either, create a new User row from the Clerk
     claims (new user path).

In both cases the clerk_user_id is written to the local row so subsequent
requests hit the fast O(1) index lookup instead of the email scan.
"""

import logging

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import clerk_profile, verify_clerk_token
from app.models.entities import User

logger = logging.getLogger("pylake.auth")


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """Resolve the authenticated User for the current request via Clerk JWT.

    Expects:  Authorization: Bearer <clerk-session-jwt>

    Returns the local User record, creating or linking it on first sign-in
    if necessary.  Raises HTTP 401 if the token is absent or invalid.
    """
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    clerk_jwt = auth_header[len("Bearer "):]

    claims = verify_clerk_token(clerk_jwt)
    if not claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    clerk_user_id = claims["sub"]

    # Fast path: local User already linked to this Clerk identity.
    user = db.query(User).filter(
        User.clerk_user_id == clerk_user_id,
        User.is_active.is_(True),
    ).first()
    if user:
        return user

    # Slow path: first sign-in for this Clerk identity.
    email, full_name = clerk_profile(claims)

    if not email:
        logger.warning(
            "Clerk JWT for sub=%s has no email claim; cannot provision user",
            clerk_user_id,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    # Claim an unlinked row atomically, including when two requests race.
    by_email = db.query(User).filter(User.email == email)
    linked = by_email.filter(
        User.is_active.is_(True), User.clerk_user_id.is_(None),
    ).update({User.clerk_user_id: clerk_user_id}, synchronize_session=False)
    if linked:
        db.commit()
    existing = by_email.first()
    if existing:
        if existing.is_active and existing.clerk_user_id == clerk_user_id:
            return existing
        raise HTTPException(status_code=401, detail="Authentication required")

    # Brand-new user: create a local row from Clerk claims.
    # hashed_password is set to a placeholder — password auth is disabled,
    # Clerk owns credentials entirely. The column is NOT NULL in the schema
    # so we store a sentinel that can never match any real argon2 hash.
    new_user = User(
        email=email,
        full_name=full_name or email,
        hashed_password="clerk-managed:no-local-password",
        clerk_user_id=clerk_user_id,
    )
    db.add(new_user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        # A concurrent first sign-in may already have provisioned this user.
        winner = db.query(User).filter(
            User.clerk_user_id == clerk_user_id, User.is_active.is_(True),
        ).first()
        if winner:
            return winner
        raise HTTPException(status_code=401, detail="Authentication required") from None
    db.refresh(new_user)
    logger.info(
        "Auto-provisioned new user id=%s email=%s from Clerk sub=%s",
        new_user.id, email, clerk_user_id,
    )
    return new_user
