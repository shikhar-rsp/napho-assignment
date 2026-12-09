# Napho Reimbursement Management System — implementation plan

## 1. Workspace inspection and scope

The initial workspace was empty: no source files, project configuration or existing instructions were present. This plan starts the project structure from scratch. The assignment covers employee draft management and submission, approver review (including partial approval and rejection comments), employee outcome visibility and resubmission, and marking an approved claim as paid. Login is intentionally mocked for the assignment.

## 2. Proposed project structure

```text
.
├── AGENTS.md
├── README.md
├── .gitignore
├── docs/
│   └── implementation-plan.md
├── backend/
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── alembic/
│   │   └── versions/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                 # FastAPI app construction and router registration
│   │   ├── core/
│   │   │   ├── config.py           # environment-backed settings, SQLite URL
│   │   │   └── errors.py           # domain exceptions / stable error codes
│   │   ├── db/
│   │   │   ├── base.py
│   │   │   ├── session.py          # engine, session dependency
│   │   │   └── seed.py             # deterministic demo users
│   │   ├── models/
│   │   │   ├── user.py
│   │   │   ├── claim.py
│   │   │   └── claim_event.py
│   │   ├── schemas/
│   │   │   ├── common.py
│   │   │   ├── auth.py
│   │   │   ├── claim.py
│   │   │   └── claim_event.py
│   │   ├── api/
│   │   │   ├── deps.py             # current demo user and DB dependencies
│   │   │   └── routes/
│   │   │       ├── health.py
│   │   │       ├── users.py
│   │   │       └── claims.py
│   │   └── services/
│   │       ├── claims.py           # authorization + lifecycle workflows
│   │       └── users.py
│   └── tests/
│       ├── conftest.py
│       ├── test_claim_employee.py
│       ├── test_claim_approval.py
│       ├── test_claim_permissions.py
│       └── test_claim_history.py
└── frontend/
    ├── package.json
    ├── index.html
    ├── vite.config.ts
    ├── tsconfig.json
    └── src/
        ├── main.tsx                # React entry point and global stylesheet imports
        ├── app/
        │   └── App.tsx             # app-level state coordination and page composition
        ├── api/
        │   ├── client.ts           # typed HTTP requests and error parsing
        │   └── types.ts            # API contracts shared by frontend modules
        ├── components/
        │   ├── layout/             # application shell and navigation
        │   └── ui/                 # reusable controls and status presentation
        ├── features/
        │   ├── auth/               # demo-user login and session hook
        │   ├── claims/             # claim list, editor, review, detail and history
        │   └── dashboard/          # role-aware overview and metrics
        ├── styles/                 # base, layout, feature, overlay and responsive CSS
        └── utils/                  # shared date, money and status formatting
```

Backend tests use a temporary SQLite database and FastAPI `TestClient`, with dependency overrides rather than touching a developer's local database. `backend/app/services` owns the business workflows; route modules should not implement transaction or transition logic. On the frontend, role-aware navigation is for usability only; every backend operation independently checks the current user and role.

## 3. Data model

Three primary entities are sufficient for the assignment. All three use auto-incrementing integer primary keys; IDs are not authorization tokens. Use explicit foreign keys and indexes. All timestamps are UTC.

### Users

| Column | Type | Rules / purpose |
|---|---|---|
| `id` | integer PK | Demo identity used in `X-Demo-User-Id` |
| `name` | string | Required display name |
| `email` | string | Required, unique, normalized lowercase |
| `role` | enum/string | `EMPLOYEE` or `APPROVER`; enforced in service logic |
| `is_active` | boolean | Inactive users cannot authenticate or act |
| `created_at` | UTC datetime | Audit-friendly creation time |

Relationships: one employee has many claims; one user may be the actor for many claim events. For this assignment, one approver may handle all employee claims; no manager/department assignment relationship is assumed because none was specified.

### Claims

