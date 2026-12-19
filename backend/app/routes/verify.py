"""Verification and Math Scratchpad SymPy action endpoints."""

from __future__ import annotations

import json
from typing import Any, Literal, cast

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import CONTENT_DIR, DB_PATH
from app.db.database import get_connection
from app.engines.contracts import VerificationResult
from app.engines.geometry_verifier import GeometryMode, verify_geometry
from app.engines.lean_verifier import LeanMode, get_lean_status, verify_lean
from app.engines.sympy_verifier import MathAction, MathMode, run_math_action, verify_math
from app.routes.exercises import load_raw_topic_exercises

router = APIRouter(prefix="/api/verify", tags=["verify"])

SYMPY_MODES: set[str] = {
    "symbolic_equiv",
    "antiderivative",
    "equation_set",
    "matrix_equiv",
    "numeric_tol",
    "step_equiv",
}

GEOMETRY_MODES: set[str] = {
    "geometry_2d",
    "geometry_3d",
}

LEAN_MODES: set[str] = {
    "lean_proof",
    "lean_sandbox",
}


class MathVerifyRequest(BaseModel):
    """Payload for POST /api/verify/math."""

    submission: str = Field(min_length=1)
    topic_id: str | None = None
    exercise_id: str | None = None
    mode: MathMode | None = None
    expected: dict[str, Any] | None = None
    previous_step: str | None = None
    record_attempt: bool = True


class MathActionRequest(BaseModel):
    """Payload for POST /api/verify/math/action (Math Scratchpad quick actions)."""

    action: MathAction
    expression: str = Field(min_length=1)
    variable: str = "x"


class MathActionResponse(BaseModel):
    """Result returned for a Math Scratchpad SymPy quick action."""

    status: Literal["ok", "error"]
    action: MathAction
    result_latex: str
    result_text: str
    feedback: str


class GeometryVerifyRequest(BaseModel):
    """Payload for POST /api/verify/geometry."""

    snapshot: dict[str, Any] = Field(default_factory=dict)
    topic_id: str | None = None
    exercise_id: str | None = None
    mode: GeometryMode | None = None
    expected: dict[str, Any] | None = None
    record_attempt: bool = True


class LeanVerifyRequest(BaseModel):
    """Payload for POST /api/verify/lean."""

    code: str = Field(min_length=1)
    topic_id: str | None = None
    exercise_id: str | None = None
    mode: LeanMode = "lean_proof"
    expected: dict[str, Any] | None = None
    inspect_only: bool = False
    record_attempt: bool = True


def _record_exercise_attempt(
    topic_id: str,
    exercise_id: str,
    difficulty: int,
    mode: str,
    submission: Any,
    result: VerificationResult,
    total_topic_exercises: int,
) -> None:
    """Persist attempt to SQLite and automatically update topic_progress status."""
    with get_connection(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO exercise_attempts
                (topic_id, exercise_id, difficulty, mode, passed, submission_json, feedback_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                topic_id,
                exercise_id,
                difficulty,
                mode,
                1 if result.passed else 0,
                json.dumps({"submission": submission}, ensure_ascii=False),
                result.model_dump_json(),
            ),
        )

        solved_row = conn.execute(
            """
            SELECT COUNT(DISTINCT exercise_id) AS solved_cnt
            FROM exercise_attempts
            WHERE topic_id = ? AND passed = 1
            """,
            (topic_id,),
        ).fetchone()
        solved_cnt = int(solved_row["solved_cnt"]) if solved_row else 0

        if total_topic_exercises > 0 and solved_cnt >= total_topic_exercises:
            conn.execute(
                """
                INSERT INTO topic_progress (topic_id, status, completed_at, updated_at)
                VALUES (?, 'completed', datetime('now'), datetime('now'))
                ON CONFLICT(topic_id) DO UPDATE SET
                    status = 'completed',
                    completed_at = COALESCE(topic_progress.completed_at, datetime('now')),
                    updated_at = datetime('now')
                """,
                (topic_id,),
            )
        else:
            conn.execute(
                """
                INSERT INTO topic_progress (topic_id, status, updated_at)
                VALUES (?, 'in_progress', datetime('now'))
                ON CONFLICT(topic_id) DO UPDATE SET
                    status = CASE
                        WHEN topic_progress.status = 'completed' THEN 'completed'
                        ELSE 'in_progress'
                    END,
                    updated_at = datetime('now')
                """,
                (topic_id,),
            )


