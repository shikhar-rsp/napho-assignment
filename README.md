# Napho Reimbursement Management System

Napho's reimbursement assignment. The backend provides SQLite persistence, typed SQLAlchemy models and Pydantic schemas, Alembic migrations, deterministic demo users, health/user endpoints, and employee and approver claim workflows. The frontend is a React + Vite + TypeScript application for employees and approvers, backed by the versioned API.

## Requirements

- Python 3.11+
- Node.js 20+
- npm

## Backend setup

From the repository root:

```bash
cp .env.example .env
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload
```

The migration creates `backend/napho.db`; the application seeds these demo users on startup:

| Name | Role | `X-Demo-User-Id` |
|---|---|---|
| Shikhar | Employee | `1` |
| Rahul | Employee | `2` |
| Admin | Approver | `3` |

The IDs select a demo identity only; there is no real authentication. `GET /api/v1/demo-users` lists available identities. `GET /api/v1/me` resolves the selected identity and requires the `X-Demo-User-Id` header. Health check: `GET http://127.0.0.1:8000/api/v1/health`. OpenAPI docs: `http://127.0.0.1:8000/docs`.

The API uses `/api/v1` as its only route prefix. `GET /api/v1/claims` is role-aware, `GET /api/v1/claims/{id}/events` returns permitted audit history, and `POST /api/v1/claims/{id}/pay` marks an approved claim paid. Money requests use rupee decimal strings (for example, `"125.50"`) and are stored as integer paise. The maximum request amount defaults to ₹1,000,000 and is configurable with `MAX_CLAIM_AMOUNT_PAISE`.

To seed demo users explicitly after applying migrations:

```bash
cd backend
python -m app.db.seed
```

## Frontend setup

In another terminal, from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Vite serves the application at `http://127.0.0.1:5173`. Its `/api` development proxy forwards requests to the backend at `http://127.0.0.1:8000`; start the backend first. The frontend uses only `/api/v1` routes and sends the selected demo user's ID as `X-Demo-User-Id` on authenticated requests.

## Current foundation

- Auto-incrementing integer primary keys for users, claims and claim events.
- User, claim and event relationships with restrictive foreign keys; SQLite foreign-key enforcement is enabled per connection.
- Draft claim soft-deletion fields and retained event relationships; no physical deletion endpoint exists.
- SQLAlchemy and Pydantic schemas for the specified entities.
- Alembic owns schema creation; apply migrations with `alembic upgrade head` before starting the API.
- App startup seeds demo users idempotently. Reusable `get_db` SQLAlchemy session dependency and `X-Demo-User-Id` identity dependency support the basic user endpoint.
- Demo-user selection and account switching are available for Shikhar, Rahul and Admin.
- Employees can create, edit, submit, soft-delete and view claims and their event history. Approvers can review the submitted queue, partially approve or reject claims, view review history and mark approved claims paid.
