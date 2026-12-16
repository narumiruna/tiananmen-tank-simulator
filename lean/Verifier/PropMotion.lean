import Std

/-!
Clock used by createProps.update in src/props.ts, in seconds. Negative ages
mean intact. An active cone or board uses a clamped fraction to set its pose.
These are exact rationals; c stands for a board's cosine in [-1, 1].
-/
namespace Verifier.PropMotion

def tick (age dt : Rat) (reduced : Bool) : Rat :=
  if age < 0 ∨ 1 ≤ age then age else if reduced then 1 else age + dt

def cone (age : Rat) := min 1 (age * 3)
def board (age c : Rat) := min 1 (age * (14/10 + 38/100 * c))

theorem settle (age dt c : Rat) (active : 0 ≤ age ∧ age < 1) (hc : -1 ≤ c ∧ c ≤ 1) :
    let final := tick age dt true
    cone final = 1 ∧ board final c = 1 := by
  have h : tick age dt true = 1 := by unfold tick; grind
  simp only [h, cone, board, Rat.min_def]
  grind

theorem noReplay (age dt later : Rat) (active : 0 ≤ age ∧ age < 1) :
    tick (tick age dt true) later false = 1 := by
  unfold tick; grind

theorem intact (dt : Rat) (reduced : Bool) : tick (-1) dt reduced = -1 := by
  unfold tick; grind

end Verifier.PropMotion

#print axioms Verifier.PropMotion.settle
#print axioms Verifier.PropMotion.noReplay
#print axioms Verifier.PropMotion.intact
