/-
  Math & CS Studio — Lightweight Core Lean 4 Workspace
  Intentionally avoids auto-downloading multi-GB Mathlib by default.
-/

namespace MathCsStudio

theorem add_zero_right (n : Nat) : n + 0 = n := by
  rfl

end MathCsStudio
