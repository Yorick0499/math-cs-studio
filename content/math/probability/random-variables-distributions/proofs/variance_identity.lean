-- Udowodnij w Core Lean 4 tożsamość Koeniga-Huygensa (przeskalowaną przez 4)
-- dla symetrycznej dwupunktowej zmiennej losowej o wartościach x, y:
-- 4 * Var(X) = (x - y)^2 = 2 * (x^2 + y^2) - (x + y)^2.
theorem variance_koenig_huygens_two_point (x y : Int) :
    (x - y) * (x - y) + (x + y) * (x + y) = 2 * (x * x + y * y) := by
  sorry
