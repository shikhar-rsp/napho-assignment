from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.enums import ClaimStatus
from app.db.session import get_db
from app.models.user import User
from app.schemas.claim import (
    ApprovalRequest,
    ClaimCreate,
    ClaimDeletedRead,
    ClaimDetailRead,
    ClaimRead,
    ClaimUpdate,
    ExpectedVersion,
    MarkPaidRequest,
    Page,
    RejectionRequest,
)
from app.schemas.claim_event import ClaimEventRead
from app.services import claims as claim_service

router = APIRouter(tags=["claims", "approvals"])
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/claims", response_model=Page[ClaimRead])
def list_claims(
    db: DbSession,
    user: CurrentUser,
    status_filter: Annotated[ClaimStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: Annotated[int | None, Query(gt=0)] = None,
):
    claims, next_cursor = claim_service.list_claims(
        db, user, status_filter=status_filter, limit=limit, cursor=cursor
    )
    return Page[ClaimRead](items=[ClaimRead.from_model(claim) for claim in claims], next_cursor=next_cursor)


@router.get("/claims/mine", response_model=Page[ClaimRead])
def list_my_claims(
    db: DbSession,
    user: CurrentUser,
    status_filter: Annotated[ClaimStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: Annotated[int | None, Query(gt=0)] = None,
):
    claims, next_cursor = claim_service.list_my_claims(
        db, user, status_filter=status_filter, limit=limit, cursor=cursor
    )
    return Page[ClaimRead](items=[ClaimRead.from_model(claim) for claim in claims], next_cursor=next_cursor)


@router.post("/claims", response_model=ClaimRead, status_code=status.HTTP_201_CREATED)
def create_claim(payload: ClaimCreate, db: DbSession, user: CurrentUser):
    claim = claim_service.create_claim(db, user, payload)
    return ClaimRead.from_model(claim)


@router.get("/claims/{claim_id}", response_model=ClaimDetailRead)
def get_claim(claim_id: int, db: DbSession, user: CurrentUser):
    claim = claim_service.get_claim_detail(db, user, claim_id)
    return ClaimDetailRead(
        **ClaimRead.from_model(claim).model_dump(),
        events=sorted(claim.events, key=lambda event: (event.created_at, event.id)),
    )


@router.get("/claims/{claim_id}/events", response_model=list[ClaimEventRead])
def get_claim_events(claim_id: int, db: DbSession, user: CurrentUser):
    claim = claim_service.get_claim_detail(db, user, claim_id)
    return sorted(claim.events, key=lambda event: (event.created_at, event.id))


@router.patch("/claims/{claim_id}", response_model=ClaimRead)
def update_claim(claim_id: int, payload: ClaimUpdate, db: DbSession, user: CurrentUser):
    claim = claim_service.update_claim(db, user, claim_id, payload)
    return ClaimRead.from_model(claim)


@router.delete("/claims/{claim_id}", response_model=ClaimDeletedRead)
def delete_claim(claim_id: int, payload: ExpectedVersion, db: DbSession, user: CurrentUser):
    claim = claim_service.delete_draft_claim(db, user, claim_id, payload.expected_version)
    return ClaimDeletedRead(id=claim.id, status=claim.status, deleted_at=claim.deleted_at, version=claim.version)


@router.post("/claims/{claim_id}/submit", response_model=ClaimRead)
def submit_claim(claim_id: int, payload: ExpectedVersion, db: DbSession, user: CurrentUser):
    claim = claim_service.submit_claim(db, user, claim_id, payload.expected_version)
    return ClaimRead.from_model(claim)


@router.get("/approvals", response_model=Page[ClaimRead])
def list_approvals(
    db: DbSession,
    user: CurrentUser,
    status_filter: Annotated[ClaimStatus, Query(alias="status")] = ClaimStatus.SUBMITTED,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: Annotated[int | None, Query(gt=0)] = None,
):
    claims, next_cursor = claim_service.list_approvals(
        db, user, status_filter=status_filter, limit=limit, cursor=cursor
    )
    return Page[ClaimRead](items=[ClaimRead.from_model(claim) for claim in claims], next_cursor=next_cursor)


@router.get("/approvals/history", response_model=Page[ClaimRead])
def list_approval_history(
    db: DbSession,
    user: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: Annotated[int | None, Query(gt=0)] = None,
):
    claims, next_cursor = claim_service.list_approval_history(db, user, limit=limit, cursor=cursor)
    return Page[ClaimRead](items=[ClaimRead.from_model(claim) for claim in claims], next_cursor=next_cursor)


@router.post("/claims/{claim_id}/approve", response_model=ClaimRead)
def approve_claim(claim_id: int, payload: ApprovalRequest, db: DbSession, user: CurrentUser):
    claim = claim_service.approve_claim(db, user, claim_id, payload)
    return ClaimRead.from_model(claim)


@router.post("/claims/{claim_id}/reject", response_model=ClaimRead)
def reject_claim(claim_id: int, payload: RejectionRequest, db: DbSession, user: CurrentUser):
    claim = claim_service.reject_claim(db, user, claim_id, payload)
    return ClaimRead.from_model(claim)


@router.post("/claims/{claim_id}/mark-paid", response_model=ClaimRead)
def mark_claim_paid(claim_id: int, payload: MarkPaidRequest, db: DbSession, user: CurrentUser):
    claim = claim_service.mark_claim_paid(db, user, claim_id, payload)
    return ClaimRead.from_model(claim)


@router.post("/claims/{claim_id}/pay", response_model=ClaimRead)
def pay_claim(claim_id: int, payload: MarkPaidRequest, db: DbSession, user: CurrentUser):
    claim = claim_service.mark_claim_paid(db, user, claim_id, payload)
    return ClaimRead.from_model(claim)
