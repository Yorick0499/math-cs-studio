-- Udowodnij w Core Lean 4 zasadę superpozycji dla układu równań liniowych 2x2:
-- jeśli A * x_p = b oraz A * x_h = 0, to A * (x_p + x_h) = b.
theorem linear_system_superposition
    (a b c d xp yp xh yh b1 b2 : Int)
    (hp1 : a * xp + b * yp = b1)
    (hp2 : c * xp + d * yp = b2)
    (hh1 : a * xh + b * yh = 0)
    (hh2 : c * xh + d * yh = 0) :
    a * (xp + xh) + b * (yp + yh) = b1 ∧
    c * (xp + xh) + d * (yp + yh) = b2 := by
  sorry
