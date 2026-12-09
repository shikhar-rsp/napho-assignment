# Napho Reimbursement Management System

Napho is an employee reimbursement assignment with employee and approver roles. Employees create, edit, submit and track claims. Approvers review submissions, approve all or part of the requested amount, reject with a comment, and mark approved claims paid. Claim actions are retained in an audit history.

This is an interview/demo application. It is **not production-ready**: login is mocked, the database is SQLite, and the application has no receipt uploads, notifications or real payment integration.

## Technology stack

- **Frontend:** React, Vite, TypeScript, CSS and Lucide icons
- **Backend:** Python, FastAPI, SQLAlchemy and Pydantic
- **Database and migrations:** SQLite and Alembic
- **Backend tests:** Pytest and FastAPI TestClient

## Project structure

```text
backend/app/
  api/routes/       FastAPI route handlers
  core/             settings, domain enums and errors
  db/               SQLAlchemy setup and demo-user seeding
  models/           SQLAlchemy entities and relationships
  schemas/          Pydantic request and response contracts
  services/         claim authorization, validation and lifecycle transactions
backend/alembic/    versioned SQLite schema migrations
backend/tests/      isolated API and business-rule tests
frontend/src/
  app/              application composition and orchestration
  api/              typed API client and response/request types
  components/       shared layout and UI components
  features/         auth, claims and dashboard modules
  styles/           grouped global, feature and responsive styles
  utils/            money, date and status formatting
docs/               implementation plan and technical decisions
```

The frontend keeps application coordination in `app/`, reusable presentation in `components/`, and role/domain workflows in `features/`. Session and claim-loading effects live in feature hooks. The API client and display formatting are kept outside view components. The backend uses the same separation between HTTP routing, schemas, persistence models and service workflows.

## Prerequisites

- Python 3.11 or newer
- Node.js 20 or newer and npm
- Git

## Local setup

Run these commands from the repository root. Keep the backend and frontend in separate terminals.

### 1. Configure the backend

```bash
cp .env.example .env
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
```

The default `DATABASE_URL` is `sqlite:///./napho.db`. Because the backend commands below run from `backend/`, the local database file is `backend/napho.db`. `.env.example` documents the configurable API prefix, database URL, frontend CORS origin and maximum claim amount. The root `.env` is for local configuration and is ignored by Git.

### 2. Initialize the database and demo accounts

Apply the schema using Alembic:

```bash
alembic upgrade head
```

The API startup seeds the demo users idempotently. To seed them explicitly instead, run:

```bash
python -m app.db.seed
```

Start FastAPI from the same activated environment and `backend/` directory:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Check `http://127.0.0.1:8000/api/v1/health`. The OpenAPI UI is at `http://127.0.0.1:8000/docs`; its JSON document is at `http://127.0.0.1:8000/openapi.json`.

### 3. Start the frontend

In another terminal, from the repository root:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. The Vite development proxy forwards `/api` requests to `http://127.0.0.1:8000`, so start FastAPI before using the app. If the browser reports `ECONNREFUSED 127.0.0.1:8000`, the backend is not listening at the proxy target.

## Demo accounts and mocked login

Choose an account on the login screen or use the account menu to switch during a demonstration.

| Name | Role | Demo ID |
|---|---|---:|
| Shikhar | Employee | 1 |
| Rahul | Employee | 2 |
| Admin | Approver | 3 |

These IDs are seeded integer database IDs. The frontend sends the selected ID in `X-Demo-User-Id` on authenticated API calls. This is **not authentication**: any caller can choose or forge the header. Do not use real employee data, expose the demo server publicly, or rely on this mechanism for production security.

## Database schema

Alembic creates the three primary entities, plus its own migration-version table:

- **Users:** integer ID, name, unique email, role, active flag and creation timestamp.
- **Claims:** integer ID, employee foreign key, title, description, category, optional merchant, expense date, requested and approved amounts in paise, INR currency, status, created/updated/submitted/reviewed/paid timestamps, optimistic `version`, and nullable `deleted_at`.
- **ClaimEvents:** integer ID, claim and actor foreign keys, action, previous/new status, comment, amount snapshots, metadata, claim version and timestamp.

Claims belong to an employee and have many events. Foreign keys use restrictive deletion behavior, and SQLite foreign-key enforcement is enabled on each application connection. Draft deletion is a soft delete: the row remains with `deleted_at` set and a `DELETED` event; normal claim reads hide it. No claim or event hard-delete operation is provided.

## Claim lifecycle and business rules

