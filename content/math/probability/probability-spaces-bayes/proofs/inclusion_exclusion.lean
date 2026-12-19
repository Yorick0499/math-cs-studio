-- Udowodnij w Core Lean 4 zasadę włączania-wyłączania oraz nierówność Boole'a
-- dla skończonej przestrzeni zdarzeń rozbitej na rozłączne składowe:
-- aOnly = |A \ B|, ab = |A ∩ B|, bOnly = |B \ A|.
theorem inclusion_exclusion_and_boole
    (aOnly ab bOnly pA pB pUnion : Nat)
    (hA : pA = aOnly + ab)
    (hB : pB = bOnly + ab)
    (hU : pUnion = aOnly + ab + bOnly) :
    pUnion + ab = pA + pB ∧ pUnion ≤ pA + pB := by
  sorry
