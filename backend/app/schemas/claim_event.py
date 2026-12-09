from datetime import datetime
from typing import Any
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.enums import ClaimStatus
from app.schemas.common import as_utc


class ClaimEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    claim_id: int
    actor_id: int
    action: str
    from_status: ClaimStatus | None
    to_status: ClaimStatus | None
    comment: str | None
    amount_paise: int | None
    approved_amount_paise: int | None
    event_metadata: dict[str, Any] | None = Field(validation_alias="event_metadata", serialization_alias="metadata")
    claim_version: int
    created_at: datetime

    @field_validator("created_at", mode="before")
    @classmethod
    def normalize_created_at(cls, value):
        return as_utc(value)
