import Std

/-!
Canvas input in src/input.ts. The contact count is the size of the pointer
map. Each press adds a distinct contact; a loss removes a tracked contact.
Moves below are for tracked contacts. We do not model native event delivery.
-/
namespace Verifier.TouchOrbit

structure State where
  count : Nat
  multi : Bool

inductive Event where
  | press | loss | move | clear

def step (s : State) : Event → State
  | .press => ⟨s.count + 1, decide (s.count + 1 > 1)⟩
  | .loss => ⟨s.count - 1, s.multi⟩
  | .move => s
  | .clear => ⟨0, s.multi⟩

def solo (s : State) : Bool := s.count == 1 && !s.multi

-- Any prefix that still has a contact belongs to the same gesture.
def uninterrupted (s : State) : List Event → Prop
  | [] => True
  | e :: es => 0 < (step s e).count ∧ uninterrupted (step s e) es

theorem afterSecond (flag : Bool) :
    (step ⟨1, flag⟩ .press).multi = true := by rfl

theorem noSolo (s : State) (es : List Event) (live : 0 < s.count)
    (orbit : s.multi = true) (same : uninterrupted s es) :
    solo (es.foldl step s) = false := by
  induction es generalizing s with
  | nil => simp [solo, orbit]
  | cons e es ih =>
    have ⟨next, rest⟩ := same
    apply ih (step s e) next _ rest
    cases e with
    | press => simp [step, live]
    | loss | move | clear => exact orbit

theorem fresh (flag : Bool) :
    solo (step ⟨0, flag⟩ .press) = true := by rfl

end Verifier.TouchOrbit

#print axioms Verifier.TouchOrbit.afterSecond
#print axioms Verifier.TouchOrbit.noSolo
#print axioms Verifier.TouchOrbit.fresh
