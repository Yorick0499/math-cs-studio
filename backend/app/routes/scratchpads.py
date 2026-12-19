"""Persisted scoped scratchpads (Brudnopis) endpoints backed by SQLite."""

from __future__ import annotations

import json
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.config import DB_PATH
from app.db.database import get_connection

router = APIRouter(prefix="/api/scratchpads", tags=["scratchpads"])

ScopeType = Literal["exercise", "topic", "global"]
ScratchpadDomain = Literal["math", "code", "lean"]


class ScratchpadResponse(BaseModel):
    """Persisted scratchpad state returned by GET/PUT /api/scratchpads/{scope_type}/{scope_id}."""

    scope_type: ScopeType
    scope_id: str
    domain: ScratchpadDomain
    language: str
    content: dict[str, Any] = Field(default_factory=dict)
    updated_at: str | None = None


class ScratchpadUpdateRequest(BaseModel):
    """Payload for PUT /api/scratchpads/{scope_type}/{scope_id}."""

    domain: ScratchpadDomain = "math"
    language: str = "latex"
    content: dict[str, Any] = Field(default_factory=dict)


@router.get("/{scope_type}/{scope_id:path}", response_model=ScratchpadResponse)
def get_scratchpad(
    scope_type: ScopeType,
    scope_id: str,
    domain: Annotated[ScratchpadDomain, Query()] = "math",
) -> ScratchpadResponse:
    """Fetch persisted scratchpad state for a given (scope_type, scope_id, domain)."""
    clean_scope_id = scope_id.strip("/") or "default"
    with get_connection(DB_PATH) as conn:
        row = conn.execute(
            """
            SELECT language, content_json, updated_at
            FROM scratchpads
            WHERE scope_type = ? AND scope_id = ? AND domain = ?
            """,
            (scope_type, clean_scope_id, domain),
        ).fetchone()

    if row is None:
        return ScratchpadResponse(
            scope_type=scope_type,
            scope_id=clean_scope_id,
            domain=domain,
            language="latex" if domain == "math" else domain,
            content={},
            updated_at=None,
        )

    return ScratchpadResponse(
        scope_type=scope_type,
        scope_id=clean_scope_id,
        domain=domain,
        language=str(row["language"]),
        content=json.loads(str(row["content_json"])),
        updated_at=str(row["updated_at"]),
    )


@router.put("/{scope_type}/{scope_id:path}", response_model=ScratchpadResponse)
def save_scratchpad(
    scope_type: ScopeType,
    scope_id: str,
    payload: ScratchpadUpdateRequest,
) -> ScratchpadResponse:
    """Create or update persisted scratchpad state in SQLite."""
    clean_scope_id = scope_id.strip("/") or "default"
    content_str = json.dumps(payload.content, ensure_ascii=False)

    with get_connection(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO scratchpads
                (scope_type, scope_id, domain, language, content_json, updated_at)
            VALUES (?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(scope_type, scope_id, domain) DO UPDATE SET
                language = excluded.language,
                content_json = excluded.content_json,
                updated_at = datetime('now')
            """,
            (scope_type, clean_scope_id, payload.domain, payload.language, content_str),
        )
        row = conn.execute(
            """
            SELECT language, content_json, updated_at
            FROM scratchpads
            WHERE scope_type = ? AND scope_id = ? AND domain = ?
            """,
            (scope_type, clean_scope_id, payload.domain),
        ).fetchone()

    return ScratchpadResponse(
        scope_type=scope_type,
        scope_id=clean_scope_id,
        domain=payload.domain,
        language=str(row["language"]) if row else payload.language,
        content=json.loads(str(row["content_json"])) if row else payload.content,
        updated_at=str(row["updated_at"]) if row else None,
    )
