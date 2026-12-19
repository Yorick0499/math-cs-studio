"""Formal Proof Verification Engine backed by Core Lean 4 (`lake env lean --json`).

Hardware & resource guardrails:
- Concurrency strictly gated by `asyncio.Semaphore(2)`.
- Runs every submission inside a fresh `TemporaryDirectory` so `lean-workspace/` stays clean.
- Enforces execution timeout (`SANDBOX_TIMEOUT_SECONDS`) and 64 KB output truncation.
- Core Lean 4 only — never downloads Mathlib automatically.
- Degrades gracefully (`status="unavailable"` + install instructions) when `lean`/`lake` is absent.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import resource
import shutil
import tempfile
from pathlib import Path
from typing import Any, Literal

from app.config import (
    LEAN_WORKSPACE_DIR,
    SANDBOX_MAX_STDOUT_BYTES,
    SANDBOX_TIMEOUT_SECONDS,
)
from app.engines.contracts import (
    DiagnosticItem,
    VerificationResult,
    create_subprocess_semaphore,
)

LeanMode = Literal["lean_proof", "lean_sandbox"]

ELAN_INSTALL_CMD = (
    "curl https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh -sSf | sh"
)
ELAN_INSTALL_URL = "https://github.com/leanprover/elan"

# Bounded concurrency semaphore for heavy Lean subprocesses (AGENTS.md: max 2)
_LEAN_SEMAPHORE: asyncio.Semaphore | None = None

_FORBIDDEN_PROOF_KEYWORDS_RE = re.compile(r"\b(sorry|admit|axiom)\b")
_FORBIDDEN_ESCAPE_RE = re.compile(r"@\[\s*(implemented_by|extern)\b|\bunsafe\b")


def get_lean_semaphore() -> asyncio.Semaphore:
    """Return the shared bounded semaphore (limit=2) gating Lean 4 subprocesses."""
    global _LEAN_SEMAPHORE
    if _LEAN_SEMAPHORE is None:
        _LEAN_SEMAPHORE = create_subprocess_semaphore()
    return _LEAN_SEMAPHORE


def strip_lean_comments(code: str) -> str:
    """Strip Lean 4 line comments (`-- ...`) and nested block comments (`/- ... -/`).

    Preserves line count so static checks remain accurate and never false-positive on comments.
    """
    out: list[str] = []
    i = 0
    n = len(code)
    block_depth = 0
    in_string = False

    while i < n:
        ch = code[i]
        nxt = code[i + 1] if i + 1 < n else ""

        if block_depth > 0:
            if ch == "/" and nxt == "-":
                block_depth += 1
                out.append("  ")
                i += 2
            elif ch == "-" and nxt == "/":
                block_depth -= 1
                out.append("  ")
                i += 2
            else:
                out.append("\n" if ch == "\n" else " ")
                i += 1
            continue

        if in_string:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(nxt)
                i += 2
                continue
            if ch == '"':
                in_string = False
            i += 1
            continue

        if ch == '"':
            in_string = True
            out.append(ch)
            i += 1
            continue

        if ch == "-" and nxt == "-":
            while i < n and code[i] != "\n":
                out.append(" ")
                i += 1
            continue

        if ch == "/" and nxt == "-":
            block_depth = 1
            out.append("  ")
            i += 2
            continue

        out.append(ch)
        i += 1

    return "".join(out)


def _normalize_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def check_no_sorry(code: str) -> tuple[bool, list[str]]:
    """Return (is_clean, forbidden_tokens_found) ignoring comments."""
    cleaned = strip_lean_comments(code)
    found: list[str] = []
    for match in _FORBIDDEN_PROOF_KEYWORDS_RE.finditer(cleaned):
        tok = match.group(1)
        if tok not in found:
            found.append(tok)
    if _FORBIDDEN_ESCAPE_RE.search(cleaned):
        found.append("unsafe/extern")
    return len(found) == 0, found


def check_theorem_signature(code: str, expected: dict[str, Any]) -> tuple[bool, str]:
    """Verify the user's code preserves the required theorem signature(s) without weakening."""
    cleaned = strip_lean_comments(code)
    norm_code = _normalize_whitespace(cleaned)

    required_sigs: list[str] = []
    if isinstance(expected.get("theorem_signature"), str) and expected["theorem_signature"].strip():
        required_sigs.append(expected["theorem_signature"].strip())
    if isinstance(expected.get("required_signatures"), list):
        required_sigs.extend(
            str(s).strip() for s in expected["required_signatures"] if str(s).strip()
        )

    for sig in required_sigs:
        norm_sig = _normalize_whitespace(sig)
        if norm_sig not in norm_code:
            return (
                False,
                f"Brak wymaganej sygnatury twierdzenia w kodzie: `{sig}`. "
                "Nie zmieniaj treści ani typu dowodzonego twierdzenia.",
            )

    theorem_name = expected.get("theorem_name")
    if isinstance(theorem_name, str) and theorem_name.strip():
        name_re = re.compile(rf"\b(?:theorem|lemma)\s+{re.escape(theorem_name.strip())}\b")
        if not name_re.search(cleaned):
            return (
                False,
                f"Nie znaleziono deklaracji `theorem {theorem_name.strip()}` w kodzie.",
            )

    forbidden_tactics = expected.get("forbidden_tactics")
    if isinstance(forbidden_tactics, list):
        for tactic in forbidden_tactics:
            tac = str(tactic).strip()
            if tac and re.search(rf"\b{re.escape(tac)}\b", cleaned):
                return (
                    False,
                    f"W tym zadaniu taktyka `{tac}` jest zabroniona — użyj dowodu konstruktywnego.",
                )

    return True, "Sygnatura twierdzenia jest zgodna z treścią zadania."


