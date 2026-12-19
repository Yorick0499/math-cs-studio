-- Rekurencja Wież Hanoi: H(0) = 0, H(n + 1) = 2 * H(n) + 1.
-- Udowodnij indukcyjnie w Core Lean 4, że H(n) + 1 = 2 ^ n dla każdego n : Nat.
def hanoi : Nat → Nat
  | 0 => 0
  | n + 1 => 2 * hanoi n + 1

theorem hanoi_closed_form (n : Nat) : hanoi n + 1 = 2 ^ n := by
  sorry
