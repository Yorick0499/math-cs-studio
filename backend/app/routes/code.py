"""Code Playground & coding exercise execution endpoints (`/api/runtimes`, `/api/code/run`)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import CONTENT_DIR
from app.engines.code_runner.registry import RuntimeInfo, RuntimeKey, detect_runtimes
from app.engines.code_runner.sandbox import (
    PlotFormat,
    evaluate_code_expectations,
    execute_code,
)
from app.engines.contracts import ExecutionResult, VerificationResult
from app.routes.exercises import load_raw_topic_exercises
from app.routes.verify import _record_exercise_attempt

router = APIRouter(prefix="/api", tags=["code"])

CODE_MODE_TO_RUNTIME: dict[str, RuntimeKey] = {
    "code_python": "python",
    "code_cpp": "cpp",
    "code_sql": "sql",
}


class RuntimesResponse(BaseModel):
    """Host runtime auto-detection response."""

    runtimes: list[RuntimeInfo]


class CodeRunRequest(BaseModel):
    """Payload for POST /api/code/run."""

    runtime: RuntimeKey
    code: str = Field(min_length=1)
    stdin: str = ""
    timeout_seconds: int | None = Field(default=None, ge=1, le=10)
    memory_mb: int | None = Field(default=None, ge=64, le=1024)
    data_science: bool = False
    plot_format: PlotFormat = "svg"
    setup_sql: str = ""


class CodeVerifyRequest(BaseModel):
    """Payload for POST /api/code/verify (exercise-backed code verification)."""

    topic_id: str
    exercise_id: str
    code: str = Field(min_length=1)
    stdin: str = ""
    plot_format: PlotFormat = "svg"
    record_attempt: bool = True


@router.get("/runtimes", response_model=RuntimesResponse)
def list_runtimes() -> RuntimesResponse:
    """Auto-detect available Python, C++, and SQLite runtimes on the local host."""
    return RuntimesResponse(runtimes=detect_runtimes())


@router.post("/code/run", response_model=ExecutionResult)
async def run_code_endpoint(payload: CodeRunRequest) -> ExecutionResult:
    """Execute user code in an isolated TemporaryDirectory with strict CPU/RAM/timeout caps."""
    return await execute_code(
        runtime=payload.runtime,
        code=payload.code,
        stdin=payload.stdin,
        timeout_seconds=payload.timeout_seconds,
        memory_mb=payload.memory_mb,
        data_science=payload.data_science,
        plot_format=payload.plot_format,
        setup_sql=payload.setup_sql,
    )


@router.post("/code/verify", response_model=VerificationResult)
async def verify_code_exercise_endpoint(payload: CodeVerifyRequest) -> VerificationResult:
    """Run a coding exercise against its declarative test suite and record mastery in SQLite."""
    _, raw_exercises = load_raw_topic_exercises(payload.topic_id, CONTENT_DIR)
    exercise = next(
        (item for item in raw_exercises if item.get("id") == payload.exercise_id),
        None,
    )
    if exercise is None:
        raise HTTPException(
            status_code=404,
            detail=f"Exercise '{payload.exercise_id}' not found in '{payload.topic_id}'.",
        )

    mode_str = str(exercise["mode"])
    runtime = CODE_MODE_TO_RUNTIME.get(mode_str)
    if runtime is None:
        raise HTTPException(
            status_code=400,
            detail=f"Exercise mode '{mode_str}' is not handled by Code Playground runner.",
        )

    expected = dict(exercise.get("expected", {}))
    code_to_run = payload.code
    if runtime == "python" and isinstance(expected.get("python_assert"), str):
        code_to_run = (
            f"{payload.code}\n\n# --- Automated exercise checks ---\n"
            f"{expected['python_assert']}\n"
        )

    setup_sql = str(expected.get("setup_sql", ""))
    data_science = bool(expected.get("data_science", runtime == "python"))
    stdin_to_use = str(expected.get("stdin", payload.stdin))

    # Support multiple stdin/stdout test cases if declared
    test_cases = expected.get("test_cases")
    if isinstance(test_cases, list) and len(test_cases) > 0:
        last_exec: ExecutionResult | None = None
        passed_cases = 0
        fail_msg = ""
        for idx, tc in enumerate(test_cases, start=1):
            tc_stdin = str(tc.get("stdin", ""))
            exec_res = await execute_code(
                runtime=runtime,
                code=code_to_run,
                stdin=tc_stdin,
                data_science=data_science,
                plot_format=payload.plot_format,
                setup_sql=setup_sql,
            )
            last_exec = exec_res
            ok_tc, msg_tc = evaluate_code_expectations(runtime, exec_res, tc)
            if ok_tc:
                passed_cases += 1
            else:
                fail_msg = f"Test #{idx}: {msg_tc}"
                break

        all_ok = passed_cases == len(test_cases)
        feedback = (
            f"Wszystkie testy ({passed_cases}/{len(test_cases)}) zaliczone!"
            if all_ok
            else fail_msg
        )
        assert last_exec is not None
        result = VerificationResult(
            engine="code",
            mode=mode_str,
            status="ok" if all_ok else last_exec.status,
            passed=all_ok,
            feedback=feedback,
            diagnostics=last_exec.diagnostics,
            details={
                "tests_passed": passed_cases,
                "tests_total": len(test_cases),
                "execution": last_exec.model_dump(),
            },
        )
    else:
        exec_res = await execute_code(
            runtime=runtime,
            code=code_to_run,
            stdin=stdin_to_use,
            data_science=data_science,
            plot_format=payload.plot_format,
            setup_sql=setup_sql,
        )
        ok, feedback = evaluate_code_expectations(runtime, exec_res, expected)
        result = VerificationResult(
            engine="code",
            mode=mode_str,
            status="ok" if ok else exec_res.status,
            passed=ok,
            feedback=feedback,
            diagnostics=exec_res.diagnostics,
            details={"execution": exec_res.model_dump()},
        )

    if payload.record_attempt and result.status != "unavailable":
        _record_exercise_attempt(
            topic_id=payload.topic_id,
            exercise_id=payload.exercise_id,
            difficulty=int(exercise["difficulty"]),
            mode=mode_str,
            submission=payload.code,
            result=result,
            total_topic_exercises=len(raw_exercises),
        )

    return result