```text
DRAFT → SUBMITTED → APPROVED → PAID
                   ↘ REJECTED → SUBMITTED
```

- Only an employee can create claims; employees can access only their own active claims.
- Employees can edit DRAFT and REJECTED claims. Editing a rejected claim leaves it REJECTED; explicit resubmission starts the next review cycle and retains all earlier history.
- Only DRAFT claims can be deleted, and deletion is soft.
- Only approvers can review SUBMITTED claims or mark APPROVED claims paid. Approvers can see the submitted queue; each approver’s reviewed history is scoped to claims that approver acted on.
- Rejection requires a nonblank comment. Approval comments are optional.
- Approval must be positive and no greater than the requested amount. Partial approval preserves and displays both amounts.
- Claim amounts are accepted as decimal rupee strings and stored as integer paise. Supported categories are `TRAVEL`, `MEALS`, `SUPPLIES` and `OTHER`. Amounts must be positive, have no more than two decimal places, and not exceed the configured limit (default ₹1,000,000). Expense dates cannot be in the future.
- Mutations of existing claims include `expected_version`. A stale version or invalid transition returns HTTP 409. Claim updates and corresponding events commit in the same transaction.
- The frontend presents role-specific actions, but the backend remains authoritative for authorization, validation and state transitions.

## API overview

The canonical API prefix is `/api/v1`.

- `GET /api/v1/demo-users`, `GET /api/v1/me`
- `GET /api/v1/claims`, `GET /api/v1/claims/mine`, `POST /api/v1/claims`
- `GET`, `PATCH`, and soft-delete `DELETE /api/v1/claims/{id}`
- `POST /api/v1/claims/{id}/submit`, `/approve`, `/reject`, and `/mark-paid`
- `GET /api/v1/claims/{id}/events`
- `GET /api/v1/approvals`, `GET /api/v1/approvals/history`

The backend also retains `POST /api/v1/claims/{id}/pay` as an alias for marking a claim paid. The frontend uses `/mark-paid`. Full request and response schemas are available in the OpenAPI documentation at `/docs`.

## Tests and checks

Run the backend tests from `backend/` with the virtual environment active:

```bash
pytest -q
```

The tests use isolated temporary SQLite databases and seeded test users; they do not rely on the local development database.

Run the frontend TypeScript check and production build from `frontend/`:

```bash
npm run build
```

The build script runs `tsc -b` followed by Vite. No ESLint script is configured in this project.

## Architecture and assumptions

- API routes are thin; claim permissions, state changes and transaction logic live in backend services.
- Pydantic schemas define API input/output. SQLAlchemy models are not serialized directly.
- Alembic manages database schema changes. Application startup seeds demo users but does not create/upgrade the schema; run migrations first.
- Event records are append-only through the application workflows. SQLite does not prevent a database administrator from changing rows directly.
- One common submitted queue is available to all approvers. There is no manager assignment or approval-routing model.
- The configured maximum claim amount and the four supported categories are assignment assumptions. Receipt requirements, category-specific limits and reimbursement policy rules were not specified and are not implemented.
- The initial migration can preserve an empty legacy demo-user database, but refuses a legacy UUID database containing claims or events. Such data needs an explicit backup and migration plan before upgrading.

See [docs/implementation-plan.md](docs/implementation-plan.md) for the detailed API and domain plan, and [docs/technical-decisions.md](docs/technical-decisions.md) for implementation choices and tradeoffs.

## Known limitations and verification status

- `X-Demo-User-Id` is forgeable and provides no real authentication, session security or identity assurance.
- SQLite is suitable for local demonstration, not a multi-instance production workload. Concurrent writes may be limited by SQLite locking even though optimistic claim versions prevent stale transitions from both succeeding.
- There are no attachments, receipt storage, email notifications, real payment processing, approval assignment, production deployment configuration, or database-backed event immutability controls.
- Browser automation is not configured in this repository, and the rendered UI has not been visually inspected at multiple viewport sizes in this environment. Frontend production builds and API workflows have been checked; desktop/tablet/mobile interaction should still be manually reviewed before submission.
- The backend test run reports a Starlette deprecation warning: `httpx` use with `starlette.testclient` is deprecated and suggests `httpx2`. The current tests pass; the warning is documented rather than hidden.

## AI usage disclosure

OpenAI Codex, used as the coding assistant in this workspace, assisted with requirement analysis, architecture and planning documents, implementation, debugging, test writing/review, QA command execution and documentation. Test/build outcomes in this README refer to commands actually run in the workspace. No other AI tool usage is recorded in this project workspace; add any tools you used independently when submitting the assignment.
