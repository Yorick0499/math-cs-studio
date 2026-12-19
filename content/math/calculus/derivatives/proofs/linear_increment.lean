-- Udowodnij w Core Lean 4 przyrost funkcji liniowej f(x) = a*x + b:
-- (a * (x + h) + b) - (a * x + b) = a * h
theorem linear_increment_nat (a b x h : Nat) :
    (a * (x + h) + b) - (a * x + b) = a * h := by
  sorry
