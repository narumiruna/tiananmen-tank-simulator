import Std

/-!
Trail ring in src/props.ts. Exact map units and seconds. Each update moves
the track centers by d ± r, where r is the heading change times the offset.
Both d and r are bounded in magnitude by 15 units/s times elapsed time:
even fully upgraded travel is ≤15 and 1.14 rad/s × 1.32 is smaller.

The first stamp in the visible window can include up to 0.1 s of motion
from before its timestamp. Each track can also carry a partial interval.
-/
namespace Verifier.Trail

def mag (x : Rat) := max x (-x)
def spacing : Rat := 21 / 100

theorem both (d r t : Rat) (drive : mag d ≤ 15*t) (turn : mag r ≤ 15*t) :
    mag (d+r) + mag (d-r) ≤ 30*t := by
  simp only [mag, Rat.max_def] at *
  grind

-- Printing n stamps in the direction of the accumulated displacement
-- consumes n spacings and leaves a signed remainder.
def prints (x : Rat) (n : Nat) (rest : Rat) : Prop :=
  if x < 0 then rest = x + spacing * n ∧ rest ≤ 0
  else rest = x - spacing * n ∧ 0 ≤ rest

theorem cost (prior delta rest : Rat) (n : Nat) (step : prints (prior+delta) n rest) :
    spacing * n + mag rest ≤ mag prior + mag delta := by
  simp only [prints, mag, Rat.max_def] at *
  grind

inductive Window : Rat → Nat → Rat → Rat → Prop where
  | start {l r} : mag l < spacing → mag r < spacing → Window 0 0 l r
  | tick {t n l r dt d pivot a b u v} : Window t n l r →
      mag d ≤ 15*dt → mag pivot ≤ 15*dt →
      prints (l+(d+pivot)) a u → prints (r+(d-pivot)) b v →
      Window (t+dt) (n+a+b) u v

theorem budget {t n l r} (w : Window t n l r) :
    spacing * n + mag l + mag r < 30*t + 2*spacing := by
  induction w with
  | start hl hr => grind
  | tick prev drive turn left right ih =>
    have h := both _ _ _ drive turn
    have hl := cost _ _ _ _ left
    have hr := cost _ _ _ _ right
    simp only [Rat.natCast_add]
    grind

theorem capacity {t n l r} (w : Window t n l r) (recent : t ≤ 9 + 1/10) :
    n < 1302 := by
  have h := budget w
  apply Rat.natCast_lt_natCast.mp
  simp only [spacing, mag, Rat.max_def] at h
  grind

end Verifier.Trail

#print axioms Verifier.Trail.both
#print axioms Verifier.Trail.cost
#print axioms Verifier.Trail.budget
#print axioms Verifier.Trail.capacity
