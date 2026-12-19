# Lean 4 Workspace (Lightweight Core)

This workspace uses **core Lean 4 only** to keep disk, RAM, and startup times low on laptops.
It intentionally does **not** auto-download multi-GB `Mathlib`.

If `lean` / `lake` is not installed on the host, the Math & CS Studio backend degrades gracefully and returns `status: "unavailable"` with installation instructions.

Optional installation via [elan](https://github.com/leanprover/elan):

```bash
curl https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh -sSf | sh
```
