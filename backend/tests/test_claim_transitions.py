from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from sqlalchemy import select

from app.models.claim import Claim
from app.models.claim_event import ClaimEvent
from app.services import claims as claim_service
from tests.conftest import approver_headers, create_claim, employee_headers


def _submit(http, claim_id: int, expected_version: int):
    return http.post(
        f"/api/v1/claims/{claim_id}/submit",
        headers=employee_headers(),
        json={"expected_version": expected_version},
    )


def _submit_then_reject(http, claim: dict) -> dict:
    submitted = _submit(http, claim["id"], claim["version"]).json()
    rejected = http.post(
        f"/api/v1/claims/{claim['id']}/reject",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "comment": "Needs correction"},
    )
    assert rejected.status_code == 200, rejected.text
    return rejected.json()


def _submit_then_approve(http, claim: dict) -> dict:
    submitted = _submit(http, claim["id"], claim["version"]).json()
    approved = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": submitted["version"]},
    )
    assert approved.status_code == 200, approved.text
    return approved.json()


def test_cannot_submit_an_already_submitted_claim_twice(client):
    http, session_factory = client
    claim = create_claim(http)
    submitted = _submit(http, claim["id"], claim["version"])
    assert submitted.status_code == 200

    repeated = _submit(http, claim["id"], submitted.json()["version"])
    assert repeated.status_code == 409
    assert repeated.json()["detail"]["code"] == "invalid_transition"
    events = http.get(f"/api/v1/claims/{claim['id']}/events", headers=employee_headers()).json()
    assert [event["action"] for event in events] == ["CLAIM_CREATED", "CLAIM_SUBMITTED"]
    with session_factory() as db:
        current_claim = db.get(Claim, claim["id"])
        assert current_claim.version == submitted.json()["version"]


def test_optimistic_version_allows_only_one_concurrent_submission(client, monkeypatch):
    http, session_factory = client
    claim = create_claim(http)
    barrier = Barrier(2)
    original_check_version = claim_service._check_version

    def synchronized_version_check(current_claim, expected_version):
        original_check_version(current_claim, expected_version)
        barrier.wait(timeout=5)

    monkeypatch.setattr(claim_service, "_check_version", synchronized_version_check)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(_submit, http, claim["id"], claim["version"])
        second = pool.submit(_submit, http, claim["id"], claim["version"])
        responses = [first.result(timeout=10), second.result(timeout=10)]

    assert sorted(response.status_code for response in responses) == [200, 409]
    events = http.get(f"/api/v1/claims/{claim['id']}/events", headers=employee_headers()).json()
    assert [event["action"] for event in events] == ["CLAIM_CREATED", "CLAIM_SUBMITTED"]
    with session_factory() as db:
        actions = db.scalars(
            select(ClaimEvent.action).where(ClaimEvent.claim_id == claim["id"])
        ).all()
    assert actions.count("CLAIM_SUBMITTED") == 1


def test_stale_duplicate_approval_and_approval_of_rejected_claim_are_conflicts(client):
    http, session_factory = client
    claim = create_claim(http)
    rejected = _submit_then_reject(http, claim)
    rejected_approval = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": rejected["version"]},
    )
    assert rejected_approval.status_code == 409

    second = create_claim(http)
    approved = _submit_then_approve(http, second)
    stale_duplicate = http.post(
        f"/api/v1/claims/{second['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": approved["version"] - 1},
    )
    current_version_duplicate = http.post(
        f"/api/v1/claims/{second['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": approved["version"]},
    )
    assert stale_duplicate.status_code == 409
    assert stale_duplicate.json()["detail"]["code"] == "stale_version"
    assert current_version_duplicate.status_code == 409
    assert current_version_duplicate.json()["detail"]["code"] == "invalid_transition"
    with session_factory() as db:
        actions = db.scalars(
            select(ClaimEvent.action).where(ClaimEvent.claim_id == second["id"])
        ).all()
    assert actions.count("CLAIM_APPROVED") == 1


def test_cannot_reject_approved_or_pay_rejected_claim(client):
    http, _ = client
    approved_claim = create_claim(http)
    approved = _submit_then_approve(http, approved_claim)
    rejected_after_approval = http.post(
        f"/api/v1/claims/{approved_claim['id']}/reject",
        headers=approver_headers(),
        json={"expected_version": approved["version"], "comment": "Too late"},
    )
    assert rejected_after_approval.status_code == 409

    rejected_claim = create_claim(http)
    rejected = _submit_then_reject(http, rejected_claim)
    paid_rejected = http.post(
        f"/api/v1/claims/{rejected_claim['id']}/mark-paid",
        headers=approver_headers(),
        json={"expected_version": rejected["version"]},
    )
    assert paid_rejected.status_code == 409


def test_paid_claim_cannot_be_modified_or_processed_again(client):
    http, session_factory = client
    claim = create_claim(http)
    approved = _submit_then_approve(http, claim)
    paid = http.post(
        f"/api/v1/claims/{claim['id']}/mark-paid",
        headers=approver_headers(),
        json={"expected_version": approved["version"]},
    ).json()

    modified = http.patch(
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={"expected_version": paid["version"], "title": "Modified after payment"},
    )
    paid_again = http.post(
        f"/api/v1/claims/{claim['id']}/mark-paid",
        headers=approver_headers(),
        json={"expected_version": paid["version"]},
    )
    assert modified.status_code == 409
    assert paid_again.status_code == 409
    with session_factory() as db:
        actions = db.scalars(
            select(ClaimEvent.action).where(ClaimEvent.claim_id == claim["id"])
        ).all()
    assert actions.count("CLAIM_PAID") == 1
    assert actions.count("CLAIM_UPDATED") == 0
