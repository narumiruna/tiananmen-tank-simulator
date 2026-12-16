import Std

/-!
Armor points, after Progress.update has applied the recovery cap. The HUD in
src/survival/ui.ts uses whole numbers. Model finite values by exact rationals;
the game has integer limits 100, 120, …, 200. This does not model regeneration.
-/
namespace Verifier.ArmorReadout

def shown (current : Rat) (cap : Int) : Int :=
  if current < cap then min current.ceil (cap - 1) else cap

theorem prematureFull : (199/2 : Rat).ceil = 100 ∧ (199/2 : Rat) < 100 := by
  decide +kernel

theorem full (x : Rat) (cap : Int) (bounded : x ≤ cap) :
    shown x cap = cap ↔ x = cap := by
  simp only [shown, Int.min_def]
  grind

-- Covers both zero (survival) and the low-armor cutoff at one quarter.
theorem aboveCutoff (x : Rat) (cap cutoff : Int) (low : cutoff < cap - 1) :
    cutoff < shown x cap ↔ (cutoff : Rat) < x := by
  unfold shown
  split
  · rw [← Rat.lt_ceil_iff]; omega
  · have h : (cutoff : Rat) < cap := Rat.intCast_lt_intCast.mpr (by omega)
    grind

end Verifier.ArmorReadout

#print axioms Verifier.ArmorReadout.prematureFull
#print axioms Verifier.ArmorReadout.full
#print axioms Verifier.ArmorReadout.aboveCutoff
