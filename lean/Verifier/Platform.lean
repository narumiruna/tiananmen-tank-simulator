import Std

/-!
Square steps in src/game.ts, projected as in src/footprint.ts. Distances are
map units, relative to the vehicle center. c and s are exact rational direction
cosines. This checks a single pose, not floating-point or swept motion.
-/
namespace Verifier.Platform

def touches (dx dz r c s : Rat) : Prop :=
  dx.abs ≤ r + (7/4 * c.abs + 61/20 * s.abs) ∧
  dz.abs ≤ r + (7/4 * s.abs + 61/20 * c.abs) ∧
  (dx*c + dz*s).abs ≤ 7/4 + r*c.abs + r*s.abs ∧
  (dx*s - dz*c).abs ≤ 61/20 + r*s.abs + r*c.abs

-- The old test at 9e8badc allowed a center exactly 7 or 13 units away.
theorem oldStopsOverlap :
    (7 : Rat) - 61/20 < 9/2 ∧ (13 : Rat) - 61/20 < 10 := by decide +kernel

private theorem bounds (x a : Rat) : x.abs ≤ a ↔ -a ≤ x ∧ x ≤ a := by
  rcases Rat.le_total (a := 0) (b := x) with h | h
  · rw [Rat.abs_of_nonneg h]; grind
  · rw [Rat.abs_of_nonpos h]; grind

private theorem add {x y a b : Rat} (hx : x.abs ≤ a) (hy : y.abs ≤ b) :
    (x+y).abs ≤ a+b := by
  rw [bounds] at hx hy ⊢
  grind

private theorem scale {x a : Rat} (h : x.abs ≤ a) (t : Rat) :
    (x*t).abs ≤ a*t.abs := by
  rw [bounds] at h ⊢
  have lo := Rat.mul_le_mul_of_nonneg_right h.1 (Rat.abs_nonneg (x := t))
  have hi := Rat.mul_le_mul_of_nonneg_right h.2 (Rat.abs_nonneg (x := t))
  rcases Rat.le_total (a := 0) (b := t) with ht | ht
  · rw [Rat.abs_of_nonneg ht] at lo hi ⊢; grind
  · rw [Rat.abs_of_nonpos ht] at lo hi ⊢; grind

-- A shared point is (u,v) on the vehicle's right and forward axes,
-- and (-p,-q) relative to the center of the platform on world axes.
theorem overlapBlocks (dx dz r c s u v p q : Rat)
    (unit : c*c + s*s = 1) (hu : u.abs ≤ 7/4) (hv : v.abs ≤ 61/20)
    (hp : p.abs ≤ r) (hq : q.abs ≤ r)
    (hx : dx = p + (u*c + v*s)) (hz : dz = q + (u*s - v*c)) :
    touches dx dz r c s := by
  refine ⟨?_, ?_, ?_, ?_⟩
  · rw [hx]
    exact add hp (add (scale hu c) (scale hv s))
  · rw [hz, show u*s - v*c = u*s + v*(-c) by grind, ← Rat.abs_neg (x := c)]
    exact add hq (add (scale hu s) (scale hv (-c)))
  · rw [show dx*c + dz*s = u + p*c + q*s by grind]
    exact add (add hu (scale hp c)) (scale hq s)
  · rw [show dx*s - dz*c = v + p*s + q*(-c) by grind, ← Rat.abs_neg (x := c)]
    exact add (add hv (scale hp s)) (scale hq (-c))

end Verifier.Platform

#print axioms Verifier.Platform.oldStopsOverlap
#print axioms Verifier.Platform.overlapBlocks
