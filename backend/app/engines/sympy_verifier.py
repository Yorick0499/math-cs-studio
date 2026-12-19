"""Symbolic & computational math verification engine powered by SymPy and NumPy."""

from __future__ import annotations

import math
import re
from typing import Any, Literal

import numpy as np
import sympy as sp
from sympy.parsing.latex import parse_latex
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    parse_expr,
    standard_transformations,
)

from app.engines.contracts import DiagnosticItem, VerificationResult

MathMode = Literal[
    "symbolic_equiv",
    "antiderivative",
    "equation_set",
    "matrix_equiv",
    "numeric_tol",
    "step_equiv",
]

MathAction = Literal["simplify", "diff", "integrate", "solve", "approx"]

PARSER_TRANSFORMS = standard_transformations + (
    implicit_multiplication_application,
    convert_xor,
)

LOCAL_DICT: dict[str, Any] = {
    "eps": sp.Symbol("eps"),
    "epsilon": sp.Symbol("eps"),
    "varepsilon": sp.Symbol("eps"),
    "pi": sp.pi,
    "e": sp.E,
    "E": sp.E,
    "I": sp.I,
    "ln": sp.log,
    "log": sp.log,
    "sqrt": sp.sqrt,
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "tg": sp.tan,
    "cot": sp.cot,
    "ctg": sp.cot,
    "sec": sp.sec,
    "csc": sp.csc,
    "asin": sp.asin,
    "arcsin": sp.asin,
    "acos": sp.acos,
    "arccos": sp.acos,
    "atan": sp.atan,
    "arctan": sp.atan,
    "exp": sp.exp,
    "abs": sp.Abs,
}

LATEX_MATRIX_RE = re.compile(
    r"\\begin\{(?:p|b|v|B|V)?matrix\}(.*?)\\end\{(?:p|b|v|B|V)?matrix\}",
    re.DOTALL,
)


def _normalize_symbols(expr: sp.Expr) -> sp.Expr:
    """Canonicalize equivalent Greek/constant symbols (e.g. varepsilon -> eps)."""
    subs_map: dict[sp.Symbol, sp.Expr] = {}
    for sym in expr.free_symbols:
        name = str(sym)
        if name in {"epsilon", "varepsilon", "ε"}:
            subs_map[sym] = sp.Symbol("eps")
        elif name == "e":
            subs_map[sym] = sp.E
    return expr.xreplace(subs_map) if subs_map else expr


def _preprocess_latex(raw: str) -> str:
    """Clean MathLive / user LaTeX quirks before SymPy parsing."""
    text = raw.strip()
    if text.startswith("$$") and text.endswith("$$"):
        text = text[2:-2].strip()
    elif text.startswith("$") and text.endswith("$"):
        text = text[1:-1].strip()

    replacements = [
        (r"\left", ""),
        (r"\right", ""),
        (r"\,", " "),
        (r"\;", " "),
        (r"\:", " "),
        (r"\!", ""),
        (r"\ ", " "),
        (r"\cdot", "*"),
        (r"\times", "*"),
        (r"\varepsilon", r"\epsilon"),
        (r"\tg", r"\tan"),
        (r"\ctg", r"\cot"),
    ]
    for src, dst in replacements:
        text = text.replace(src, dst)

    # Convert \operatorname{...} and \mathrm{...}
    text = re.sub(r"\\(?:operatorname|mathrm|text)\{([a-zA-Z]+)\}", r"\1", text)
    return text.strip()


def _latex_to_plain_fallback(text: str) -> str:
    """Best-effort converter from common LaTeX constructs to SymPy plain syntax."""
    s = text
    # Iteratively convert simple \frac{a}{b}
    frac_re = re.compile(r"\\frac\{([^{}]+)\}\{([^{}]+)\}")
    for _ in range(8):
        updated = frac_re.sub(r"((\1)/(\2))", s)
        if updated == s:
            break
        s = updated
    sqrt_re = re.compile(r"\\sqrt\{([^{}]+)\}")
    for _ in range(8):
        updated = sqrt_re.sub(r"sqrt(\1)", s)
        if updated == s:
            break
        s = updated
    s = s.replace(r"\epsilon", "eps").replace(r"\pi", "pi")
    s = re.sub(r"\\(sin|cos|tan|cot|ln|log|exp|arcsin|arccos|arctan)", r"\1", s)
    s = s.replace("{", "(").replace("}", ")")
    return s


