<p align="center">
  <img src="docs/assets/banner.svg" alt="Math &amp; CS Studio Banner" width="100%" />
</p>

<p align="center">
  <strong>Local-first academic learning studio for formal Mathematics and Computer Science</strong><br/>
  Rigorous university-grade theory, interactive 2D/3D geometry, dual scratchpads, and automated four-engine verification — running quietly on your own machine.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Milestone-M6%20Complete%20(M0%E2%80%93M6)-10B981?style=flat-square&logo=github" alt="Milestone M6 Complete" />
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%20%2B%20TS-61DAFB?style=flat-square&logo=react&logoColor=white" alt="Frontend Stack" />
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python%203.12-009688?style=flat-square&logo=fastapi&logoColor=white" alt="Backend Stack" />
  <img src="https://img.shields.io/badge/Storage-Local%20SQLite-FBBF24?style=flat-square&logo=sqlite&logoColor=black" alt="Local SQLite" />
  <img src="https://img.shields.io/badge/Engines-SymPy%20%7C%20Lean%204%20%7C%20Geometry%20%7C%20Code-818CF8?style=flat-square" alt="Four Engines" />
  <img src="https://img.shields.io/badge/UI%20%26%20Content-Polish%20(pl--PL)-DC143C?style=flat-square" alt="Polish UI and Content" />
</p>

<p align="center">
  <img src="docs/assets/divider.svg" alt="" width="100%" />
</p>

## Key Features

- **Four-Engine Verification & Execution Core:**
  - **Symbolic & Computational (`SymPy + NumPy`):** Parses LaTeX to SymPy AST with modes for `symbolic_equiv`, `antiderivative` ($+C$-aware), `equation_set`, `matrix_equiv`, `numeric_tol`, and `step_equiv` (line-by-line equivalence checking).
  - **Formal Proofs (`Lean 4`):** Verifies theorems via local `lake env lean --json` (checks theorem signature, forbids `sorry`, surfaces tactic diagnostics) with **graceful degradation** when Lean is not installed.
  - **2D & 3D Geometry (`JSXGraph` + `React Three Fiber`):** Validates geometric invariants (collinearity, parallelism, perpendicularity, area, volume, vector equations) within numerical tolerance.
  - **Sandboxed Code Playground (`Python`, `C++`, `SQL`):** Isolated `TemporaryDirectory` execution with `stdin`, automatic `matplotlib` SVG/PNG & `pandas` table capture, parsed `g++` diagnostics, and in-memory SQLite queries.
- **Dual Persisted Scratchpads (*Brudnopis*):**
  - **Math Scratchpad:** Cell-based MathLive notebook with SymPy quick actions, step-by-step equivalence check (*„Sprawdź krok”*), live Mafs plotter with sliders, 2D sketch canvas, and Lean 4 sandbox tab.
  - **Code Playground:** Monaco editor available globally and as a slide-over drawer inside any lesson or exercise.
- **4-Tier Difficulty Scale & Mastery Matrix:**
  - Every exercise is graded across **Tier 1 (Fundament)**, **Tier 2 (Standard)**, **Tier 3 (Zaawansowany)**, and **Tier 4 (Wyzwanie)** with progressive hints, Random Practice Sets, and per-tier Mastery Breakdowns (`T1–T4`).
- **Declarative Curriculum & Prerequisite DAG:**
  - 100% file-driven curriculum under `content/` (`meta.yaml`, `theory.mdx`, `exercises.yaml`, `proofs/*.lean`) compiled into a validated acyclic dependency graph (`content/manifest.json`).
- **100% Local-First Privacy:**
  - All progress, attempts, and scratchpads stay locally in `data/progress.db` (SQLite, gitignored) — no accounts, no telemetry, no cloud dependency.

<p align="center">
  <img src="docs/assets/divider.svg" alt="" width="100%" />
</p>

## Architecture

<p align="center">
  <img src="docs/assets/architecture.svg" alt="Math &amp; CS Studio System Architecture" width="100%" />
</p>

| Directory | Role |
| :--- | :--- |
| `frontend/` | Vite + React 19 + TypeScript (strict) — Polish (`pl-PL`) Deep-Work UI |
| `backend/` | FastAPI + Pydantic v2 + SQLite + unified Four-Engine verification layer |
| `lean-workspace/` | Lightweight core Lean 4 workspace (no automatic multi-GB `Mathlib` fetch) |
| `content/` | Declarative Math & CS curriculum + auto-generated `manifest.json` |
| `scripts/` | `build_manifest.py` and `validate_content.py` (schemas, KaTeX, DAG checks) |
| `data/` | Local runtime SQLite database (`progress.db`, gitignored) |

<p align="center">
  <img src="docs/assets/divider.svg" alt="" width="100%" />
</p>

## Quick Start

