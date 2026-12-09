from datetime import datetime
from typing import Any
from pydantic import BaseModel, ConfigDict


class ClaimEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    claim_id: int
    actor_id: int
    action: str
    from_status: str | None
    to_status: str | None
    comment: str | None
    event_metadata: dict[str, Any] | None
    created_at: datetime
