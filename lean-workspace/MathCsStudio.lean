/-
  Math & CS Studio — Lightweight Core Lean 4 Workspace
  Intentionally uses Core Lean 4 / Init only (no multi-GB Mathlib auto-fetch).
-/

namespace MathCsStudio

/-- Right additive identity on natural numbers (definitional). -/
theorem add_zero_right (n : Nat) : n + 0 = n := by
  rfl

/-- Commutativity of logical conjunction. -/
theorem and_comm_core (P Q : Prop) : P ∧ Q → Q ∧ P := by
  intro h
  cases h with
  | intro hp hq =>
    exact ⟨hq, hp⟩

/-- Transitivity of implication. -/
theorem imp_trans_core (P Q R : Prop) : (P → Q) → (Q → R) → (P → R) := by
  intro hpq hqr hp
  exact hqr (hpq hp)

/-- Left additive identity on natural numbers proved by structural induction. -/
theorem zero_add_core (n : Nat) : 0 + n = n := by
  induction n with
  | zero => rfl
  | succ k ih =>
    simp [Nat.add_succ, ih]

end MathCsStudio
