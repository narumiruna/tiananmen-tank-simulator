import Std

/-! Review of narumiruna/tiananmen-tank-simulator @ 922e2f2a24522c5cf7b7b3126ae83d8341b40c3e.
    These are source-level models. They do not execute the Three.js renderer or Web Audio. -/
namespace Verifier.ImpactFeedback922e2f2

/- src/input.ts:250-254, src/index.ts:109-121 and src/pulse.ts:6,170.
   Start at game time zero immediately after a successful input. No pause or reset.
   For the two traces, the timestamps are exact integer milliseconds. Every nonzero
   second value is in [1/32, 1), so integer multiples of 2^-57 suffice. Round both
   the division by 1000 and each addition, not just the final elapsed time. -/
def ticks : Nat := 2 ^ 57

def nearestEven (n d : Nat) : Nat :=
  let k := n / d
  let twice := 2 * (n % d)
  if twice > d ∨ (twice = d ∧ k % 2 = 1) then k + 1 else k

-- Spacing for a positive normal with 53 significand bits, in units of 2^-57 seconds.
def roundTicks (n d : Nat) : Nat :=
  let spacing := 2 ^ ((n / d).log2 - 52)
  spacing * nearestEven n (d * spacing)

def ms (n : Nat) : Nat := roundTicks (n * ticks) 1000

def elapsed (delta : Nat) : Nat → Nat
  | 0 => 0
  | k + 1 => roundTicks (elapsed delta k + min (ms delta) (ms 100)) 1

-- Return (new effect started, pending input at the end of the frame).
def takeAndCheck (age : Nat) (pending : Bool) : Bool × Bool :=
  (pending && decide (ms 650 ≤ age), false)

/- src/pulse.ts:163-184 and src/index.ts:45-50. A separate exact game-time model
   in milliseconds, not a theorem about accumulated JS time. Each use of the
   two-element pool advances the index once. -/
def nextSlot (i : Nat) := (i + 1) % 2

def canStart (previous now : Nat) : Prop := previous + 650 ≤ now

/- src/sound.ts:68-89 schedules the contact source. src/index.ts:45-50 and
   src/input.ts:102-108 clear the visual state but do not cancel scheduled audio.
   Sample indices are relative to the contact scheduling call, at 48 kHz. -/
structure Effects where
  visible : Bool
  due : Option Nat

def beginEffect (hit soundEnabled : Bool) : Effects :=
  ⟨true, if hit && soundEnabled then some (115 * 48) else none⟩

def reset (s : Effects) : Effects := { s with visible := false }

def outstanding (s : Effects) (sample : Nat) : Prop :=
  ∃ start, s.due = some start ∧ sample < start

/- src/props.ts:218-230 and src/surfaces.ts:5-11 operate on ordered intersections
   restricted to scenery and practice props. Model the projection of a sorted
   list of intersections onto those two groups. Distances below are measured
   inputs (floor of 1000 times a Three.js distance), not geometry derived by Lean. -/
inductive Kind | player | scene | prop deriving DecidableEq
structure Contact where
  kind : Kind
  distance : Nat
  deriving DecidableEq

def selected (contacts : List Contact) : Option Contact :=
  contacts.find? fun c => c.kind != .player

def highView : List Contact := [⟨.player, 18327⟩, ⟨.scene, 22243⟩]

theorem boundaryDependsOnFrames :
    10 * 65 = 650 ∧ 13 * 50 = 650 ∧
    elapsed 65 10 + 16 = ms 650 ∧ elapsed 50 13 = ms 650 ∧
    takeAndCheck (elapsed 65 10) true = (false, false) ∧
    takeAndCheck (elapsed 50 13) true = (true, false) ∧
    ms 650 ≤ elapsed 65 11 ∧
    takeAndCheck (elapsed 65 11) (takeAndCheck (elapsed 65 10) true).2 = (false, false) := by
  decide

theorem reuseAfterFade (slot a b c : Nat) (valid : slot < 2)
    (ab : canStart a b) (bc : canStart b c) :
    nextSlot slot ≠ slot ∧ nextSlot (nextSlot slot) = slot ∧ a + 1250 + 50 ≤ c := by
  unfold canStart at ab bc
  unfold nextSlot
  omega

theorem resetLeavesContact (sample : Nat) (before : sample < 115 * 48) :
    (reset (beginEffect true true)).visible = false ∧
    outstanding (reset (beginEffect true true)) sample := by
  exact ⟨rfl, 115 * 48, rfl, before⟩

theorem occludedHighView :
    highView.head? = some ⟨.player, 18327⟩ ∧
    selected highView = some ⟨.scene, 22243⟩ ∧ (18327 : Nat) < 22243 := by
  decide

end Verifier.ImpactFeedback922e2f2

#print axioms Verifier.ImpactFeedback922e2f2.boundaryDependsOnFrames
#print axioms Verifier.ImpactFeedback922e2f2.reuseAfterFade
#print axioms Verifier.ImpactFeedback922e2f2.resetLeavesContact
#print axioms Verifier.ImpactFeedback922e2f2.occludedHighView
