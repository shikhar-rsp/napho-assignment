from typing import Annotated
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User


def get_current_user(
    demo_user_id: Annotated[str | None, Header(alias="X-Demo-User-Id")] = None,
    db: Session = Depends(get_db),
) -> User:
    if not demo_user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="X-Demo-User-Id header is required")
    try:
        user_id = int(demo_user_id)
        if user_id <= 0:
            raise ValueError
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid demo user id") from exc
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unknown demo user")
    return user