def resolve_lean_command(workspace_dir: Path = LEAN_WORKSPACE_DIR) -> tuple[list[str], str] | None:
    """Locate `lake` or `lean` on PATH (with `~/.elan/bin` fallback) without modifying host."""
    extra_elan = Path.home() / ".elan" / "bin"
    search_path = os.environ.get("PATH", "")
    if extra_elan.is_dir() and str(extra_elan) not in search_path.split(os.pathsep):
        search_path = f"{extra_elan}{os.pathsep}{search_path}" if search_path else str(extra_elan)

    lake_bin = shutil.which("lake", path=search_path)
    lean_bin = shutil.which("lean", path=search_path)

    if lake_bin and (workspace_dir / "lakefile.toml").exists():
        return [lake_bin, "env", "lean", "--json"], lake_bin
    if lean_bin:
        return [lean_bin, "--json"], lean_bin
    return None


def get_lean_status(workspace_dir: Path = LEAN_WORKSPACE_DIR) -> dict[str, Any]:
    """Return host Lean 4 availability and workspace metadata for UI status banners."""
    resolved = resolve_lean_command(workspace_dir)
    toolchain_file = workspace_dir / "lean-toolchain"
    toolchain = (
        toolchain_file.read_text(encoding="utf-8").strip()
        if toolchain_file.exists()
        else "unknown"
    )
    return {
        "available": resolved is not None,
        "binary": resolved[1] if resolved else None,
        "command": " ".join(resolved[0]) if resolved else None,
        "toolchain": toolchain,
        "workspace": workspace_dir.name,
        "install_command": ELAN_INSTALL_CMD,
        "install_url": ELAN_INSTALL_URL,
    }


def _extract_tactic_state(
    message: str, line: int | None, column: int | None
) -> dict[str, Any] | None:
    """Extract hypotheses and turnstile goal (`⊢ ...`) from Lean 4 diagnostic text."""
    if "⊢" not in message and "unsolved goals" not in message:
        return None

    goals: list[dict[str, Any]] = []
    current_case: str | None = None
    hypotheses: list[str] = []

    for raw_line in message.splitlines():
        stripped = raw_line.strip()
        if not stripped or stripped == "unsolved goals":
            continue
        if stripped.startswith("case "):
            current_case = stripped
            continue
        if stripped.startswith("⊢"):
            goals.append(
                {
                    "case": current_case,
                    "hypotheses": list(hypotheses),
                    "goal": stripped,
                }
            )
            hypotheses = []
            current_case = None
            continue
        if ":" in stripped:
            hypotheses.append(stripped)

    if not goals:
        return {
            "line": line,
            "column": column,
            "goals": [{"case": None, "hypotheses": [], "goal": message.strip()}],
            "raw": message.strip(),
        }

    return {
        "line": line,
        "column": column,
        "goals": goals,
        "raw": message.strip(),
    }


