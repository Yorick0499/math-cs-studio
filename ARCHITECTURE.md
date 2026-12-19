# ARCHITECTURE.md — System Design & Contracts

## 1. Architecture Overview
**Math & CS Studio** is a Local-First Full-Stack learning platform for university-grade Mathematics and Computer Science. All curriculum data lives declaratively in `content/`; all user progress and scratchpads stay local in SQLite (`data/progress.db`).

```text
math-cs-studio/
├── frontend/          # Vite + React 19 + TypeScript (strict) + Tailwind + MDX + KaTeX
├── backend/           # FastAPI + Python 3.12 + Pydantic v2 + SQLite + 4 Verification Engines
├── lean-workspace/    # Lightweight Lean 4 project (core Lean only, no Mathlib auto-fetch)
├── content/           # Declarative curriculum (math/, programming/, manifest.json)
├── scripts/           # build_manifest.py, validate_content.py
├── data/              # Local runtime SQLite DB (progress.db, gitignored)
└── docs/assets/       # Custom dark/light SVG visuals for README
```

## 2. Tech Stack & UI Principles
- **Frontend:** Vite, React 19, TypeScript (strict), Tailwind CSS, MDX, KaTeX.
  - Math input: **MathLive** (WYSIWYG → LaTeX) — lazy-loaded.
  - 2D theory plots: **Mafs**.
  - 2D geometric constructions: **JSXGraph** — lazy-loaded.
  - 3D geometry: **React Three Fiber / Three.js** (`frameloop="demand"`, `dpr={[1, 1.5]}`) — lazy-loaded.
  - Code & Lean editor: **Monaco Editor** — lazy-loaded.
- **UI Aesthetic:** Deep-work academic minimalism (*Distill.pub* / *Linear*), 65–75ch reading width, Dark & Light themes with theme-aware plot palettes, Workbench split-screen mode (left: prompt/hints/solution; right: workspace + slide-over Scratchpad).
- **Backend:** FastAPI (single worker), Python 3.12, Pydantic v2, SQLite (`backend/app/db/schema.sql`).

## 3. Four-Engine Verification & Execution Architecture
All engines reside in `backend/app/engines/` and share unified Pydantic contracts (`VerificationResult`, `ExecutionResult`):

1. **Symbolic & Computational (`sympy_verifier.py`):**
   - SymPy + NumPy; parses LaTeX → SymPy AST.
   - Modes: `symbolic_equiv`, `antiderivative` (differentiates answer for $+C$), `equation_set`, `matrix_equiv`, `numeric_tol`, `step_equiv` (checks algebraic equivalence between consecutive steps).
2. **Formal Proofs (`lean_verifier.py` + `lean-workspace/`):**
   - Invokes `lake env lean --json` gated by `asyncio.Semaphore(2)`.
   - Checks absence of `sorry`, theorem signature match, and returns tactic state/diagnostics.
   - Graceful degradation: returns `status: "unavailable"` with install instructions when Lean/Lake is missing.
3. **Geometry 2D/3D (`geometry_verifier.py`):**
   - Validates geometric invariants (collinearity, parallelism, perpendicularity, area, volume, vector equations) from JSXGraph/3D state snapshots within numerical tolerance.
4. **Code Playground (`code_runner/registry.py`, `code_runner/sandbox.py`):**
   - Fresh `TemporaryDirectory`, Linux `resource` limits (CPU/RAM `512 MB` default, up to `1 GB` Data Science, FSIZE), timeout `5–10s`, stdout truncation at `64 KB`, gated by `asyncio.Semaphore(2)`.
   - Auto-detects host runtimes via `/api/runtimes`.
   - Runtimes: **Python** (with `matplotlib` PNG/SVG & `pandas` table capture), **C++** (`g++` compile → run + parsed diagnostics), **SQL** (SQLite in-memory), plus `stdin`.

## 4. Dual Scratchpads (Brudnopis)
Persisted in SQLite `scratchpads` scoped by `scope_type` (`exercise | topic | global`):
- **Math Scratchpad:** Cell-based MathLive notebook with SymPy actions (*Uprość*, *Pochodna*, *Całka*, *Rozwiąż*, *Przybliż*), **„Sprawdź krok”** (`step_equiv`), **„Przenieś do odpowiedzi”**, live Mafs plotter with sliders, 2D sketch canvas, and Lean 4 sandbox tab.
- **Code Playground:** Monaco editor + runtime selector + `stdin` + rich output panel (stdout/stderr/diagnostics/plots/tables); available globally (Lab) and as a slide-over drawer.

## 5. Core API & Data Contracts
- `GET /api/health` — Service status and SQLite connectivity.
- `GET /api/manifest` — Returns compiled `content/manifest.json`.
- `GET /api/topics/{topic_id:path}` — Read-only topic payload (parsed `meta.yaml`, raw `theory.mdx`, `exercises.yaml` summary) with strict path-traversal protection.
- `GET /api/exercises` & `/api/exercises/{topic_id:path}` — Exercise banks for Topic Workbenches and Section Problem Sets.
- `POST /api/verify/math` (+ `/api/verify/math/action`) | `/api/verify/geometry` | `/api/verify/lean` — Returns `VerificationResult` (`status`, `passed`, `feedback`, `diagnostics`, `details`).
- `GET /api/runtimes` & `POST /api/code/run` — Returns `ExecutionResult` (`status`, `stdout`, `stderr`, `exit_code`, `artifacts`, `duration_ms`).
- `GET/PUT /api/progress` — Per-topic progress & Tier 1–4 mastery breakdown.
- `GET/PUT /api/scratchpads/{scope_type}/{scope_id}` — Read/write scoped scratchpad state (`content_json`).

## 6. SQLite Schema (`backend/app/db/schema.sql`)
- `topic_progress (topic_id PK, status, completed_at, updated_at)`
- `exercise_attempts (id PK, topic_id, exercise_id, difficulty, mode, passed, submission_json, feedback_json, created_at)`
- `scratchpads (id PK, scope_type, scope_id, domain, language, content_json, updated_at)` with `UNIQUE(scope_type, scope_id, domain)`
