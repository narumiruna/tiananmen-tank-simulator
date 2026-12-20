import Std

/-!
Shot bearings in units of π radians. At 21bfebd, camera.ts takes a shortest
arc but run.ts stores the resulting angle without wrapping it. Model a partial
turn from just east of south to just west (or vice versa), with positive
shortest arc `arc` and focus in [0,1]. The speed cap is 2π radians/second.

Assume valid non-angle fields and an automatic shot on that frame. In the
checkpoint angle check, `some` represents a finite number preserved by JSON,
`none` any invalid value. Exact rationals do not model JS rounding or atan2.
-/
namespace Verifier.OverheadShotSave

def turn (east : Bool) (gap arc dt focus : Rat) : Rat :=
  let angle := 1 - gap + min (2 * dt) (arc * focus)
  if east then angle else -angle

def oldValid (angle : Rat) := -1 ≤ angle ∧ angle ≤ 1

def load (angles : List (Option Rat)) :=
  if angles.all Option.isSome then some angles else none

-- Both directions cross south on the first assisted frame at 30 FPS.
-- The target is 1/10 π beyond south; the turn is still incomplete.
theorem rejected (east : Bool) :
    ¬oldValid (turn east (1/100) (11/100) (1/30) (1/3)) := by
  cases east <;> simp only [oldValid, turn, Rat.min_def] <;> decide +kernel

theorem roundTrip (angles : List Rat) :
    load (angles.map some) = some (angles.map some) := by
  simp [load, List.all_eq_true]

theorem malformed (before after : List (Option Rat)) :
    load (before ++ none :: after) = none := by
  simp [load]

end Verifier.OverheadShotSave

#print axioms Verifier.OverheadShotSave.rejected
#print axioms Verifier.OverheadShotSave.roundTrip
#print axioms Verifier.OverheadShotSave.malformed
