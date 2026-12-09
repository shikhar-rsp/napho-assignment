import re
from datetime import date, datetime, timezone
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from app.core.enums import ClaimStatus
from app.schemas.common import as_utc
from app.schemas.claim_event import ClaimEventRead

_RUPEES_PATTERN = re.compile(r"^\d+(?:\.\d{1,2})?$")
T = TypeVar("T")


def validate_rupees(value: str) -> str:
    if not _RUPEES_PATTERN.fullmatch(value):
        raise ValueError("amount must be a rupee amount with at most two decimal places")
    return value


def paise_to_rupees(paise: int | None) -> str | None:
    if paise is None:
        return None
    return f"{paise // 100}.{paise % 100:02d}"


class ClaimCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=1, max_length=5000)
    category: str = Field(min_length=1, max_length=60)
    merchant: str | None = Field(default=None, max_length=160)
    amount: str
    expense_date: date

    @field_validator("title", "description", "category")
    @classmethod
    def trim_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value

    @field_validator("category")
    @classmethod
    def normalize_category(cls, value: str) -> str:
        normalized = value.strip().upper()
        if normalized not in {"TRAVEL", "MEALS", "SUPPLIES", "OTHER"}:
            raise ValueError("category must be TRAVEL, MEALS, SUPPLIES or OTHER")
        return normalized

    @field_validator("merchant")
    @classmethod
    def clean_merchant(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, value: str) -> str:
        return validate_rupees(value)

    @field_validator("expense_date")
    @classmethod
    def reject_future_expense_date(cls, value: date) -> date:
        if value > datetime.now(timezone.utc).date():
            raise ValueError("expense_date cannot be in the future")
        return value


class ClaimUpdate(BaseModel):
    expected_version: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, min_length=1, max_length=5000)
    category: str | None = Field(default=None, min_length=1, max_length=60)
    merchant: str | None = Field(default=None, max_length=160)
    amount: str | None = None
    expense_date: date | None = None

    @field_validator("title", "description", "category")
    @classmethod
    def trim_patch_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned

    @field_validator("category")
    @classmethod
    def normalize_patch_category(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.upper()
        if normalized not in {"TRAVEL", "MEALS", "SUPPLIES", "OTHER"}:
            raise ValueError("category must be TRAVEL, MEALS, SUPPLIES or OTHER")
        return normalized

    @field_validator("merchant")
    @classmethod
    def clean_patch_merchant(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("amount")
    @classmethod
    def validate_patch_amount(cls, value: str | None) -> str | None:
        return None if value is None else validate_rupees(value)

    @field_validator("expense_date")
    @classmethod
    def reject_future_patch_expense_date(cls, value: date | None) -> date | None:
        if value is not None and value > datetime.now(timezone.utc).date():
            raise ValueError("expense_date cannot be in the future")
        return value


class ExpectedVersion(BaseModel):
    expected_version: int = Field(ge=1)


class ApprovalRequest(ExpectedVersion):
    approved_amount: str | None = None
    comment: str | None = Field(default=None, max_length=2000)

    @field_validator("approved_amount")
    @classmethod
    def validate_approved_amount(cls, value: str | None) -> str | None:
        return None if value is None else validate_rupees(value)


class RejectionRequest(ExpectedVersion):
    comment: str = Field(min_length=1, max_length=2000)

    @field_validator("comment")
    @classmethod
    def validate_comment(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("rejection comment must not be blank")
        return cleaned


class MarkPaidRequest(ExpectedVersion):
    comment: str | None = Field(default=None, max_length=2000)


class ClaimRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: int
    employee_name: str
    title: str
    description: str
    category: str
    merchant: str | None
    amount_paise: int
    approved_amount_paise: int | None
    expense_date: date
    status: ClaimStatus
    currency: str = "INR"
    submitted_at: datetime | None
    reviewed_at: datetime | None
    paid_at: datetime | None
    created_at: datetime
    updated_at: datetime
    version: int
    deleted_at: datetime | None

    @field_validator("submitted_at", "reviewed_at", "paid_at", "created_at", "updated_at", "deleted_at", mode="before")
    @classmethod
    def normalize_timestamps(cls, value):
        return as_utc(value)

    @computed_field
    @property
    def amount_rupees(self) -> str:
        return paise_to_rupees(self.amount_paise) or "0.00"

    @computed_field
    @property
    def approved_amount_rupees(self) -> str | None:
        return paise_to_rupees(self.approved_amount_paise)

    @classmethod
    def from_model(cls, claim) -> "ClaimRead":
        return cls(
            id=claim.id,
            employee_id=claim.employee_id,
            employee_name=claim.employee.name,
            title=claim.title,
            description=claim.description,
            category=claim.category,
            merchant=claim.merchant,
            amount_paise=claim.amount_paise,
            approved_amount_paise=claim.approved_amount_paise,
            expense_date=claim.expense_date,
            status=claim.status,
            currency=claim.currency,
            submitted_at=claim.submitted_at,
            reviewed_at=claim.reviewed_at,
            paid_at=claim.paid_at,
            created_at=claim.created_at,
            updated_at=claim.updated_at,
            version=claim.version,
            deleted_at=claim.deleted_at,
        )


class ClaimDetailRead(ClaimRead):
    events: list[ClaimEventRead]


class ClaimDeletedRead(BaseModel):
    id: int
    status: ClaimStatus
    deleted_at: datetime
    version: int

    @field_validator("deleted_at", mode="before")
    @classmethod
    def normalize_deleted_at(cls, value):
        return as_utc(value)


class Page(BaseModel, Generic[T]):
    items: list[T]
    next_cursor: int | None
