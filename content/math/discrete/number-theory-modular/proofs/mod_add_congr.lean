-- Udowodnij w Core Lean 4 zgodność przystawania modulo m z dodawaniem:
-- jeśli a % m = b % m oraz c % m = d % m, to (a + c) % m = (b + d) % m.
theorem mod_add_congr (a b c d m : Nat)
    (h1 : a % m = b % m)
    (h2 : c % m = d % m) :
    (a + c) % m = (b + d) % m := by
  sorry
