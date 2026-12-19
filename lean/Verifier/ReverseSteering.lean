import Verifier.SquareMotion83fde9c

/-!
Normal driving. original models src/game.ts at 21bfebdb0caccad80b362d88012c97d75e2219be.
steer models the revised src/game.ts (SHA-256
1298ecf6a6135db25ee76b7c7d511a901a82c8e91d20941e23dd202c7d3715d6).
With the stick centered, src/input.ts maps A to -1 and D to +1 regardless of
W/S. Outside overhead mode src/session.ts calls Simulation.step in src/game.ts.
Holding S without braking requests -6 * speedScale with 0 < speedScale ≤ 2.
At nonpositive speed there is no brake-to-zero split.

One unclipped advance, reusing the unchanged integrate for speed and yaw.
Exact rationals, not JS rounding, overflow or NaN. No frame loop, collisions,
callbacks or camera. For instantaneous velocities at the ends of the footprint
(src/footprint.ts), s and c model the sine and cosine of the hull heading.
-/
namespace Verifier.ReverseSteering

open Verifier.SquareMotion83fde9c (Motion integrate sign)

def gain (travel dt : Rat) := 114/100 - (travel / dt).abs * (46/1000)

def original (ω turn travel dt : Rat) : Motion :=
  integrate ω (turn * gain travel dt) (42/10) dt

theorem sameSteering (ω turn travel dt : Rat) :
    original ω turn (-travel) dt = original ω turn travel dt := by
  unfold original gain
  rw [Rat.div_def (-travel), Rat.neg_mul, Rat.abs_neg]
  rfl

def steer (ω turn travel dt : Rat) : Motion :=
  original ω (if travel < 0 then -turn else turn) travel dt

theorem forwardAndPivot (ω turn travel dt : Rat) (h : 0 ≤ travel) :
    steer ω turn travel dt = original ω turn travel dt := by
  rw [steer, ite_eq_right (Rat.not_lt.mpr h)]

private theorem positiveRamp {v target rate dt cap : Rat}
    (hv : 0 ≤ v ∧ v ≤ cap) (ht : 0 < target ∧ target ≤ cap)
    (hr : 0 < rate) (hd : 0 < dt) :
    let m := integrate v target rate dt
    (0 < m.next ∧ m.next ≤ cap) ∧ (0 < m.travel ∧ m.travel ≤ cap * dt) := by
  let duration := (target - v).abs / rate
  let next := if duration ≤ dt then target else v + sign (target - v) * rate * dt
  let ramp := min duration dt
  have hn : 0 < next ∧ next ≤ cap := by
    unfold next
    split
    · exact ht
    · rename_i notDone
      have h := (Rat.lt_div_iff hr).mp (Rat.not_le.mp notDone)
      have := Rat.mul_pos hr hd
      rcases Rat.le_total (a := 0) (b := target - v) with pos | neg
      · rw [Rat.abs_of_nonneg pos] at h
        rw [show sign (target - v) = 1 by unfold sign; grind]
        grind
      · rw [Rat.abs_of_nonpos neg] at h
        rw [show sign (target - v) = -1 by unfold sign; grind]
        grind
  have bounds : 0 ≤ ramp ∧ ramp ≤ dt := by
    have h : 0 ≤ duration := by
      unfold duration
      rw [← Rat.not_lt, Rat.div_lt_iff hr, Rat.zero_mul, Rat.not_lt]
      exact Rat.abs_nonneg
    unfold ramp
    rw [Rat.min_def]
    grind
  refine ⟨hn, ?_⟩
  change 0 < (v + next) * ramp / 2 + next * (dt - ramp) ∧
         (v + next) * ramp / 2 + next * (dt - ramp) ≤ cap * dt
  have := Rat.mul_nonneg hv.1 bounds.1
  have := Rat.mul_pos hn.1 hd
  have := Rat.mul_le_mul_of_nonneg_left bounds.2 (show 0 ≤ next by grind)
  have := Rat.mul_le_mul_of_nonneg_right hv.2 bounds.1
  have := Rat.mul_le_mul_of_nonneg_right hn.2 bounds.1
  have := Rat.mul_le_mul_of_nonneg_right hn.2 (show 0 ≤ dt - ramp by grind)
  grind