| Column | Type | Rules / purpose |
|---|---|---|
| `id` | integer PK | Claim identifier |
| `employee_id` | FK → `users.id` | Claim owner; indexed |
| `title` | string | Required short description |
| `category` | string/enum | Required; initial categories configurable (e.g. travel, meals, supplies, other) |
| `description` | text | Required explanatory detail; length bounded at API layer |
| `expense_date` | date | Required date the expense was incurred; ISO `YYYY-MM-DD` at API boundary; not a timestamp |
| `merchant` | nullable string | Optional merchant/vendor name; trim and bound length; blank input normalizes to null |
| `amount_paise` | integer | Requested amount, positive and bounded by configured business maximum |
| `status` | enum/string | `DRAFT`, `SUBMITTED`, `APPROVED`, `REJECTED`, `PAID` |
| `approved_amount_paise` | nullable integer | Set on approval; `1..amount_paise`; equal means full approval, lower means partial |
| `currency` | fixed `INR` string | Explicit currency for display/API, since integer unit is paise |
| `submitted_at` | nullable UTC datetime | Set each successful submission/resubmission |
| `reviewed_at` | nullable UTC datetime | Set on approval/rejection |
| `paid_at` | nullable UTC datetime | Set on payment marking |
| `version` | integer | Starts at 1; incremented for each successful claim mutation |
| `deleted_at` | nullable UTC datetime | Set only when owner soft-deletes a DRAFT; deleted claims are immutable and hidden from normal reads |
| `created_at` | UTC datetime | Creation time |
| `updated_at` | UTC datetime | Last mutation time |

Relationships: `Claim.employee` references the owner; `Claim.events` is one-to-many, ordered chronologically. `ClaimEvent.claim_id` is a non-null foreign key with no delete cascade; claim/event rows are retained and no physical claim deletion is permitted. Use DB checks where supported (positive requested amount, positive approved amount, approved amount <= requested amount, nonnegative version), while retaining application validation. SQLite enum/check handling should be verified during implementation.

### ClaimEvents

| Column | Type | Rules / purpose |
|---|---|---|
| `id` | integer PK | Event identifier |
| `claim_id` | FK → `claims.id` | Required; indexed; restrictive reference to retained claim |
| `actor_id` | FK → `users.id` | Required actor |
| `action` | string/enum | `CLAIM_CREATED`, `CLAIM_UPDATED`, `CLAIM_SUBMITTED`, `CLAIM_APPROVED`, `CLAIM_REJECTED`, `CLAIM_RESUBMITTED`, `CLAIM_PAID`, `DELETED` |
| `from_status` | nullable status | Null for creation; prior state for transitions |
| `to_status` | nullable status | Resulting state for transitions; null for ordinary draft edit if represented as metadata only |
| `comment` | nullable text | Rejection reason or optional approver note; bounded length |
| `amount_paise` | nullable integer | Snapshot of requested amount for create/edit/submit events when useful |
| `approved_amount_paise` | nullable integer | Snapshot for approval events, including partial approvals |
| `metadata` | nullable JSON | Additional event context such as changed fields |
| `claim_version` | integer | Claim version produced by the transaction |
| `created_at` | UTC datetime | UTC action time |

Events are append-only through application code. Never mutate or remove historical events as part of a correction or deletion. Draft deletion sets `deleted_at`, appends `DELETED`, and retains both claim and event rows. No physical deletion or cascading event deletion is allowed. Exclude deleted claims from normal list and detail operations, and reject any further modifications to them. Do not allow deletion after submission.

### SQLAlchemy relationships and SQLite integrity

Configure `Claim.events` without ORM delete cascade (no `delete` or `delete-orphan` cascade); use a passive relationship configuration as appropriate, and do not expose a physical claim-delete operation. Claim events remain associated with their retained claim. Configure the SQLAlchemy engine's connection hook to execute `PRAGMA foreign_keys=ON` for every SQLite DBAPI connection, including test connections. Mutations that update a claim and insert an event run in one transaction; failures roll back both.

## 4. API architecture

Canonical and only API base path: `/api/v1`. JSON request and response schemas are explicit. Every request except health and the local demo-user selector requires `X-Demo-User-Id`; the value selects a seeded active user. Missing/invalid identity returns `401`; inactive identity returns `401`. Role mismatch returns `403`. A user attempting to access a claim outside their authorization scope receives `404` to avoid disclosing another employee's claim existence.

All mutations of an existing claim require an `expected_version` in the JSON body. Claim creation does not require one and starts at version 1. A version mismatch returns `409 Conflict` with code `stale_version`, current version and message. Domain/state conflicts also return `409`; validation errors return `422` with field details. Responses include the current claim `version` so the UI can submit the next expected version.

### Identity and reference data

| Method/path | Access | Purpose |
|---|---|---|
| `GET /api/v1/health` | Public | Liveness check |
| `GET /api/v1/me` | Any demo user | Current selected user's integer id, name and role; frontend role context; requires `X-Demo-User-Id` |
| `GET /api/v1/demo-users` | Local/demo only | List selectable seeded users (never use in production deployment) |