### Prerequisites
- **Python 3.12+** (with `venv`)
- **Node.js 20+** and `npm`
- Optional: `g++` (for C++ sandbox in M5) and [elan / Lean 4](https://github.com/leanprover/elan) (for formal proofs in M4; the app runs cleanly without Lean installed)

### Setup & Run
```bash
# 1. Create virtualenv, install backend & frontend deps, init SQLite DB, build manifest
make setup

# 2. Launch FastAPI (single worker, :8000) and Vite dev server (:5173)
make dev

# 3. Run the full verification gate (TypeScript, Ruff, content/DAG validation, pytest)
make verify

# 4. Rebuild manifest and validate declarative content only
make test-content
```

<p align="center">
  <img src="docs/assets/divider.svg" alt="" width="100%" />
</p>

## Hardware & Performance Guardrails

Designed to run cool, quiet, and responsive on laptop hardware (baseline target: **Intel Core i5 11th Gen, NVIDIA RTX 3050 Ti Mobile 4 GB VRAM, 32 GB RAM**):

- **On-Demand Frontend Bundles:** Heavy modules (`Monaco Editor`, `React Three Fiber / Three.js`, `JSXGraph`, `MathLive`) are strictly lazy-loaded via `React.lazy()` and route/tab splitting.
- **Zero Idle GPU Spin:** Every 3D `<Canvas>` enforces `frameloop="demand"` and `dpr={[1, 1.5]}`, avoids heavy post-processing passes, and disposes GPU resources on unmount.
- **Bounded Backend Execution:** Single local FastAPI worker; `asyncio.Semaphore(2)` caps concurrent `code_runner` and `lean_verifier` subprocesses; strict sandbox limits (`5–10s` timeout, `512 MB` RAM default / `1 GB` Data Science max, `64 KB` stdout cap).
- **Lean 4 Discipline:** Core Lean 4 workspace by default — never pulls multi-GB `Mathlib` automatically.

<p align="center">
  <img src="docs/assets/divider.svg" alt="" width="100%" />
</p>

## Roadmap Progress

| Milestone | Scope | Status |
| :--- | :--- | :--- |
| **M0** | Foundation, Living Control Plane, SQLite schema, validation scripts, `make verify`, showcase README | **Done** |
| **M1** | Theory Reader (`pl-PL`), Light/Dark academic UI, MDX components, sidebar tree & Prerequisite DAG | **Done** |
| **M2** | Split-Screen Workbench (Tiers 1–4), SymPy Engine, SQLite Mastery Breakdown & Math Scratchpad | **Done** |
| **M3** | Interactive 2D/3D Geometry (`Mafs`, `JSXGraph`, `R3F` demand-mode), `geometry_verifier.py` & Sketchpad | **Done** |
| **M4** | Lean 4 Proof Engine (`lean_verifier.py`, graceful degradation), Monaco + Tactic Infoview & Sandbox | **Done** |
| **M5** | Sandboxed Code Playground (`Python` plots/tables, `C++`, `SQL`, `stdin`) + global & drawer UI | **Done** |
| **M6** | Reference Polish Vertical Slice (3 DAG Math topics + 1 Python/NumPy topic + Section Problem Set) | **Done** |

### Included Reference Curriculum (27 Topics · 163 Exercises · Tiers 1–4)
- **Mathematics (`content/math/`):** All 7 sections deeply populated (25 topics) — *Foundations* (Logika formalna i Lean 4, Teoria mnogości i indukcja), *Algebra* (Funkcje, Funkcje liniowe i nieliniowe, Wielomiany i funkcje wymierne, Funkcje wykładnicze/logarytmiczne/trygonometryczne, Liczby zespolone), *Linear Algebra* (Macierze i układy, Wartości własne i diagonalizacja, Przestrzenie wektorowe i ortogonalizacja Grama–Schmidta), *Calculus* (Granice, Pochodna, Całki, Ciągi i szeregi, Zastosowania pochodnych i wzór Taylora, Funkcje wielu zmiennych i gradient), *Geometry* (Wektory 2D/3D, Geometria analityczna 2D i stożkowe, Geometria analityczna w R³), *Probability* (Bayes, Zmienne losowe i rozkłady, Rozkłady łączne i CTG/LLN), and *Discrete Math* (Kombinatoryka i rekurencja, Teoria grafów i drzewa, Teoria liczb i arytmetyka modularna).
- **Programming (`content/programming/`):** *NumPy i analiza wektorowa w praktyce* (Python + Matplotlib + Gram–Schmidt) and *Algorytmy, wejście stdin i zapytania SQL w piaskownicy* (Python, C++20, SQLite).

---

<p align="center">
  <sub>Built with strict local-first engineering discipline · Control Plane: <a href="AGENTS.md">AGENTS.md</a> · <a href="ARCHITECTURE.md">ARCHITECTURE.md</a> · <a href="CONTENT_SPEC.md">CONTENT_SPEC.md</a> · <a href="PLAN.md">PLAN.md</a></sub>
</p>
