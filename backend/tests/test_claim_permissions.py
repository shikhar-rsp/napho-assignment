from tests.conftest import approver_headers, create_claim, employee_headers


def test_approver_cannot_create_an_employee_claim(client):
    http, _ = client
    response = http.post(
        "/api/v1/claims",
        headers=approver_headers(),
        json={
            "title": "Approver-created claim",
            "description": "Approvers cannot create employee claims",
            "category": "OTHER",
            "amount": "15.00",
            "expense_date": "2026-12-01",
        },
    )
    assert response.status_code == 403


def test_employee_cannot_edit_a_submitted_claim(client):
    http, _ = client
    claim = create_claim(http)
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    ).json()

    response = http.patch(
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={"expected_version": submitted["version"], "title": "Changed after submit"},
    )
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "invalid_transition"


def test_employee_cannot_approve_or_pay_an_approved_claim(client):
    http, _ = client
    claim = create_claim(http)
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    ).json()
    approved = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": submitted["version"]},
    ).json()

    paid = http.post(
        f"/api/v1/claims/{claim['id']}/mark-paid",
        headers=employee_headers(),
        json={"expected_version": approved["version"]},
    )
    assert paid.status_code == 403


def test_employee_cannot_delete_an_approved_claim(client):
    http, _ = client
    claim = create_claim(http)
    submitted = http.post(
        f"/api/v1/claims/{claim['id']}/submit",
        headers=employee_headers(),
        json={"expected_version": claim["version"]},
    ).json()
    approved = http.post(
        f"/api/v1/claims/{claim['id']}/approve",
        headers=approver_headers(),
        json={"expected_version": submitted["version"]},
    ).json()

    deleted = http.request(
        "DELETE",
        f"/api/v1/claims/{claim['id']}",
        headers=employee_headers(),
        json={"expected_version": approved["version"]},
    )
    assert deleted.status_code == 409
    assert http.get(f"/api/v1/claims/{claim['id']}", headers=employee_headers()).json()["status"] == "APPROVED"
