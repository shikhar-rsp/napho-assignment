# Napho Reimbursement Management System — project instructions

## Project scope

Build an employee reimbursement application with a React, Vite and TypeScript frontend; a Python FastAPI, SQLAlchemy and Pydantic backend; SQLite persistence; and Pytest/FastAPI TestClient coverage. Keep frontend, persistence models, API schemas, route handlers and business logic in distinct modules. Do not introduce unrelated product features or external services without a clear requirement.

## Architecture and domain rules

- Treat the backend as the authority for authentication context, authorization, validation, state transitions and money calculations. Frontend visibility is not a security boundary.
- Mock authentication selects a seeded demo user via `X-Demo-User-Id`. Resolve that identity in a dependency and reject unknown or missing identities. Do not accept the acting user from a request body.
- Persist monetary values as integer paise. Parse/validate user-facing rupee amounts at the API boundary with decimal arithmetic; never use binary floating point for calculations or database storage.
- Keep `Users`, `Claims` and `ClaimEvents` as the primary entities. Record each material action as an append-only event in the same database transaction as the corresponding claim mutation.
- Enforce the defined lifecycle only: DRAFT → SUBMITTED; SUBMITTED → APPROVED or REJECTED; REJECTED → SUBMITTED; APPROVED → PAID. Reject every other transition.
- Approvers may approve a positive amount no greater than the requested amount. A lower approved amount is partial approval and must remain visible in claim details/history. Only approved claims can be marked paid.
- Employees may read and mutate only their own claims. Approvers may access submitted claims and claims they have reviewed; they may act on submitted claims. Apply these rules in services/routes for every relevant operation.
- Require the client's expected claim version for updates and transitions. Reject stale writes with a conflict response; increment the version for every successful claim mutation. Keep claim update and event insertion atomic.
- Use explicit Pydantic request/response schemas. Do not serialize SQLAlchemy models directly or expose password/authentication fields.

## Implementation practices

- Keep routes thin: parse HTTP input, resolve dependencies, call a service, and translate domain errors into stable HTTP responses. Put transactional workflows and permission checks in service functions.
- Use SQLAlchemy sessions through a consistent dependency. Commit the claim mutation and its `ClaimEvent` together; roll back both on failure.
- Use auto-incrementing integer primary keys for Users, Claims and ClaimEvents. Do not use UUID identifiers.
- Enable SQLite foreign-key checks with `PRAGMA foreign_keys=ON` on every database connection. `ClaimEvent.claim_id` must reference a retained claim row without delete cascade.
- Claims include required `expense_date`, optional `merchant`, and nullable `deleted_at`. Draft deletion is soft deletion: set `deleted_at`, append `DELETED`, retain the claim and all events, and hide it from normal reads. Never modify a deleted claim or physically delete a claim/event.
- On REJECTED → SUBMITTED resubmission, preserve all events, set `submitted_at`, clear `reviewed_at`, increment `version`, and append `RESUBMITTED`. Editing a rejected claim leaves it REJECTED.
- Use migrations (Alembic) for schema changes after initial setup; do not rely on ad hoc production schema mutation.
- Keep frontend API calls in a typed client module and role-aware pages/components separate from domain-specific formatting and presentation.
- Keep `App.tsx` as an application coordinator. Put reusable controls and layout in `components/`, role/domain flows in `features/`, shared data-loading logic in feature hooks, and formatting helpers in `utils/`. Group global styles by layout, dashboard, claims, overlays and responsive behavior instead of growing one application stylesheet indefinitely.
- Store dates as timezone-aware UTC timestamps. Display them in the browser's local timezone. Use ISO 8601 in the API.
- Seed a small, deterministic set of demo employees and approvers for local use; document the demo identities and startup commands.
- Add automated tests for authorization, lifecycle transitions, partial approval, stale versions, atomic event history, and monetary boundaries. Do not weaken a business rule merely to make a test pass.
- Keep secrets, local databases, virtual environments, dependency folders and build outputs out of version control.

## Before changing behavior

Consult `docs/implementation-plan.md` for the agreed schema, endpoint contracts and implementation sequence. If implementation reveals a necessary deviation, update that plan and explain the reason in the change summary.
