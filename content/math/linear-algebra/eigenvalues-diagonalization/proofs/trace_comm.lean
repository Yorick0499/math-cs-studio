-- Udowodnij w Core Lean 4 cykliczność śladu dla macierzy 2x2 nad Int:
-- tr(A * B) = tr(B * A) — fundament niezmienniczości śladu względem podobieństwa.
theorem trace2_comm (a b c d e f g h : Int) :
    (a * e + b * g) + (c * f + d * h) = (e * a + f * c) + (g * b + h * d) := by
  sorry
