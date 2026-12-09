from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field

from app.core.enums import ClaimStatus


class ClaimCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=1, max_length=5000)
    category: str = Field(min_length=1, max_length=60)
    merchant: str | None = Field(default=None, max_length=160)
    amount_paise: int = Field(gt=0)
    expense_date: date


class ClaimRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: int
    title: str
    description: str
    category: str
    merchant: str | None
    amount_paise: int
    approved_amount_paise: int | None
    expense_date: date
    status: ClaimStatus
    created_at: datetime
    updated_at: datetime
    submitted_at: datetime | None
    reviewed_at: datetime | None
    paid_at: datetime | None
    version: int
    deleted_at: datetime | None
