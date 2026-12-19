#!/usr/bin/env python3
"""Validate declarative curriculum schemas, MDX anatomy, KaTeX syntax, and DAG acyclicity."""

import re
import sys
from collections import deque
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field, ValidationError

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONTENT_DIR = ROOT_DIR / "content"

ALLOWED_SECTIONS: dict[str, set[str]] = {
    "math": {
        "foundations",
        "algebra",
        "linear-algebra",
        "calculus",
        "geometry",
        "probability",
        "discrete",
    },
    "programming": {
        "python",
        "data-science",
        "algorithms",
    },
}

VerificationMode = Literal[
    "symbolic_equiv",
    "antiderivative",
    "equation_set",
    "matrix_equiv",
    "numeric_tol",
    "step_equiv",
    "geometry_2d",
    "geometry_3d",
    "lean_proof",
    "code_python",
    "code_cpp",
    "code_sql",
]

FENCED_CODE_RE = re.compile(r"```.*?```", re.DOTALL)
INLINE_CODE_RE = re.compile(r"`[^`\n]+`")


class TopicMeta(BaseModel):
    """Schema for topic meta.yaml."""

    id: str = Field(min_length=3)
    title: str = Field(min_length=2)
    domain: Literal["math", "programming"]
    section: str = Field(min_length=2)
    order: int = Field(ge=1)
    summary: str = Field(min_length=5)
    prerequisites: list[str] = Field(default_factory=list)
    estimated_minutes: int = Field(ge=1, le=300)
    tags: list[str] = Field(default_factory=list)


class ExerciseRegression(BaseModel):
    """Canonical pass/fail regression cases for automated pytest checks."""

    pass_cases: list[Any] = Field(default_factory=list)
    fail_cases: list[Any] = Field(default_factory=list)


class ExerciseItem(BaseModel):
    """Schema for an individual exercise inside exercises.yaml."""

    id: str = Field(min_length=2)
    title: str = Field(min_length=2)
    difficulty: Literal[1, 2, 3, 4]
    mode: VerificationMode
    estimated_minutes: int = Field(ge=1, le=180)
    concepts: list[str] = Field(min_length=1)
    prompt_mdx: str = Field(min_length=5)
    hints: list[str] = Field(min_length=2, max_length=3)
    solution_mdx: str = Field(min_length=5)
    workspace: dict[str, Any] | None = None
    expected: dict[str, Any] = Field(min_length=1)
    regression: ExerciseRegression | None = None


class ExerciseFile(BaseModel):
    """Root schema for exercises.yaml."""

    exercises: list[ExerciseItem] = Field(min_length=1)


def _strip_code(text: str) -> str:
    cleaned = FENCED_CODE_RE.sub("", text)
    return INLINE_CODE_RE.sub("", cleaned)


def _check_balanced_braces(expr: str) -> bool:
    depth = 0
    idx = 0
    while idx < len(expr):
        ch = expr[idx]
        if ch == "\\" and idx + 1 < len(expr):
            idx += 2
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth < 0:
                return False
        idx += 1
    return depth == 0


def check_katex_syntax(text: str, label: str) -> list[str]:
    """Validate balanced KaTeX $ / $$ delimiters and brace nesting outside code blocks."""
    errors: list[str] = []
    cleaned = _strip_code(text)

    # Check display math $$...$$
    idx = 0
    in_display = False
    display_start = 0
    non_display_chunks: list[str] = []
    chunk_start = 0
    while idx < len(cleaned):
        if cleaned[idx] == "\\" and idx + 1 < len(cleaned):
            idx += 2
            continue
        if cleaned[idx : idx + 2] == "$$":
            if not in_display:
                non_display_chunks.append(cleaned[chunk_start:idx])
                in_display = True
                display_start = idx + 2
            else:
                expr = cleaned[display_start:idx]
                if not _check_balanced_braces(expr):
                    errors.append(f"{label}: unbalanced braces in display math block.")
                in_display = False
                chunk_start = idx + 2
            idx += 2
            continue
        idx += 1

    if in_display:
        errors.append(f"{label}: unclosed display math delimiter '$$'.")
        return errors
    non_display_chunks.append(cleaned[chunk_start:])

    # Check inline math $...$ across remaining text
    remainder = "".join(non_display_chunks)
    in_inline = False
    inline_start = 0
    idx = 0
    while idx < len(remainder):
        if remainder[idx] == "\\" and idx + 1 < len(remainder):
            idx += 2
            continue
        if remainder[idx] == "$":
            if not in_inline:
                in_inline = True
                inline_start = idx + 1
            else:
                expr = remainder[inline_start:idx]
                if not _check_balanced_braces(expr):
                    errors.append(f"{label}: unbalanced braces in inline math '{expr[:40]}'.")
                in_inline = False
            idx += 1
            continue
        idx += 1

    if in_inline:
        errors.append(f"{label}: unclosed inline math delimiter '$'.")

    return errors


