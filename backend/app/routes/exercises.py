"""Read-only exercise bank endpoints for Topic Workbenches and Section Problem Sets."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated, Any

import yaml
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.config import CONTENT_DIR, MANIFEST_PATH
from app.routes.topics import resolve_safe_topic_dir

router = APIRouter(prefix="/api/exercises", tags=["exercises"])


class WorkbenchExercise(BaseModel):
    """Exercise payload served to the Workbench UI (server keeps expected/regression private)."""

    id: str
    topic_id: str
    topic_title: str
    domain: str
    section: str
    title: str
    difficulty: int
    mode: str
    estimated_minutes: int
    concepts: list[str] = Field(default_factory=list)
    prompt_mdx: str
    hints: list[str] = Field(default_factory=list)
    solution_mdx: str
    workspace: dict[str, Any] | None = None


def load_raw_topic_exercises(
    topic_id: str, content_dir: Path = CONTENT_DIR
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Load topic meta and raw exercises list (including expected payload for verification)."""
    topic_dir = resolve_safe_topic_dir(topic_id, content_dir)
    meta_path = topic_dir / "meta.yaml"
    exercises_path = topic_dir / "exercises.yaml"
    if not meta_path.exists():
        raise HTTPException(status_code=404, detail=f"Topic '{topic_id}' metadata not found.")

    meta = yaml.safe_load(meta_path.read_text(encoding="utf-8")) or {}
    if not exercises_path.exists():
        return meta, []

    raw = yaml.safe_load(exercises_path.read_text(encoding="utf-8")) or {}
    return meta, list(raw.get("exercises", []))


def _hydrate_workspace(
    topic_dir: Path, raw_workspace: Any
) -> dict[str, Any] | None:
    """Copy workspace config and safely load optional `template_file` inside topic_dir."""
    if not isinstance(raw_workspace, dict):
        return None
    workspace = dict(raw_workspace)
    template_file = workspace.get("template_file")
    if isinstance(template_file, str) and template_file.strip() and "template" not in workspace:
        resolved_root = topic_dir.resolve()
        candidate = (resolved_root / template_file).resolve()
        if candidate.is_relative_to(resolved_root) and candidate.is_file():
            workspace["template"] = candidate.read_text(encoding="utf-8")
    return workspace


def _to_workbench_exercise(
    meta: dict[str, Any], entry: dict[str, Any], topic_dir: Path
) -> WorkbenchExercise:
    return WorkbenchExercise(
        id=str(entry["id"]),
        topic_id=str(meta["id"]),
        topic_title=str(meta.get("title", meta["id"])),
        domain=str(meta.get("domain", "math")),
        section=str(meta.get("section", "")),
        title=str(entry["title"]),
        difficulty=int(entry["difficulty"]),
        mode=str(entry["mode"]),
        estimated_minutes=int(entry.get("estimated_minutes", 5)),
        concepts=list(entry.get("concepts", [])),
        prompt_mdx=str(entry["prompt_mdx"]),
        hints=list(entry.get("hints", [])),
        solution_mdx=str(entry["solution_mdx"]),
        workspace=_hydrate_workspace(topic_dir, entry.get("workspace")),
    )


@router.get("", response_model=list[WorkbenchExercise])
def list_exercises(
    domain: Annotated[str | None, Query()] = None,
    section: Annotated[str | None, Query()] = None,
) -> list[WorkbenchExercise]:
    """List exercises across all topics (optionally filtered by domain/section for Problem Sets)."""
    if not MANIFEST_PATH.exists():
        return []
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    results: list[WorkbenchExercise] = []
    for topic in manifest.get("topics", []):
        if domain and topic.get("domain") != domain:
            continue
        if section and topic.get("section") != section:
            continue
        topic_dir = resolve_safe_topic_dir(topic["id"], CONTENT_DIR)
        meta, raw_exercises = load_raw_topic_exercises(topic["id"], CONTENT_DIR)
        results.extend(_to_workbench_exercise(meta, entry, topic_dir) for entry in raw_exercises)
    return results


@router.get("/{topic_id:path}", response_model=list[WorkbenchExercise])
def get_topic_exercises(topic_id: str) -> list[WorkbenchExercise]:
    """Return full workbench exercises for a single validated topic."""
    topic_dir = resolve_safe_topic_dir(topic_id, CONTENT_DIR)
    meta, raw_exercises = load_raw_topic_exercises(topic_id, CONTENT_DIR)
    return [_to_workbench_exercise(meta, entry, topic_dir) for entry in raw_exercises]
