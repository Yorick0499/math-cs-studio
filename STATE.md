# STATE.md — Current Project Snapshot

- **Current Milestone:** M4 — Lean 4 Proof Engine & Sandbox (completed)
- **Active Branch:** `main` (autonomous squash-merge mode active)
- **Last Merged PR:** M4 (`feat/m4-lean4-proof-engine` → `main`)
- **Repository:** https://github.com/Yorick0499/math-cs-studio (public)
- **Verification Gate:** `make verify` (exit 0: `tsc --noEmit`, `ruff`, 4 topics / 14 exercises DAG valid, 75 pytest tests incl. SymPy, Geometry & Lean 4 engine + graceful-degradation & hardware guardrails) + `frontend` production build (Monaco, Mafs, JSXGraph, Three.js/R3F & MathLive lazy-loaded)
- **Next Immediate Step:** Sync `main` (`git checkout main && git pull --ff-only origin main`), branch `feat/m5-code-playground`, and start M5 (Code Playground: Python, C++, SQL sandbox + global Lab & drawer UI).
- **Active Blockers:** None.
