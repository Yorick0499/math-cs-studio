"""Automated curriculum regression suite across SymPy, Geometry, Lean 4, and Code engines."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, cast

import pytest
import yaml
from fastapi.testclient import TestClient

from app.config import CONTENT_DIR
from app.engines.code_runner.registry import RuntimeKey, resolve_cpp_compiler
from app.engines.code_runner.sandbox import evaluate_code_expectations, execute_code
from app.engines.geometry_verifier import GeometryMode, verify_geometry
from app.engines.lean_verifier import check_no_sorry, check_theorem_signature
from app.engines.sympy_verifier import MathMode, verify_math
from app.main import app
from app.routes.code import CODE_MODE_TO_RUNTIME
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


def _collect_code_regression_cases() -> (
    list[tuple[str, str, RuntimeKey, dict[str, Any], str, bool]]
):
    """Discover all coding exercises under content/ and expand pass/fail code cases."""
    cases: list[tuple[str, str, RuntimeKey, dict[str, Any], str, bool]] = []
    for ex_file in sorted(CONTENT_DIR.rglob("exercises.yaml")):
        rel_topic = ex_file.parent.relative_to(CONTENT_DIR).as_posix()
        raw = yaml.safe_load(ex_file.read_text(encoding="utf-8")) or {}
        for exercise in raw.get("exercises", []):
            mode = str(exercise.get("mode", ""))
            runtime = CODE_MODE_TO_RUNTIME.get(mode)
            if runtime is None:
                continue
            ex_id = str(exercise["id"])
            expected = dict(exercise.get("expected", {}))
            regression = exercise.get("regression") or {}
            for pass_code in regression.get("pass_cases", []):
                cases.append((rel_topic, ex_id, runtime, expected, str(pass_code), True))
            for fail_code in regression.get("fail_cases", []):
                cases.append((rel_topic, ex_id, runtime, expected, str(fail_code), False))
    return cases


def _collect_lean_regression_cases() -> list[tuple[str, str, dict[str, Any], str, bool]]:
    """Discover all Lean 4 proof exercises under content/ and expand static pass/fail cases."""
    cases: list[tuple[str, str, dict[str, Any], str, bool]] = []
    for ex_file in sorted(CONTENT_DIR.rglob("exercises.yaml")):
        rel_topic = ex_file.parent.relative_to(CONTENT_DIR).as_posix()
        raw = yaml.safe_load(ex_file.read_text(encoding="utf-8")) or {}
        for exercise in raw.get("exercises", []):
            if str(exercise.get("mode", "")) != "lean_proof":
                continue
            ex_id = str(exercise["id"])
            expected = dict(exercise.get("expected", {}))
            regression = exercise.get("regression") or {}
            for pass_proof in regression.get("pass_cases", []):
                cases.append((rel_topic, ex_id, expected, str(pass_proof), True))
            for fail_proof in regression.get("fail_cases", []):
                cases.append((rel_topic, ex_id, expected, str(fail_proof), False))
    return cases


REGRESSION_CASES = _collect_math_regression_cases()
GEOMETRY_REGRESSION_CASES = _collect_geometry_regression_cases()
CODE_REGRESSION_CASES = _collect_code_regression_cases()
LEAN_REGRESSION_CASES = _collect_lean_regression_cases()


def test_math_regression_cases_present() -> None:
    """Guardrail: ensure the curriculum has automated math, geometry, Lean & code regression."""
    assert len(REGRESSION_CASES) > 0, f"No SymPy regression cases found under {Path(CONTENT_DIR)}"
    assert len(GEOMETRY_REGRESSION_CASES) > 0, "No Geometry regression cases found."
    assert len(CODE_REGRESSION_CASES) > 0, "No Code regression cases found."
    assert len(LEAN_REGRESSION_CASES) > 0, "No Lean regression cases found."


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


@pytest.mark.parametrize(
    ("topic_id", "exercise_id", "runtime", "expected", "code", "should_pass"),
    CODE_REGRESSION_CASES,
    ids=[
        f"{topic}::{ex_id}::{rt}::{'PASS' if ok else 'FAIL'}::{idx}"
        for idx, (topic, ex_id, rt, _exp, _code, ok) in enumerate(CODE_REGRESSION_CASES, start=1)
    ],
)
def test_curriculum_code_regression(
    topic_id: str,
    exercise_id: str,
    runtime: RuntimeKey,
    expected: dict[str, Any],
    code: str,
    should_pass: bool,
) -> None:
    if runtime == "cpp" and resolve_cpp_compiler()[0] is None:
        pytest.skip("C++ compiler unavailable on host.")

    code_to_run = code
    if runtime == "python" and isinstance(expected.get("python_assert"), str):
        code_to_run = f"{code}\n\n{expected['python_assert']}\n"

    setup_sql = str(expected.get("setup_sql", ""))
    data_science = bool(expected.get("data_science", runtime == "python"))
    test_cases = expected.get("test_cases")

    if isinstance(test_cases, list) and test_cases:
        passed = True
        feedback = ""
        for tc in test_cases:
            exec_res = asyncio.run(
                execute_code(
                    runtime=runtime,
                    code=code_to_run,
                    stdin=str(tc.get("stdin", "")),
                    data_science=data_science,
                    setup_sql=setup_sql,
                )
            )
            ok, msg = evaluate_code_expectations(runtime, exec_res, tc)
            if not ok:
                passed = False
                feedback = msg
                break
    else:
        exec_res = asyncio.run(
            execute_code(
                runtime=runtime,
                code=code_to_run,
                stdin=str(expected.get("stdin", "")),
                data_science=data_science,
                setup_sql=setup_sql,
            )
        )
        passed, feedback = evaluate_code_expectations(runtime, exec_res, expected)

    assert passed is should_pass, (
        f"Code regression mismatch for {topic_id}/{exercise_id} ({runtime}): "
        f"expected passed={should_pass}, got {passed} ({feedback})"
    )


@pytest.mark.parametrize(
    ("topic_id", "exercise_id", "expected", "proof_code", "should_pass"),
    LEAN_REGRESSION_CASES,
    ids=[
        f"{topic}::{ex_id}::{'PASS' if ok else 'FAIL'}::{idx}"
        for idx, (topic, ex_id, _exp, _code, ok) in enumerate(LEAN_REGRESSION_CASES, start=1)
    ],
)
def test_curriculum_lean_static_regression(
    topic_id: str,
    exercise_id: str,
    expected: dict[str, Any],
    proof_code: str,
    should_pass: bool,
) -> None:
    no_sorry, _ = check_no_sorry(proof_code)
    sig_ok, sig_msg = check_theorem_signature(proof_code, expected)
    static_ok = no_sorry and sig_ok
    assert static_ok is should_pass, (
        f"Lean static regression mismatch for {topic_id}/{exercise_id}: "
        f"expected {should_pass}, got no_sorry={no_sorry}, sig_ok={sig_ok} ({sig_msg})"
    )


def test_m6_vertical_slice_dag_and_problem_set() -> None:
    """Verify M6 vertical slice topics, DAG chain, tiers, and Section Problem Set API."""
    client = TestClient(app)
    manifest = client.get("/api/manifest").json()
    by_id = {t["id"]: t for t in manifest["topics"]}

    # 3 connected Math DAG topics
    lin = by_id["math/algebra/linear-nonlinear-functions"]
    deriv = by_id["math/calculus/derivatives"]
    integ = by_id["math/calculus/integrals"]
    assert all(lin["tiers"][str(t)] >= 1 for t in (1, 2, 3, 4))
    assert "math/algebra/linear-nonlinear-functions" in deriv["prerequisites"]
    assert "math/calculus/derivatives" in integ["prerequisites"]
    assert deriv["has_lean_proofs"] is True

    # Programming Python/NumPy topic
    np_topic = by_id["programming/python/numpy-vector-analysis"]
    assert np_topic["exercise_count"] == 4
    assert all(np_topic["tiers"][str(t)] >= 1 for t in (1, 2, 3, 4))

    # Section Problem Set for calculus combines limits, derivatives, and integrals
    calc_exercises = client.get("/api/exercises?domain=math&section=calculus").json()
    modes = {e["mode"] for e in calc_exercises}
    assert {"symbolic_equiv", "antiderivative", "geometry_2d", "lean_proof"} <= modes
