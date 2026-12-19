-- Z wzoru Eulera dla spójnego grafu planarnego (v + f = e + 2)
-- oraz warunku na ściany grafu prostego (3 * f ≤ 2 * e) udowodnij w Core Lean 4:
-- (1) ograniczenie krawędziowe e + 6 ≤ 3 * v oraz (2) nieplanarność K₅ (v = 5, e = 10).
theorem planar_bound_and_k5_nonplanar (v e f : Nat)
    (hEuler : v + f = e + 2)
    (hFaces : 3 * f ≤ 2 * e) :
    e + 6 ≤ 3 * v ∧ ¬(v = 5 ∧ e = 10) := by
  sorry
