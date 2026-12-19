-- Udowodnij w Core Lean 4, że jeśli d dzieli a oraz d dzieli b,
-- to d dzieli ich sumę (a + b).
theorem dvd_linear_comb (d a b : Int)
    (ha : ∃ k : Int, a = d * k)
    (hb : ∃ m : Int, b = d * m) :
    ∃ q : Int, a + b = d * q := by
  sorry
