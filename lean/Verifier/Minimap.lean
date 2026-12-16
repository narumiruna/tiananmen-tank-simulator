import Std

/-!
Minimap dots in src/hud.ts. For a nonzero displacement (x,z), d is its
positive length in game units. All screen distances are canvas pixels.
The 19 px arrow bound, rasterization and zero-distance cue are checked in Chromium.
-/
namespace Verifier.Minimap

def scale (d : Rat) : Rat := max (117 / 100) (26 / d)

theorem bearing (x z d : Rat) :
    0 < scale d ∧ x * scale d * z = z * scale d * x := by
  constructor
  · rw [scale, Rat.max_def]
    split <;> grind
  · grind

theorem radius (d : Rat) (hd : 0 < d) :
    scale d * d = max (117 / 100 * d) 26 := by
  have cancel : 26 / d * d = 26 := Rat.div_mul_cancel (by grind)
  rw [scale, Rat.max_def, Rat.max_def]
  split
  · rename_i h
    have := Rat.mul_le_mul_of_nonneg_right h (show 0 ≤ d by grind)
    grind
  · rename_i h
    have := Rat.mul_lt_mul_of_pos_right (show 26 / d < 117 / 100 by grind) hd
    grind

theorem clearance (d : Rat) (hd : 0 < d) : 19 + 6 < scale d * d := by
  rw [radius d hd, Rat.max_def]
  split <;> grind

theorem unchanged (d : Rat) (hd : 0 < d) (far : 26 ≤ 117 / 100 * d) :
    scale d = 117 / 100 := by
  have h := radius d hd
  rw [Rat.max_def] at h
  have equal : scale d * d = 117 / 100 * d := by grind
  have nonzero : d ≠ 0 := by grind
  rw [← Rat.mul_div_cancel (a := scale d) nonzero, equal, Rat.mul_div_cancel nonzero]

end Verifier.Minimap

#print axioms Verifier.Minimap.bearing
#print axioms Verifier.Minimap.radius
#print axioms Verifier.Minimap.clearance
#print axioms Verifier.Minimap.unchanged
