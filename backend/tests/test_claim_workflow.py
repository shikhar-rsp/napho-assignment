from sqlalchemy import select
import pytest

from app.core.enums import UserRole
from app.core.enums import ClaimAction
from app.models.user import User
from app.schemas.claim import ClaimCreate, ClaimUpdate
from app.services import claims as claim_service
from app.models.claim import Claim
from app.models.claim_event import ClaimEvent
from tests.conftest import approver_headers, create_claim, employee_headers


def test_create_detail_and_required_fields(client):
    http, _ = client
    claim = create_claim(http, amount="125.50")
    assert claim["amount_paise"] == 12550
    assert claim["amount_rupees"] == "125.50"
    assert claim["expense_date"] == "2026-12-01"
    assert claim["merchant"] == "Metro Cabs"
    assert claim["status"] == "DRAFT"
    assert claim["version"] == 1
    assert claim["created_at"].endswith(("Z", "+00:00"))

    detail = http.get(f"/api/v1/claims/{claim['id']}", headers=employee_headers())
    assert detail.status_code == 200
    assert [event["action"] for event in detail.json()["events"]] == [ClaimAction.CREATED.value]
    assert detail.json()["events"][0]["claim_version"] == 1
    assert detail.json()["events"][0]["created_at"].endswith(("Z", "+00:00"))
    assert detail.json()["events"][0]["amount_paise"] == 12550
    assert "metadata" in detail.json()["events"][0]


def test_draft_can_be_edited_without_changing_its_status(client):
    http, _ = client
    claim = create_claim(http)
    updated = http.patch(
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={
            "expected_version": claim["version"],
            "title": "Updated taxi claim",
            "merchant": "City Cabs",
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["title"] == "Updated taxi claim"
    assert updated.json()["merchant"] == "City Cabs"
    assert updated.json()["status"] == "DRAFT"
    assert updated.json()["version"] == claim["version"] + 1
    events = http.get(f"/api/v1/claims/{claim['id']}/events", headers=employee_headers()).json()
    assert [event["action"] for event in events] == ["CLAIM_CREATED", "CLAIM_UPDATED"]


def test_rejection_edit_and_resubmit_preserve_history(client):
    http, _ = client
    claim = create_claim(http)
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit", headers=employee_headers(), json={"expected_version": 1}
    ).json()
    rejected_response = http.post(
        f"/api/v1/claims/{claim['id']}/reject",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "comment": "Please add the project code"},
    )
    assert rejected_response.status_code == 200, rejected_response.text
    rejected = rejected_response.json()
    assert rejected["status"] == "REJECTED"
    assert rejected["reviewed_at"] is not None

    corrected = http.patch(
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={
            "expected_version": rejected["version"],
            "description": "Project code: NP-27",
            "expense_date": "2026-12-02",
            "merchant": None,
            "amount": "100.00",
        },
    )
    assert corrected.status_code == 200, corrected.text
    assert corrected.json()["status"] == "REJECTED"
    assert corrected.json()["expense_date"] == "2026-12-02"
    assert corrected.json()["merchant"] is None
    assert corrected.json()["amount_paise"] == 10000

    resubmitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": corrected.json()["version"]},
    )
    assert resubmitted.status_code == 200, resubmitted.text
    assert resubmitted.json()["status"] == "SUBMITTED"
    assert resubmitted.json()["reviewed_at"] is None
    events = http.get(f"/api/v1/claims/{claim['id']}", headers=employee_headers()).json()["events"]
    assert [event["action"] for event in events] == [
        "CLAIM_CREATED", "CLAIM_SUBMITTED", "CLAIM_REJECTED", "CLAIM_UPDATED", "CLAIM_RESUBMITTED"
    ]
    assert events[2]["comment"] == "Please add the project code"
    assert resubmitted.json()["version"] == corrected.json()["version"] + 1


