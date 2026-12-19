"""Sandboxed Code Playground execution engine (Python, C++, SQL).

Hardware & security guardrails (AGENTS.md):
- Concurrency strictly gated by `asyncio.Semaphore(2)`.
- Every execution runs inside a fresh `TemporaryDirectory` cleaned up automatically.
- Linux `resource` caps: CPU time, RAM (`512 MB` default, configurable up to `1024 MB`
  for Data Science), and max file size (`8 MB`).
- Wall-clock timeout `1–10s` (default `8s`) with clean subprocess termination.
- `stdout` and `stderr` strictly capped at `64 KB` (`SANDBOX_MAX_STDOUT_BYTES`).
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import resource
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Literal

from app.config import (
    SANDBOX_DEFAULT_MEMORY_MB,
    SANDBOX_MAX_MEMORY_MB,
    SANDBOX_MAX_STDOUT_BYTES,
    SANDBOX_TIMEOUT_SECONDS,
)
from app.engines.code_runner.registry import RuntimeKey, resolve_cpp_compiler
from app.engines.contracts import (
    DiagnosticItem,
    ExecutionArtifact,
    ExecutionResult,
    create_subprocess_semaphore,
)

PlotFormat = Literal["svg", "png"]

_CODE_SEMAPHORE: asyncio.Semaphore | None = None

_GCC_DIAG_RE = re.compile(
    r"(?:^|/)main\.cpp:(\d+):(\d+):\s*(fatal error|error|warning|note):\s*(.+)$"
)
_PY_TRACE_RE = re.compile(r'File ".*main\.py", line (\d+)')


def get_code_semaphore() -> asyncio.Semaphore:
    """Return the shared bounded semaphore (limit=2) gating Code Playground subprocesses."""
    global _CODE_SEMAPHORE
    if _CODE_SEMAPHORE is None:
        _CODE_SEMAPHORE = create_subprocess_semaphore()
    return _CODE_SEMAPHORE


def _clamp_limits(
    timeout_seconds: int | None,
    memory_mb: int | None,
    data_science: bool,
) -> tuple[int, int]:
    """Clamp user-provided timeout and memory values to safe hardware guardrails."""
    timeout = SANDBOX_TIMEOUT_SECONDS if timeout_seconds is None else int(timeout_seconds)
    timeout = max(1, min(10, timeout))

    if memory_mb is None:
        mem = SANDBOX_MAX_MEMORY_MB if data_science else SANDBOX_DEFAULT_MEMORY_MB
    else:
        mem = int(memory_mb)
    mem = max(64, min(SANDBOX_MAX_MEMORY_MB, mem))
    return timeout, mem


def _make_rlimit_preexec(
    timeout_seconds: int,
    memory_mb: int | None,
    max_fsize_mb: int = 8,
):
    """Return a preexec_fn setting Linux CPU, address space (RAM), and FSIZE caps."""

    def _apply() -> None:
        cpu_cap = max(2, timeout_seconds + 1)
        try:
            resource.setrlimit(resource.RLIMIT_CPU, (cpu_cap, cpu_cap))
        except (OSError, ValueError):
            pass

        if memory_mb is not None:
            mem_bytes = memory_mb * 1024 * 1024
            try:
                resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
            except (OSError, ValueError):
                pass

        try:
            fsize_bytes = max_fsize_mb * 1024 * 1024
            resource.setrlimit(resource.RLIMIT_FSIZE, (fsize_bytes, fsize_bytes))
        except (OSError, ValueError):
            pass

    return _apply


def _sandbox_env(tmp_dir: str) -> dict[str, str]:
    """Construct a quiet, single-threaded BLAS/Matplotlib child environment."""
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": tmp_dir,
        "TMPDIR": tmp_dir,
        "MPLBACKEND": "Agg",
        "MPLCONFIGDIR": tmp_dir,
        "PYTHONIOENCODING": "utf-8",
        "PYTHONDONTWRITEBYTECODE": "1",
        # Keep OpenBLAS/NumPy single-threaded so RLIMIT_AS stays deterministic and CPU stays cool
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
        "NUMEXPR_NUM_THREADS": "1",
        "LC_ALL": "C.UTF-8",
    }
    return env


def _truncate_output(raw: bytes) -> tuple[str, bool]:
    """Decode bytes with strict 64 KB truncation."""
    truncated = len(raw) > SANDBOX_MAX_STDOUT_BYTES
    text = raw[:SANDBOX_MAX_STDOUT_BYTES].decode("utf-8", errors="replace")
    return text, truncated


def parse_cpp_diagnostics(stderr_text: str) -> list[DiagnosticItem]:
    """Parse GCC / Clang compiler diagnostics (`main.cpp:line:col: severity: message`)."""
    items: list[DiagnosticItem] = []
    for raw_line in stderr_text.splitlines():
        match = _GCC_DIAG_RE.search(raw_line.strip())
        if not match:
            continue
        line_no = int(match.group(1))
        col_no = max(0, int(match.group(2)) - 1)
        raw_sev = match.group(3)
        msg = match.group(4).strip()
        severity: Literal["info", "warning", "error"]
        if "error" in raw_sev:
            severity = "error"
        elif raw_sev == "warning":
            severity = "warning"
        else:
            severity = "info"
        items.append(
            DiagnosticItem(severity=severity, message=msg, line=line_no, column=col_no)
        )
    return items


def parse_python_diagnostics(stderr_text: str) -> list[DiagnosticItem]:
    """Extract main.py line number and exception message from Python tracebacks."""
    if not stderr_text.strip():
        return []
    lines = [ln for ln in stderr_text.strip().splitlines() if ln.strip()]
    if not lines:
        return []

    line_no: int | None = None
    for ln in reversed(lines):
        m = _PY_TRACE_RE.search(ln)
        if m:
            line_no = int(m.group(1))
            break

    err_msg = lines[-1].strip()
    return [DiagnosticItem(severity="error", message=err_msg, line=line_no, column=0)]


# Lightweight Python runner bootstrap executed inside the isolated TemporaryDirectory.
# Captures matplotlib figures (SVG/PNG) and pandas DataFrames (explicit display() or top-level).
_PYTHON_HARNESS = r"""
import base64
import io
import json
import os
import sys
import traceback
from pathlib import Path

