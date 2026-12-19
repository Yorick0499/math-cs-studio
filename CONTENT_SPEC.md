# CONTENT_SPEC.md — Declarative Curriculum & Exercise Specification

## 1. Language & Pedagogical Standard
- **Language:** All educational text, titles, hints, and solutions MUST be in **Polish (`pl-PL`)**. Add English academic terms in parentheses on first introduction (e.g., *Ciągłość jednostajna (Uniform Continuity)*).
- **Rigor:** University-grade definitions (quantifiers, explicit domains) paired with geometric intuition, counterexamples, and strategic worked examples (MIT OCW / ETH Zürich / MIMUW caliber).
- **Declarative Only:** Never hardcode lessons or exercises in React components.

## 2. Taxonomy & Prerequisite DAG
Directory layout under `content/`:
- `content/math/{foundations,algebra,linear-algebra,calculus,geometry,probability,discrete}/<topic-slug>/`
- `content/programming/{python,data-science,algorithms}/<topic-slug>/`

Each topic directory contains:
- `meta.yaml` (required) — metadata & `prerequisites: [topic_id, ...]` forming an acyclic DAG.
- `theory.mdx` (required) — structured lesson using mandatory pedagogical components.
- `exercises.yaml` (required) — 4-tier exercise bank with regression cases.
- `proofs/*.lean` (optional) — Lean 4 proof templates & reference solutions.

## 3. `meta.yaml` Schema
```yaml
id: math/calculus/derivatives       # unique "<domain>/<section>/<slug>"
title: Pochodna funkcji (Derivative)
domain: math                        # math | programming
section: calculus
order: 2                            # integer ordering within section
summary: Krótki opis tematu po polsku.
prerequisites:
  - math/algebra/functions
estimated_minutes: 45
tags: [analiza, pochodna, granice]
```

## 4. Mandatory Lesson Anatomy (`theory.mdx`)
Every `theory.mdx` MUST include all five pedagogical blocks:
1. `<Motivation>` — Historical/practical problem that forced this concept's invention.
2. `<Intuition>` — Conceptual model paired with `<MafsPlot ... />` or `<Scene3D ... />`.
3. `<FormalDef>` / `<Theorem>` / `<Proof collapsible>` — Strict formalism with quantifiers & domains.
4. `<Pitfall>` — Counterexamples and edge cases ("Dlaczego to założenie jest konieczne?").
5. `<WorkedExample>` — Step-by-step solution explaining *why* each step is chosen.

## 5. `exercises.yaml` & 4-Tier Difficulty Scale (Mandatory)
Every exercise MUST define `difficulty: 1 | 2 | 3 | 4`:
- **Tier 1 — Fundament (`1`):** Direct application of a definition or single rule.
- **Tier 2 — Standard (`2`):** Combines 2–3 techniques; exam / extended high-school level.
- **Tier 3 — Zaawansowany (`3`):** Parameters, edge cases, geometric insight, non-obvious substitutions.
- **Tier 4 — Wyzwanie (`4`):** Research / Olympiad / formal proof level (often Lean 4 variant).

```yaml
exercises:
  - id: deriv-01
    title: Pochodna wielomianu
    difficulty: 1                   # 1 | 2 | 3 | 4
    mode: symbolic_equiv            # see allowed modes below
    estimated_minutes: 3
    concepts: [regula-potegowa, liniowosc]
    prompt_mdx: "Oblicz pochodną funkcji $f(x) = 3x^4 - 2x + 7$."
    hints:                          # 2–3 progressive hints required
      - "Zastosuj liniowość pochodnej."
      - "Dla wyrazu $ax^n$ pochodna wynosi $anx^{n-1}$."
    solution_mdx: "Rozwiązanie krok po kroku..."
    expected:
      expression: "12*x**3 - 2"     # verifier-specific payload
    regression:                     # tested automatically by pytest
      pass_cases: ["12x^3 - 2"]
      fail_cases: ["12x^2 - 2", "3x^3 - 2"]
```

**Allowed Verification Modes:**
`symbolic_equiv`, `antiderivative`, `equation_set`, `matrix_equiv`, `numeric_tol`, `step_equiv`, `geometry_2d`, `geometry_3d`, `lean_proof`, `code_python`, `code_cpp`, `code_sql`.

**UI Contracts:** Filter exercises by difficulty (`1–4`), mode, and completion status; support Section Problem Sets with a **Random Practice Set** generator; display per-topic and per-section **Mastery Breakdown** (`T1: 4/4 | T2: 3/4 | T3: 1/3 | T4: 0/2`).

## 6. Automated Validation (`make test-content` / `make verify`)
- `scripts/build_manifest.py` compiles `content/manifest.json` (sections, topics, prerequisites, tier counts).
- `scripts/validate_content.py` checks Pydantic schemas, mandatory MDX tags, balanced KaTeX math delimiters, prerequisite existence, and DAG acyclicity.
- `pytest` runs math regression: every `regression.pass_cases` entry MUST pass, and every `regression.fail_cases` entry MUST fail.
