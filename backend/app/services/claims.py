from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import and_, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.enums import ClaimAction, ClaimStatus, UserRole
from app.core.errors import DomainError
from app.models.claim import Claim
from app.models.claim_event import ClaimEvent
from app.models.user import User

_REVIEW_ACTIONS = (
    ClaimAction.APPROVED.value,
    ClaimAction.REJECTED.value,
    "APPROVED",
    "REJECTED",
)
_EDITABLE_STATUSES = (ClaimStatus.DRAFT, ClaimStatus.REJECTED)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _require_role(user: User, role: UserRole) -> None:
    if user.role != role:
        raise DomainError(403, "forbidden", f"This action requires the {role.value.lower()} role")


def _to_paise(amount: str) -> int:
    try:
        decimal_amount = Decimal(amount)
        paise_decimal = decimal_amount * 100
        if not decimal_amount.is_finite() or paise_decimal != paise_decimal.to_integral_value():
            raise ValueError
        paise = int(paise_decimal)
    except (InvalidOperation, ValueError) as exc:
        raise DomainError(422, "invalid_amount", "Amount must be a valid rupee value with up to two decimal places") from exc
    if paise <= 0:
        raise DomainError(422, "invalid_amount", "Amount must be greater than zero")
    if paise > settings.max_claim_amount_paise:
        raise DomainError(422, "amount_limit_exceeded", "Amount exceeds the configured claim limit")
    return paise


def _event(
    *,
    claim: Claim,
    actor: User,
    action: ClaimAction,
    from_status: ClaimStatus | None,
    to_status: ClaimStatus | None,
    version: int,
    comment: str | None = None,
    amount_paise: int | None = None,
    approved_amount_paise: int | None = None,
    metadata: dict[str, Any] | None = None,
) -> ClaimEvent:
    return ClaimEvent(
        claim_id=claim.id,
        actor_id=actor.id,
        action=action.value,
        from_status=from_status.value if from_status else None,
        to_status=to_status.value if to_status else None,
        comment=comment,
        amount_paise=amount_paise,
        approved_amount_paise=approved_amount_paise,
        event_metadata=metadata,
        claim_version=version,
        created_at=_now(),
    )


def _active_claim(db: Session, claim_id: int) -> Claim:
    claim = db.scalar(
        select(Claim)
        .where(Claim.id == claim_id, Claim.deleted_at.is_(None))
        .options(selectinload(Claim.employee), selectinload(Claim.events))
    )
    if claim is None:
        raise DomainError(404, "claim_not_found", "Claim not found")
    return claim


def _reviewed_by(db: Session, claim_id: int, approver_id: int) -> bool:
    return db.scalar(
        select(ClaimEvent.id)
        .where(
            ClaimEvent.claim_id == claim_id,
            ClaimEvent.actor_id == approver_id,
            ClaimEvent.action.in_(_REVIEW_ACTIONS),
        )
        .limit(1)
    ) is not None


def _authorize_detail(db: Session, claim: Claim, user: User) -> None:
    if user.role == UserRole.EMPLOYEE:
        if claim.employee_id != user.id:
            raise DomainError(404, "claim_not_found", "Claim not found")
        return
    if user.role == UserRole.APPROVER:
        if claim.status == ClaimStatus.SUBMITTED or _reviewed_by(db, claim.id, user.id):
            return
        raise DomainError(404, "claim_not_found", "Claim not found")
    raise DomainError(403, "forbidden", "Role is not permitted to view claims")


def _page_claims(
    db: Session,
    query,
    *,
    limit: int,
    cursor: int | None,
) -> tuple[list[Claim], int | None]:
    if cursor is not None:
        cursor_claim = db.scalar(query.with_only_columns(Claim).where(Claim.id == cursor).limit(1))
        if cursor_claim is None:
            raise DomainError(422, "invalid_cursor", "Cursor does not identify a claim")
        query = query.where(
            or_(Claim.created_at < cursor_claim.created_at,
                and_(Claim.created_at == cursor_claim.created_at, Claim.id < cursor_claim.id))
        )
    records = list(db.scalars(query.order_by(Claim.created_at.desc(), Claim.id.desc()).limit(limit + 1)).unique())
    has_more = len(records) > limit
    items = records[:limit]
    next_cursor = items[-1].id if has_more and items else None
    return items, next_cursor


