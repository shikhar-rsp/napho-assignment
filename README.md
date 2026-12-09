# Napho Reimbursement Management System

Initial project foundation for the employee reimbursement assignment. The backend provides SQLite persistence, typed SQLAlchemy models and Pydantic schemas, an Alembic initial migration, deterministic demo users, health and user endpoints, and a reusable database session dependency. The frontend is a minimal React + Vite + TypeScript scaffold; no dashboard or claim workflows are implemented yet.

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

Vite serves the scaffold at `http://127.0.0.1:5173`.

## Current foundation

- Auto-incrementing integer primary keys for users, claims and claim events.
- User, claim and event relationships with restrictive foreign keys; SQLite foreign-key enforcement is enabled per connection.
- Draft claim soft-deletion fields and retained event relationships; no physical deletion endpoint exists.
- SQLAlchemy and Pydantic schemas for the specified entities.
- Alembic owns schema creation; apply migrations with `alembic upgrade head` before starting the API.
- App startup seeds demo users idempotently. Reusable `get_db` SQLAlchemy session dependency and `X-Demo-User-Id` identity dependency support the basic user endpoint.
- Claim workflow endpoints and dashboard are not implemented in this milestone.
