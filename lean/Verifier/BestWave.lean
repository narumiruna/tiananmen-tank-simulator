import Std

/-!
Wave counts in src/survival/options.ts and the guard in src/survival/ui.ts.
Inputs represent nonnegative safe integers after storage validation. Each update
reads the last completed save, with no intervening write and no storage failure.
The pair is (page record, saved record). This does not model browser scheduling.
-/
namespace Verifier.BestWave

def oldSave (cached saved cleared : Nat) : Nat :=
  if cleared > cached then cleared else saved

theorem staleOverwrite : oldSave 0 (oldSave 0 0 8) 4 = 4 := by decide

def update (cached saved cleared : Nat) (over : Bool) : Nat × Nat :=
  if cleared > cached ∨ over then
    let best := max cached saved
    if cleared > best then (cleared, cleared) else (best, saved)
  else (cached, saved)

theorem neverLowers (cached saved cleared : Nat) (over : Bool) :
    let next := update cached saved cleared over
    cached ≤ next.1 ∧ saved ≤ next.2 := by
  simp only [update, Nat.max_def]
  grind

theorem results (cached saved cleared : Nat) :
    (update cached saved cleared true).1 = max (max cached saved) cleared := by
  simp only [update, Nat.max_def]
  grind

theorem twoTabs (initial a b : Nat) (overA overB : Bool) :
    let saved := (update initial initial a overA).2
    (update initial saved b overB).2 = max initial (max a b) := by
  simp only [update, Nat.max_def]
  grind

end Verifier.BestWave

#print axioms Verifier.BestWave.staleOverwrite
#print axioms Verifier.BestWave.neverLowers
#print axioms Verifier.BestWave.results
#print axioms Verifier.BestWave.twoTabs
