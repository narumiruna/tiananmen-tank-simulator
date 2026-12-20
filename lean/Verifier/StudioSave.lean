import Std

/-!
Save flow in src/itasha/library.ts. Enter activates the opener, or submits
from the name field or a save button. Assume cancelable keydowns outside IME
composition and an accurate repeat flag. The pending form is inert. Count
submissions, not IndexedDB operations; the browser tests check actual writes.
-/
namespace Verifier.StudioSave

inductive Focus where
  | opener | form | pending

inductive Event where
  | press | autoRepeat | success | failure

open Focus Event

structure State where
  focus : Focus
  submissions : Nat

def step (guardRepeats : Bool) (s : State) (event : Event) : State :=
  match event with
  | success => match s.focus with
    | pending => ⟨opener, s.submissions⟩
    | _ => s
  | .failure => match s.focus with
    | pending => ⟨form, s.submissions⟩
    | _ => s
  | press | autoRepeat =>
    if guardRepeats && (event matches autoRepeat) then s
    else match s.focus with
      | opener => ⟨form, s.submissions⟩
      | form => ⟨pending, s.submissions + 1⟩
      | pending => s

-- At 0ee6e2d the first repeat could overwrite the original before Save a copy.
theorem oldSubmission :
    [press, autoRepeat, success].foldl (step false) ⟨opener, 0⟩ = ⟨opener, 1⟩ := by
  rfl

theorem heldOpen (n count : Nat) :
    (press :: List.replicate n autoRepeat).foldl (step true) ⟨opener, count⟩ =
      ⟨form, count⟩ := by
  induction n with
  | zero => rfl
  | succ _ ih => exact ih

-- Repeats cannot submit, reopen or retry, even across a completion or failure.
theorem ignoreRepeats (events : List Event) (s : State) :
    events.foldl (step true) s =
      (events.filter fun e => !(e matches autoRepeat)).foldl (step false) s := by
  induction events generalizing s with
  | nil => rfl
  | cons event _ ih =>
    cases event <;> exact ih _

end Verifier.StudioSave

#print axioms Verifier.StudioSave.oldSubmission
#print axioms Verifier.StudioSave.heldOpen
#print axioms Verifier.StudioSave.ignoreRepeats