### Employee claims

| Method/path | Access | Purpose / key request fields |
|---|---|---|
| `GET /api/v1/claims/mine?status=&limit=&cursor=` | Employee | Own active claims; optional status filter, stable pagination |
| `GET /api/v1/claims?status=&limit=&cursor=` | Employee or approver | Employees receive their own claims; approvers receive submitted claims by default |
| `POST /api/v1/claims` | Employee | Create draft; `title`, `category`, `description`, `expense_date` (`YYYY-MM-DD`), optional `merchant`, `amount` (decimal rupees string); initial `expected_version` omitted because new version is 1 |
| `GET /api/v1/claims/{claim_id}` | Owner; approver if submitted or previously reviewed | Active claim details plus permitted event history; deleted claims are excluded and return 404 |
| `GET /api/v1/claims/{claim_id}/events` | Owner; approver if submitted or previously reviewed | Permitted append-only event history |
| `PATCH /api/v1/claims/{claim_id}` | Owner, DRAFT or REJECTED | Edit `title`, `category`, `description`, `expense_date`, `merchant`, and/or `amount`; include `expected_version`; rejected edit keeps status REJECTED until explicit resubmission |
| `DELETE /api/v1/claims/{claim_id}` | Owner, DRAFT only | Body contains `expected_version`; soft-delete draft, set `deleted_at`, increment version, record `DELETED`; retain claim and all events |
| `POST /api/v1/claims/{claim_id}/submit` | Owner, DRAFT or REJECTED | Explicit submit/resubmit; include `expected_version`; event is `CLAIM_SUBMITTED` or `CLAIM_RESUBMITTED` |

### Approver workflow

| Method/path | Access | Purpose / key request fields |
|---|---|---|
| `GET /api/v1/approvals?status=SUBMITTED&limit=&cursor=` | Approver | Submitted inbox by default; status filters other than SUBMITTED are limited to claims this approver reviewed |
| `POST /api/v1/claims/{claim_id}/approve` | Approver, SUBMITTED | `expected_version`, optional `approved_amount` rupee decimal string, optional comment; omitted amount approves full requested amount; provided amount must be >0 and <= request |
| `POST /api/v1/claims/{claim_id}/reject` | Approver, SUBMITTED | `expected_version`, required nonblank `comment` with max length |
| `POST /api/v1/claims/{claim_id}/mark-paid` | Approver, APPROVED | `expected_version`, optional comment; record `CLAIM_PAID` event |
| `POST /api/v1/claims/{claim_id}/pay` | Approver, APPROVED | Mark paid; requires `expected_version` |
| `GET /api/v1/approvals/history?limit=&cursor=` | Approver | Claims previously reviewed by this approver, with status and outcome; permitted event history is available from the claim detail endpoint |

Approver detail/history access is limited to claims the approver previously reviewed or currently submitted for review. Review association is determined from `ClaimEvents.actor_id` on `CLAIM_APPROVED`/`CLAIM_REJECTED` events. All approvers can see the submitted inbox; after a review, the acting approver can see that claim in their history. History is per-approver, with events visible in claim details to the owner and authorized approvers.

### Response shape

Create/update request schemas accept the required `expense_date` and optional `merchant` (create requires expense_date; update may omit unchanged fields, and merchant may be explicitly cleared with null). Claim responses include `id`, `employee_id`, `employee_name`, `title`, `category`, `description`, `expense_date`, `merchant`, `amount_paise`, formatted `amount_rupees`, `currency` (`INR`), `status`, optional `approved_amount_paise` and formatted approved amount, `submitted_at`, `reviewed_at`, `paid_at`, `created_at`, `updated_at`, `version`, and `deleted_at` (null while active). DELETE returns the claim ID, status, populated `deleted_at`, and incremented version. Detail responses include permitted event history; list responses omit events. Event responses include event/claim/actor IDs, `action`, previous/new statuses, comment, requested and approved amount snapshots, `metadata`, `claim_version`, and timestamp. Errors should have a stable shape such as `{ "detail": { "code": "stale_version", "message": "...", "current_version": 3 } }`.

## 5. Claim lifecycle and transitions