def list_my_claims(db: Session, user: User, *, status_filter: ClaimStatus | None, limit: int, cursor: int | None):
    _require_role(user, UserRole.EMPLOYEE)
    query = select(Claim).where(Claim.employee_id == user.id, Claim.deleted_at.is_(None)).options(selectinload(Claim.employee))
    if status_filter is not None:
        query = query.where(Claim.status == status_filter)
    return _page_claims(db, query, limit=limit, cursor=cursor)


def list_claims(db: Session, user: User, *, status_filter: ClaimStatus | None, limit: int, cursor: int | None):
    if user.role == UserRole.EMPLOYEE:
        return list_my_claims(db, user, status_filter=status_filter, limit=limit, cursor=cursor)
    if user.role == UserRole.APPROVER:
        return list_approvals(
            db,
            user,
            status_filter=status_filter or ClaimStatus.SUBMITTED,
            limit=limit,
            cursor=cursor,
        )
    raise DomainError(403, "forbidden", "Role is not permitted to list claims")


def list_approvals(db: Session, user: User, *, status_filter: ClaimStatus, limit: int, cursor: int | None):
    _require_role(user, UserRole.APPROVER)
    if status_filter == ClaimStatus.DRAFT:
        raise DomainError(422, "invalid_status_filter", "Approvers cannot list draft claims")
    query = select(Claim).where(Claim.deleted_at.is_(None)).options(selectinload(Claim.employee))
    if status_filter == ClaimStatus.SUBMITTED:
        query = query.where(Claim.status == ClaimStatus.SUBMITTED)
    else:
        reviewed_claim_ids = select(ClaimEvent.claim_id).where(
            ClaimEvent.actor_id == user.id,
            ClaimEvent.action.in_(_REVIEW_ACTIONS),
        )
        query = query.where(Claim.status == status_filter, Claim.id.in_(reviewed_claim_ids))
    return _page_claims(db, query, limit=limit, cursor=cursor)


def list_approval_history(db: Session, user: User, *, limit: int, cursor: int | None):
    _require_role(user, UserRole.APPROVER)
    reviewed_claim_ids = select(ClaimEvent.claim_id).where(
        ClaimEvent.actor_id == user.id,
        ClaimEvent.action.in_(_REVIEW_ACTIONS),
    )
    query = (
        select(Claim)
        .where(Claim.id.in_(reviewed_claim_ids), Claim.deleted_at.is_(None))
        .options(selectinload(Claim.employee))
    )
    return _page_claims(db, query, limit=limit, cursor=cursor)


def get_claim_detail(db: Session, user: User, claim_id: int) -> Claim:
    claim = _active_claim(db, claim_id)
    _authorize_detail(db, claim, user)
    return claim


def create_claim(db: Session, user: User, payload) -> Claim:
    _require_role(user, UserRole.EMPLOYEE)
    amount_paise = _to_paise(payload.amount)
    now = _now()
    claim = Claim(
        employee_id=user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category,
        merchant=payload.merchant,
        amount_paise=amount_paise,
        expense_date=payload.expense_date,
        status=ClaimStatus.DRAFT,
        version=1,
        created_at=now,
        updated_at=now,
    )
    try:
        db.add(claim)
        db.flush()
        db.add(_event(
            claim=claim,
            actor=user,
            action=ClaimAction.CREATED,
            from_status=None,
            to_status=ClaimStatus.DRAFT,
            version=1,
            amount_paise=amount_paise,
        ))
        db.commit()
        return _active_claim(db, claim.id)
    except Exception:
        db.rollback()
        raise


def _check_version(claim: Claim, expected_version: int) -> None:
    if claim.version != expected_version:
        raise DomainError(
            409,
            "stale_version",
            "Claim has changed since it was loaded",
            current_version=claim.version,
        )