ARTIFACTS_PATH = Path(sys.argv[1])
PLOT_FORMAT = sys.argv[2]
USER_CODE_PATH = Path(sys.argv[3])
MAX_ARTIFACTS = 6
MAX_TABLE_ROWS = 100

artifacts = []
seen_df_ids = set()

def _serialize_dataframe(df, title=None):
    total_rows = int(len(df))
    sliced = df.head(MAX_TABLE_ROWS)
    columns = [str(c) for c in sliced.columns.tolist()]
    rows = []
    for rec in sliced.itertuples(index=False, name=None):
        row = []
        for v in rec:
            if v != v:
                row.append(None)
            elif hasattr(v, "item"):
                row.append(v.item())
            elif isinstance(v, (int, float, bool, str, type(None))):
                row.append(v)
            else:
                row.append(str(v))
        rows.append(row)
    payload = {
        "columns": columns,
        "rows": rows,
        "total_rows": total_rows,
        "truncated": total_rows > MAX_TABLE_ROWS,
    }
    artifacts.append({
        "kind": "application/json",
        "title": title or "Tabela danych (pandas)",
        "data": json.dumps(payload, ensure_ascii=False),
    })

def _capture_open_figures():
    if "matplotlib.pyplot" not in sys.modules:
        return
    plt = sys.modules["matplotlib.pyplot"]
    for fignum in list(plt.get_fignums()):
        if len(artifacts) >= MAX_ARTIFACTS:
            break
        fig = plt.figure(fignum)
        if PLOT_FORMAT == "png":
            buf = io.BytesIO()
            fig.savefig(buf, format="png", dpi=110, bbox_inches="tight")
            data = base64.b64encode(buf.getvalue()).decode("ascii")
            artifacts.append({
                "kind": "image/png",
                "title": f"Wykres Matplotlib #{fignum}",
                "data": data,
            })
        else:
            buf = io.StringIO()
            fig.savefig(buf, format="svg", bbox_inches="tight")
            artifacts.append({
                "kind": "image/svg+xml",
                "title": f"Wykres Matplotlib #{fignum}",
                "data": buf.getvalue(),
            })
        plt.close(fig)