def parse_lean_json_output(
    stdout_text: str, stderr_text: str = ""
) -> tuple[list[DiagnosticItem], list[dict[str, Any]]]:
    """Parse newline-delimited JSON output from `lean --json` into diagnostics & tactic states."""
    diagnostics: list[DiagnosticItem] = []
    tactic_states: list[dict[str, Any]] = []

    for raw_line in stdout_text.splitlines():
        line_str = raw_line.strip()
        if not line_str:
            continue
        try:
            obj = json.loads(line_str)
        except json.JSONDecodeError:
            diagnostics.append(DiagnosticItem(severity="info", message=line_str))
            continue

        if not isinstance(obj, dict):
            continue

        raw_sev = str(obj.get("severity", "info")).lower()
        severity: Literal["info", "warning", "error"]
        if raw_sev == "error":
            severity = "error"
        elif raw_sev == "warning":
            severity = "warning"
        else:
            severity = "info"

        pos = obj.get("pos") if isinstance(obj.get("pos"), dict) else {}
        line_no = int(pos["line"]) if isinstance(pos.get("line"), int) else None
        col_no = int(pos["column"]) if isinstance(pos.get("column"), int) else None
        data = str(obj.get("data", obj.get("message", ""))).strip()
        if not data:
            continue

        diagnostics.append(
            DiagnosticItem(severity=severity, message=data, line=line_no, column=col_no)
        )
        extracted = _extract_tactic_state(data, line_no, col_no)
        if extracted is not None:
            tactic_states.append(extracted)

    if stderr_text.strip():
        for err_line in stderr_text.strip().splitlines()[:10]:
            cleaned = err_line.strip()
            if cleaned:
                diagnostics.append(DiagnosticItem(severity="error", message=cleaned))

    return diagnostics, tactic_states


def _apply_child_rlimits(timeout_seconds: int) -> None:
    """Apply safe Linux CPU & file-size limits to the Lean child process.

    Note: Lean 4 reserves large virtual memory regions via mmap on Linux, so we enforce
    RLIMIT_CPU and RLIMIT_FSIZE rather than a restrictive RLIMIT_AS that would abort startup.
    """
    cpu_limit = max(2, timeout_seconds + 2)
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_limit, cpu_limit))
    except (OSError, ValueError):
        pass
    try:
        max_fsize = 8 * 1024 * 1024  # 8 MB max file write
        resource.setrlimit(resource.RLIMIT_FSIZE, (max_fsize, max_fsize))
    except (OSError, ValueError):
        pass


