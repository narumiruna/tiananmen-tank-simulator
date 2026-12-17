import Std

/-!
One survival slot, modeled as (this tab's last loaded/written string, storage).
No other write intervenes between getItem and removeItem. A failed storage
operation leaves storage unchanged. No assumptions on JSON, time or wave order.
-/
namespace Verifier.CheckpointClear

abbrev Slot := Option String

def clear (previous saved : Slot) (readOK removeOK : Bool) : Slot × Slot :=
  if previous = none then (previous, saved)
  else if !readOK then (previous, saved)
  else if saved ≠ previous then (none, saved)
  else if removeOK then (none, none)
  else (previous, saved)

-- A failed read or removal must not let a retry delete a different save.
theorem different (previous : Slot) (newer : String) (readOK removeOK : Bool)
    (h : some newer ≠ previous) :
    (clear previous (some newer) readOK removeOK).2 = some newer := by
  cases previous <;> cases readOK <;> simp [clear, h]

theorem matching (raw : String) (readOK removeOK : Bool) :
    clear (some raw) (some raw) readOK removeOK =
      if readOK && removeOK then (none, none) else (some raw, some raw) := by
  cases readOK <;> cases removeOK <;> simp [clear]

-- Even a byte-identical new checkpoint is safe after the first cleanup.
theorem repeated (previous saved later : Slot) (readOK removeOK : Bool) :
    clear (clear previous saved true true).1 later readOK removeOK = (none, later) := by
  have done : (clear previous saved true true).1 = none := by
    cases previous <;> simp [clear] <;> split <;> rfl
  rw [done]
  simp [clear]

end Verifier.CheckpointClear

#print axioms Verifier.CheckpointClear.different
#print axioms Verifier.CheckpointClear.matching
#print axioms Verifier.CheckpointClear.repeated