@router.post("/math", response_model=VerificationResult)
def verify_math_endpoint(payload: MathVerifyRequest) -> VerificationResult:
    """Verify an exercise answer or a scratchpad algebraic step via SymPy."""
    if payload.topic_id and payload.exercise_id:
        _, raw_exercises = load_raw_topic_exercises(payload.topic_id, CONTENT_DIR)
        exercise = next(
            (item for item in raw_exercises if item.get("id") == payload.exercise_id),
            None,
        )
        if exercise is None:
            raise HTTPException(
                status_code=404,
                detail=f"Exercise '{payload.exercise_id}' not found in '{payload.topic_id}'.",
            )

        mode_str = str(exercise["mode"])
        if mode_str not in SYMPY_MODES:
            raise HTTPException(
                status_code=400,
                detail=f"Exercise mode '{mode_str}' is not handled by SymPy verifier.",
            )

        result = verify_math(
            mode=cast(MathMode, mode_str),
            submission=payload.submission,
            expected=dict(exercise["expected"]),
            previous_step=payload.previous_step,
        )
        if payload.record_attempt:
            _record_exercise_attempt(
                topic_id=payload.topic_id,
                exercise_id=payload.exercise_id,
                difficulty=int(exercise["difficulty"]),
                mode=mode_str,
                submission=payload.submission,
                result=result,
                total_topic_exercises=len(raw_exercises),
            )
        return result

    if payload.mode is None:
        raise HTTPException(
            status_code=400,
            detail="Provide either (topic_id, exercise_id) or an explicit mode.",
        )

    return verify_math(
        mode=payload.mode,
        submission=payload.submission,
        expected=payload.expected or {},
        previous_step=payload.previous_step,
    )


@router.post("/math/action", response_model=MathActionResponse)
def math_action_endpoint(payload: MathActionRequest) -> MathActionResponse:
    """Run a SymPy quick action (simplify, diff, integrate, solve, approx) for Math Scratchpad."""
    outcome = run_math_action(
        action=payload.action,
        expression=payload.expression,
        variable=payload.variable,
    )
    return MathActionResponse(**outcome)


@router.post("/geometry", response_model=VerificationResult)
def verify_geometry_endpoint(payload: GeometryVerifyRequest) -> VerificationResult:
    """Verify a 2D JSXGraph or 3D scene snapshot against geometric invariants."""
    if payload.topic_id and payload.exercise_id:
        _, raw_exercises = load_raw_topic_exercises(payload.topic_id, CONTENT_DIR)
        exercise = next(
            (item for item in raw_exercises if item.get("id") == payload.exercise_id),
            None,
        )
        if exercise is None:
            raise HTTPException(
                status_code=404,
                detail=f"Exercise '{payload.exercise_id}' not found in '{payload.topic_id}'.",
            )

        mode_str = str(exercise["mode"])
        if mode_str not in GEOMETRY_MODES:
            raise HTTPException(
                status_code=400,
                detail=f"Exercise mode '{mode_str}' is not handled by Geometry verifier.",
            )

        result = verify_geometry(
            mode=cast(GeometryMode, mode_str),
            snapshot=payload.snapshot,
            expected=dict(exercise["expected"]),
        )
        if payload.record_attempt:
            _record_exercise_attempt(
                topic_id=payload.topic_id,
                exercise_id=payload.exercise_id,
                difficulty=int(exercise["difficulty"]),
                mode=mode_str,
                submission=payload.snapshot,
                result=result,
                total_topic_exercises=len(raw_exercises),
            )
        return result

    if payload.mode is None:
        raise HTTPException(
            status_code=400,
            detail="Provide either (topic_id, exercise_id) or an explicit geometry mode.",
        )

    return verify_geometry(
        mode=payload.mode,
        snapshot=payload.snapshot,
        expected=payload.expected or {},
    )


@router.get("/lean/status")
def lean_status_endpoint() -> dict[str, Any]:
    """Report local Lean 4 (`lake` / `lean`) availability and install guidance."""
    return get_lean_status()


@router.post("/lean", response_model=VerificationResult)
async def verify_lean_endpoint(payload: LeanVerifyRequest) -> VerificationResult:
    """Verify a Lean 4 formal proof exercise or sandbox snippet via `lake env lean --json`."""
    if payload.topic_id and payload.exercise_id:
        _, raw_exercises = load_raw_topic_exercises(payload.topic_id, CONTENT_DIR)
        exercise = next(
            (item for item in raw_exercises if item.get("id") == payload.exercise_id),
            None,
        )
        if exercise is None:
            raise HTTPException(
                status_code=404,
                detail=f"Exercise '{payload.exercise_id}' not found in '{payload.topic_id}'.",
            )

        mode_str = str(exercise["mode"])
        if mode_str not in LEAN_MODES:
            raise HTTPException(
                status_code=400,
                detail=f"Exercise mode '{mode_str}' is not handled by Lean 4 verifier.",
            )

        result = await verify_lean(
            code=payload.code,
            mode=cast(LeanMode, mode_str),
            expected=dict(exercise.get("expected", {})),
            inspect_only=payload.inspect_only,
        )
        if payload.record_attempt and not payload.inspect_only and result.status != "unavailable":
            _record_exercise_attempt(
                topic_id=payload.topic_id,
                exercise_id=payload.exercise_id,
                difficulty=int(exercise["difficulty"]),
                mode=mode_str,
                submission=payload.code,
                result=result,
                total_topic_exercises=len(raw_exercises),
            )
        return result

    return await verify_lean(
        code=payload.code,
        mode=payload.mode,
        expected=payload.expected or {},
        inspect_only=payload.inspect_only,
    )
