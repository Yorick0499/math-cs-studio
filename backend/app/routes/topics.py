"""Read-only curriculum topic endpoints with strict path-traversal protection."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import yaml
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import CONTENT_DIR

router = APIRouter(prefix="/api/topics", tags=["topics"])

TOPIC_SEGMENT_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
ALLOWED_DOMAINS = {"math", "programming"}


class ExerciseSummaryItem(BaseModel):
    """Lightweight exercise metadata for topic overview cards."""

    id: str
    title: str
    difficulty: int
    mode: str
    estimated_minutes: int
    concepts: list[str] = Field(default_factory=list)


class ExercisesSummary(BaseModel):
    """Aggregated exercise overview for a topic."""

    total: int
    tiers: dict[str, int]
    modes: list[str]
    items: list[ExerciseSummaryItem]


class TopicContentResponse(BaseModel):
    """Payload returned by GET /api/topics/{topic_id:path}."""

    id: str
    meta: dict[str, Any]
    theory_mdx: str
    exercises_summary: ExercisesSummary


def resolve_safe_topic_dir(topic_id: str, content_dir: Path = CONTENT_DIR) -> Path:
    """Validate topic_id syntax and ensure the resolved directory stays inside content_dir."""
    if not topic_id or "\\" in topic_id or "\x00" in topic_id or ".." in topic_id:
        raise HTTPException(status_code=400, detail="Invalid topic identifier.")

    normalized = topic_id.strip("/")
    segments = normalized.split("/")
    if len(segments) != 3 or segments[0] not in ALLOWED_DOMAINS:
        raise HTTPException(
            status_code=400,
            detail="Topic identifier must follow '<domain>/<section>/<slug>' format.",
        )

    if any(not TOPIC_SEGMENT_RE.match(seg) for seg in segments):
        raise HTTPException(status_code=400, detail="Invalid characters in topic identifier.")

    root_resolved = content_dir.resolve()
    candidate = root_resolved.joinpath(*segments)
    resolved = candidate.resolve()

    if not resolved.is_relative_to(root_resolved) or resolved == root_resolved:
        raise HTTPException(status_code=400, detail="Path traversal is not permitted.")

    if not resolved.is_dir():
        raise HTTPException(status_code=404, detail=f"Topic '{normalized}' not found.")

    return resolved


def _build_exercises_summary(exercises_path: Path) -> ExercisesSummary:
    tiers = {"1": 0, "2": 0, "3": 0, "4": 0}
    modes_seen: list[str] = []
    items: list[ExerciseSummaryItem] = []

    if exercises_path.exists():
        raw = yaml.safe_load(exercises_path.read_text(encoding="utf-8")) or {}
        for entry in raw.get("exercises", []):
            diff = int(entry.get("difficulty", 1))
            if str(diff) in tiers:
                tiers[str(diff)] += 1
            mode = str(entry.get("mode", "symbolic_equiv"))
            if mode not in modes_seen:
                modes_seen.append(mode)
            items.append(
                ExerciseSummaryItem(
                    id=str(entry.get("id", "")),
                    title=str(entry.get("title", "")),
                    difficulty=diff,
                    mode=mode,
                    estimated_minutes=int(entry.get("estimated_minutes", 5)),
                    concepts=list(entry.get("concepts", [])),
                )
            )

    return ExercisesSummary(
        total=len(items),
        tiers=tiers,
        modes=modes_seen,
        items=items,
    )


def load_topic_content(topic_id: str, content_dir: Path = CONTENT_DIR) -> TopicContentResponse:
    """Load parsed meta.yaml, raw theory.mdx, and exercises summary for a topic."""
    topic_dir = resolve_safe_topic_dir(topic_id, content_dir)
    meta_path = topic_dir / "meta.yaml"
    theory_path = topic_dir / "theory.mdx"
    exercises_path = topic_dir / "exercises.yaml"

    if not meta_path.exists() or not theory_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Topic '{topic_id}' is incomplete (missing meta.yaml or theory.mdx).",
        )

    meta = yaml.safe_load(meta_path.read_text(encoding="utf-8")) or {}
    theory_mdx = theory_path.read_text(encoding="utf-8")
    exercises_summary = _build_exercises_summary(exercises_path)

    return TopicContentResponse(
        id=str(meta.get("id", topic_id.strip("/"))),
        meta=meta,
        theory_mdx=theory_mdx,
        exercises_summary=exercises_summary,
    )


@router.get("/{topic_id:path}", response_model=TopicContentResponse)
def get_topic(topic_id: str) -> TopicContentResponse:
    """Return parsed metadata, raw MDX theory, and exercise summary for a topic."""
    return load_topic_content(topic_id, CONTENT_DIR)
