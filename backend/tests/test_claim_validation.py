import pytest
from sqlalchemy import func, select

from app.models.claim_event import ClaimEvent
from tests.conftest import approver_headers, create_claim, employee_headers


@pytest.mark.parametrize("amount", ["-1.00", "0", "12.345"])
def test_create_rejects_nonpositive_or_invalid_precision_amounts(client, amount):
    http, _ = client
    response = http.post(
        "/api/v1/claims",
        headers=employee_headers(),
        json={
            "title": "Invalid amount",
            "description": "Should fail validation",
            "category": "TRAVEL",
            "amount": amount,
            "expense_date": "2026-12-01",
        },
    )
    assert response.status_code == 422


@pytest.mark.parametrize("missing_field", ["title", "description", "category", "amount", "expense_date"])
def test_create_rejects_missing_required_claim_fields(client, missing_field):
    http, _ = client
    payload = {
        "title": "Required field check",
        "description": "Every required field must be supplied",
        "category": "OTHER",
        "amount": "10.00",
        "expense_date": "2026-12-01",
    }
    del payload[missing_field]
    response = http.post("/api/v1/claims", headers=employee_headers(), json=payload)
    assert response.status_code == 422


def test_create_rejects_unsupported_category(client):
    http, _ = client
    response = http.post(
        "/api/v1/claims",
        headers=employee_headers(),
        json={
            "title": "Unsupported category",
            "description": "Category validation",
            "category": "ENTERTAINMENT",
            "amount": "10.00",
            "expense_date": "2026-12-01",
        },
    )
    assert response.status_code == 422


@pytest.mark.parametrize("approved_amount", ["0", "200.00"])
def test_rejected_approval_amounts_do_not_change_claim_or_create_event(client, approved_amount):
    http, session_factory = client
    claim = create_claim(http, amount="100.00")
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    ).json()

    response = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "approved_amount": approved_amount},
    )
    assert response.status_code == 422
    assert http.get(f"/api/v1/claims/{claim['id']}", headers=employee_headers()).json()["status"] == "SUBMITTED"
    with session_factory() as db:
        event_actions = db.scalars(
            select(ClaimEvent.action).where(ClaimEvent.claim_id == claim["id"]).order_by(ClaimEvent.id)
        ).all()
    assert event_actions == ["CLAIM_CREATED", "CLAIM_SUBMITTED"]


def test_rejection_requires_a_nonblank_comment_without_recording_failed_action(client):
    http, session_factory = client
    claim = create_claim(http)
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    ).json()

    response = http.post(
        f"/api/v1/claims/{claim['id']}/reject",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "comment": "   "},
    )
    assert response.status_code == 422
    with session_factory() as db:
        event_count = db.scalar(
            select(func.count(ClaimEvent.id)).where(ClaimEvent.claim_id == claim["id"])
        )
    assert event_count == 2