def test_partial_approval_and_mark_paid(client):
    http, _ = client
    claim = create_claim(http, amount="100.00")
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit", headers=employee_headers(), json={"expected_version": 1}
    ).json()
    approval = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "approved_amount": "75.25", "comment": "Taxi limit applied"},
    )
    assert approval.status_code == 200, approval.text
    assert approval.json()["amount_paise"] == 10000
    assert approval.json()["approved_amount_paise"] == 7525
    assert approval.json()["approved_amount_rupees"] == "75.25"

    paid = http.post(
        f"/api/v1/claims/{claim['id']}/mark-paid",
        headers=approver_headers(),
        json={"expected_version": approval.json()["version"]},
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["status"] == "PAID"
    assert paid.json()["paid_at"] is not None
    final_detail = http.get(f"/api/v1/claims/{claim['id']}", headers=employee_headers()).json()
    approval_event = next(event for event in final_detail["events"] if event["action"] == "CLAIM_APPROVED")
    assert approval_event["amount_paise"] == 10000
    assert approval_event["approved_amount_paise"] == 7525
    assert http.post(
        f"/api/v1/claims/{claim['id']}/mark-paid",
        headers=approver_headers(),
        json={"expected_version": paid.json()["version"]},
    ).status_code == 409


def test_soft_delete_is_hidden_and_retains_event_history(client):
    http, session_factory = client
    claim = create_claim(http)
    deleted = http.request(
        "DELETE",
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={"expected_version": 1},
    )
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["deleted_at"] is not None
    assert deleted.json()["version"] == 2
    assert http.get("/api/v1/claims/mine", headers=employee_headers()).json()["items"] == []
    assert http.get(f"/api/v1/claims/{claim['id']}", headers=employee_headers()).status_code == 404

    with session_factory() as db:
        stored_claim = db.get(Claim, claim["id"])
        events = db.scalars(select(ClaimEvent).where(ClaimEvent.claim_id == claim["id"]).order_by(ClaimEvent.id)).all()
        assert stored_claim is not None and stored_claim.deleted_at is not None
        assert [event.action for event in events] == ["CLAIM_CREATED", "DELETED"]


def test_permissions_stale_versions_and_approval_queue(client):
    http, _ = client
    claim = create_claim(http)
    assert http.get("/api/v1/claims/mine", headers=approver_headers()).status_code == 403
    assert http.get("/api/v1/approvals").status_code == 401
    assert http.get(f"/api/v1/claims/{claim['id']}", headers=employee_headers(2)).status_code == 404

    stale = http.patch(
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={"expected_version": 5, "title": "stale"},
    )
    assert stale.status_code == 409
    assert stale.json()["detail"]["code"] == "stale_version"
    assert stale.json()["detail"]["current_version"] == 1

    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit", headers=employee_headers(), json={"expected_version": 1}
    ).json()
    queue = http.get("/api/v1/approvals", headers=approver_headers())
    assert queue.status_code == 200
    assert [item["id"] for item in queue.json()["items"]] == [claim["id"]]
    assert http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=employee_headers(),
        json={"expected_version": submitted["version"], "approved_amount": "1.00"},
    ).status_code == 403
    assert http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "approved_amount": "999.00"},
    ).status_code == 422


def test_list_pagination_and_amount_validation(client):
    http, _ = client
    for amount in ("10.00", "20.00", "30.00"):
        create_claim(http, amount=amount)
    first_page = http.get("/api/v1/claims/mine?limit=2", headers=employee_headers())
    assert first_page.status_code == 200
    assert len(first_page.json()["items"]) == 2
    assert first_page.json()["next_cursor"] is not None
    second_page = http.get(
        f"/api/v1/claims/mine?limit=2&cursor={first_page.json()['next_cursor']}",
        headers=employee_headers(),
    )
    assert second_page.status_code == 200
    assert len(second_page.json()["items"]) == 1
    assert set(item["id"] for item in first_page.json()["items"]).isdisjoint(
        item["id"] for item in second_page.json()["items"]
    )

    invalid = http.post(
        "/api/v1/claims",
        headers=employee_headers(),
        json={
            "title": "Invalid money",
            "description": "Testing precision",
            "category": "TRAVEL",
            "amount": "1.001",
            "expense_date": "2026-12-01",
        },
    )
    assert invalid.status_code == 422

    future = http.post(
        "/api/v1/claims",
        headers=employee_headers(),
        json={
            "title": "Future expense",
            "description": "Date should be rejected",
            "category": "OTHER",
            "amount": "1.00",
            "expense_date": "2999-01-01",
        },
    )
    assert future.status_code == 422


