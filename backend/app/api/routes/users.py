from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.user import UserRead

router = APIRouter(tags=["users"])


@router.get("/demo-users", response_model=list[UserRead], summary="List seeded demo identities")
def list_demo_users(db: Annotated[Session, Depends(get_db)]) -> list[User]:
    return list(db.scalars(select(User).where(User.is_active.is_(True)).order_by(User.id)))


@router.get("/me", response_model=UserRead, summary="Get the selected demo user")
def read_current_user(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    return current_user
