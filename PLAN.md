# PLAN.md — Milestone Roadmap & Definitions of Done

Execute milestones sequentially in **Autonomous Milestone Merge Mode**: after `make verify` exits 0 and a concise PR is opened, autonomously squash-merge it (`gh pr merge --squash --delete-branch`), sync `main` (`git checkout main && git pull --ff-only origin main`), and delete the local feature branch. NEVER merge if `make verify` fails.

## M0 — Foundation, Control Plane & Showcase README
- [x] Initialize Git on `main` with strict `.gitignore` (excludes bootstrap prompts, `.env`, `data/*.db`, caches) and push public repo to GitHub.
- [x] Living Control Plane (`AGENTS.md`, `ARCHITECTURE.md`, `CONTENT_SPEC.md`, `PLAN.md`, `STATE.md`).
- [x] Base scaffold: `frontend/`, `backend/` (FastAPI + SQLite schema + unified engine contracts), `lean-workspace/`, `scripts/`, `content/`, `docs/assets/`, root `Makefile`.
- [x] `scripts/build_manifest.py` and `scripts/validate_content.py` (schema, MDX anatomy, KaTeX delimiters, DAG acyclicity).
- [x] Showcase `README.md` with original cyber/math/programming SVGs (`docs/assets/banner.svg`, `docs/assets/architecture.svg`).
- [x] **DoD:** `make verify` passes with exit code 0; PR opened from `feat/m0-foundation` to `main`.

## M1 — Theory Reader & Academic Navigation
- [x] Polish UI (`pl-PL`) with Deep-Work Light & Dark themes (65–75ch reading layout).
- [x] MDX renderer with KaTeX and semantic components: `<Motivation>`, `<Intuition>`, `<FormalDef>`, `<Theorem>`, `<Proof collapsible>`, `<Pitfall>`, `<WorkedExample>`.
- [x] Sidebar curriculum tree + interactive Prerequisite DAG Syllabus Graph fed by `content/manifest.json`.
- [x] **DoD:** Sample topic renders cleanly in Light/Dark mode; `make verify` passes; PR merged.

## M2 — Exercise Workbench (Tier 1–4), SymPy Engine & Math Scratchpad
- [x] Split-screen Workbench (prompt + progressive hints + solution | MathLive input + slide-over Scratchpad).
- [x] `sympy_verifier.py` (`symbolic_equiv`, `antiderivative`, `equation_set`, `matrix_equiv`, `numeric_tol`, `step_equiv`).
- [x] Difficulty (`1–4`), mode, and status filters + Random Practice Set generator + SQLite progress & Tier Mastery Breakdown (`T1–T4`).
- [x] Math Scratchpad persisted in SQLite: cell-based MathLive notebook, SymPy quick actions, „Sprawdź krok”, „Przenieś do odpowiedzi”, live Mafs plotter with sliders.
- [x] **DoD:** Automated regression verifies pass/fail cases; MathLive lazy-loaded; `make verify` passes; PR merged.

## M3 — Geometry 2D & 3D + Sketchpad
- [x] Interactive `<MafsPlot>` components in MDX with theme-aware palettes.
- [x] Lazy-loaded JSXGraph 2D construction exercises + `geometry_verifier.py` (collinearity, parallelism, perpendicularity, area, volume, vectors).
- [x] Lazy-loaded React Three Fiber `<Scene3D>` strictly enforcing `frameloop="demand"`, `dpr={[1, 1.5]}`, and resource disposal on unmount.
- [x] Lightweight 2D sketch canvas integrated into Math Scratchpad.
- [x] **DoD:** Unit tests cover geometric invariants; GPU restraint verified; `make verify` passes; PR merged.

## M4 — Lean 4 Proof Engine & Sandbox
- [x] Lightweight `lean-workspace/` (core Lean 4 only; no auto-download of Mathlib).
- [x] `lean_verifier.py` (`lake env lean --json`, `asyncio.Semaphore(2)`, no `sorry`, theorem signature check, graceful degradation when Lean is absent).
- [x] Lazy-loaded Monaco Editor + Tactic State Infoview panel + fill-in-the-blank proof templates + Lean Sandbox tab in Math Scratchpad.
- [x] **DoD:** Works with Lean installed and degrades cleanly without Lean; `make verify` passes; PR merged.

## M5 — Code Playground (Interpreter & Compiler)
- [x] `code_runner/` (`registry.py` + `sandbox.py`: `TemporaryDirectory`, `asyncio.Semaphore(2)`, timeout 5–10s, RAM 512 MB–1 GB, stdout 64 KB cap).
- [x] `/api/runtimes` auto-detection; Python (`matplotlib` PNG/SVG + `pandas` table capture), C++ (`g++` diagnostics), SQL (SQLite in-memory), `stdin`.
- [x] Global Lab view + slide-over Code Playground drawer with lazy-loaded Monaco Editor.
- [x] **DoD:** Sandbox limit & runtime unit tests pass; `make verify` passes; PR merged.

## M6 — Reference Vertical Slice (Gold Standard Polish Content)
- [x] Math (3 connected DAG topics in `content/math/`): *Funkcje liniowe i nieliniowe* → *Pochodna funkcji* → *Całka nieoznaczona i oznaczona* with full pedagogical anatomy, Mafs/3D visuals, Tiers 1–4 exercises (≥1 JSXGraph 2D + ≥1 Lean 4 proof), and Section Problem Set.
- [x] Programming (1 topic in `content/programming/python/`): *NumPy i analiza wektorowa w praktyce* (Python + `matplotlib`).
- [x] **DoD:** Full math/code/content regression green via `make verify`; final `README.md` sync; PR merged.
