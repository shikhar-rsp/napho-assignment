from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import Base
from app.db.seed import seed_demo_users
from app.db.session import get_db
from app.main import app


@pytest.fixture
def client(monkeypatch, tmp_path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    database_path = tmp_path / "isolated-tests.sqlite3"
    test_engine = create_engine(
        f"sqlite:///{database_path}",
        connect_args={"check_same_thread": False, "timeout": 5},
    )

    @event.listens_for(test_engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(test_engine)
    TestingSession = sessionmaker(bind=test_engine, autoflush=False, expire_on_commit=False, class_=Session)
    with TestingSession() as db:
        seed_demo_users(db)

    def override_get_db():
        with TestingSession() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    # API startup normally seeds the configured development database. Tests
    # provide their own isolated schema and users, so prevent that side effect.
    monkeypatch.setattr("app.main.initialize_database", lambda: None)
    try:
        with TestClient(app) as test_client:
            yield test_client, TestingSession
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


def employee_headers(user_id: int = 1) -> dict[str, str]:
    return {"X-Demo-User-Id": str(user_id)}


def approver_headers() -> dict[str, str]:
    return {"X-Demo-User-Id": "3"}


def create_claim(client: TestClient, *, amount: str = "125.50") -> dict:
    response = client.post(
        "/api/v1/claims",
        headers=employee_headers(),
        json={
            "title": "Taxi to client site",
            "description": "Round trip for project meeting",
            "category": "TRAVEL",
            "merchant": "  Metro Cabs  ",
            "amount": amount,
            "expense_date": "2026-12-01",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()
