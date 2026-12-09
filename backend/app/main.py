from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.db.init_db import initialize_database
from app.api.routes.health import router as health_router
from app.api.routes.users import router as users_router
from app.api.routes.claims import router as claims_router
from app.core.errors import DomainError


@asynccontextmanager
async def lifespan(_app: FastAPI):
    initialize_database()
    yield


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)


@app.exception_handler(DomainError)
async def handle_domain_error(_request: Request, exc: DomainError) -> JSONResponse:
    detail: dict[str, object] = {"code": exc.code, "message": exc.message}
    if exc.current_version is not None:
        detail["current_version"] = exc.current_version
    return JSONResponse(status_code=exc.status_code, content={"detail": detail})


app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(health_router, prefix=settings.api_prefix)
app.include_router(users_router, prefix=settings.api_prefix)
app.include_router(claims_router, prefix=settings.api_prefix)
