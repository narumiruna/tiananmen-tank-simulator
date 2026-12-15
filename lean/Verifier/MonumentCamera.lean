import Std

/-!
Camera lift in src/camera.ts. Rational map units relative to the monument.
When the camera direction is perpendicular to the center displacement
(behind = 0), absolute coordinates are r*c and r*s for lateral distance r
and absolute direction cosines c,s. A legal footprint contains the centered
radius-1.75 disk, which must itself clear the 20 × 20 base.
-/
namespace Verifier.MonumentCamera

def sq (x : Rat) := x*x
def gap (x : Rat) := max 0 (x - 10)

private theorem nonneg (x : Rat) : 0 ≤ x*x := by
  rcases Rat.le_total (a := 0) (b := x) with h | h
  · exact Rat.mul_nonneg h h
  · have h' : 0 ≤ -x := by grind
    have := Rat.mul_nonneg h' h'
    grind

private theorem axis (c s r : Rat) (hc : 0 ≤ c) (unit : c*c+s*s = 1)
    (small : r ≤ 19/2*(c+s)) : r*c ≤ 23/2 := by
  have h := Rat.mul_le_mul_of_nonneg_right small hc
  have square := nonneg (5*c-12*s)
  have := nonneg s
  grind

-- The sign check cannot switch on a nonzero lift at a valid tangent pose.
theorem tangent (c s r : Rat) (hc : 0 ≤ c) (hs : 0 ≤ s) (unit : c*c+s*s = 1)
    (clear : sq (7/4) < sq (gap (r*c)) + sq (gap (r*s))) :
    19/2*(c+s) < r := by
  by_cases small : r ≤ 19/2*(c+s)
  case neg => grind
  have x := axis c s r hc unit small
  have z := axis s c r hs (by grind) (by grind)
  have sum : r*c + r*s ≤ 19 := by
    have h := Rat.mul_le_mul_of_nonneg_right small (show 0 ≤ c+s by grind)
    have := nonneg (c-s)
    grind
  have bound (a : Rat) (ha : a ≤ 23/2) : sq (gap a) ≤ 9/4 := by
    have h : 0 ≤ gap a ∧ gap a ≤ 3/2 := by unfold gap; grind
    have := Rat.mul_le_mul_of_nonneg_right h.2 h.1
    unfold sq
    grind
  have bx := bound _ x
  have bz := bound _ z
  have zero : gap (r*c) = 0 ∨ gap (r*s) = 0 := by unfold gap; grind
  have margin : (9/4 : Rat) < sq (7/4) := by decide +kernel
  have origin : sq 0 = 0 := by decide +kernel
  rcases zero with h | h
  · rw [h, origin] at clear
    grind
  · rw [h, origin] at clear
    grind

-- Three.js smoothstep between projected half-widths 7.5 and 9.5.
-- t is the clamped interpolation parameter. This is the remaining lift weight.
def weight (t : Rat) := 1 - t*t*(3-2*t)

theorem endpoints : weight 0 = 1 ∧ weight 1 = 0 := by
  decide +kernel

theorem bounded (t : Rat) (lo : 0 ≤ t) (hi : t ≤ 1) :
    0 ≤ weight t ∧ weight t ≤ 1 := by
  have a := Rat.mul_nonneg (Rat.mul_nonneg lo lo) (show 0 ≤ 3-2*t by grind)
  have b : 0 ≤ 1-t := by grind
  have d := Rat.mul_nonneg (Rat.mul_nonneg b b) (show 0 ≤ 1+2*t by grind)
  unfold weight
  grind

end Verifier.MonumentCamera

#print axioms Verifier.MonumentCamera.tangent
#print axioms Verifier.MonumentCamera.endpoints
#print axioms Verifier.MonumentCamera.bounded
