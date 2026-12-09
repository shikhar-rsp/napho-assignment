from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Napho Reimbursement API"
    api_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./napho.db"
    frontend_origin: str = "http://localhost:5173"
    max_claim_amount_paise: int = Field(default=100_000_000, gt=0)

    model_config = SettingsConfigDict(env_file="../.env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
