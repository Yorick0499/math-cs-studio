"""Unit, mocked-subprocess, graceful-degradation & guardrail tests for Lean 4 Proof Engine."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import SUBPROCESS_SEMAPHORE_LIMIT
from app.db.database import init_db
from app.engines.lean_verifier import (
    check_no_sorry,
    check_theorem_signature,
    get_lean_semaphore,
    get_lean_status,
    parse_lean_json_output,
    strip_lean_comments,
    verify_lean,
)
from app.main import app


def test_strip_comments_and_no_sorry_checks() -> None:
    code_with_comment_sorry = """
    -- Do not use sorry here!
    /- nested /- sorry admit axiom -/ comment -/
    theorem add_zero_right (n : Nat) : n + 0 = n := by
      rfl
    """
    stripped = strip_lean_comments(code_with_comment_sorry)
    assert "sorry" not in stripped
    ok, found = check_no_sorry(code_with_comment_sorry)
    assert ok is True
    assert found == []

    code_with_real_sorry = """
    theorem bad (n : Nat) : n + 0 = n := by
      sorry
    """
    ok_bad, found_bad = check_no_sorry(code_with_real_sorry)
    assert ok_bad is False
    assert "sorry" in found_bad

    ok_axiom, found_axiom = check_no_sorry("axiom cheat : False")
    assert ok_axiom is False
    assert "axiom" in found_axiom


def test_theorem_signature_and_forbidden_tactics() -> None:
    expected = {
        "theorem_name": "and_comm_ex",
        "theorem_signature": "theorem and_comm_ex (P Q : Prop) : P ∧ Q → Q ∧ P",
        "forbidden_tactics": ["decide"],
    }
    valid_code = """
    theorem   and_comm_ex   (P Q : Prop) :
      P ∧ Q → Q ∧ P := by
      intro h
      cases h with
      | intro hp hq => exact ⟨hq, hp⟩
    """
    sig_ok, _ = check_theorem_signature(valid_code, expected)
    assert sig_ok is True

    weakened_code = """
    theorem and_comm_ex (P Q : Prop) : True := by
      trivial
    """
    sig_weak, msg = check_theorem_signature(weakened_code, expected)
    assert sig_weak is False
    assert "sygnatury" in msg.lower()

    cheating_tactic = """
    theorem and_comm_ex (P Q : Prop) : P ∧ Q → Q ∧ P := by
      decide
    """
    sig_forbid, msg_forbid = check_theorem_signature(cheating_tactic, expected)
    assert sig_forbid is False
    assert "decide" in msg_forbid


def test_parse_lean_json_output_and_tactic_states() -> None:
    goal_payload = json.dumps(
        {
            "severity": "error",
            "pos": {"line": 4, "column": 2},
            "data": "unsolved goals\ncase intro\nP Q : Prop\nhp : P\nhq : Q\n⊢ Q ∧ P",
        }
    )
    warn_payload = json.dumps(
        {
            "severity": "warning",
            "pos": {"line": 2, "column": 0},
            "data": "declaration uses 'sorry'",
        }
    )
    diagnostics, states = parse_lean_json_output(f"{warn_payload}\n{goal_payload}\n")
    assert len(diagnostics) == 2
    assert diagnostics[0].severity == "warning"
    assert diagnostics[1].severity == "error"
    assert diagnostics[1].line == 4
    assert len(states) == 1
    assert states[0]["line"] == 4
    assert states[0]["goals"][0]["case"] == "case intro"
    assert "hp : P" in states[0]["goals"][0]["hypotheses"]
    assert states[0]["goals"][0]["goal"] == "⊢ Q ∧ P"


def test_graceful_degradation_when_lean_unavailable(monkeypatch) -> None:
    monkeypatch.setattr("app.engines.lean_verifier.resolve_lean_command", lambda *_a, **_kw: None)

    status = get_lean_status()
    assert status["available"] is False
    assert "elan" in status["install_command"]

    result = asyncio.run(
        verify_lean(
            code="theorem add_zero_right_ex (n : Nat) : n + 0 = n := by rfl",
            mode="lean_proof",
            expected={"theorem_signature": "theorem add_zero_right_ex (n : Nat) : n + 0 = n"},
        )
    )
    assert result.engine == "lean"
    assert result.status == "unavailable"
    assert result.passed is False
    assert result.details["lean_available"] is False
    assert result.details["static_checks"]["no_sorry"] is True
    assert result.details["static_checks"]["signature_ok"] is True

    client = TestClient(app)
    status_resp = client.get("/api/verify/lean/status")
    assert status_resp.status_code == 200
    assert status_resp.json()["available"] is False

    verify_resp = client.post(
        "/api/verify/lean",
        json={
            "topic_id": "math/foundations/logic-lean4",
            "exercise_id": "lean-01",
            "code": "theorem add_zero_right_ex (n : Nat) : n + 0 = n := by rfl",
        },
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["status"] == "unavailable"


def _write_fake_lean_driver(script_path: Path) -> Path:
    """Create a tiny Python script behaving like `lean --json <file>` for deterministic tests."""
    script_path.write_text(
        """
import json, sys, time
from pathlib import Path

code = Path(sys.argv[-1]).read_text(encoding="utf-8")
if "SLEEP_FOREVER" in code:
    time.sleep(5)
    sys.exit(0)
if "sorry" in code:
    print(json.dumps({
        "severity": "warning",
        "pos": {"line": 3, "column": 2},
        "data": "declaration uses 'sorry'",
    }))
    print(json.dumps({
        "severity": "information",
        "pos": {"line": 3, "column": 2},
        "data": "unsolved goals\\nn : Nat\\n⊢ n + 0 = n",
    }))
    sys.exit(0)