| Current state | Action | Next state | Actor | Conditions and event |
|---|---|---|---|---|
| — | Create | DRAFT | Owner employee | Valid claim data; `CLAIM_CREATED` event; version 1 |
| DRAFT | Edit | DRAFT | Owner employee | Version matches; editable fields valid; `CLAIM_UPDATED` event; version +1 |
| DRAFT | Submit | SUBMITTED | Owner employee | Required fields complete; `CLAIM_SUBMITTED` event; set submitted timestamp; version +1 |
| DRAFT | Delete | Soft-deleted | Owner employee | Version matches; `DELETED` event; never hard-delete historical event data |
| SUBMITTED | Approve | APPROVED | Approver | Version matches; amount defaults to requested or is in `(0, requested]`; optional comment; set reviewed time; `CLAIM_APPROVED` event; version +1 |
| SUBMITTED | Reject | REJECTED | Approver | Version matches; nonblank explanation required; set reviewed time; `CLAIM_REJECTED` event; version +1 |
| REJECTED | Edit | REJECTED | Owner employee | Version matches; edit claim fields; preserve prior rejection event/comment; `CLAIM_UPDATED` event; version +1 |
| REJECTED | Resubmit | SUBMITTED | Owner employee | Version matches; valid corrected claim; preserve all earlier events/comments; set new `submitted_at`, clear `reviewed_at`; `CLAIM_RESUBMITTED` event; version +1 |
| APPROVED | Mark paid | PAID | Approver | Version matches; set paid time; `CLAIM_PAID` event; version +1 |

Every other state/action pair is rejected with `409 invalid_transition`. `PAID` and soft-deleted claims are terminal. Approval amount is immutable after approval; payment marking does not change it. Editing a REJECTED claim records `CLAIM_UPDATED`, increments version, and leaves status REJECTED; only the explicit submit endpoint resubmits. Resubmission preserves earlier rejection and review events/comments. Do not add direct APPROVED → REJECTED or REJECTED → APPROVED shortcuts.

## 6. Business validation and edge cases

### Authorization and identity

- Employee list, detail, update, delete, submit and history are always scoped to the authenticated employee's `employee_id`. Deleted claims are excluded from normal list/detail/history operations; the delete action itself responds with a deletion result rather than a normal claim detail.
- Approver-only inbox/review/payment routes reject employees even if they call the endpoints directly.
- Approvers cannot change employee claim fields, and employees cannot approve, reject or mark paid.
- Approver access to a detail is allowed while submitted or after that approver has reviewed it (clarify global vs per-user history in implementation; recommended per-user).
- Unknown IDs should not reveal cross-user claims; return 404 for inaccessible claim IDs.
- Never infer the actor from a payload or trust a role sent by the client.

### Claim data and money

- Trim text; reject blank title/category/description and enforce maximum lengths to avoid unusable records and oversized payloads.
- Use the fixed supported categories `TRAVEL`, `MEALS`, `SUPPLIES`, and `OTHER` for validation consistency.
- Accept amount as a decimal rupee string with at most two fractional digits. Reject negative, zero, NaN, infinity, excess precision and values beyond the configurable maximum `MAX_CLAIM_AMOUNT_PAISE` (default ₹1,000,000). Convert with `Decimal` to exact integer paise.
- Reject an `expense_date` later than the current UTC date at create/update validation and again before submission.
- Ensure approval amount is positive, has at most two decimal places and does not exceed requested amount. Partial approvals must store both requested and approved values; never overwrite the requested amount.
- Reject empty/whitespace-only rejection reason. Define a reasonable maximum length and return it to employee in claim detail.
- Avoid accepting binary float JSON numbers for money if the API can use a rupee string; if numeric input is chosen, parse its JSON representation safely into `Decimal` and test precision boundaries.

### Lifecycle, concurrency and audit

- Only DRAFT/REJECTED active claims can be edited, only active DRAFT claims can be soft-deleted, and only the listed transitions are legal. Deleted claims cannot be modified, submitted, reviewed, paid, or restored through this API.
- Every mutating operation uses a version compare-and-swap (`WHERE id = ? AND version = expected`) and increments version atomically. In SQLite, use a transaction and check affected rows; handle SQLite's write locking with a clear conflict response where appropriate.
- An approval/rejection race or duplicate submission with an old version must have at most one winner; the loser gets `409` and no event.
- Claim row update and event insertion commit or roll back as one transaction. An event must never claim an action that the row mutation failed to apply. SQLite foreign-key enforcement is enabled on every connection via `PRAGMA foreign_keys=ON`.
- Event log is append-only. Event payload snapshots needed to explain the outcome (especially partial approval and rejection comment) are captured at action time.
- Rejected claims may be edited and must be explicitly resubmitted; editing alone does not send them to the approver.
- Decide whether same-value draft edits produce an event/version increment. Recommendation: avoid noisy writes by return unchanged claim without event/version bump when normalized fields do not change.
- Timestamps must be generated server-side in UTC, not trusted from clients.

