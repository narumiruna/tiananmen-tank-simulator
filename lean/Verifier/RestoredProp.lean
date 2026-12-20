import Std

/-!
One crate or cone between resets in src/game.ts and src/session.ts.
Each Bool is the result of contact at the saved pose or a later motion
substep. Count live impact callbacks, not the silent placement at startup.
Geometry, frame timing and the settled mesh are checked separately.
-/
namespace Verifier.RestoredProp

structure State where
  crushed : Bool
  impacts : Nat

def live (s : State) (touching : Bool) : State :=
  if !s.crushed && touching then ⟨true, s.impacts + 1⟩ else s

def resume (touching : Bool) : State := ⟨touching, 0⟩

-- At 5a298aa even a prop under a parked track started intact.
theorem oldReplay : live ⟨false, 0⟩ true = ⟨true, 1⟩ := rfl

theorem noReplay (steps : List Bool) (count : Nat) :
    steps.foldl live ⟨true, count⟩ = ⟨true, count⟩ := by
  induction steps with
  | nil => rfl
  | cons _ _ ih => exact ih

-- A saved contact settles silently. Otherwise a later contact still
-- produces exactly one impact, including after leaving and returning.
theorem restored (saved : Bool) (steps : List Bool) :
    steps.foldl live (resume saved) =
      ⟨saved || steps.any id, if !saved && steps.any id then 1 else 0⟩ := by
  cases saved with
  | true => exact noReplay steps 0
  | false =>
    induction steps with
    | nil => rfl
    | cons hit rest ih =>
      cases hit with
      | false => exact ih
      | true => exact noReplay rest 1

end Verifier.RestoredProp

#print axioms Verifier.RestoredProp.oldReplay
#print axioms Verifier.RestoredProp.noReplay
#print axioms Verifier.RestoredProp.restored
