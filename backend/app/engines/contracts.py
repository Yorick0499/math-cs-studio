"""Unified Pydantic contracts and concurrency guardrails for all backend engines."""

from __future__ import annotations

import asyncio
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.config import SUBPROCESS_SEMAPHORE_LIMIT

EngineStatus = Literal["ok", "failed", "error", "timeout", "unavailable"]


class DiagnosticItem(BaseModel):
    """Structured diagnostic message (e.g. Lean tactic error, C++ compiler warning)."""

    severity: Literal["info", "warning", "error"] = "error"
    message: str
    line: int | None = None
    column: int | None = None


class VerificationResult(BaseModel):
    """Unified verification response across SymPy, Lean 4, Geometry, and Code engines."""

    engine: Literal["sympy", "lean", "geometry", "code"]
    mode: str
    status: EngineStatus
    passed: bool = False
    feedback: str = ""
    diagnostics: list[DiagnosticItem] = Field(default_factory=list)
    details: dict[str, Any] = Field(default_factory=dict)


class ExecutionArtifact(BaseModel):
    """Rich output artifact captured from code execution (e.g. matplotlib SVG/PNG, table)."""

    kind: Literal["image/png", "image/svg+xml", "application/json", "text/plain"]
    title: str | None = None
    data: str


class ExecutionResult(BaseModel):
    """Unified execution response for the sandboxed Code Playground engine."""

    runtime: str
    status: EngineStatus
    exit_code: int | None = None
    stdout: str = ""
    stderr: str = ""
    truncated: bool = False
    duration_ms: int = 0
    diagnostics: list[DiagnosticItem] = Field(default_factory=list)
    artifacts: list[ExecutionArtifact] = Field(default_factory=list)


def create_subprocess_semaphore() -> asyncio.Semaphore:
    """Create the bounded semaphore gating heavy subprocesses (code_runner, lean_verifier)."""
    return asyncio.Semaphore(SUBPROCESS_SEMAPHORE_LIMIT)
