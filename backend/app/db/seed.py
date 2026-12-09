from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import UserRole
from app.models.user import User

DEMO_USERS = (
    {"name": "Shikhar", "email": "shikhar@example.com", "role": UserRole.EMPLOYEE},
    {"name": "Rahul", "email": "rahul@example.com", "role": UserRole.EMPLOYEE},
    {"name": "Admin", "email": "admin@example.com", "role": UserRole.APPROVER},
)


def seed_demo_users(db: Session) -> None:
    for values in DEMO_USERS:
        user = db.scalar(select(User).where(User.email == values["email"]))
        if user is None:
            db.add(User(**values))
    db.commit()


if __name__ == "__main__":
    from app.db.session import SessionLocal

    with SessionLocal() as session:
        seed_demo_users(session)
