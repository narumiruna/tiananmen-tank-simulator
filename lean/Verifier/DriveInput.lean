import Std

/-!
One driving direction in src/input.ts. The keyboard code is independent of
the set of captured pointer IDs. This model starts after event dispatch.
-/
namespace Verifier.DriveInput

inductive Source where
  | key
  | pointer (id : Nat)

structure Holds where
  key : Bool
  pointers : Nat → Prop

def held (s : Holds) : Source → Prop
  | .key => s.key = true
  | .pointer id => s.pointers id

def active (s : Holds) : Prop := s.key = true ∨ ∃ id, s.pointers id

def release (s : Holds) : Source → Holds
  | .key => { s with key := false }
  | .pointer id => { s with pointers := fun i => s.pointers i ∧ i ≠ id }

theorem remaining (s : Holds) (up : Source) :
    active (release s up) ↔ ∃ other, held s other ∧ other ≠ up := by
  constructor
  · cases up with
    | key =>
      simp [release, active]
      exact fun i h => ⟨.pointer i, h, by simp⟩
    | pointer id =>
      rintro (key | ⟨i, down, different⟩)
      · exact ⟨.key, key, by simp⟩
      · exact ⟨.pointer i, down, by simp [different]⟩
  · rintro ⟨other, down, different⟩
    cases up <;> cases other <;> simp_all [held, active, release]
    all_goals grind

theorem stale (s : Holds) (up : Source) (absent : ¬held s up) :
    active (release s up) ↔ active s := by
  rw [remaining]
  constructor
  · rintro ⟨other, down, _⟩
    cases other with
    | key => exact Or.inl down
    | pointer i => exact Or.inr ⟨i, down⟩
  · rintro (key | ⟨i, down⟩)
    · exact ⟨.key, key, fun h => absent (h ▸ key : held s up)⟩
    · exact ⟨.pointer i, down, fun h => absent (h ▸ down : held s up)⟩

theorem cleared (up : Source) :
    ¬active (release ⟨false, fun _ => False⟩ up) := by
  cases up <;> simp [active, release]

end Verifier.DriveInput

#print axioms Verifier.DriveInput.remaining
#print axioms Verifier.DriveInput.stale
#print axioms Verifier.DriveInput.cleared