def test_versioned_api_full_approval_and_pay(client):
    http, _ = client
    assert [user["id"] for user in http.get("/api/v1/demo-users").json()] == [1, 2, 3]
    assert http.get("/api/v1/me", headers=employee_headers()).json()["name"] == "Shikhar"
    claim_response = http.post(
        "/api/v1/claims",
        headers=employee_headers(),
        json={
            "title": "Client lunch",
            "description": "Lunch during client meeting",
            "category": "MEALS",
            "amount": "450.00",
            "expense_date": "2026-12-01",
        },
    )
    assert claim_response.status_code == 201, claim_response.text
    claim = claim_response.json()
    assert [item["id"] for item in http.get("/api/v1/claims", headers=employee_headers()).json()["items"]] == [claim["id"]]
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    )
    assert submitted.status_code == 200, submitted.text
    approved = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": submitted.json()["version"], "comment": "Fully approved"},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["approved_amount_paise"] == claim["amount_paise"]
    paid = http.post(
        f"/api/v1/claims/{claim['id']}/pay",
        headers=approver_headers(),
        json={"expected_version": approved.json()["version"]},
    )
    assert paid.status_code == 200 and paid.json()["status"] == "PAID"
    event_response = http.get(f"/api/v1/claims/{claim['id']}/events", headers=employee_headers())
    assert [event["action"] for event in event_response.json()] == [
        "CLAIM_CREATED", "CLAIM_SUBMITTED", "CLAIM_APPROVED", "CLAIM_PAID"
    ]


def test_api_routes_use_only_the_versioned_prefix():
    from app.main import app

    paths = set(app.openapi()["paths"])
    expected_paths = {
        "/api/v1/health",
        "/api/v1/demo-users",
        "/api/v1/me",
        "/api/v1/claims",
        "/api/v1/claims/mine",
        "/api/v1/claims/{claim_id}",
        "/api/v1/claims/{claim_id}/events",
        "/api/v1/claims/{claim_id}/submit",
        "/api/v1/claims/{claim_id}/approve",
        "/api/v1/claims/{claim_id}/reject",
        "/api/v1/claims/{claim_id}/pay",
        "/api/v1/claims/{claim_id}/mark-paid",
        "/api/v1/approvals",
        "/api/v1/approvals/history",
    }
    assert expected_paths <= paths
    assert not {path for path in paths if path.startswith("/api/") and not path.startswith("/api/v1/")}


def test_claim_creation_and_event_are_atomic(client, monkeypatch):
    _, session_factory = client
    with session_factory() as db:
        employee = db.scalar(select(User).where(User.role == UserRole.EMPLOYEE))
        payload = ClaimCreate(
            title="Atomic write",
            description="The event insert will fail",
            category="OTHER",
            amount="25.00",
            expense_date="2026-12-01",
        )

        def fail_event_insert(**_kwargs):
            raise RuntimeError("simulated event persistence failure")

        monkeypatch.setattr(claim_service, "_event", fail_event_insert)
        with pytest.raises(RuntimeError, match="simulated event persistence failure"):
            claim_service.create_claim(db, employee, payload)
        assert db.scalar(select(Claim.id).limit(1)) is None
        assert db.scalar(select(ClaimEvent.id).limit(1)) is None


def test_claim_update_rolls_back_when_event_cannot_be_recorded(client, monkeypatch):
    http, session_factory = client
    claim_json = create_claim(http)
    with session_factory() as db:
        employee = db.get(User, 1)
        payload = ClaimUpdate(expected_version=1, description="This update must roll back")

        def fail_event_insert(**_kwargs):
            raise RuntimeError("simulated event persistence failure")

        monkeypatch.setattr(claim_service, "_event", fail_event_insert)
        with pytest.raises(RuntimeError, match="simulated event persistence failure"):
            claim_service.update_claim(db, employee, claim_json["id"], payload)
        db.expire_all()
        stored_claim = db.get(Claim, claim_json["id"])
        assert stored_claim.description == "Round trip for project meeting"
        assert stored_claim.version == 1
        assert db.scalar(select(ClaimEvent.id).where(ClaimEvent.claim_id == claim_json["id"]).order_by(ClaimEvent.id.desc())) == 1
