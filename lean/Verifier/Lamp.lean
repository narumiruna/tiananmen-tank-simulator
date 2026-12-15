import Std

/-!
Lamp contact in src/footprint.ts and src/game.ts. x and z are the lamp center
in body coordinates, in rational map units. This models one pose after rotation,
not floating-point projection, the mesh facets or motion between poses.
-/
namespace Verifier.Lamp

def sq (x : Rat) := x*x
def gap (x r : Rat) := max 0 (x.abs - r)
def closest (x r : Rat) := min r (max (-r) x)

def touches (x z : Rat) : Prop :=
  sq (gap x (7/4)) + sq (gap z (61/20)) ≤ sq (13/25)

-- The former 3.65 center radius blocked a clear lane but let a corner through.
theorem oldRadius :
    (sq (12/5) < sq (73/20) ∧ ¬ touches (12/5) 0) ∧
    (sq (21/10) + sq (17/5) > sq (73/20) ∧ touches (21/10) (17/5)) := by
  unfold touches
  decide +kernel

private theorem clamp (x r : Rat) (hr : 0 ≤ r) :
    -r ≤ closest x r ∧ closest x r ≤ r ∧ sq (x - closest x r) = sq (gap x r) := by
  refine ⟨by unfold closest; grind, by unfold closest; grind, ?_⟩
  rcases Rat.le_total (a := 0) (b := x) with h | h
  · have eq : x - closest x r = gap x r := by
      unfold closest gap
      rw [Rat.abs_of_nonneg h]
      grind
    rw [eq]
  · have eq : x - closest x r = -gap x r := by
      unfold closest gap
      rw [Rat.abs_of_nonpos h]
      grind
    rw [eq]
    unfold sq
    grind

private theorem least (x r p : Rat) (lo : -r ≤ p) (hi : p ≤ r) :
    sq (gap x r) ≤ sq (x-p) := by
  have bound : gap x r ≤ (x-p).abs := by
    unfold gap
    rcases Rat.le_total (a := 0) (b := x) with a | a <;>
      rcases Rat.le_total (a := 0) (b := x-p) with b | b
    · rw [Rat.abs_of_nonneg a, Rat.abs_of_nonneg b]; grind
    · rw [Rat.abs_of_nonneg a, Rat.abs_of_nonpos b]; grind
    · rw [Rat.abs_of_nonpos a, Rat.abs_of_nonneg b]; grind
    · rw [Rat.abs_of_nonpos a, Rat.abs_of_nonpos b]; grind
  have pos : 0 ≤ gap x r := by unfold gap; grind
  have h₁ := Rat.mul_le_mul_of_nonneg_left bound pos
  have h₂ := Rat.mul_le_mul_of_nonneg_right bound (Rat.abs_nonneg (x := x-p))
  unfold sq
  rcases Rat.le_total (a := 0) (b := x-p) with h | h
  · rw [Rat.abs_of_nonneg h] at h₁ h₂; grind
  · rw [Rat.abs_of_nonpos h] at h₁ h₂; grind

theorem contact (x z : Rat) : touches x z ↔
    ∃ u v : Rat, -(7/4) ≤ u ∧ u ≤ 7/4 ∧ -(61/20) ≤ v ∧ v ≤ 61/20 ∧
      sq (x-u) + sq (z-v) ≤ sq (13/25) := by
  constructor
  · intro h
    obtain ⟨l, r, u⟩ := clamp x (7/4) (by decide +kernel)
    obtain ⟨b, t, v⟩ := clamp z (61/20) (by decide +kernel)
    refine ⟨_, _, l, r, b, t, ?_⟩
    rw [u, v]
    exact h
  · rintro ⟨u, v, l, r, b, t, d⟩
    have a := least x (7/4) u l r
    have c := least z (61/20) v b t
    unfold touches
    grind

end Verifier.Lamp

#print axioms Verifier.Lamp.oldRadius
#print axioms Verifier.Lamp.contact