def parse_math_expr(raw: str) -> sp.Expr:
    """Parse LaTeX or standard algebraic notation into a normalized SymPy expression."""
    cleaned = _preprocess_latex(raw)
    if not cleaned:
        raise ValueError("Puste wyrażenie matematyczne.")

    # Handle explicit equation form if caller passed expr directly without splitting
    if "\\" not in cleaned:
        try:
            expr = parse_expr(cleaned, local_dict=LOCAL_DICT, transformations=PARSER_TRANSFORMS)
            return _normalize_symbols(expr)
        except Exception as exc:
            raise ValueError(f"Nie udało się sparsować wyrażenia „{raw}”: {exc}") from exc

    # LaTeX path: try Lark backend first, then fallback converter
    try:
        expr = parse_latex(cleaned, backend="lark")
        if isinstance(expr, sp.Expr):
            return _normalize_symbols(expr)
    except Exception:
        pass

    fallback = _latex_to_plain_fallback(cleaned)
    try:
        expr = parse_expr(fallback, local_dict=LOCAL_DICT, transformations=PARSER_TRANSFORMS)
        return _normalize_symbols(expr)
    except Exception as exc:
        raise ValueError(f"Nie udało się zinterpretować zapisu LaTeX „{raw}”: {exc}") from exc


def _split_equation_or_expr(raw: str) -> tuple[bool, sp.Expr]:
    """Return (is_equation, expr_or_lhs_minus_rhs)."""
    cleaned = _preprocess_latex(raw)
    if "=" in cleaned:
        parts = cleaned.split("=")
        if len(parts) != 2 or not parts[0].strip() or not parts[1].strip():
            raise ValueError(f"Niepoprawna postać równania: „{raw}”.")
        lhs = parse_math_expr(parts[0])
        rhs = parse_math_expr(parts[1])
        return True, sp.simplify(lhs - rhs)
    return False, parse_math_expr(cleaned)


def _are_expressions_equivalent(expr_a: sp.Expr, expr_b: sp.Expr) -> bool:
    """Check exact symbolic equivalence with a deterministic NumPy spot-check fallback."""
    diff = expr_a - expr_b
    if diff == 0:
        return True

    try:
        if sp.simplify(diff) == 0:
            return True
    except Exception:
        pass

    try:
        if sp.simplify(sp.expand(diff)) == 0:
            return True
    except Exception:
        pass

    try:
        if sp.trigsimp(diff) == 0:
            return True
    except Exception:
        pass

    # Numerical spot-check fallback for complex equivalent forms (only if symbols match)
    syms_a = expr_a.free_symbols
    syms_b = expr_b.free_symbols
    if syms_a != syms_b:
        return False

    ordered_syms = sorted(syms_a, key=lambda s: str(s))
    if not ordered_syms:
        try:
            val_a = complex(sp.N(expr_a, 15))
            val_b = complex(sp.N(expr_b, 15))
            return abs(val_a - val_b) <= 1e-9
        except Exception:
            return False

    try:
        fn_a = sp.lambdify(ordered_syms, expr_a, modules=["numpy"])
        fn_b = sp.lambdify(ordered_syms, expr_b, modules=["numpy"])
    except Exception:
        return False

    rng = np.random.default_rng(seed=2026)
    valid_samples = 0
    for _ in range(16):
        sample = [float(x) for x in rng.uniform(0.6, 3.8, size=len(ordered_syms))]
        try:
            va = complex(fn_a(*sample))
            vb = complex(fn_b(*sample))
        except Exception:
            continue
        if not (math.isfinite(va.real) and math.isfinite(va.imag)):
            continue
        if not (math.isfinite(vb.real) and math.isfinite(vb.imag)):
            continue
        valid_samples += 1
        if abs(va - vb) > 1e-7 * max(1.0, abs(vb)):
            return False

    return valid_samples >= 6