### API/UI behavior

- Paginate lists and use stable ordering (e.g. created time descending, then ID descending); prevent unbounded history responses.
- Validate query status filters against the state enum and role context.
- Frontend create/edit forms collect `expense_date` as a date and optional `merchant`; claim detail and approver review show both consistently. The frontend must show rejection comments and requested vs approved amounts clearly, label partial approval, and confirm payment marking. Deleted drafts disappear from normal views after successful deletion. Backend validation remains authoritative.
- Demo identity switching is not real authentication. Clearly label it as a local assignment demo and seed only non-sensitive sample data.

## 7. Technical decisions and risks

1. **Mock auth is deliberately non-production.** The header makes role demos easy but is forgeable; never deploy this as real authentication. A future production version should replace the dependency with a verified session/token and retain service-level authorization.
2. **SQLite concurrency is limited.** Optimistic version checking protects logical stale writes, but SQLite serializes writers and can emit `database is locked`; use short transactions, a busy timeout, and map only genuine version conflicts to stale-version errors. Keep the database layer portable enough to move to PostgreSQL later.
3. **Approval history ownership is underspecified.** The three-entity design has no assignment table. This plan uses event actor IDs for per-approver history and exposes the common pending queue to all approvers. Confirm whether review history should be global to all approvers; either policy can be implemented without another primary entity.
4. **Claim deletion and audit retention.** Draft deletion is definitively soft deletion: set `deleted_at`, append `DELETED`, and retain claim/event rows. No physical delete or cascade is supported.
5. **Amount limits/categories.** The maximum amount is configurable through `MAX_CLAIM_AMOUNT_PAISE` (default ₹1,000,000); accepted categories are `TRAVEL`, `MEALS`, `SUPPLIES`, and `OTHER`. No receipt requirements or category-specific spending caps are added.
6. **Resubmission semantics.** Use the existing REJECTED claim, preserving all event history, and require an explicit resubmit action. On resubmission, set `submitted_at`, clear `reviewed_at`, increment version, and append `RESUBMITTED`; rejected edits alone remain REJECTED.
7. **Migration and seed behavior.** Alembic should create/update schema; local setup should have a documented migration and seed command. Tests must create an isolated schema and deterministic users.

## 8. Implementation sequence

1. Create backend package, configuration, SQLAlchemy base/session, three models, first Alembic migration, and deterministic demo seed data.
2. Define Pydantic schemas, error codes, identity/database dependencies, and health/`me` endpoints.
3. Implement claim service workflows with role/ownership checks, decimal-to-paise conversion, transitions, version compare-and-swap, and atomic event writes.
4. Add thin claim and approval routes with pagination and documented response/error shapes.
5. Cover permission matrix, all allowed/disallowed transitions, partial approval boundaries, rejection/resubmission, stale versions, event atomicity, and money precision using Pytest/TestClient.
6. Build the Vite/React/TypeScript shell, demo-user selector, typed API client, and role-specific employee/approver screens.
7. Connect forms and lists to the API; surface loading/empty/error states, concurrency conflicts, rejection comments, partial amounts and paid status.
8. Write README setup/demo instructions; run backend tests and frontend type/build checks; review API docs and end-to-end flow.

## 9. Implementation milestones

The project foundation includes these three SQLAlchemy entities with auto-incrementing integer primary keys, Alembic migrations, per-connection SQLite foreign-key enforcement, idempotent demo-user seeding, a health endpoint, and basic demo-user endpoints (`GET /api/v1/demo-users` and `GET /api/v1/me`).

The backend workflow milestone adds the documented employee and approver endpoints, request/response schemas, service-layer validation and authorization, version checks, and append-only transactional event history. Claim creation starts at version 1 without an `expected_version`; every mutation of an existing claim requires it. Claim workflows carry `expense_date`, optional `merchant`, and `deleted_at` through schemas and response contracts. The frontend remains a scaffold; dashboard implementation is a later phase. Apply schema changes with `alembic upgrade head`; do not call `Base.metadata.create_all()` in application startup.
