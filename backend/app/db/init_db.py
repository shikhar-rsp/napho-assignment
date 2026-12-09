from app.db.seed import seed_demo_users
from app.db.session import SessionLocal


def initialize_database() -> None:
    """Seed reference users after the Alembic schema has been applied."""
    with SessionLocal() as db:
        seed_demo_users(db)