if "WRONG_TACTIC" in code:
    print(json.dumps({
        "severity": "error",
        "pos": {"line": 3, "column": 2},
        "data": "unsolved goals\\nn : Nat\\n⊢ n + 0 = n",
    }))
    sys.exit(1)
sys.exit(0)
""".strip()
        + "\n",
        encoding="utf-8",
    )
    return script_path


def test_verify_lean_with_mocked_toolchain_and_progress(tmp_path: Path, monkeypatch) -> None:
    fake_driver = _write_fake_lean_driver(tmp_path / "fake_lean.py")
    monkeypatch.setattr(
        "app.engines.lean_verifier.resolve_lean_command",
        lambda *_a, **_kw: ([sys.executable, str(fake_driver)], str(fake_driver)),
    )

    db_file = tmp_path / "test_lean_progress.db"
    init_db(db_file)
    monkeypatch.setattr("app.routes.verify.DB_PATH", db_file)
    monkeypatch.setattr("app.routes.progress.DB_PATH", db_file)

    client = TestClient(app)

    # 1. Valid proof passes and records mastery in SQLite
    ok_resp = client.post(
        "/api/verify/lean",
        json={
            "topic_id": "math/foundations/logic-lean4",
            "exercise_id": "lean-01",
            "code": "theorem add_zero_right_ex (n : Nat) : n + 0 = n := by\n  rfl\n",
        },
    )
    assert ok_resp.status_code == 200
    ok_data = ok_resp.json()
    assert ok_data["status"] == "ok"
    assert ok_data["passed"] is True

    prog = client.get("/api/progress").json()
    assert "lean-01" in prog["topics"]["math/foundations/logic-lean4"]["solved_exercise_ids"]

    # 2. Proof with `sorry` is rejected in exercise verification mode
    sorry_resp = client.post(
        "/api/verify/lean",
        json={
            "topic_id": "math/foundations/logic-lean4",
            "exercise_id": "lean-01",
            "code": "theorem add_zero_right_ex (n : Nat) : n + 0 = n := by\n  sorry\n",
        },
    )
    assert sorry_resp.status_code == 200
    assert sorry_resp.json()["passed"] is False

    # 3. `inspect_only=True` surfaces Tactic State Infoview goals even with `sorry`
    inspect_resp = client.post(
        "/api/verify/lean",
        json={
            "topic_id": "math/foundations/logic-lean4",
            "exercise_id": "lean-01",
            "code": "theorem add_zero_right_ex (n : Nat) : n + 0 = n := by\n  sorry\n",
            "inspect_only": True,
        },
    )
    assert inspect_resp.status_code == 200
    inspect_data = inspect_resp.json()
    assert inspect_data["passed"] is False
    assert len(inspect_data["details"]["tactic_states"]) == 1
    assert inspect_data["details"]["tactic_states"][0]["goals"][0]["goal"] == "⊢ n + 0 = n"

    # 4. Compiler error returns failed status + structured diagnostics
    err_resp = client.post(
        "/api/verify/lean",
        json={
            "topic_id": "math/foundations/logic-lean4",
            "exercise_id": "lean-01",
            "code": "theorem add_zero_right_ex (n : Nat) : n + 0 = n := by\n  WRONG_TACTIC\n",
        },
    )
    assert err_resp.status_code == 200
    assert err_resp.json()["passed"] is False
    assert err_resp.json()["status"] == "failed"
    assert len(err_resp.json()["diagnostics"]) >= 1

    # 5. Timeout handling kills runaway subprocess cleanly
    timeout_res = asyncio.run(
        verify_lean(
            code="-- SLEEP_FOREVER\ntheorem t : True := by trivial",
            mode="lean_sandbox",
            timeout_seconds=1,
        )
    )
    assert timeout_res.status == "timeout"
    assert timeout_res.passed is False


def test_lean_template_hydration_and_hardware_guardrails() -> None:
    client = TestClient(app)
    resp = client.get("/api/exercises/math/foundations/logic-lean4")
    assert resp.status_code == 200
    exercises = resp.json()
    assert len(exercises) == 4
    assert all(ex["mode"] == "lean_proof" for ex in exercises)
    assert all("theorem " in ex["workspace"]["template"] for ex in exercises)

    # Guardrail 1: Core Lean 4 only — never auto-download Mathlib
    repo_root = Path(__file__).resolve().parents[2]
    lakefile = (repo_root / "lean-workspace" / "lakefile.toml").read_text(encoding="utf-8").lower()
    assert "mathlib" not in lakefile

    # Guardrail 2: Concurrency semaphore limit is strictly 2
    assert SUBPROCESS_SEMAPHORE_LIMIT == 2
    assert get_lean_semaphore()._value == 2

    # Guardrail 3: Frontend Monaco & Lean panels are strictly lazy-loaded and local-first
    workbench = (
        repo_root / "frontend" / "src" / "components" / "workbench" / "ExerciseWorkbench.tsx"
    ).read_text(encoding="utf-8")
    assert "LeanProofWorkspace = lazy(" in workbench

    drawer = (
        repo_root / "frontend" / "src" / "components" / "workbench" / "MathScratchpadDrawer.tsx"
    ).read_text(encoding="utf-8")
    assert "ScratchpadLeanSandbox = lazy(" in drawer

    monaco_wrapper = (
        repo_root / "frontend" / "src" / "components" / "editor" / "MonacoCodeEditor.tsx"
    ).read_text(encoding="utf-8")
    assert "loader.config({ monaco })" in monaco_wrapper
    assert "cdn.jsdelivr.net" not in monaco_wrapper
