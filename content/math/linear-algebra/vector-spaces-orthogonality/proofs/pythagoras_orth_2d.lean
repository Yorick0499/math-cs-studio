-- Udowodnij w Core Lean 4 twierdzenie Pitagorasa dla wektorów ortogonalnych w Z^2:
-- jeśli u · v = 0, to ||u + v||^2 = ||u||^2 + ||v||^2.
theorem pythagoras_orth_2d (u1 u2 v1 v2 : Int)
    (horth : u1 * v1 + u2 * v2 = 0) :
    (u1 + v1) * (u1 + v1) + (u2 + v2) * (u2 + v2) =
    (u1 * u1 + u2 * u2) + (v1 * v1 + v2 * v2) := by
  sorry