def _parse_solution_set(raw: str | list[Any]) -> list[sp.Expr]:
    """Parse user or expected solution set into a list of SymPy expressions."""
    if isinstance(raw, list):
        return [parse_math_expr(str(item)) for item in raw]

    text = _preprocess_latex(raw)
    # Strip outer set braces \{ ... \} or { ... } or [ ... ]
    text = re.sub(r"^\\?\{|\\?\}$", "", text).strip()
    if text.startswith("[") and text.endswith("]"):
        text = text[1:-1].strip()
    if not text:
        return []

    tokens = [tok.strip() for tok in re.split(r"[;,]", text) if tok.strip()]
    values: list[sp.Expr] = []
    for tok in tokens:
        if "=" in tok:
            _, rhs = tok.split("=", 1)
            values.append(parse_math_expr(rhs))
        else:
            values.append(parse_math_expr(tok))
    return values


def _parse_matrix(raw: str | list[list[Any]]) -> sp.Matrix:
    """Parse LaTeX matrix or nested list into a SymPy Matrix."""
    if isinstance(raw, list):
        rows = [[parse_math_expr(str(cell)) for cell in row] for row in raw]
        return sp.Matrix(rows)

    text = raw.strip()
    match = LATEX_MATRIX_RE.search(text)
    if match:
        body = match.group(1).strip()
        row_strs = [r.strip() for r in re.split(r"\\\\", body) if r.strip()]
        rows = [
            [parse_math_expr(cell.strip()) for cell in row.split("&")]
            for row in row_strs
        ]
        return sp.Matrix(rows)

    # Support bracket syntax like [[1, 2], [3, 4]]
    if text.startswith("[") and text.endswith("]"):
        inner = text[1:-1].strip()
        row_matches = re.findall(r"\[([^\[\]]+)\]", inner)
        if row_matches:
            rows = [
                [parse_math_expr(cell.strip()) for cell in row.split(",")]
                for row in row_matches
            ]
            return sp.Matrix(rows)

    raise ValueError("Nie rozpoznano formatu macierzy (użyj zapisu LaTeX lub [[a,b],[c,d]]).")