private theorem negativeRamp {v target rate dt cap : Rat}
    (hv : -cap ≤ v ∧ v ≤ 0) (ht : -cap ≤ target ∧ target < 0)
    (hr : 0 < rate) (hd : 0 < dt) :
    let m := integrate v target rate dt
    (-cap ≤ m.next ∧ m.next < 0) ∧ (-cap * dt ≤ m.travel ∧ m.travel < 0) := by
  have h := positiveRamp (v := -v) (target := -target) (cap := cap)
    (by grind) (by grind) hr hd
  have flip : sign (-(target - v)) = -sign (target - v) := by unfold sign; grind
  simp only [integrate, show -target - -v = -(target - v) by grind, Rat.abs_neg, flip] at h ⊢
  split at h <;> rename_i he <;> simp only [he, ↓reduceIte] <;> grind

-- Unless the hull is still rotating the other way, both yaw rate and heading
-- increment now have the opposite sign to the input. The next step can reuse this bound.
theorem reverse (v target ω turn dt : Rat) (hd : 0 < dt)
    (hv : -12 ≤ v ∧ v ≤ 0) (ht : -12 ≤ target ∧ target < 0)
    (held : turn < 0 ∧ 0 ≤ ω ∨ 0 < turn ∧ ω ≤ 0) :
    let m := integrate v target (47/10) dt
    let yaw := steer ω turn m.travel dt
    (-12 ≤ m.next ∧ m.next < 0) ∧ m.travel < 0 ∧
    turn * yaw.next < 0 ∧ turn * yaw.travel < 0 := by
  let m := integrate v target (47/10) dt
  have motion := negativeRamp (cap := 12) hv ht (show (0 : Rat) < 47/10 by decide +kernel) hd
  have distance : -12 * dt ≤ m.travel ∧ m.travel < 0 := motion.2
  have mean : -12 ≤ m.travel / dt ∧ m.travel / dt < 0 := by
    rw [← Rat.not_lt, Rat.div_lt_iff hd, Rat.not_lt, Rat.div_lt_iff hd, Rat.zero_mul]
    exact distance
  have pos : 0 < gain m.travel dt := by
    unfold gain
    rw [Rat.abs_of_nonpos (show m.travel / dt ≤ 0 by grind)]
    grind
  let goal := -turn * gain m.travel dt
  have rate : (0 : Rat) < 42/10 := by decide +kernel
  refine ⟨motion.1, distance.2, ?_⟩
  change turn * (steer ω turn m.travel dt).next < 0 ∧ turn * (steer ω turn m.travel dt).travel < 0
  rw [steer, ite_eq_left distance.2]
  rcases held with ⟨left, before⟩ | ⟨right, before⟩
  · have positive : 0 < goal := Rat.mul_pos (by grind) pos
    have h := positiveRamp (v := ω) (target := goal) (cap := max ω goal)
      (by rw [Rat.max_def]; grind) (by rw [Rat.max_def]; grind) rate hd
    exact ⟨(Rat.mul_neg_iff_of_pos_right h.1.1).mpr left,
      (Rat.mul_neg_iff_of_pos_right h.2.1).mpr left⟩
  · have neg : goal < 0 := (Rat.mul_neg_iff_of_pos_right pos).mpr (by grind)
    have h := negativeRamp (v := ω) (target := goal) (cap := max (-ω) (-goal))
      (by rw [Rat.max_def]; grind) (by rw [Rat.max_def]; grind) rate hd
    exact ⟨(Rat.mul_neg_iff_of_pos_left right).mpr h.1.2,
      (Rat.mul_neg_iff_of_pos_left right).mpr h.2.2⟩

-- Project the velocity from contactHeading onto the hull's right axis (c, s).
-- A point at signed distance a along the hull has relative position (a*s, -a*c).
def lateral (s c v ω a : Rat) : Rat :=
  let vx := v * s - ω * (-a * c)
  let vz := -v * c + ω * (a * s)
  vx * c + vz * s

theorem ends (s c v ω turn : Rat) (unit : s*s + c*c = 1) (rotating : turn * ω < 0) :
    turn * lateral s c v ω (305/100) < 0 ∧ 0 < turn * lateral s c v ω (-305/100) := by
  have velocity (a : Rat) : lateral s c v ω a = ω * a := by
    unfold lateral
    have := congrArg (fun x => ω * a * x) unit
    grind
  rw [velocity, velocity]
  grind

end Verifier.ReverseSteering

#print axioms Verifier.ReverseSteering.sameSteering
#print axioms Verifier.ReverseSteering.forwardAndPivot
#print axioms Verifier.ReverseSteering.reverse
#print axioms Verifier.ReverseSteering.ends
