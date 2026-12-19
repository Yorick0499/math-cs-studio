"""Automated math & geometry regression suite: canonical answers MUST pass, wrong MUST fail."""

from __future__ import annotations

from pathlib import Path
from typing import Any, cast

import pytest
import yaml

from app.config import CONTENT_DIR
from app.engines.geometry_verifier import GeometryMode, verify_geometry
from app.engines.sympy_verifier import MathMode, verify_math
from app.routes.verify import GEOMETRY_MODES, SYMPY_MODES


def _collect_math_regression_cases() -> list[tuple[str, str, MathMode, dict[str, Any], str, bool]]:
    """Discover all SymPy-verified exercises under content/ and expand pass/fail cases."""
    cases: list[tuple[str, str, MathMode, dict[str, Any], str, bool]] = []
    for ex_file in sorted(CONTENT_DIR.rglob("exercises.yaml")):
        rel_topic = ex_file.parent.relative_to(CONTENT_DIR).as_posix()
        raw = yaml.safe_load(ex_file.read_text(encoding="utf-8")) or {}
        for exercise in raw.get("exercises", []):
            mode = str(exercise.get("mode", ""))
            if mode not in SYMPY_MODES:
                continue
            ex_id = str(exercise["id"])
            expected = dict(exercise.get("expected", {}))
            regression = exercise.get("regression") or {}
            for pass_ans in regression.get("pass_cases", []):
                cases.append(
                    (rel_topic, ex_id, cast(MathMode, mode), expected, str(pass_ans), True)
                )
            for fail_ans in regression.get("fail_cases", []):
                cases.append(
                    (rel_topic, ex_id, cast(MathMode, mode), expected, str(fail_ans), False)
                )
    return cases


def _collect_geometry_regression_cases() -> (
    list[tuple[str, str, GeometryMode, dict[str, Any], dict[str, Any], bool]]
):
    """Discover all Geometry-verified exercises under content/ and expand pass/fail snapshots."""
    cases: list[tuple[str, str, GeometryMode, dict[str, Any], dict[str, Any], bool]] = []
    for ex_file in sorted(CONTENT_DIR.rglob("exercises.yaml")):
        rel_topic = ex_file.parent.relative_to(CONTENT_DIR).as_posix()
        raw = yaml.safe_load(ex_file.read_text(encoding="utf-8")) or {}
        for exercise in raw.get("exercises", []):
            mode = str(exercise.get("mode", ""))
            if mode not in GEOMETRY_MODES:
                continue
            ex_id = str(exercise["id"])
            expected = dict(exercise.get("expected", {}))
            regression = exercise.get("regression") or {}
            for pass_snap in regression.get("pass_cases", []):
                if isinstance(pass_snap, dict):
                    cases.append(
                        (rel_topic, ex_id, cast(GeometryMode, mode), expected, pass_snap, True)
                    )
            for fail_snap in regression.get("fail_cases", []):
                if isinstance(fail_snap, dict):
                    cases.append(
                        (rel_topic, ex_id, cast(GeometryMode, mode), expected, fail_snap, False)
                    )
    return cases


REGRESSION_CASES = _collect_math_regression_cases()
GEOMETRY_REGRESSION_CASES = _collect_geometry_regression_cases()


def test_math_regression_cases_present() -> None:
    """Guardrail: ensure the curriculum always has automated math regression coverage."""
    assert len(REGRESSION_CASES) > 0, f"No SymPy regression cases found under {Path(CONTENT_DIR)}"


@pytest.mark.parametrize(
    ("topic_id", "exercise_id", "mode", "expected", "candidate", "should_pass"),
    REGRESSION_CASES,
    ids=[
        f"{topic}::{ex_id}::{'PASS' if ok else 'FAIL'}::{cand}"
        for topic, ex_id, _mode, _exp, cand, ok in REGRESSION_CASES
    ],
)
def test_curriculum_math_regression(
    topic_id: str,
    exercise_id: str,
    mode: MathMode,
    expected: dict[str, Any],
    candidate: str,
    should_pass: bool,
) -> None:
    result = verify_math(mode=mode, submission=candidate, expected=expected)
    assert result.passed is should_pass, (
        f"Regression mismatch for {topic_id}/{exercise_id} ({mode}) "
        f"with input {candidate!r}: expected passed={should_pass}, got {result.passed} "
        f"({result.feedback})"
    )


@pytest.mark.parametrize(
    ("topic_id", "exercise_id", "mode", "expected", "snapshot", "should_pass"),
    GEOMETRY_REGRESSION_CASES,
    ids=[
        f"{topic}::{ex_id}::{'PASS' if ok else 'FAIL'}::{idx}"
        for idx, (topic, ex_id, _mode, _exp, _snap, ok) in enumerate(
            GEOMETRY_REGRESSION_CASES, start=1
        )
    ],
)
def test_curriculum_geometry_regression(
    topic_id: str,
    exercise_id: str,
    mode: GeometryMode,
    expected: dict[str, Any],
    snapshot: dict[str, Any],
    should_pass: bool,
) -> None:
    result = verify_geometry(mode=mode, snapshot=snapshot, expected=expected)
    assert result.passed is should_pass, (
        f"Geometry regression mismatch for {topic_id}/{exercise_id} ({mode}): "
        f"expected passed={should_pass}, got {result.passed} ({result.feedback})"
    )
