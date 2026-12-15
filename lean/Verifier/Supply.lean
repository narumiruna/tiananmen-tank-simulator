import Std

/-!
Supply pickup in src/survival/progress.ts. The box starts at (x,z) relative
to the player; (dx,dz) is the player's displacement in map units. Model a
single straight segment in exact rationals, not resource or spawning rules.
-/
namespace Verifier.Supply

def distSq (x z dx dz t : Rat) :=
  (x - t*dx)*(x - t*dx) + (z - t*dz)*(z - t*dz)

def projection (x z dx dz : Rat) := (x*dx + z*dz) / (dx*dx + dz*dz)

-- At 12 units/s and 10 Hz, checking only the two endpoints misses this box.
theorem missed :
    distSq (149/50) (3/5) 0 (6/5) 0 > 9 ∧
    distSq (149/50) (3/5) 0 (6/5) 1 > 9 ∧
    projection (149/50) (3/5) 0 (6/5) = 1/2 ∧
    distSq (149/50) (3/5) 0 (6/5) (1/2) < 9 := by
  decide +kernel

theorem nearest (x z dx dz t : Rat) (move : 0 < dx*dx + dz*dz) :
    distSq x z dx dz (projection x z dx dz) ≤ distSq x z dx dz t := by
  let p := projection x z dx dz
  have h : p * (dx*dx + dz*dz) = x*dx + z*dz := Rat.div_mul_cancel (Rat.ne_of_gt move)
  have diff : distSq x z dx dz t =
      distSq x z dx dz p + (t-p)*(t-p)*(dx*dx + dz*dz) := by
    unfold distSq
    grind
  have sq : 0 ≤ (t-p)*(t-p) := by
    rcases Rat.le_total (a := p) (b := t) with a | a
    · exact Rat.mul_nonneg (by grind) (by grind)
    · have := Rat.mul_nonneg (a := p-t) (b := p-t) (by grind) (by grind)
      grind
  rw [diff]
  have := Rat.mul_nonneg sq (Rat.le_of_lt move)
  change distSq x z dx dz p ≤ _
  grind

-- The minimizing point is independent of the squared cutoff (nominally 9).
theorem crossing (x z dx dz cutoff : Rat) (move : 0 < dx*dx + dz*dz)
    (inside : 0 < projection x z dx dz ∧ projection x z dx dz < 1) :
    distSq x z dx dz (projection x z dx dz) ≤ cutoff ↔
    ∃ t : Rat, 0 ≤ t ∧ t ≤ 1 ∧ distSq x z dx dz t ≤ cutoff := by
  constructor
  · intro h
    exact ⟨_, Rat.le_of_lt inside.1, Rat.le_of_lt inside.2, h⟩
  · rintro ⟨t, _, _, h⟩
    exact Rat.le_trans (nearest x z dx dz t move) h

end Verifier.Supply

#print axioms Verifier.Supply.missed
#print axioms Verifier.Supply.nearest
#print axioms Verifier.Supply.crossing
