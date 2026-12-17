import Std

/-!
Unmodified Escape keydowns delivered to the game outside aim mode (src/input.ts).
Each Bool is KeyboardEvent.repeat. An uncanceled Escape dismisses a regular
modal but not a pause requiring explicit resume. No other input intervenes.
-/
namespace Verifier.PauseEscape

inductive State where
  | playing | paused | denied

open State

def step (guardDialog : Bool) (state : State) (repeated : Bool) : State :=
  match state with
  | playing => if repeated then playing else paused
  | paused => if guardDialog && repeated then paused else playing
  | denied => denied

theorem oldDismissal : [false, true].foldl (step false) playing = playing := rfl

-- Removing all auto-repeats gives exactly the same result, even across
-- multiple presses. On fresh keydowns the old transitions are preserved.
theorem freshOnly (events : List Bool) (state : State) :
    events.foldl (step true) state =
      (events.filter (!·)).foldl (step false) state := by
  induction events generalizing state with
  | nil => rfl
  | cons repeated rest ih =>
    cases state <;> cases repeated <;> exact ih _

theorem held (n : Nat) :
    (false :: List.replicate n true).foldl (step true) playing = paused := by
  induction n with
  | zero => rfl
  | succ n ih => exact ih

end Verifier.PauseEscape

#print axioms Verifier.PauseEscape.oldDismissal
#print axioms Verifier.PauseEscape.freshOnly
#print axioms Verifier.PauseEscape.held