def verify_math(
    mode: MathMode,
    submission: str,
    expected: dict[str, Any],
    previous_step: str | None = None,
) -> VerificationResult:
    """Verify a user's mathematical submission against expected payload using SymPy."""
    try:
        if mode == "symbolic_equiv":
            user_expr = parse_math_expr(submission)
            exp_expr = parse_math_expr(str(expected["expression"]))
            passed = _are_expressions_equivalent(user_expr, exp_expr)
            return VerificationResult(
                engine="sympy",
                mode=mode,
                status="ok",
                passed=passed,
                feedback=(
                    "Poprawna odpowiedź — wyrażenia są symbolicznie równoważne."
                    if passed
                    else "Wyrażenie nie jest równoważne oczekiwanemu wynikowi. Sprawdź rachunki."
                ),
                details={
                    "parsed_latex": sp.latex(user_expr),
                    "simplified_latex": sp.latex(sp.simplify(user_expr)),
                },
            )

        if mode == "antiderivative":
            var_name = str(expected.get("variable", "x"))
            var = sp.Symbol(var_name)
            user_expr = parse_math_expr(submission)
            user_deriv = sp.diff(user_expr, var)
            if "integrand" in expected:
                target_deriv = parse_math_expr(str(expected["integrand"]))
            else:
                target_deriv = sp.diff(parse_math_expr(str(expected["expression"])), var)

            passed = _are_expressions_equivalent(user_deriv, target_deriv)
            return VerificationResult(
                engine="sympy",
                mode=mode,
                status="ok",
                passed=passed,
                feedback=(
                    "Poprawna funkcja pierwotna (z dokładnością do stałej + C)."
                    if passed
                    else "Pochodna Twojej odpowiedzi nie zgadza się z funkcją podcałkową."
                ),
                details={
                    "parsed_latex": sp.latex(user_expr),
                    "derivative_latex": sp.latex(sp.simplify(user_deriv)),
                },
            )

        if mode == "equation_set":
            user_vals = _parse_solution_set(submission)
            exp_vals = _parse_solution_set(expected["solutions"])
            if len(user_vals) != len(exp_vals):
                passed = False
            else:
                remaining = list(exp_vals)
                passed = True
                for u_val in user_vals:
                    match_idx = next(
                        (
                            idx
                            for idx, e_val in enumerate(remaining)
                            if _are_expressions_equivalent(u_val, e_val)
                        ),
                        None,
                    )
                    if match_idx is None:
                        passed = False
                        break
                    remaining.pop(match_idx)

            return VerificationResult(
                engine="sympy",
                mode=mode,
                status="ok",
                passed=passed,
                feedback=(
                    "Poprawny zbiór rozwiązań równania."
                    if passed
                    else (
                        "Zbiór rozwiązań nie zgadza się z oczekiwanym "
                        "(sprawdź brakujące lub nadmiarowe pierwiastki)."
                    )
                ),
                details={"parsed_count": len(user_vals), "expected_count": len(exp_vals)},
            )

        if mode == "matrix_equiv":
            user_mat = _parse_matrix(submission)
            exp_mat = _parse_matrix(expected["matrix"])
            if user_mat.shape != exp_mat.shape:
                passed = False
                msg = (
                    f"Niezgodny wymiar macierzy: otrzymano "
                    f"{user_mat.shape[0]}×{user_mat.shape[1]}, "
                    f"oczekiwano {exp_mat.shape[0]}×{exp_mat.shape[1]}."
                )
            else:
                passed = all(
                    _are_expressions_equivalent(user_mat[i, j], exp_mat[i, j])
                    for i in range(user_mat.rows)
                    for j in range(user_mat.cols)
                )
                msg = (
                    "Poprawna macierz — wszystkie elementy są równoważne."
                    if passed
                    else "Co najmniej jeden element macierzy różni się od oczekiwanego."
                )
            return VerificationResult(
                engine="sympy",
                mode=mode,
                status="ok",
                passed=passed,
                feedback=msg,
                details={"shape": list(user_mat.shape), "parsed_latex": sp.latex(user_mat)},
            )

        if mode == "numeric_tol":
            user_expr = parse_math_expr(submission)
            if user_expr.free_symbols:
                return VerificationResult(
                    engine="sympy",
                    mode=mode,
                    status="ok",
                    passed=False,
                    feedback="Oczekiwana jest wartość liczbowa (bez zmiennych symbolicznych).",
                    details={"parsed_latex": sp.latex(user_expr)},
                )
            user_complex = complex(sp.N(user_expr, 15))
            if abs(user_complex.imag) > 1e-9:
                return VerificationResult(
                    engine="sympy",
                    mode=mode,
                    status="ok",
                    passed=False,
                    feedback="Oczekiwana jest liczba rzeczywista.",
                )
            expected_val = float(expected["value"])
            tol = float(expected.get("tol", 1e-6))
            delta = abs(user_complex.real - expected_val)
            passed = delta <= tol
            return VerificationResult(
                engine="sympy",
                mode=mode,
                status="ok",
                passed=passed,
                feedback=(
                    "Poprawny wynik liczbowy w zadanej tolerancji."
                    if passed
                    else (
                        f"Wartość liczbowa ({user_complex.real:.6g}) "
                        "odbiega od oczekiwanego wyniku."
                    )
                ),
                details={"numeric_value": user_complex.real, "abs_error": delta, "tol": tol},
            )

        if mode == "step_equiv":
            prev_raw = (
                previous_step
                if previous_step is not None
                else str(expected.get("previous", ""))
            )
            if not prev_raw.strip():
                raise ValueError("Brak poprzedniego kroku do porównania równoważności.")

            is_eq_prev, prev_expr = _split_equation_or_expr(prev_raw)
            is_eq_next, next_expr = _split_equation_or_expr(submission)

            if is_eq_prev != is_eq_next:
                passed = False
            elif is_eq_prev:
                # Equations A=0 and B=0 are equivalent if A/B is a non-zero constant
                if prev_expr == 0 and next_expr == 0:
                    passed = True
                elif prev_expr == 0 or next_expr == 0:
                    passed = False
                else:
                    ratio = sp.simplify(next_expr / prev_expr)
                    passed = (not ratio.free_symbols) and ratio != 0
                    if not passed:
                        passed = _are_expressions_equivalent(
                            prev_expr, next_expr
                        ) or _are_expressions_equivalent(prev_expr, -next_expr)
            else:
                passed = _are_expressions_equivalent(prev_expr, next_expr)

            return VerificationResult(
                engine="sympy",
                mode=mode,
                status="ok",
                passed=passed,
                feedback=(
                    "Krok poprawny — przekształcenie zachowuje równoważność algebraiczną."
                    if passed
                    else "Uwaga: ten krok nie jest algebraicznie równoważny poprzedniej linii."
                ),
                details={
                    "prev_latex": sp.latex(prev_expr),
                    "next_latex": sp.latex(next_expr),
                },
            )

        raise ValueError(f"Nieobsługiwany tryb weryfikacji SymPy: {mode}")

    except Exception as exc:
        return VerificationResult(
            engine="sympy",
            mode=mode,
            status="error",
            passed=False,
            feedback=f"Błąd analizy wyrażenia: {exc}",
            diagnostics=[DiagnosticItem(severity="error", message=str(exc))],
        )


