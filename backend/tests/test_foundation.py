"""M0 foundation tests: API health, SQLite schema, engine contracts, and content validation."""

from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
from pathlib import Path
from types import ModuleType

import pytest
from fastapi.testclient import TestClient

from app.config import SUBPROCESS_SEMAPHORE_LIMIT
from app.db.database import get_connection, init_db
from app.engines.contracts import (
    ExecutionResult,
    VerificationResult,
    create_subprocess_semaphore,
)
from app.main import app

ROOT_DIR = Path(__file__).resolve().parents[2]


def _load_script(script_name: str) -> ModuleType:
    path = ROOT_DIR / "scripts" / script_name
    spec = importlib.util.spec_from_file_location(script_name.removesuffix(".py"), path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_api_health_and_manifest() -> None:
    with TestClient(app) as client:
        resp = client.get("/api/health")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert body["service"] == "math-cs-studio"

        manifest_resp = client.get("/api/manifest")
        assert manifest_resp.status_code == 200
        manifest = manifest_resp.json()
        assert manifest["schema_version"] == 1
        assert "sections" in manifest
        assert "topics" in manifest


def test_sqlite_schema_and_constraints(tmp_path: Path) -> None:
    db_file = tmp_path / "test_progress.db"
    init_db(db_file)
    assert db_file.exists()

    with get_connection(db_file) as conn:
        conn.execute(
            "INSERT INTO topic_progress (topic_id, status) VALUES (?, ?)",
            ("math/calculus/derivatives", "in_progress"),
        )
        conn.execute(
            """
            INSERT INTO exercise_attempts
                (topic_id, exercise_id, difficulty, mode, passed, submission_json, feedback_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "math/calculus/derivatives",
                "deriv-01",
                2,
                "symbolic_equiv",
                1,
                json.dumps({"latex": "2x"}),
                json.dumps({"passed": True}),
            ),
        )
        conn.execute(
            """
            INSERT INTO scratchpads (scope_type, scope_id, domain, language, content_json)
            VALUES (?, ?, ?, ?, ?)
            """,
            ("exercise", "deriv-01", "math", "latex", json.dumps({"cells": []})),
        )

        # Invalid difficulty (tier 5) must fail CHECK constraint
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO exercise_attempts
                    (topic_id, exercise_id, difficulty, mode, passed,
                     submission_json, feedback_json)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                ("math/calculus/derivatives", "deriv-02", 5, "symbolic_equiv", 0, "{}", "{}"),
            )

        # Duplicate (scope_type, scope_id, domain) must violate UNIQUE constraint
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO scratchpads (scope_type, scope_id, domain, language, content_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                ("exercise", "deriv-01", "math", "latex", "{}"),
            )


def test_engine_contracts_and_semaphore() -> None:
    vr = VerificationResult(engine="sympy", mode="symbolic_equiv", status="ok", passed=True)
    assert vr.passed is True
    assert vr.diagnostics == []

    er = ExecutionResult(runtime="python", status="ok", exit_code=0, stdout="42\n")
    assert er.exit_code == 0
    assert er.truncated is False

    sem = create_subprocess_semaphore()
    assert sem._value == SUBPROCESS_SEMAPHORE_LIMIT == 2


def _write_sample_topic(
    base_dir: Path, topic_id: str, prereqs: list[str], extra_mdx: str = ""
) -> None:
    topic_dir = base_dir / "math" / "calculus" / topic_id.split("/")[-1]
    topic_dir.mkdir(parents=True, exist_ok=True)
    (topic_dir / "meta.yaml").write_text(
        f"""id: {topic_id}
title: Przykładowy temat (Sample Topic)
domain: math
section: calculus
order: 1
summary: Krótki opis tematu do testu walidacji.
prerequisites: {json.dumps(prereqs)}
estimated_minutes: 30
tags: [analiza]
""",
        encoding="utf-8",
    )
    (topic_dir / "theory.mdx").write_text(
        f"""<Motivation>Dlaczego badamy $f'(x)$?</Motivation>
<Intuition>Nachylenie stycznej $$m = \\frac{{\\Delta y}}{{\\Delta x}}$$.</Intuition>
<FormalDef>Dla każdego $\\varepsilon > 0$ istnieje $\\delta > 0$.</FormalDef>
<Pitfall>Funkcja $|x|$ nie jest różniczkowalna w $0$.</Pitfall>
<WorkedExample>Oblicz pochodną $x^2$.</WorkedExample>
{extra_mdx}
""",
        encoding="utf-8",
    )
    (topic_dir / "exercises.yaml").write_text(
        """exercises:
  - id: ex-01
    title: Pochodna podstawowa
    difficulty: 1
    mode: symbolic_equiv
    estimated_minutes: 3
    concepts: [pochodna]
    prompt_mdx: "Oblicz pochodną $f(x) = x^2$."
    hints:
      - "Użyj reguły potęgowej."
      - "Pochodna $x^n$ to $nx^{n-1}$."
    solution_mdx: "Otrzymujemy $f'(x) = 2x$."
    expected:
      expression: "2*x"
    regression:
      pass_cases: ["2x"]
      fail_cases: ["x^2"]
""",
        encoding="utf-8",
    )


def test_content_validator_and_manifest_builder(tmp_path: Path) -> None:
    validator = _load_script("validate_content.py")
    builder = _load_script("build_manifest.py")

    # 1. Valid 2-topic acyclic DAG
    valid_root = tmp_path / "valid"
    _write_sample_topic(valid_root, "math/calculus/limits", [])
    _write_sample_topic(valid_root, "math/calculus/derivatives", ["math/calculus/limits"])

    errors, topic_count, exercise_count = validator.validate_content_dir(valid_root)
    assert errors == []
    assert topic_count == 2
    assert exercise_count == 2

    manifest = builder.build_manifest(valid_root)
    assert manifest["stats"]["total_topics"] == 2
    assert manifest["stats"]["total_exercises"] == 2
    assert manifest["stats"]["tier_totals"]["1"] == 2

    # 2. Cyclic DAG must be caught
    cyclic_root = tmp_path / "cyclic"
    _write_sample_topic(cyclic_root, "math/calculus/a", ["math/calculus/b"])
    _write_sample_topic(cyclic_root, "math/calculus/b", ["math/calculus/a"])
    cycle_errors, _, _ = validator.validate_content_dir(cyclic_root)
    assert any("cycle" in err.lower() for err in cycle_errors)

    # 3. Unclosed KaTeX delimiter must be caught
    bad_katex_root = tmp_path / "bad_katex"
    _write_sample_topic(bad_katex_root, "math/calculus/bad", [], extra_mdx="Błędny wzór $x + 1")
    katex_errors, _, _ = validator.validate_content_dir(bad_katex_root)
    assert any("unclosed inline math" in err.lower() for err in katex_errors)
