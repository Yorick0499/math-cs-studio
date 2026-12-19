-- Udowodnij przez indukcję, że 0 jest elementem neutralnym z lewej strony.
theorem zero_add_ex (n : Nat) : 0 + n = n := by
  induction n with
  | zero =>
    sorry
  | succ k ih =>
    sorry
