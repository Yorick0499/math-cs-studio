"""Unit and API tests for SymPy verifier, quick actions, progress mastery, and scratchpads."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.db.database import init_db
from app.engines.sympy_verifier import run_math_action, verify_math
from app.main import app
from app.routes import progress as progress_route
from app.routes import scratchpads as scratchpads_route
from app.routes import verify as verify_route


def test_symbolic_equiv_latex_and_plain() -> None:
    res_ok = verify_math("symbolic_equiv", r"\frac{x + 7}{4}", {"expression": "(x + 7)/4"})
    assert res_ok.status == "ok"
    assert res_ok.passed is True

    res_greek = verify_math("symbolic_equiv", r"\frac{\varepsilon}{5}", {"expression": "eps/5"})
    assert res_greek.passed is True

    res_trig = verify_math("symbolic_equiv", r"2\sin(x)\cos(x)", {"expression": "sin(2*x)"})
    assert res_trig.passed is True

    res_bad = verify_math("symbolic_equiv", r"\frac{x - 7}{4}", {"expression": "(x + 7)/4"})
    assert res_bad.passed is False


def test_antiderivative_handles_constant_c() -> None:
    res_plain = verify_math("antiderivative", "x^3 + C", {"integrand": "3*x**2", "variable": "x"})
    assert res_plain.passed is True

    res_const = verify_math("antiderivative", "x^3 + 42", {"integrand": "3*x**2", "variable": "x"})
    assert res_const.passed is True

    res_wrong = verify_math("antiderivative", "3x^2 + C", {"integrand": "3*x**2", "variable": "x"})
    assert res_wrong.passed is False


def test_equation_set_order_independent() -> None:
    res_ok = verify_math("equation_set", r"x = 2, x = -2", {"solutions": ["-2", "2"]})
    assert res_ok.passed is True

    res_set = verify_math("equation_set", r"\{-2, 2\}", {"solutions": ["2", "-2"]})
    assert res_set.passed is True

    res_missing = verify_math("equation_set", "2", {"solutions": ["-2", "2"]})
    assert res_missing.passed is False


def test_matrix_equiv_latex_and_list() -> None:
    latex_mat = r"\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}"
    res_ok = verify_math("matrix_equiv", latex_mat, {"matrix": [[1, 2], [3, 4]]})
    assert res_ok.passed is True

    res_wrong_entry = verify_math("matrix_equiv", latex_mat, {"matrix": [[1, 2], [3, 5]]})
    assert res_wrong_entry.passed is False

    res_wrong_shape = verify_math("matrix_equiv", "[[1, 2]]", {"matrix": [[1, 2], [3, 4]]})
    assert res_wrong_shape.passed is False


def test_numeric_tol_fractions_and_rejection() -> None:
    res_frac = verify_math("numeric_tol", r"\frac{1}{4}", {"value": 0.25, "tol": 1e-6})
    assert res_frac.passed is True

    res_sym = verify_math("numeric_tol", "x + 1", {"value": 2.0, "tol": 1e-6})
    assert res_sym.passed is False

    res_far = verify_math("numeric_tol", "0.3", {"value": 0.25, "tol": 1e-6})
    assert res_far.passed is False


def test_step_equiv_expressions_and_equations() -> None:
    expr_ok = verify_math("step_equiv", "x^2 + 2x + 1", {}, previous_step="(x + 1)^2")
    assert expr_ok.passed is True

    expr_bad = verify_math("step_equiv", "x^2 + 1", {}, previous_step="(x + 1)^2")
    assert expr_bad.passed is False

    eq_ok = verify_math("step_equiv", "x + 2 = 5", {}, previous_step="2x + 4 = 10")
    assert eq_ok.passed is True

    eq_bad = verify_math("step_equiv", "x + 2 = 6", {}, previous_step="2x + 4 = 10")
    assert eq_bad.passed is False


def test_math_scratchpad_quick_actions() -> None:
    simp = run_math_action("simplify", "(x^2 - 1)/(x - 1)")
    assert simp["status"] == "ok"
    assert "x + 1" in simp["result_text"]

    deriv = run_math_action("diff", "3x^4 - 2x + 7", "x")
    assert deriv["status"] == "ok"
    assert "12*x**3 - 2" in deriv["result_text"]

    integ = run_math_action("integrate", "3x^2", "x")
    assert integ["status"] == "ok"
    assert "+ C" in integ["result_latex"]

    solved = run_math_action("solve", "x^2 - 9 = 0", "x")
    assert solved["status"] == "ok"
    assert "-3" in solved["result_text"] and "3" in solved["result_text"]

    approx = run_math_action("approx", r"\sqrt{2}")
    assert approx["status"] == "ok"
    assert approx["result_text"].startswith("1.4142")


def test_workbench_progress_and_scratchpad_api_flow(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    test_db = tmp_path / "m2_test.db"
    init_db(test_db)
    monkeypatch.setattr(verify_route, "DB_PATH", test_db)
    monkeypatch.setattr(progress_route, "DB_PATH", test_db)
    monkeypatch.setattr(scratchpads_route, "DB_PATH", test_db)

    with TestClient(app) as client:
        # 1. Fetch exercises for topic & section
        ex_resp = client.get("/api/exercises/math/algebra/functions-intro")
        assert ex_resp.status_code == 200
        exercises = ex_resp.json()
        assert len(exercises) == 3

        sec_resp = client.get("/api/exercises?domain=math&section=calculus")
        assert sec_resp.status_code == 200
        assert len(sec_resp.json()) >= 3

        # 2. Submit a correct exercise answer and verify SQLite progress mastery updates
        verify_resp = client.post(
            "/api/verify/math",
            json={
                "topic_id": "math/algebra/functions-intro",
                "exercise_id": "func-01",
                "submission": "6t - 2",
            },
        )
        assert verify_resp.status_code == 200
        assert verify_resp.json()["passed"] is True

        prog_resp = client.get("/api/progress")
        assert prog_resp.status_code == 200
        prog = prog_resp.json()
        topic_prog = prog["topics"]["math/algebra/functions-intro"]
        assert topic_prog["status"] == "in_progress"
        assert topic_prog["solved"] == 1
        assert topic_prog["tiers"]["1"]["solved"] == 1
        assert "func-01" in topic_prog["solved_exercise_ids"]

        # 3. Direct scratchpad step check + quick action
        step_resp = client.post(
            "/api/verify/math",
            json={
                "mode": "step_equiv",
                "previous_step": "3(2t + 1) - 5",
                "submission": "6t - 2",
            },
        )
        assert step_resp.status_code == 200
        assert step_resp.json()["passed"] is True

        act_resp = client.post(
            "/api/verify/math/action",
            json={"action": "diff", "expression": "x^3", "variable": "x"},
        )
        assert act_resp.status_code == 200
        assert act_resp.json()["status"] == "ok"

        # 4. Scratchpad persistence round-trip
        scope_path = "/api/scratchpads/exercise/math/algebra/functions-intro::func-01"
        empty_sp = client.get(f"{scope_path}?domain=math")
        assert empty_sp.status_code == 200
        assert empty_sp.json()["content"] == {}

        saved_sp = client.put(
            scope_path,
            json={
                "domain": "math",
                "language": "latex",
                "content": {"cells": [{"id": "c1", "latex": "3(2t+1)-5"}]},
            },
        )
        assert saved_sp.status_code == 200
        assert saved_sp.json()["content"]["cells"][0]["latex"] == "3(2t+1)-5"

        reloaded_sp = client.get(f"{scope_path}?domain=math")
        assert reloaded_sp.status_code == 200
        assert reloaded_sp.json()["content"]["cells"][0]["latex"] == "3(2t+1)-5"
