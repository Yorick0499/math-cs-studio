"""FastAPI entrypoint for Math & CS Studio."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import DB_PATH, MANIFEST_PATH
from app.db.database import init_db
from app.routes.code import router as code_router
from app.routes.exercises import router as exercises_router
from app.routes.progress import router as progress_router
from app.routes.scratchpads import router as scratchpads_router
from app.routes.topics import router as topics_router
from app.routes.verify import router as verify_router


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize local SQLite storage on startup."""
    init_db(DB_PATH)
    yield


app = FastAPI(
    title="Math & CS Studio API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(topics_router)
app.include_router(exercises_router)
app.include_router(verify_router)
app.include_router(code_router)
app.include_router(progress_router)
app.include_router(scratchpads_router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Basic health endpoint confirming API and local DB readiness."""
    return {
        "status": "ok",
        "service": "math-cs-studio",
        "db_initialized": "true" if DB_PATH.exists() else "false",
    }


@app.get("/api/manifest")
def get_manifest() -> dict[str, Any]:
    """Return the compiled curriculum manifest from content/manifest.json."""
    if not MANIFEST_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail="Manifest not found. Run `make test-content` to generate content/manifest.json.",
        )
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