def _apply_mutation(
    db: Session,
    *,
    claim: Claim,
    actor: User,
    expected_version: int,
    action: ClaimAction,
    values: dict[str, Any],
    comment: str | None = None,
    amount_paise: int | None = None,
    approved_amount_paise: int | None = None,
    metadata: dict[str, Any] | None = None,
    next_status: ClaimStatus | None = None,
) -> Claim:
    old_status = claim.status
    target_status = next_status or old_status
    next_version = expected_version + 1
    values = {**values, "status": target_status, "version": next_version, "updated_at": _now()}
    try:
        result = db.execute(
            update(Claim)
            .where(Claim.id == claim.id, Claim.version == expected_version, Claim.deleted_at.is_(None))
            .values(**values)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:
            db.rollback()
            current_version = db.scalar(select(Claim.version).where(Claim.id == claim.id))
            raise DomainError(
                409,
                "stale_version",
                "Claim has changed since it was loaded",
                current_version=current_version,
            )
        db.add(_event(
            claim=claim,
            actor=actor,
            action=action,
            from_status=old_status,
            to_status=target_status,
            version=next_version,
            comment=comment,
            amount_paise=amount_paise,
            approved_amount_paise=approved_amount_paise,
            metadata=metadata,
        ))
        db.commit()
        db.refresh(claim)
        return claim
    except DomainError:
        raise
    except Exception:
        db.rollback()
        raise


def update_claim(db: Session, user: User, claim_id: int, payload) -> Claim:
    claim = _active_claim(db, claim_id)
    if user.role != UserRole.EMPLOYEE or claim.employee_id != user.id:
        raise DomainError(404, "claim_not_found", "Claim not found")
    _check_version(claim, payload.expected_version)
    if claim.status not in _EDITABLE_STATUSES:
        raise DomainError(409, "invalid_transition", "Only draft or rejected claims can be edited")
    supplied = payload.model_fields_set - {"expected_version"}
    if not supplied:
        raise DomainError(422, "empty_update", "At least one claim field must be provided")
    values: dict[str, Any] = {}
    for field in supplied:
        value = getattr(payload, field)
        if field != "merchant" and value is None:
            raise DomainError(422, "invalid_field", f"{field} cannot be null")
        values[field] = value
    if "amount" in values:
        values["amount_paise"] = _to_paise(values.pop("amount"))
    if "merchant" in values:
        values["merchant"] = values["merchant"] or None
    if "title" in values:
        values["title"] = values["title"].strip()
    if "description" in values:
        values["description"] = values["description"].strip()
    if not values:
        raise DomainError(422, "empty_update", "At least one claim field must be provided")
    changes = {key: value for key, value in values.items() if getattr(claim, key) != value}
    if not changes:
        return claim
    return _apply_mutation(
        db,
        claim=claim,
        actor=user,
        expected_version=payload.expected_version,
        action=ClaimAction.UPDATED,
        values=changes,
        amount_paise=changes.get("amount_paise", claim.amount_paise),
        approved_amount_paise=claim.approved_amount_paise,
        metadata={"changed_fields": sorted(changes)},
    )


def delete_draft_claim(db: Session, user: User, claim_id: int, expected_version: int) -> Claim:
    claim = _active_claim(db, claim_id)
    if user.role != UserRole.EMPLOYEE or claim.employee_id != user.id:
        raise DomainError(404, "claim_not_found", "Claim not found")
    _check_version(claim, expected_version)
    if claim.status != ClaimStatus.DRAFT:
        raise DomainError(409, "invalid_transition", "Only draft claims can be deleted")
    deleted_at = _now()
    return _apply_mutation(
        db,
        claim=claim,
        actor=user,
        expected_version=expected_version,
        action=ClaimAction.DELETED,
        values={"deleted_at": deleted_at},
        amount_paise=claim.amount_paise,
        approved_amount_paise=claim.approved_amount_paise,
    )


def submit_claim(db: Session, user: User, claim_id: int, expected_version: int) -> Claim:
    claim = _active_claim(db, claim_id)
    if user.role != UserRole.EMPLOYEE or claim.employee_id != user.id:
        raise DomainError(404, "claim_not_found", "Claim not found")
    _check_version(claim, expected_version)
    if claim.status not in (ClaimStatus.DRAFT, ClaimStatus.REJECTED):
        raise DomainError(409, "invalid_transition", "Only draft or rejected claims can be submitted")
    if not claim.title.strip() or not claim.description.strip() or not claim.category:
        raise DomainError(422, "incomplete_claim", "Title, description and category are required before submission")
    if claim.amount_paise <= 0:
        raise DomainError(422, "invalid_amount", "Expense amount must be greater than zero")
    if claim.amount_paise > settings.max_claim_amount_paise:
        raise DomainError(422, "amount_limit_exceeded", "Amount exceeds the configured claim limit")
    if claim.category not in {"TRAVEL", "MEALS", "SUPPLIES", "OTHER"}:
        raise DomainError(422, "invalid_category", "Claim category is invalid")
    if len(claim.title) > 160 or len(claim.description) > 5000 or (claim.merchant and len(claim.merchant) > 160):
        raise DomainError(422, "invalid_claim_fields", "One or more claim fields exceed the allowed length")
    if claim.expense_date > _now().date():
        raise DomainError(422, "future_expense_date", "Expense date cannot be in the future")
    resubmitting = claim.status == ClaimStatus.REJECTED
    action = ClaimAction.RESUBMITTED if resubmitting else ClaimAction.SUBMITTED
    values: dict[str, Any] = {"submitted_at": _now()}
    if resubmitting:
        values["reviewed_at"] = None
    return _apply_mutation(
        db,
        claim=claim,
        actor=user,
        expected_version=expected_version,
        action=action,
        values=values,
        next_status=ClaimStatus.SUBMITTED,
        amount_paise=claim.amount_paise,
        approved_amount_paise=claim.approved_amount_paise,
    )


def approve_claim(db: Session, user: User, claim_id: int, payload) -> Claim:
    _require_role(user, UserRole.APPROVER)
    claim = _active_claim(db, claim_id)
    _check_version(claim, payload.expected_version)
    if claim.status != ClaimStatus.SUBMITTED:
        raise DomainError(409, "invalid_transition", "Only submitted claims can be approved")
    approved_paise = claim.amount_paise if payload.approved_amount is None else _to_paise(payload.approved_amount)
    if approved_paise > claim.amount_paise:
        raise DomainError(422, "approval_exceeds_requested", "Approved amount cannot exceed the requested amount")
    comment = payload.comment.strip() if payload.comment else None
    return _apply_mutation(
        db,
        claim=claim,
        actor=user,
        expected_version=payload.expected_version,
        action=ClaimAction.APPROVED,
        values={"approved_amount_paise": approved_paise, "reviewed_at": _now()},
        comment=comment,
        amount_paise=claim.amount_paise,
        approved_amount_paise=approved_paise,
        next_status=ClaimStatus.APPROVED,
    )


def reject_claim(db: Session, user: User, claim_id: int, payload) -> Claim:
    _require_role(user, UserRole.APPROVER)
    claim = _active_claim(db, claim_id)
    _check_version(claim, payload.expected_version)
    if claim.status != ClaimStatus.SUBMITTED:
        raise DomainError(409, "invalid_transition", "Only submitted claims can be rejected")
    return _apply_mutation(
        db,
        claim=claim,
        actor=user,
        expected_version=payload.expected_version,
        action=ClaimAction.REJECTED,
        values={"reviewed_at": _now()},
        comment=payload.comment,
        amount_paise=claim.amount_paise,
        approved_amount_paise=claim.approved_amount_paise,
        next_status=ClaimStatus.REJECTED,
    )


def mark_claim_paid(db: Session, user: User, claim_id: int, payload) -> Claim:
    _require_role(user, UserRole.APPROVER)
    claim = _active_claim(db, claim_id)
    _check_version(claim, payload.expected_version)
    if claim.status != ClaimStatus.APPROVED:
        raise DomainError(409, "invalid_transition", "Only approved claims can be marked paid")
    comment = payload.comment.strip() if payload.comment else None
    return _apply_mutation(
        db,
        claim=claim,
        actor=user,
        expected_version=payload.expected_version,
        action=ClaimAction.PAID,
        values={"paid_at": _now()},
        comment=comment,
        amount_paise=claim.amount_paise,
        approved_amount_paise=claim.approved_amount_paise,
        next_status=ClaimStatus.PAID,
    )