def run_math_action(
    action: MathAction, expression: str, variable: str = "x"
) -> dict[str, Any]:
    """Execute a SymPy quick action for the Math Scratchpad."""
    var = sp.Symbol(variable.strip() or "x")
    try:
        if action == "solve":
            _, target_expr = _split_equation_or_expr(expression)
            solutions = sp.solve(target_expr, var)
            if not solutions:
                return {
                    "status": "ok",
                    "action": action,
                    "result_latex": r"\emptyset",
                    "result_text": "[]",
                    "feedback": f"Brak rozwiązań względem zmiennej {var}.",
                }
            latex_items = ", ".join(sp.latex(sol) for sol in solutions)
            return {
                "status": "ok",
                "action": action,
                "result_latex": f"{sp.latex(var)} \\in \\left\\{{ {latex_items} \\right\\}}",
                "result_text": ", ".join(str(sol) for sol in solutions),
                "feedback": f"Znaleziono {len(solutions)} rozwiązanie(a) względem {var}.",
            }

        expr = parse_math_expr(expression)
        if action == "simplify":
            result = sp.simplify(expr)
            return {
                "status": "ok",
                "action": action,
                "result_latex": sp.latex(result),
                "result_text": str(result),
                "feedback": "Wyrażenie zostało uproszczone.",
            }

        if action == "diff":
            result = sp.simplify(sp.diff(expr, var))
            return {
                "status": "ok",
                "action": action,
                "result_latex": sp.latex(result),
                "result_text": str(result),
                "feedback": f"Pochodna względem zmiennej {var}.",
            }

        if action == "integrate":
            result = sp.integrate(expr, var)
            return {
                "status": "ok",
                "action": action,
                "result_latex": f"{sp.latex(result)} + C",
                "result_text": f"{result} + C",
                "feedback": f"Całka nieoznaczona względem zmiennej {var}.",
            }

        if action == "approx":
            approx_val = sp.N(expr, 8)
            return {
                "status": "ok",
                "action": action,
                "result_latex": sp.latex(approx_val),
                "result_text": str(approx_val),
                "feedback": "Przybliżenie numeryczne (8 cyfr znaczących).",
            }

        raise ValueError(f"Nieznana akcja SymPy: {action}")
    except Exception as exc:
        return {
            "status": "error",
            "action": action,
            "result_latex": "",
            "result_text": "",
            "feedback": f"Błąd wykonania operacji: {exc}",
        }
