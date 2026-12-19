"""Unit tests for the sandboxed Code Playground engine (Python, C++, SQL) and resource limits."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import (
    SANDBOX_DEFAULT_MEMORY_MB,
    SANDBOX_MAX_MEMORY_MB,
    SANDBOX_MAX_STDOUT_BYTES,
    SUBPROCESS_SEMAPHORE_LIMIT,
)
from app.engines.code_runner.registry import detect_runtimes, resolve_cpp_compiler
from app.engines.code_runner.sandbox import (
    _clamp_limits,
    execute_code,
    get_code_semaphore,
    parse_cpp_diagnostics,
    parse_python_diagnostics,
)
from app.main import app


def test_runtimes_autodetection_and_endpoint() -> None:
    runtimes = detect_runtimes()
    ids = {r.id for r in runtimes}
    assert ids == {"python", "cpp", "sql"}

    py_rt = next(r for r in runtimes if r.id == "python")
    assert py_rt.available is True
    assert "numpy" in py_rt.capabilities
    assert "matplotlib" in py_rt.capabilities
    assert "pandas" in py_rt.capabilities

    sql_rt = next(r for r in runtimes if r.id == "sql")
    assert sql_rt.available is True

    client = TestClient(app)
    resp = client.get("/api/runtimes")
    assert resp.status_code == 200
    payload = resp.json()
    assert len(payload["runtimes"]) == 3


def test_python_stdin_stdout_and_error_diagnostics() -> None:
    res = asyncio.run(
        execute_code(
            runtime="python",
            code="name = input().strip()\nprint(f'Witaj, {name}!')",
            stdin="Student\n",
        )
    )
    assert res.status == "ok"
    assert res.exit_code == 0
    assert res.stdout.strip() == "Witaj, Student!"
    assert res.duration_ms >= 0

    err_res = asyncio.run(
        execute_code(
            runtime="python",
            code="x = 1\ny = 0\nprint(x / y)\n",
        )
    )
    assert err_res.status == "failed"
    assert err_res.exit_code != 0
    assert len(err_res.diagnostics) >= 1
    assert err_res.diagnostics[0].line == 3
    assert "ZeroDivisionError" in err_res.diagnostics[0].message


def test_python_matplotlib_svg_png_and_pandas_table_capture() -> None:
    svg_code = """
import numpy as np
import matplotlib.pyplot as plt
import pandas as pd

x = np.linspace(0, 6.28, 30)
plt.figure(figsize=(4, 2.5))
plt.plot(x, np.sin(x))
plt.title("sin(x)")
plt.show()

df = pd.DataFrame({"x": [1, 2, 3], "x2": [1, 4, 9]})
display(df, title="Kwadraty")
print("OK_DS")
"""
    svg_res = asyncio.run(
        execute_code(
            runtime="python",
            code=svg_code,
            data_science=True,
            plot_format="svg",
        )
    )
    assert svg_res.status == "ok", svg_res.stderr
    assert "OK_DS" in svg_res.stdout
    svg_arts = [a for a in svg_res.artifacts if a.kind == "image/svg+xml"]
    table_arts = [a for a in svg_res.artifacts if a.kind == "application/json"]
    assert len(svg_arts) == 1
    assert "<svg" in svg_arts[0].data
    assert len(table_arts) == 1
    table_data = json.loads(table_arts[0].data)
    assert table_data["columns"] == ["x", "x2"]
    assert table_data["rows"] == [[1, 1], [2, 4], [3, 9]]

    # PNG capture format
    png_res = asyncio.run(
        execute_code(
            runtime="python",
            code="import matplotlib.pyplot as plt\nplt.plot([0, 1], [0, 1])\nplt.show()\n",
            data_science=True,
            plot_format="png",
        )
    )
    assert png_res.status == "ok", png_res.stderr
    png_arts = [a for a in png_res.artifacts if a.kind == "image/png"]
    assert len(png_arts) == 1
    assert len(png_arts[0].data) > 100


def test_sql_in_memory_execution_and_errors() -> None:
    sql_code = """
CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT, score INTEGER);
INSERT INTO students VALUES (1, 'Anna', 95), (2, 'Jan', 88), (3, 'Maria', 99);
SELECT name, score FROM students WHERE score >= 90 ORDER BY score DESC;
"""
    res = asyncio.run(execute_code(runtime="sql", code=sql_code))
    assert res.status == "ok", res.stderr
    assert res.exit_code == 0
    assert len(res.artifacts) == 1
    assert res.artifacts[0].kind == "application/json"
    table = json.loads(res.artifacts[0].data)
    assert table["columns"] == ["name", "score"]
    assert table["rows"] == [["Maria", 99], ["Anna", 95]]

    bad_sql = asyncio.run(execute_code(runtime="sql", code="SELECT * FROM missing_table;"))
    assert bad_sql.status == "failed"
    assert len(bad_sql.diagnostics) >= 1


def test_cpp_compile_run_stdin_and_diagnostics() -> None:
    compiler_bin, _ = resolve_cpp_compiler()
    if compiler_bin is None:
        pytest.skip("C++ compiler (g++/clang++) not installed on host.")

    cpp_ok = """
#include <iostream>
int main() {
    int a, b;
    if (std::cin >> a >> b) {
        std::cout << (a + b) << std::endl;
    }
    return 0;
}
"""
    res = asyncio.run(execute_code(runtime="cpp", code=cpp_ok, stdin="17 25\n"))
    assert res.status == "ok", res.stderr
    assert res.exit_code == 0
    assert res.stdout.strip() == "42"

    cpp_err = """
