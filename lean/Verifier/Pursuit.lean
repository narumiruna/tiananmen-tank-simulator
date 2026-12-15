import Std

/-!
Paths.move in src/survival/paths.ts: arc length along a fixed, traversable
route, in map units. Budget is speed times elapsed seconds. The old loop
(b650a5e) stopped after the first leg. This model excludes changing targets,
blocked steps, shortcut selection and JavaScript floating-point rounding.
-/
namespace Verifier.Pursuit

def travel (budget : Rat) : List Rat → Rat
  | [] => 0
  | leg :: rest =>
    let used := min budget leg
    used + travel (budget - used) rest

-- At 10 FPS, the fourth 0.58 step has 0.26 left to the first waypoint.
theorem lostDistance :
    min (58/100 : Rat) (26/100) = 26/100 ∧
    travel (58/100) [26/100, 2] = 58/100 := by
  decide +kernel

private theorem lengthNonneg (legs : List Rat) (h : ∀ d ∈ legs, 0 ≤ d) : 0 ≤ legs.sum := by
  induction legs with
  | nil => simp
  | cons leg rest ih =>
    have hl := h leg (by simp)
    have hr := ih fun d hd => h d (by simp [hd])
    rw [List.sum_cons]
    grind

theorem budgetLimit (legs : List Rat) (budget : Rat) (hb : 0 ≤ budget)
    (clear : ∀ d ∈ legs, 0 ≤ d) :
    travel budget legs = min budget legs.sum := by
  induction legs generalizing budget with
  | nil =>
    simp [travel, Rat.min_def]
    grind
  | cons leg rest ih =>
    have hleg : 0 ≤ leg := clear leg (by simp)
    have hrest : ∀ d ∈ rest, 0 ≤ d := fun d hd => clear d (by simp [hd])
    have hn := lengthNonneg rest hrest
    have left : 0 ≤ budget - min budget leg := by rw [Rat.min_def]; grind
    rw [travel, List.sum_cons]
    rw [ih _ left hrest]
    simp only [Rat.min_def]
    grind

-- On a fixed route only the untraveled length remains for the second frame.
theorem splitFrames (legs : List Rat) (a b : Rat) (ha : 0 ≤ a) (hb : 0 ≤ b)
    (clear : ∀ d ∈ legs, 0 ≤ d) :
    travel a legs + min b (legs.sum - travel a legs) = travel (a + b) legs := by
  rw [budgetLimit legs a ha clear, budgetLimit legs (a + b) (by grind) clear]
  simp only [Rat.min_def]
  grind

end Verifier.Pursuit

#print axioms Verifier.Pursuit.lostDistance
#print axioms Verifier.Pursuit.budgetLimit
#print axioms Verifier.Pursuit.splitFrames
