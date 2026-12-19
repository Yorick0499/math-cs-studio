# AGENTS.md — Operational Constitution for Math & CS Studio

## 1. Session Start & Control Plane
- Always read `STATE.md` first at the start of every session.
- Rely strictly on the Living Control Plane: `AGENTS.md`, `ARCHITECTURE.md`, `CONTENT_SPEC.md`, `PLAN.md`, `STATE.md`, and `content/manifest.json`.
- Execute milestones sequentially (`M0`–`M6`) in **Autonomous Milestone Merge Mode**: once `make verify` passes (exit 0) and the PR is opened, autonomously squash-merge it into `main` and resync `main`. NEVER merge if `make verify` fails.

## 2. Language Contract (STRICT)
- **English:** All code, comments, tests, Git commits, PRs, Control Plane docs (`*.md`), and `README.md`.
- **Polish (`pl-PL`):** All application UI copy and educational content under `content/`. Include English academic terms in parentheses where helpful (e.g., *Ciągłość jednostajna (Uniform Continuity)*).

## 3. Token-Efficiency Rules
- **Platform vs. Content Separation:** When authoring educational content (`content/`), NEVER read React or FastAPI source code. Read only `CONTENT_SPEC.md`, `content/manifest.json`, and 1 reference topic.
- **Ignore Heavy Directories:** Never scan or read `node_modules/`, `.venv/`, `dist/`, `.git/`, `data/`, `.lake/`, or `__pycache__/`.
- **Minimal Git Output:** Use `git status -s` and `git diff --stat` instead of verbose logs.
- **Concise PR Descriptions:** Bulleted summary + `make verify` status, max 15 lines.
- **Zero-Token Gate:** Run `make verify` locally before every commit/push instead of manually checking schemas or types.

## 4. Target Hardware & Resource-Efficiency Guardrails (STRICT)
Primary host: **Intel Core i5 (11th Gen), NVIDIA RTX 3050 Ti Mobile (4 GB VRAM), 32 GB RAM**. Keep idle CPU, GPU, and RAM minimal:
- **Frontend Lazy Loading:** Dynamically import heavy views/editors (`Monaco Editor`, `React Three Fiber / Three.js`, `JSXGraph`, `MathLive`) via `React.lazy()` / route-level code-splitting so they load only when opened.
- **GPU & 3D Restraint:** Always set `frameloop="demand"` on React Three Fiber `<Canvas>` (never spin continuous 60 FPS loops on static scenes). Cap `dpr={[1, 1.5]}`, avoid heavy post-processing passes, keep meshes lean, and dispose GPU resources on unmount.
- **Backend & Sandbox Limits:**
  - Single FastAPI worker locally (`--reload` in dev only).
  - Gate heavy subprocesses (`code_runner`, `lean_verifier`) with `asyncio.Semaphore(2)`.
  - Enforce per-run limits: timeout `5–10s`, RAM cap `512 MB` (configurable up to `1 GB` for Data Science), stdout cap `64 KB`, fresh `TemporaryDirectory`.
- **Lean 4 Restraint:** Keep `lean-workspace/` lightweight (core Lean 4 only). Never auto-download multi-GB `Mathlib` unless explicitly requested. If `lean`/`lake` is absent, degrade gracefully (`status: "unavailable"` + install instructions).

## 5. Git, Public GitHub & PR Workflow
- **Public Repo Hygiene:** NEVER commit or push `MASTER_PROMPT.md`, `INIT_PROMPT.md`, `.env`, `data/*.db`, or build/venv/lake caches.
- **Clean Sync Before Every New Milestone (M1+):**
  ```bash
  git checkout main && git pull --ff-only origin main
  git checkout -b feat/m<N>-<short-slug>
  ```
- **Commits:** Small, atomic **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:`, `content:`).
- **`STATE.md` Rule (STRICT < 50 lines):** Snapshot only (current milestone, branch/last PR, next step, active blockers). Overwrite stale lines in place; NEVER turn `STATE.md` into a changelog or logbook (Git history is the log).
- **`README.md` Sync Rule:** At the end of every milestone, apply targeted edits to `README.md` (Roadmap table status + implemented features). Never rewrite from scratch; no automated screenshots required.
- **Autonomous PR & Merge Flow:** Run `make verify` (must exit 0; NEVER merge on failure) → update `STATE.md` & `README.md` → commit → `git push -u origin <branch>` → open concise PR via `gh pr create --base main --title "<conventional title>" --body "..."` → autonomously merge via `gh pr merge --squash --delete-branch` → sync `main` (`git checkout main && git pull --ff-only origin main`) and ensure the local feature branch is deleted.

## 6. Verification & Orchestration Commands
- `make setup`: Create backend `.venv`, install Python & Node dependencies, initialize `data/progress.db`.
- `make dev`: Launch FastAPI backend (single worker, `--reload`) and Vite dev server.
- `make test-content`: Rebuild `content/manifest.json` and run `scripts/validate_content.py`.
- `make verify`: Mandatory pre-commit gate (exit code 0 required):
  1. Frontend `tsc --noEmit` + Backend `ruff check`.
  2. `scripts/build_manifest.py` + `scripts/validate_content.py` (schemas, KaTeX syntax, DAG acyclicity).
  3. `pytest` (engine unit tests + automated math regression: canonical answers MUST pass, wrong answers MUST fail).
