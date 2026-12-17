import Std

/-!
Historical model of diagonal motion against the fixed flagpole in src/game.ts
at bdd8994, before it became destructible. Units are exact rationals.
The half-extent along either axis is at most the body's half-diagonal.
A substep is at most 12/90 units because the step count scales with speed.
-/
namespace Verifier.OverheadContact

-- Even an intermediate axis trial touching the pole starts on its platform.
theorem platform (offset span : Rat)
    (extent : span * span ≤ (175/100)^2 + (305/100)^2)
    (contact : offset ≤ span + 136/1000 + 12/90) :
    offset < 9/2 := by
  by_cases h : span ≤ 352/100
  · grind
  have lower : 352/100 ≤ span := by grind
  have h₁ := Rat.mul_le_mul_of_nonneg_left lower (show (0 : Rat) ≤ 352/100 by decide +kernel)
  have h₂ := Rat.mul_le_mul_of_nonneg_right lower (show 0 ≤ span by grind)
  grind

-- Fixed heading and one straight path. The free prefix ends at contact.
-- A clipped limitTravel returns the free end of a bracket ≤ 1e-6 wide,
-- except that a free distance below 1e-6 snaps to zero.
def advance (gap requested actual : Rat) : Prop :=
  0 ≤ requested ∧
  if requested < gap then actual = requested
  else ∃ lo : Rat, 0 ≤ lo ∧ lo ≤ gap ∧ gap ≤ lo + 1/1000000 ∧
    actual = if lo < 1/1000000 then 0 else lo

inductive Drive (contact : Rat) : Rat → Rat → Prop where
  | start : 0 ≤ contact → Drive contact 0 0
  | tick {plan pos request travel : Rat} : Drive contact plan pos →
      advance (contact - pos) request travel →
      Drive contact (plan + request) (pos + travel)

-- Error stays bounded independently of how many frames or substeps are used.
theorem distance {contact plan pos : Rat} (run : Drive contact plan pos) :
    min contact plan - 2/1000000 ≤ pos ∧ pos ≤ min contact plan := by
  induction run with
  | start h => simp only [Rat.min_def]; grind
  | tick prior next ih =>
    simp only [advance, Rat.min_def] at *
    grind

end Verifier.OverheadContact

#print axioms Verifier.OverheadContact.platform
#print axioms Verifier.OverheadContact.distance
