"""Host runtime auto-detection registry for the sandboxed Code Playground."""

from __future__ import annotations

import importlib.util
import shutil
import sqlite3
import subprocess
import sys
from typing import Literal

from pydantic import BaseModel, Field

RuntimeKey = Literal["python", "cpp", "sql"]


class RuntimeInfo(BaseModel):
    """Availability and capability metadata for a single execution runtime."""

    id: RuntimeKey
    label: str
    monaco_language: Literal["python", "cpp", "sql"]
    available: bool
    binary: str | None = None
    version: str | None = None
    capabilities: list[str] = Field(default_factory=list)
    install_hint: str | None = None


def _probe_binary_version(binary: str, flag: str = "--version") -> str | None:
    try:
        completed = subprocess.run(
            [binary, flag],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        raw = (completed.stdout or completed.stderr).strip()
        return raw.splitlines()[0] if raw else None
    except (OSError, subprocess.SubprocessError):
        return None


def resolve_cpp_compiler() -> tuple[str | None, str | None]:
    """Locate `g++` (preferred) or `clang++` on host PATH."""
    for name in ("g++", "clang++"):
        found = shutil.which(name)
        if found:
            return found, name
    return None, None


def detect_runtimes() -> list[RuntimeInfo]:
    """Auto-detect available Python, C++, and in-memory SQLite runtimes."""
    # 1. Python (uses the active backend interpreter so scientific packages are present)
    py_caps = ["stdin"]
    for pkg in ("numpy", "sympy", "matplotlib", "pandas"):
        if importlib.util.find_spec(pkg) is not None:
            py_caps.append(pkg)
    py_ver = f"Python {sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"

    python_info = RuntimeInfo(
        id="python",
        label="Python 3 (Naukowy)",
        monaco_language="python",
        available=True,
        binary=sys.executable,
        version=py_ver,
        capabilities=py_caps,
    )

    # 2. C++ compiler (g++ or clang++)
    cpp_bin, cpp_name = resolve_cpp_compiler()
    cpp_version = _probe_binary_version(cpp_bin) if cpp_bin else None
    cpp_info = RuntimeInfo(
        id="cpp",
        label=f"C++20 ({cpp_name or 'g++'})",
        monaco_language="cpp",
        available=cpp_bin is not None,
        binary=cpp_bin,
        version=cpp_version,
        capabilities=["c++20", "stdin", "diagnostics"] if cpp_bin else [],
        install_hint=(
            None
            if cpp_bin
            else "Zainstaluj kompilator g++ (np. `sudo apt install g++`), aby uruchamiać kod C++."
        ),
    )

    # 3. SQL (SQLite in-memory via Python stdlib sqlite3 — always available)
    sql_info = RuntimeInfo(
        id="sql",
        label="SQL (SQLite in-memory)",
        monaco_language="sql",
        available=True,
        binary="sqlite3 (stdlib)",
        version=f"SQLite {sqlite3.sqlite_version}",
        capabilities=["in-memory", "tables", "multi-statement"],
    )

    return [python_info, cpp_info, sql_info]
