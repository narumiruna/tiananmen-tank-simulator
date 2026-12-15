import Verifier.ImpactFeedback922e2f2

/-! Handwritten regression models for the changes to 922e2f2. Source SHA-256:
    src/pulse.ts  5fcc1d6cf580c1678b77225b312e433c889253c22342b37c9a844aa36e277a7d
    src/index.ts  504b7ac75e5783cd747b2641fe5a1d9173d5a466fbdf21b84d26b7d83fbcebc0
    src/sound.ts  a45d511ff5de4c210163aebf5766a848d323701ea9e993168d30b4553e5b3532
    src/camera.ts d382bef37ee2bea78261e19a8e5affdd0857d52d33aeb6f19194285793bbe902 -/
namespace Verifier.ImpactFeedback

open Verifier.ImpactFeedback922e2f2

/- For the same two traces starting at time zero, use the old model's binary64
   ticks for the frame clock. Model elapsed() by rounding the product to binary64,
   rounding positive half ties up to a whole microsecond, and converting back to
   seconds. This is not a bound on clock drift for arbitrary session lengths. -/
def quantize (age : Nat) : Nat :=
  let scaled := roundTicks (age * 1000000) 1
  let micros := (scaled + ticks / 2) / ticks
  roundTicks (micros * ticks) 1000000

/- The first component is the pending flag for the next frame. The second is
   the event shared by the ring, marker, sound.impact and breakProp callbacks.
   Input ages here are nonnegative game microseconds after quantization.
   No new launch is interleaved in a trace. The browser tests, not this model,
   check Web Audio source cancellation and the actual output samples. -/
def update (pending : Bool) (age : Nat) : Bool × Bool :=
  if pending && decide (115000 ≤ age) then (false, true) else (pending, false)

def resetPending (_ : Bool) := false

def contacts (pending : Bool) : List Nat → Nat
  | [] => 0
  | age :: rest =>
    let next := update pending age
    (if next.2 then 1 else 0) + contacts next.1 rest

/- First opaque intersections observed in Chromium at 768 × 432, initial high
   view, zoom 1 and 0.74. The center ray missed the player in both cases.
   Distances use the previous model's floor(distance * 1000) convention.
   The geometry is input data, not a Lean implementation of Three.js. -/
def highTraces : List (List Contact) := [[⟨.scene, 35516⟩], [⟨.scene, 31762⟩]]

theorem bothBoundariesAccepted :
    takeAndCheck (quantize (elapsed 65 10)) true = (true, false) ∧
    takeAndCheck (quantize (elapsed 50 13)) true = (true, false) ∧
    takeAndCheck (quantize (elapsed 65 9)) true = (false, false) ∧
    takeAndCheck (quantize (elapsed 50 12)) true = (false, false) := by
  decide

theorem resetCancels (pending : Bool) (ages : List Nat) :
    contacts (resetPending pending) ages = 0 := by
  unfold resetPending
  induction ages with
  | nil => rfl
  | cons age rest ih => simp [contacts, update, ih]

theorem contactOnce (ages : List Nat) :
    contacts true ages = if ages.any (fun age => decide (115000 ≤ age)) then 1 else 0 := by
  induction ages with
  | nil => rfl
  | cons age rest ih =>
    have idle : contacts false rest = 0 := resetCancels true rest
    by_cases due : 115000 ≤ age <;> simp [contacts, update, due, idle, ih]

theorem highViewMatchesFront :
    highTraces.map selected = highTraces.map List.head? ∧
    highTraces.map selected = [some ⟨.scene, 35516⟩, some ⟨.scene, 31762⟩] := by
  decide

end Verifier.ImpactFeedback

#print axioms Verifier.ImpactFeedback.bothBoundariesAccepted
#print axioms Verifier.ImpactFeedback.resetCancels
#print axioms Verifier.ImpactFeedback.contactOnce
#print axioms Verifier.ImpactFeedback.highViewMatchesFront