async def verify_lean(
    code: str,
    mode: LeanMode = "lean_proof",
    expected: dict[str, Any] | None = None,
    inspect_only: bool = False,
    timeout_seconds: int = SANDBOX_TIMEOUT_SECONDS,
    workspace_dir: Path = LEAN_WORKSPACE_DIR,
) -> VerificationResult:
    """Verify a Lean 4 proof or sandbox snippet asynchronously under bounded concurrency."""
    expected_cfg = expected or {}
    clean_ok, forbidden_found = check_no_sorry(code)
    sig_ok, sig_msg = (
        check_theorem_signature(code, expected_cfg)
        if mode == "lean_proof" and expected_cfg
        else (True, "Tryb piaskownicy Lean 4 (dowolne twierdzenia).")
    )

    static_checks = {
        "no_sorry": clean_ok,
        "forbidden_found": forbidden_found,
        "signature_ok": sig_ok,
        "signature_message": sig_msg,
    }

    # Check host Lean availability before spawning anything
    resolved = resolve_lean_command(workspace_dir)
    if resolved is None:
        return VerificationResult(
            engine="lean",
            mode=mode,
            status="unavailable",
            passed=False,
            feedback=(
                "Środowisko Lean 4 (`lake` / `lean`) nie jest zainstalowane lokalnie. "
                "Aplikacja działa w trybie degradacji — zainstaluj `elan`, aby weryfikować "
                "dowody formalne."
            ),
            diagnostics=[
                DiagnosticItem(
                    severity="warning",
                    message=(
                        "Nie znaleziono binarnych plików `lake` ani `lean` w PATH ani ~/.elan/bin."
                    ),
                )
            ],
            details={
                "lean_available": False,
                "install_command": ELAN_INSTALL_CMD,
                "install_url": ELAN_INSTALL_URL,
                "static_checks": static_checks,
                "tactic_states": [],
            },
        )

    # Strict static rejection before launching Lean when verifying an exercise submission
    if not inspect_only and mode == "lean_proof":
        if not sig_ok:
            return VerificationResult(
                engine="lean",
                mode=mode,
                status="failed",
                passed=False,
                feedback=sig_msg,
                diagnostics=[DiagnosticItem(severity="error", message=sig_msg)],
                details={
                    "lean_available": True,
                    "static_checks": static_checks,
                    "tactic_states": [],
                },
            )
        if not clean_ok:
            joined = ", ".join(forbidden_found)
            msg = (
                f"Dowód zawiera niedozwolone luki lub obejścia ({joined}). "
                "Uzupełnij wszystkie kroki dowodu bez użycia `sorry`."
            )
            return VerificationResult(
                engine="lean",
                mode=mode,
                status="failed",
                passed=False,
                feedback=msg,
                diagnostics=[DiagnosticItem(severity="error", message=msg)],
                details={
                    "lean_available": True,
                    "static_checks": static_checks,
                    "tactic_states": [],
                },
            )

    cmd_prefix, _binary = resolved
    semaphore = get_lean_semaphore()

    async with semaphore:
        with tempfile.TemporaryDirectory(prefix="mathcs_lean_") as tmp_dir:
            tmp_file = Path(tmp_dir) / "Submission.lean"
            tmp_file.write_text(code, encoding="utf-8")

            try:
                proc = await asyncio.create_subprocess_exec(
                    *cmd_prefix,
                    str(tmp_file),
                    cwd=str(workspace_dir) if workspace_dir.is_dir() else tmp_dir,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    preexec_fn=lambda: _apply_child_rlimits(timeout_seconds),
                )
            except FileNotFoundError:
                return VerificationResult(
                    engine="lean",
                    mode=mode,
                    status="unavailable",
                    passed=False,
                    feedback="Nie udało się uruchomić Lean 4 — sprawdź instalację `elan`.",
                    details={
                        "lean_available": False,
                        "install_command": ELAN_INSTALL_CMD,
                        "install_url": ELAN_INSTALL_URL,
                        "static_checks": static_checks,
                        "tactic_states": [],
                    },
                )

            try:
                raw_stdout, raw_stderr = await asyncio.wait_for(
                    proc.communicate(),
                    timeout=timeout_seconds,
                )
            except TimeoutError:
                try:
                    proc.kill()
                    await proc.wait()
                except ProcessLookupError:
                    pass
                return VerificationResult(
                    engine="lean",
                    mode=mode,
                    status="timeout",
                    passed=False,
                    feedback=(
                        f"Weryfikacja Lean 4 przekroczyła limit czasu ({timeout_seconds} s). "
                        "Uprość taktyki lub unikaj zapętlonych reguł `simp`."
                    ),
                    diagnostics=[
                        DiagnosticItem(
                            severity="error",
                            message=f"Przekroczono limit czasu ({timeout_seconds} s).",
                        )
                    ],
                    details={
                        "lean_available": True,
                        "timeout_seconds": timeout_seconds,
                        "static_checks": static_checks,
                        "tactic_states": [],
                    },
                )

    truncated = (
        len(raw_stdout) > SANDBOX_MAX_STDOUT_BYTES
        or len(raw_stderr) > SANDBOX_MAX_STDOUT_BYTES
    )
    stdout_text = raw_stdout[:SANDBOX_MAX_STDOUT_BYTES].decode("utf-8", errors="replace")
    stderr_text = raw_stderr[:SANDBOX_MAX_STDOUT_BYTES].decode("utf-8", errors="replace")

    diagnostics, tactic_states = parse_lean_json_output(stdout_text, stderr_text)
    has_errors = any(d.severity == "error" for d in diagnostics) or (proc.returncode != 0)
    passed = (not has_errors) and clean_ok and sig_ok and (not inspect_only)

    if inspect_only:
        if has_errors:
            feedback = (
                "Wykryto błędy lub nierozwiązane cele — sprawdź panel stanu taktyk (Infoview)."
            )
        elif not clean_ok:
            feedback = (
                "Kod kompiluje się z luką (`sorry`). Zastąp `sorry` kompletnym dowodem."
            )
        else:
            feedback = "Brak otwartych celów — dowód jest gotowy do ostatecznej weryfikacji!"
        status: Literal["ok", "failed"] = "ok" if not has_errors else "failed"
    elif passed:
        feedback = "Dowód formalny zweryfikowany pomyślnie przez kernel Lean 4 (brak `sorry`)."
        status = "ok"
    elif not clean_ok:
        feedback = (
            "Kod zawiera `sorry` / `admit` — dokończ wszystkie gałęzie dowodu."
        )
        status = "failed"
    else:
        first_err = next((d.message for d in diagnostics if d.severity == "error"), "")
        short_err = first_err.splitlines()[0] if first_err else "Błąd kompilacji Lean 4."
        feedback = f"Weryfikacja Lean 4 nie powiodła się: {short_err}"
        status = "failed"

    return VerificationResult(
        engine="lean",
        mode=mode,
        status=status,
        passed=passed,
        feedback=feedback,
        diagnostics=diagnostics,
        details={
            "lean_available": True,
            "exit_code": proc.returncode,
            "truncated": truncated,
            "static_checks": static_checks,
            "tactic_states": tactic_states,
        },
    )
