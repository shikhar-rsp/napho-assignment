# Technical decisions

This document records the implementation choices in the current Napho assignment repository. It complements [the implementation plan](implementation-plan.md), which defines the broader workflows and contracts.

## Application structure

- The backend is divided into FastAPI route modules, Pydantic schemas, SQLAlchemy models, database/dependency setup, and claim services. Routes handle HTTP input/output; services own authorization, validation that depends on persisted state, transitions and transactions.
- The frontend separates app composition (`app/`), API contracts/client (`api/`), shared shell and controls (`components/`), and authentication, claim and dashboard flows (`features/`). Session and claim-loading effects live in feature hooks; money/date/status presentation lives in `utils/claimFormat.ts`.
- Global CSS is grouped under `frontend/src/styles/` by base rules, layout, dashboard, claims, authentication, overlays and responsive behavior. CSS breakpoints support adaptive layouts without adding a component framework.
- Vite proxies `/api` to `http://127.0.0.1:8000` during local development. The browser client uses `/api/v1` as its API base path; `VITE_API_BASE_URL` can override it.
- React Router and a global state library were not added: the assignment has a small number of role views and uses local state coordinated by the app, with data-loading concerns isolated in feature hooks.

## Persistence and relationships

- `User`, `Claim` and `ClaimEvent` use auto-incrementing integer primary keys. These IDs are database identifiers, not authentication credentials.
- A claim has one employee owner. A claim event references one retained claim and the user who acted. Foreign keys use restrictive deletion behavior; the ORM relationship does not configure delete cascade. The application exposes soft deletion for drafts only.
- The claim row stores `expense_date` as a SQL `DATE`, optional `merchant`, and nullable `deleted_at`. The API returns ISO dates and UTC timestamps.
- Claim monetary amounts use integer paise. The API boundary accepts strings such as `"125.50"`; Pydantic constrains decimal syntax and the service converts using Python `Decimal`.
- Alembic owns schema evolution. SQLite `PRAGMA foreign_keys=ON` is configured on every application and migration connection. Startup assumes migrations have already been applied and idempotently seeds demo users.
- SQLite does not retain timezone metadata in the same way as databases with native timezone-aware types. API timestamp schemas normalize stored naive SQLite values as UTC when serializing.

## Claim lifecycle, events and concurrency

- The only state transitions are DRAFT → SUBMITTED, SUBMITTED → APPROVED or REJECTED, REJECTED → SUBMITTED, and APPROVED → PAID. DRAFT edits remain DRAFT; REJECTED edits remain REJECTED. PAID and soft-deleted claims are terminal.
- Actions are recorded using `CLAIM_CREATED`, `CLAIM_UPDATED`, `CLAIM_SUBMITTED`, `CLAIM_RESUBMITTED`, `CLAIM_APPROVED`, `CLAIM_REJECTED`, `CLAIM_PAID`, and `DELETED`.
- Events capture actor, action, statuses, timestamp, claim version, comments where relevant, amount snapshots and update metadata. An update and its event are committed together. Events are append-only through application workflows; no database trigger makes them immutable against direct database edits.
- Draft deletion sets `deleted_at`, increments the version and records `DELETED`; normal list/detail/history access excludes deleted claims. The retained foreign keys and lack of physical delete routes preserve their prior events.
- Every successful mutation of an existing claim compares the expected version in the update predicate and increments the version in the same transaction. A failed compare returns HTTP 409 and does not add an event. No-op edits return the current claim without an event or version increment.
- Resubmission preserves old events, sets a new `submitted_at`, clears `reviewed_at`, changes status to SUBMITTED, increments the version and appends `CLAIM_RESUBMITTED`.
- Requested and approved amounts are stored separately. Omitting the approval amount means full approval; a provided approved amount must be greater than zero and no greater than the request. Partial approval never rewrites the requested amount.

## Authorization and demo identity

- `X-Demo-User-Id` selects an active seeded user through a FastAPI dependency. Missing, malformed or unknown identities return 401. Role checks and claim ownership checks are enforced on the backend.
- Employees can access only their own claims. An out-of-scope claim detail is reported as 404. Approvers can read the pending queue and claims they have reviewed; only approvers can review or pay.
- All approvers can view the submitted queue. Previously reviewed history is per approver, based on approval/rejection events associated with that actor.
- The selected user ID is stored in browser local storage for demo convenience. Neither this selection nor the request header is secure authentication. A production system must replace it with verified identity/session handling and retain the service-level permission checks.

## Validation and API errors

- Request schemas reject blank required text, unsupported categories, invalid amount syntax/precision, malformed dates and future expense dates. Services check role, ownership, current status, amount limits and versions.
- Rejection requires a nonblank comment. Approval comments are optional. Event comments are retained for later review.
- Domain failures use stable status/code/message responses; stale versions include the current version. Schema failures use FastAPI/Pydantic 422 responses.
- The canonical API prefix is `/api/v1`. `POST /api/v1/claims/{id}/mark-paid` is the frontend payment endpoint. `POST /api/v1/claims/{id}/pay` remains as a versioned compatibility alias implemented by the backend.

## Frontend integration

- Demo users are loaded from the backend. Claim, queue, history and detail data are fetched from the API; core claim data is not mocked in the UI.
- Every authenticated API call includes `X-Demo-User-Id`. Existing-claim mutations send the version returned by the API. Claim creation omits `expected_version`.
- A successful mutation is acknowledged only after the HTTP request succeeds, after which relevant data reloads. API/validation errors are shown; 409 responses trigger a refresh and require the user to reopen the claim before retrying.
- The development UI uses status-based action visibility, but this is only usability behavior; backend authorization is authoritative.
- There is no browser automation dependency in the repository. TypeScript and production builds are verified, but rendered UI behavior at desktop/tablet/mobile sizes needs browser/manual inspection.

## Testing and known tradeoffs

- Pytest/TestClient tests create a fresh SQLite file per test, seed deterministic users and override the DB dependency. They cover claim workflows, authorization, validation, transitions, stale/duplicate operations, and history without using the developer database.
- The current test environment emits a Starlette deprecation warning about `httpx` in `starlette.testclient` and recommending `httpx2`; this does not currently fail tests.
- SQLite is chosen for assignment setup simplicity. It has limited concurrent-write capacity and is not the recommended database for a deployed multi-user service.
- Demo access, email addresses and seeded user names are sample data. There is no manager assignment, receipt upload, notification service or real payment integration.
- The initial migration includes a guard for the earlier UUID prototype: it can preserve an empty legacy user table but refuses to discard legacy claims/events. Populated legacy data requires an explicit backup and migration process.
