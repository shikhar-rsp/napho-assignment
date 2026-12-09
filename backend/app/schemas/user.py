from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator

from app.core.enums import UserRole
from app.schemas.common import as_utc


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: EmailStr
    role: UserRole
    created_at: datetime

    @field_validator("created_at", mode="before")
    @classmethod
    def normalize_created_at(cls, value):
        return as_utc(value)
