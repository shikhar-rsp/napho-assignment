from tests.conftest import approver_headers, create_claim, employee_headers


def test_each_claim_action_records_actor_status_comment_and_version(client):
    http, _ = client
    claim = create_claim(http, amount="80.00")
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    ).json()
    rejected = http.post(
        f"/api/v1/claims/{claim['id']}/reject",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "comment": "Please add the business purpose"},
    ).json()
    corrected = http.patch(
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={"expected_version": rejected["version"], "description": "Business purpose: client workshop"},
    ).json()
    resubmitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": corrected["version"]},
    ).json()
    approved = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": resubmitted["version"], "comment": "Purpose verified"},
    ).json()
    paid = http.post(
        f"/api/v1/claims/{claim['id']}/mark-paid",
        headers=approver_headers(),
        json={"expected_version": approved["version"], "comment": "Paid through payroll"},
    )
    assert paid.status_code == 200, paid.text

    response = http.get(f"/api/v1/claims/{claim['id']}/events", headers=employee_headers())
    assert response.status_code == 200
    events = response.json()
    assert [event["action"] for event in events] == [
        "CLAIM_CREATED",
        "CLAIM_SUBMITTED",
        "CLAIM_REJECTED",
        "CLAIM_UPDATED",
        "CLAIM_RESUBMITTED",
        "CLAIM_APPROVED",
        "CLAIM_PAID",
    ]
    assert [(event["actor_id"], event["from_status"], event["to_status"]) for event in events] == [
        (1, None, "DRAFT"),
        (1, "DRAFT", "SUBMITTED"),
        (3, "SUBMITTED", "REJECTED"),
        (1, "REJECTED", "REJECTED"),
        (1, "REJECTED", "SUBMITTED"),
        (3, "SUBMITTED", "APPROVED"),
        (3, "APPROVED", "PAID"),
    ]
    assert [event["claim_version"] for event in events] == list(range(1, 8))
    assert events[2]["comment"] == "Please add the business purpose"
    assert events[3]["metadata"]["changed_fields"] == ["description"]
    assert events[5]["comment"] == "Purpose verified"
    assert events[5]["approved_amount_paise"] == claim["amount_paise"]
    assert events[6]["comment"] == "Paid through payroll"


def test_resubmission_keeps_rejection_comment_and_event(client):
    http, _ = client
    claim = create_claim(http)
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    ).json()
    rejected = http.post(
        f"/api/v1/claims/{claim['id']}/reject",
        headers=approver_headers(),
        json={"expected_version": submitted["version"], "comment": "Receipt is unclear"},
    ).json()
    corrected = http.patch(
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={"expected_version": rejected["version"], "description": "Receipt details clarified"},
    ).json()
    resubmitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": corrected["version"]},
    )
    assert resubmitted.status_code == 200
    assert resubmitted.json()["status"] == "SUBMITTED"
    assert resubmitted.json()["reviewed_at"] is None

    events = http.get(f"/api/v1/claims/{claim['id']}/events", headers=employee_headers()).json()
    rejection_events = [event for event in events if event["action"] == "CLAIM_REJECTED"]
    assert len(rejection_events) == 1
    assert rejection_events[0]["comment"] == "Receipt is unclear"
    assert events[-1]["action"] == "CLAIM_RESUBMITTED"
    assert len(events) == 5