def display(obj, title=None):
    if len(artifacts) >= MAX_ARTIFACTS:
        return
    pd = sys.modules.get("pandas")
    if pd is not None and isinstance(obj, pd.DataFrame):
        seen_df_ids.add(id(obj))
        _serialize_dataframe(obj, title=title)
        return
    print(obj)

try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as _plt
    _plt.show = lambda *args, **kwargs: _capture_open_figures()
except Exception:
    pass

namespace = {"__name__": "__main__", "__file__": "main.py", "display": display}
code_src = USER_CODE_PATH.read_text(encoding="utf-8")
exit_code = 0

try:
    compiled = compile(code_src, "main.py", "exec")
    exec(compiled, namespace)
except SystemExit as exc:
    exit_code = exc.code if isinstance(exc.code, int) else (0 if exc.code is None else 1)
except BaseException:
    traceback.print_exc()
    exit_code = 1
finally:
    try:
        _capture_open_figures()
    except Exception:
        pass
    try:
        pd = sys.modules.get("pandas")
        if pd is not None:
            for var_name, val in list(namespace.items()):
                if var_name.startswith("_") or len(artifacts) >= MAX_ARTIFACTS:
                    continue
                if isinstance(val, pd.DataFrame) and id(val) not in seen_df_ids:
                    seen_df_ids.add(id(val))
                    _serialize_dataframe(val, title=f"DataFrame: {var_name}")
    except Exception:
        pass
    ARTIFACTS_PATH.write_text(json.dumps(artifacts, ensure_ascii=False), encoding="utf-8")

sys.exit(exit_code)
"""


# Sandboxed SQLite in-memory runner executed inside a child Python subprocess.
_SQL_HARNESS = r"""
import json
import sqlite3
import sys
from pathlib import Path

ARTIFACTS_PATH = Path(sys.argv[1])
SETUP_SQL_PATH = Path(sys.argv[2])
USER_SQL_PATH = Path(sys.argv[3])
MAX_ROWS = 200


def _split_statements(sql_text: str) -> list[str]:
    stmts = []
    buf = []
    for line in sql_text.splitlines():
        buf.append(line)
        joined = "\n".join(buf)
        if sqlite3.complete_statement(joined):
            cleaned = joined.strip()
            if cleaned:
                stmts.append(cleaned)
            buf = []
    tail = "\n".join(buf).strip()
    if tail:
        stmts.append(tail)
    return stmts


artifacts = []
conn = sqlite3.connect(":memory:")
try:
    setup_sql = SETUP_SQL_PATH.read_text(encoding="utf-8").strip()
    if setup_sql:
        conn.executescript(setup_sql)

    user_sql = USER_SQL_PATH.read_text(encoding="utf-8")
    statements = _split_statements(user_sql)
    cur = conn.cursor()
    table_idx = 0
    for stmt in statements:
        cur.execute(stmt)
        if cur.description is not None:
            table_idx += 1
            columns = [str(col[0]) for col in cur.description]
            all_rows = cur.fetchmany(MAX_ROWS + 1)
            truncated = len(all_rows) > MAX_ROWS
            rows = [list(r) for r in all_rows[:MAX_ROWS]]
            payload = {
                "columns": columns,
                "rows": rows,
                "total_rows": len(rows) + (1 if truncated else 0),
                "truncated": truncated,
            }
            artifacts.append({
                "kind": "application/json",
                "title": f"Wynik zapytania SQL #{table_idx}",
                "data": json.dumps(payload, ensure_ascii=False),
            })
            print(f"[Zapytanie #{table_idx}] Zwrócono {len(rows)} wierszy ({', '.join(columns)}).")
    conn.commit()
    if table_idx == 0 and statements:
        print(f"Wykonano {len(statements)} poleceń SQL (brak zbioru wynikowego).")
except sqlite3.Error as exc:
    print(f"SQLite error: {exc}", file=sys.stderr)
    ARTIFACTS_PATH.write_text(json.dumps(artifacts, ensure_ascii=False), encoding="utf-8")
    sys.exit(1)
finally:
    conn.close()

