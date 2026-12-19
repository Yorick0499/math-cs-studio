"""Local SQLite progress and Tier 1-4 Mastery Breakdown endpoints."""

from __future__ import annotations

import json
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app.config import CONTENT_DIR, DB_PATH, MANIFEST_PATH
from app.db.database import get_connection
from app.routes.exercises import load_raw_topic_exercises

router = APIRouter(prefix="/api/progress", tags=["progress"])

TopicStatus = Literal["not_started", "in_progress", "completed"]


class TierMastery(BaseModel):
    """Solved vs total counts for a single difficulty tier."""

    solved: int = 0
    total: int = 0


class TopicMastery(BaseModel):
    """Per-topic completion state and Tier 1-4 mastery breakdown."""

    topic_id: str
    status: TopicStatus
    solved: int
    total: int
    solved_exercise_ids: list[str]
    tiers: dict[str, TierMastery]


class AggregateMastery(BaseModel):
    """Aggregated mastery breakdown across a section or the full curriculum."""

    solved: int
    total: int
    tiers: dict[str, TierMastery]


class ProgressOverviewResponse(BaseModel):
    """Full progress payload for Sidebar, Theory Reader, and Workbench Mastery Matrix."""

    topics: dict[str, TopicMastery]
    sections: dict[str, AggregateMastery]
    overall: AggregateMastery


class UpdateTopicProgressRequest(BaseModel):
    """Payload for PUT /api/progress."""

    topic_id: str
    status: TopicStatus


def _empty_tiers() -> dict[str, TierMastery]:
    return {t: TierMastery() for t in ("1", "2", "3", "4")}


@router.get("", response_model=ProgressOverviewResponse)
def get_progress() -> ProgressOverviewResponse:
    """Compute per-topic, per-section, and overall Tier 1-4 Mastery Breakdown from SQLite."""
    manifest = (
        json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        if MANIFEST_PATH.exists()
        else {"topics": [], "sections": []}
    )

    with get_connection(DB_PATH) as conn:
        status_rows = conn.execute(
            "SELECT topic_id, status FROM topic_progress"
        ).fetchall()
        status_map: dict[str, TopicStatus] = {
            str(r["topic_id"]): r["status"] for r in status_rows
        }

        solved_rows = conn.execute(
            """
            SELECT DISTINCT topic_id, exercise_id
            FROM exercise_attempts
            WHERE passed = 1
            """
        ).fetchall()

    solved_by_topic: dict[str, set[str]] = {}
    for row in solved_rows:
        solved_by_topic.setdefault(str(row["topic_id"]), set()).add(str(row["exercise_id"]))

    topics_out: dict[str, TopicMastery] = {}
    sections_out: dict[str, AggregateMastery] = {}
    overall_tiers = _empty_tiers()
    overall_solved = 0
    overall_total = 0

    for sec in manifest.get("sections", []):
        sec_key = f"{sec['domain']}/{sec['slug']}"
        sections_out[sec_key] = AggregateMastery(solved=0, total=0, tiers=_empty_tiers())

    for topic in manifest.get("topics", []):
        tid = str(topic["id"])
        sec_key = f"{topic['domain']}/{topic['section']}"
        _, raw_exercises = load_raw_topic_exercises(tid, CONTENT_DIR)

        solved_set = solved_by_topic.get(tid, set())
        topic_tiers = _empty_tiers()
        topic_solved = 0

        for ex in raw_exercises:
            tier_key = str(ex["difficulty"])
            if tier_key not in topic_tiers:
                continue
            topic_tiers[tier_key].total += 1
            overall_tiers[tier_key].total += 1
            if sec_key in sections_out:
                sections_out[sec_key].tiers[tier_key].total += 1

            if str(ex["id"]) in solved_set:
                topic_tiers[tier_key].solved += 1
                overall_tiers[tier_key].solved += 1
                if sec_key in sections_out:
                    sections_out[sec_key].tiers[tier_key].solved += 1
                topic_solved += 1

        topic_total = len(raw_exercises)
        overall_solved += topic_solved
        overall_total += topic_total
        if sec_key in sections_out:
            sections_out[sec_key].solved += topic_solved
            sections_out[sec_key].total += topic_total

        topics_out[tid] = TopicMastery(
            topic_id=tid,
            status=status_map.get(tid, "not_started"),
            solved=topic_solved,
            total=topic_total,
            solved_exercise_ids=sorted(solved_set),
            tiers=topic_tiers,
        )

    return ProgressOverviewResponse(
        topics=topics_out,
        sections=sections_out,
        overall=AggregateMastery(
            solved=overall_solved,
            total=overall_total,
            tiers=overall_tiers,
        ),
    )


@router.put("", response_model=dict[str, str])
def update_topic_progress(payload: UpdateTopicProgressRequest) -> dict[str, str]:
    """Explicitly update topic status in local SQLite progress storage."""
    with get_connection(DB_PATH) as conn:
        if payload.status == "completed":
            conn.execute(
                """
                INSERT INTO topic_progress (topic_id, status, completed_at, updated_at)
                VALUES (?, 'completed', datetime('now'), datetime('now'))
                ON CONFLICT(topic_id) DO UPDATE SET
                    status = 'completed',
                    completed_at = COALESCE(topic_progress.completed_at, datetime('now')),
                    updated_at = datetime('now')
                """,
                (payload.topic_id,),
            )
        else:
            conn.execute(
                """
                INSERT INTO topic_progress (topic_id, status, completed_at, updated_at)
                VALUES (?, ?, NULL, datetime('now'))
                ON CONFLICT(topic_id) DO UPDATE SET
                    status = excluded.status,
                    completed_at = NULL,
                    updated_at = datetime('now')
                """,
                (payload.topic_id, payload.status),
            )
    return {"topic_id": payload.topic_id, "status": payload.status}
