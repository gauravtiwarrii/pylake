"""Auth endpoints — Stage 2 Clerk cutover.

/login, /register, /logout have been removed. Clerk owns all credential
management and session lifecycle. The only remaining endpoint is /me, which
reads the current user from the Clerk-verified JWT (via get_current_user).
"""

from fastapi import APIRouter, Depends

from app.api.dependencies import get_current_user
from app.models.entities import User
from app.schemas.auth import UserResponse

router = APIRouter(prefix="/auth", tags=["authentication"])


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> User:
    """Return the currently authenticated user's profile."""
    return user
