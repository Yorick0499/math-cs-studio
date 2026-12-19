-- Udowodnij przechodniość implikacji (zastąp `sorry`).
theorem imp_trans_ex (P Q R : Prop) : (P → Q) → (Q → R) → (P → R) := by
  intro hpq hqr hp
  sorry