ARTIFACTS_PATH.write_text(json.dumps(artifacts, ensure_ascii=False), encoding="utf-8")
"""


def _load_artifacts(artifacts_path: Path) -> list[ExecutionArtifact]:
    if not artifacts_path.exists():
        return []
    try:
        raw = json.loads(artifacts_path.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            return []
        return [ExecutionArtifact.model_validate(item) for item in raw]
    except (OSError, ValueError):
        return []


async def _run_subprocess_bounded(
    cmd: list[str],
    cwd: str,
    stdin_text: str,
    timeout_seconds: int,
    memory_mb: int | None,
    env: dict[str, str],
) -> tuple[int | None, str, str, bool, bool]:
    """Run a child command with timeout, rlimits, and 64 KB output truncation.

    Returns (exit_code, stdout, stderr, truncated, timed_out).
    """
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        cwd=cwd,
        env=env,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        preexec_fn=_make_rlimit_preexec(timeout_seconds, memory_mb),
    )

    try:
        raw_out, raw_err = await asyncio.wait_for(
            proc.communicate(stdin_text.encode("utf-8")),
            timeout=timeout_seconds,
        )
    except TimeoutError:
        try:
            proc.kill()
            await proc.wait()
        except ProcessLookupError:
            pass
        return None, "", "", False, True

    stdout_text, out_trunc = _truncate_output(raw_out)
    stderr_text, err_trunc = _truncate_output(raw_err)
    return proc.returncode, stdout_text, stderr_text, (out_trunc or err_trunc), False


async def _run_python(
    code: str,
    stdin: str,
    timeout_seconds: int,
    memory_mb: int,
    plot_format: PlotFormat,
) -> ExecutionResult:
    started = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="mathcs_py_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        harness_path = tmp_path / "_runner.py"
        user_path = tmp_path / "main.py"
        artifacts_path = tmp_path / "_artifacts.json"

        harness_path.write_text(_PYTHON_HARNESS, encoding="utf-8")
        user_path.write_text(code, encoding="utf-8")

        exit_code, stdout, stderr, truncated, timed_out = await _run_subprocess_bounded(
            cmd=[
                sys.executable,
                "-I",
                str(harness_path),
                str(artifacts_path),
                plot_format,
                str(user_path),
            ],
            cwd=tmp_dir,
            stdin_text=stdin,
            timeout_seconds=timeout_seconds,
            memory_mb=memory_mb,
            env=_sandbox_env(tmp_dir),
        )
        artifacts = _load_artifacts(artifacts_path)

    duration_ms = int((time.perf_counter() - started) * 1000)
    if timed_out:
        return ExecutionResult(
            runtime="python",
            status="timeout",
            exit_code=None,
            stdout="",
            stderr=f"Przekroczono limit czasu wykonania ({timeout_seconds} s).",
            truncated=False,
            duration_ms=duration_ms,
            diagnostics=[
                DiagnosticItem(
                    severity="error",
                    message=f"Przekroczono limit czasu wykonania ({timeout_seconds} s).",
                )
            ],
            artifacts=artifacts,
        )

    diagnostics = parse_python_diagnostics(stderr) if exit_code != 0 else []
    return ExecutionResult(
        runtime="python",
        status="ok" if exit_code == 0 else "failed",
        exit_code=exit_code,
        stdout=stdout,
        stderr=stderr,
        truncated=truncated,
        duration_ms=duration_ms,
        diagnostics=diagnostics,
        artifacts=artifacts,
    )


async def _run_cpp(
    code: str,
    stdin: str,
    timeout_seconds: int,
    memory_mb: int,
) -> ExecutionResult:
    compiler_bin, _compiler_name = resolve_cpp_compiler()
    if compiler_bin is None:
        return ExecutionResult(
            runtime="cpp",
            status="unavailable",
            exit_code=None,
            stdout="",
            stderr="Kompilator C++ (`g++` / `clang++`) nie jest zainstalowany na tym komputerze.",
            diagnostics=[
                DiagnosticItem(
                    severity="warning",
                    message=(
                        "Zainstaluj `g++` (np. `sudo apt install g++`), "
                        "aby uruchamiać kod C++."
                    ),
                )
            ],
        )

    started = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="mathcs_cpp_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        src_path = tmp_path / "main.cpp"
        bin_path = tmp_path / "main_bin"
        src_path.write_text(code, encoding="utf-8")
        env = _sandbox_env(tmp_dir)

        # Phase 1: Compile with warnings enabled (g++ needs generous virtual memory for cc1plus)
        compile_code, _c_out, c_err, c_trunc, c_timeout = await _run_subprocess_bounded(
            cmd=[
                compiler_bin,
                "-std=c++20",
                "-O1",
                "-Wall",
                "-Wextra",
                "-fdiagnostics-color=never",
                str(src_path),
                "-o",
                str(bin_path),
            ],
            cwd=tmp_dir,
            stdin_text="",
            timeout_seconds=timeout_seconds,
            memory_mb=None,
            env=env,
        )
        compile_diags = parse_cpp_diagnostics(c_err)

        if c_timeout:
            return ExecutionResult(
                runtime="cpp",
                status="timeout",
                exit_code=None,
                stderr=f"Kompilacja C++ przekroczyła limit czasu ({timeout_seconds} s).",
                duration_ms=int((time.perf_counter() - started) * 1000),
                diagnostics=[
                    DiagnosticItem(
                        severity="error",
                        message=f"Kompilacja C++ przekroczyła limit czasu ({timeout_seconds} s).",
                    )
                ],
            )

        if compile_code != 0 or not bin_path.exists():
            return ExecutionResult(
                runtime="cpp",
                status="failed",
                exit_code=compile_code,
                stdout="",
                stderr=c_err,
                truncated=c_trunc,
                duration_ms=int((time.perf_counter() - started) * 1000),
                diagnostics=compile_diags
                or [DiagnosticItem(severity="error", message="Błąd kompilacji C++.")],
            )

        # Phase 2: Execute compiled binary with strict RAM, CPU, FSIZE, and timeout limits
        run_code_exit, stdout, stderr, r_trunc, r_timeout = await _run_subprocess_bounded(
            cmd=[str(bin_path)],
            cwd=tmp_dir,
            stdin_text=stdin,
            timeout_seconds=timeout_seconds,
            memory_mb=memory_mb,
            env=env,
        )

    duration_ms = int((time.perf_counter() - started) * 1000)
    if r_timeout:
        return ExecutionResult(
            runtime="cpp",
            status="timeout",
            exit_code=None,
            stdout="",
            stderr=f"Wykonanie programu C++ przekroczyło limit czasu ({timeout_seconds} s).",
            duration_ms=duration_ms,
            diagnostics=compile_diags
            + [
                DiagnosticItem(
                    severity="error",
                    message=f"Przekroczono limit czasu wykonania ({timeout_seconds} s).",
                )
            ],
        )

    combined_stderr = "\n".join(part for part in (c_err.strip(), stderr.strip()) if part)
    return ExecutionResult(
        runtime="cpp",
        status="ok" if run_code_exit == 0 else "failed",
        exit_code=run_code_exit,
        stdout=stdout,
        stderr=combined_stderr,
        truncated=(c_trunc or r_trunc),
        duration_ms=duration_ms,
        diagnostics=compile_diags,
    )


async def _run_sql(
    code: str,
    setup_sql: str,
    timeout_seconds: int,
    memory_mb: int,
) -> ExecutionResult:
    started = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="mathcs_sql_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        harness_path = tmp_path / "_sql_runner.py"
        setup_path = tmp_path / "setup.sql"
        query_path = tmp_path / "query.sql"
        artifacts_path = tmp_path / "_artifacts.json"

        harness_path.write_text(_SQL_HARNESS, encoding="utf-8")
        setup_path.write_text(setup_sql, encoding="utf-8")
        query_path.write_text(code, encoding="utf-8")

        exit_code, stdout, stderr, truncated, timed_out = await _run_subprocess_bounded(
            cmd=[
                sys.executable,
                "-I",
                str(harness_path),
                str(artifacts_path),
                str(setup_path),
                str(query_path),
            ],
            cwd=tmp_dir,
            stdin_text="",
            timeout_seconds=timeout_seconds,
            memory_mb=memory_mb,
            env=_sandbox_env(tmp_dir),
        )
        artifacts = _load_artifacts(artifacts_path)

    duration_ms = int((time.perf_counter() - started) * 1000)
    if timed_out:
        return ExecutionResult(
            runtime="sql",
            status="timeout",
            exit_code=None,
            stdout="",
            stderr=f"Zapytanie SQL przekroczyło limit czasu ({timeout_seconds} s).",
            duration_ms=duration_ms,
            diagnostics=[
                DiagnosticItem(
                    severity="error",
                    message=f"Zapytanie SQL przekroczyło limit czasu ({timeout_seconds} s).",
                )
            ],
        )

    diagnostics = (
        [DiagnosticItem(severity="error", message=stderr.strip())]
        if exit_code != 0 and stderr.strip()
        else []
    )
    return ExecutionResult(
        runtime="sql",
        status="ok" if exit_code == 0 else "failed",
        exit_code=exit_code,
        stdout=stdout,
        stderr=stderr,
        truncated=truncated,
        duration_ms=duration_ms,
        diagnostics=diagnostics,
        artifacts=artifacts,
    )


async def execute_code(
    runtime: RuntimeKey,
    code: str,
    stdin: str = "",
    timeout_seconds: int | None = None,
    memory_mb: int | None = None,
    data_science: bool = False,
    plot_format: PlotFormat = "svg",
    setup_sql: str = "",
) -> ExecutionResult:
    """Execute Python, C++, or SQL inside a bounded, isolated sandbox."""
    clamped_timeout, clamped_mem = _clamp_limits(timeout_seconds, memory_mb, data_science)
    semaphore = get_code_semaphore()

    async with semaphore:
        if runtime == "python":
            return await _run_python(
                code=code,
                stdin=stdin,
                timeout_seconds=clamped_timeout,
                memory_mb=clamped_mem,
                plot_format=plot_format,
            )
        if runtime == "cpp":
            return await _run_cpp(
                code=code,
                stdin=stdin,
                timeout_seconds=clamped_timeout,
                memory_mb=clamped_mem,
            )
        if runtime == "sql":
            return await _run_sql(
                code=code,
                setup_sql=setup_sql,
                timeout_seconds=clamped_timeout,
                memory_mb=clamped_mem,
            )

    return ExecutionResult(
        runtime=str(runtime),
        status="error",
        stderr=f"Nieobsługiwane środowisko uruchomieniowe: {runtime!r}.",
    )


def evaluate_code_expectations(
    runtime: RuntimeKey,
    execution: ExecutionResult,
    expected: dict[str, Any],
) -> tuple[bool, str]:
    """Evaluate a sandbox execution result against declarative exercise expectations."""
    if execution.status == "unavailable":
        return False, execution.stderr or "Środowisko uruchomieniowe nie jest dostępne."
    if execution.status == "timeout":
        return False, execution.stderr or "Przekroczono limit czasu wykonania."
    if execution.status != "ok" or execution.exit_code != 0:
        first_err = execution.diagnostics[0].message if execution.diagnostics else execution.stderr
        short_err = (first_err or "Program zakończył się błędem.").splitlines()[0]
        return False, f"Błąd wykonania ({runtime}): {short_err}"

    if "expected_stdout" in expected:
        want = str(expected["expected_stdout"]).strip()
        got = execution.stdout.strip()
        if got != want:
            return (
                False,
                f"Niezgodne wyjście stdout. Oczekiwano: `{want}`, otrzymano: `{got}`.",
            )

    if "stdout_contains" in expected and isinstance(expected["stdout_contains"], list):
        for needle in expected["stdout_contains"]:
            if str(needle) not in execution.stdout:
                return False, f"Brak oczekiwanego fragmentu w stdout: `{needle}`."

    if expected.get("require_plot"):
        has_plot = any(a.kind in ("image/svg+xml", "image/png") for a in execution.artifacts)
        if not has_plot:
            return False, "Zadanie wymaga wygenerowania wykresu Matplotlib (`plt.show()`)."

    if "expected_rows" in expected and isinstance(expected["expected_rows"], list):
        table_artifacts = [a for a in execution.artifacts if a.kind == "application/json"]
        if not table_artifacts:
            return False, "Zapytanie nie zwróciło żadnej tabeli wynikowej."
        last_table = json.loads(table_artifacts[-1].data)
        got_rows = last_table.get("rows", [])
        want_rows = expected["expected_rows"]
        if got_rows != want_rows:
            return (
                False,
                f"Wynikowe wiersze różnią się od wzorca (otrzymano {len(got_rows)}, "
                f"oczekiwano {len(want_rows)}).",
            )

    return True, "Kod przeszedł wszystkie testy i warunki weryfikacji!"