def check_mdx_anatomy(mdx_text: str, label: str) -> list[str]:
    """Ensure every theory.mdx contains all mandatory pedagogical components."""
    errors: list[str] = []
    required_tags = [
        ("<Motivation", "<Motivation>"),
        ("<Intuition", "<Intuition>"),
        ("<Pitfall", "<Pitfall>"),
        ("<WorkedExample", "<WorkedExample>"),
    ]
    for prefix, display in required_tags:
        if prefix not in mdx_text:
            errors.append(f"{label}: missing mandatory pedagogical block {display}.")

    if "<FormalDef" not in mdx_text and "<Theorem" not in mdx_text:
        errors.append(f"{label}: missing mandatory <FormalDef> or <Theorem> block.")

    return errors


def validate_dag(graph: dict[str, list[str]]) -> list[str]:
    """Verify all prerequisite references exist and the dependency graph is acyclic."""
    errors: list[str] = []
    in_degree: dict[str, int] = {node: 0 for node in graph}
    dependents: dict[str, list[str]] = {node: [] for node in graph}

    for node, prereqs in graph.items():
        for prereq in prereqs:
            if prereq == node:
                errors.append(f"DAG error: topic '{node}' cannot depend on itself.")
                continue
            if prereq not in graph:
                errors.append(f"DAG error: topic '{node}' references unknown prereq '{prereq}'.")
                continue
            dependents[prereq].append(node)
            in_degree[node] += 1

    queue = deque(node for node, deg in in_degree.items() if deg == 0)
    visited = 0
    while queue:
        current = queue.popleft()
        visited += 1
        for nxt in dependents[current]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if visited != len(graph):
        cycle_nodes = sorted(node for node, deg in in_degree.items() if deg > 0)
        errors.append(f"DAG error: prerequisite cycle detected involving {cycle_nodes}.")

    return errors


def validate_content_dir(content_dir: Path = DEFAULT_CONTENT_DIR) -> tuple[list[str], int, int]:
    """Validate all topics under content_dir. Returns (errors, topic_count, exercise_count)."""
    errors: list[str] = []
    graph: dict[str, list[str]] = {}
    seen_ids: set[str] = set()
    topic_count = 0
    exercise_count = 0

    for meta_path in sorted(content_dir.rglob("meta.yaml")):
        topic_dir = meta_path.parent
        rel = topic_dir.relative_to(content_dir).as_posix()
        topic_count += 1

        try:
            raw_meta = yaml.safe_load(meta_path.read_text(encoding="utf-8"))
            meta = TopicMeta.model_validate(raw_meta)
        except (yaml.YAMLError, ValidationError) as exc:
            errors.append(f"{rel}/meta.yaml: {exc}")
            continue

        if meta.section not in ALLOWED_SECTIONS[meta.domain]:
            errors.append(
                f"{rel}/meta.yaml: invalid section '{meta.section}' for domain '{meta.domain}'."
            )

        if meta.id in seen_ids:
            errors.append(f"{rel}/meta.yaml: duplicate topic id '{meta.id}'.")
        seen_ids.add(meta.id)
        graph[meta.id] = list(meta.prerequisites)

        # Validate theory.mdx
        theory_path = topic_dir / "theory.mdx"
        if not theory_path.exists():
            errors.append(f"{rel}: missing required theory.mdx.")
        else:
            theory_text = theory_path.read_text(encoding="utf-8")
            errors.extend(check_mdx_anatomy(theory_text, f"{rel}/theory.mdx"))
            errors.extend(check_katex_syntax(theory_text, f"{rel}/theory.mdx"))

        # Validate exercises.yaml
        exercises_path = topic_dir / "exercises.yaml"
        if not exercises_path.exists():
            errors.append(f"{rel}: missing required exercises.yaml.")
        else:
            try:
                raw_ex = yaml.safe_load(exercises_path.read_text(encoding="utf-8"))
                ex_file = ExerciseFile.model_validate(raw_ex)
            except (yaml.YAMLError, ValidationError) as exc:
                errors.append(f"{rel}/exercises.yaml: {exc}")
                continue

            local_ex_ids: set[str] = set()
            for ex in ex_file.exercises:
                exercise_count += 1
                if ex.id in local_ex_ids:
                    errors.append(f"{rel}/exercises.yaml: duplicate exercise id '{ex.id}'.")
                local_ex_ids.add(ex.id)
                errors.extend(check_katex_syntax(ex.prompt_mdx, f"{rel}/{ex.id}.prompt_mdx"))
                errors.extend(check_katex_syntax(ex.solution_mdx, f"{rel}/{ex.id}.solution_mdx"))
                for h_idx, hint in enumerate(ex.hints, start=1):
                    errors.extend(check_katex_syntax(hint, f"{rel}/{ex.id}.hints[{h_idx}]"))

    errors.extend(validate_dag(graph))
    return errors, topic_count, exercise_count


def main() -> int:
    errors, topic_count, exercise_count = validate_content_dir(DEFAULT_CONTENT_DIR)
    if errors:
        print("Content validation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"Validated {topic_count} topics ({exercise_count} exercises). DAG acyclic.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