#include <iostream>
int main() {
    int x = "not_an_int";
    return x;
}
"""
    err_res = asyncio.run(execute_code(runtime="cpp", code=cpp_err))
    assert err_res.status == "failed"
    assert any(d.severity == "error" and d.line == 4 for d in err_res.diagnostics)


def test_sandbox_limits_timeout_truncation_and_semaphore() -> None:
    # 1. Limit clamping matches AGENTS.md (512 MB default, 1024 MB Data Science max, 1-10s)
    assert _clamp_limits(None, None, False) == (8, SANDBOX_DEFAULT_MEMORY_MB)
    assert _clamp_limits(None, None, True) == (8, SANDBOX_MAX_MEMORY_MB)
    assert _clamp_limits(999, 99999, False) == (10, SANDBOX_MAX_MEMORY_MB)
    assert _clamp_limits(0, 10, False) == (1, 64)

    # 2. Semaphore limit strictly 2
    assert SUBPROCESS_SEMAPHORE_LIMIT == 2
    assert get_code_semaphore()._value == 2

    # 3. Timeout kills infinite loops cleanly
    timeout_res = asyncio.run(
        execute_code(runtime="python", code="while True:\n    pass\n", timeout_seconds=1)
    )
    assert timeout_res.status == "timeout"
    assert timeout_res.exit_code is None

    # 4. 64 KB stdout truncation cap
    big_out_res = asyncio.run(
        execute_code(runtime="python", code="print('A' * 120000)", timeout_seconds=3)
    )
    assert big_out_res.status == "ok"
    assert big_out_res.truncated is True
    assert len(big_out_res.stdout.encode("utf-8")) <= SANDBOX_MAX_STDOUT_BYTES


def test_diagnostic_parsers_and_api_endpoint() -> None:
    gcc_diags = parse_cpp_diagnostics(
        "/tmp/x/main.cpp:5:12: error: expected ';' before 'return'\n"
        "/tmp/x/main.cpp:3:9: warning: unused variable 'k'\n"
    )
    assert len(gcc_diags) == 2
    assert gcc_diags[0].severity == "error" and gcc_diags[0].line == 5
    assert gcc_diags[1].severity == "warning" and gcc_diags[1].line == 3

    py_diags = parse_python_diagnostics(
        'Traceback (most recent call last):\n  File "main.py", line 7, in <module>\nNameError: x'
    )
    assert len(py_diags) == 1
    assert py_diags[0].line == 7

    client = TestClient(app)
    resp = client.post(
        "/api/code/run",
        json={"runtime": "python", "code": "print(sum(range(1, 11)))", "stdin": ""},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["stdout"].strip() == "55"


def test_cpp_graceful_unavailable_when_missing(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.engines.code_runner.sandbox.resolve_cpp_compiler", lambda: (None, None)
    )
    res = asyncio.run(execute_code(runtime="cpp", code="int main(){return 0;}"))
    assert res.status == "unavailable"
    assert res.runtime == "cpp"


def test_code_runner_uses_tempdir_and_semaphore() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    src = (
        repo_root / "backend" / "app" / "engines" / "code_runner" / "sandbox.py"
    ).read_text(encoding="utf-8")
    assert "TemporaryDirectory" in src
    assert "create_subprocess_semaphore" in src
    assert "RLIMIT_AS" in src
    assert "RLIMIT_CPU" in src

    # Frontend lazy-loading guardrails for Code Playground Lab, Drawer, and Workbench
    app_tsx = (repo_root / "frontend" / "src" / "App.tsx").read_text(encoding="utf-8")
    assert "CodeLabView = lazy(" in app_tsx
    assert "CodePlaygroundDrawer = lazy(" in app_tsx

    workbench = (
        repo_root / "frontend" / "src" / "components" / "workbench" / "ExerciseWorkbench.tsx"
    ).read_text(encoding="utf-8")
    assert "CodeExerciseWorkspace = lazy(" in workbench


def test_code_verify_endpoint_and_progress(tmp_path: Path, monkeypatch) -> None:
    from app.db.database import init_db

    db_file = tmp_path / "test_code_progress.db"
    init_db(db_file)
    monkeypatch.setattr("app.routes.verify.DB_PATH", db_file)
    monkeypatch.setattr("app.routes.progress.DB_PATH", db_file)

    client = TestClient(app)

    # Python exercise pass + SQLite progress update
    py_ok = client.post(
        "/api/code/verify",
        json={
            "topic_id": "programming/algorithms/sandbox-basics",
            "exercise_id": "code-01",
            "code": "n = int(input().strip())\nprint(n * (n + 1) * (2 * n + 1) // 6)\n",
        },
    )
    assert py_ok.status_code == 200
    assert py_ok.json()["passed"] is True

    # SQL exercise pass
    sql_ok = client.post(
        "/api/code/verify",
        json={
            "topic_id": "programming/algorithms/sandbox-basics",
            "exercise_id": "code-03",
            "code": "SELECT student, punkty FROM wyniki WHERE punkty >= 80 ORDER BY punkty DESC;",
        },
    )
    assert sql_ok.status_code == 200
    assert sql_ok.json()["passed"] is True

    # SQL exercise wrong answer must fail
    sql_fail = client.post(
        "/api/code/verify",
        json={
            "topic_id": "programming/algorithms/sandbox-basics",
            "exercise_id": "code-03",
            "code": "SELECT student, punkty FROM wyniki;",
        },
    )
    assert sql_fail.status_code == 200
    assert sql_fail.json()["passed"] is False

    prog = client.get("/api/progress").json()
    solved = prog["topics"]["programming/algorithms/sandbox-basics"]["solved_exercise_ids"]
    assert "code-01" in solved
    assert "code-03" in solved
