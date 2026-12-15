import Std

/-!
Longitudinal section through a circular warning in src/survival/scene.ts.
All lengths are rational map units. The arch in src/terrain.ts rises 0.66.
We assume a lower quadratic support bound for the deck, not a formalization
of sine, the tessellation, floating-point arithmetic or the depth buffer.
-/
namespace Verifier.BridgeWarning

-- A plane's height at the crest is the average at the two bridge ends.
theorem flatMissesCrest (north south : Rat) (hn : north ≤ 14/100) (hs : south ≤ 14/100) :
    (north + south) / 2 < 66/100 := by
  grind

-- At the sample, take z = 0, deck height h and supporting slope s. Every
-- vertex is at most 1.5 units away along z. The permitted downward deviation
-- from the tangent uses a second derivative bound of 0.02.
def supported (h s z y : Rat) : Prop :=
  z*z ≤ 9/4 ∧ h + s*z - z*z/100 ≤ y

theorem clearance (h s a b c x y z u v w lift : Rat)
    (ha : 0 ≤ a) (hb : 0 ≤ b) (hc : 0 ≤ c) (sum : a+b+c = 1)
    (center : a*x+b*y+c*z = 0) (raised : 47/1000 ≤ lift)
    (hx : supported h s x u) (hy : supported h s y v) (hz : supported h s z w) :
    h + 2/100 < a*u+b*v+c*w + lift := by
  have bound (p q : Rat) (ok : supported h s p q) : h + s*p - 9/400 ≤ q := by
    unfold supported at ok
    grind
  have A := Rat.mul_le_mul_of_nonneg_left (bound x u hx) ha
  have B := Rat.mul_le_mul_of_nonneg_left (bound y v hy) hb
  have C := Rat.mul_le_mul_of_nonneg_left (bound z w hz) hc
  have base := congrArg (fun t => t * (h - 9/400)) sum
  have slope := congrArg (fun t => s * t) center
  grind

end Verifier.BridgeWarning

#print axioms Verifier.BridgeWarning.flatMissesCrest
#print axioms Verifier.BridgeWarning.clearance
