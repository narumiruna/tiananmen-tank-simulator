import Std

/-!
Straight, unobstructed motion in the repository's `src/game.ts`.
oldBrake models Simulation.step at 83fde9c168bafd19376b6f8a8082ef7a362530eb.
integrate, brake and changeDirection model the revised integrate, Simulation.step
and Simulation.advance (SHA-256 4fa954993d0b3922c9b9afc749f389d75e561101b0f52c1b431c2784284641f1).

Each tick is a substep, not a render frame. The driver requests full forward or
reverse input when changing direction. Travel is signed along the initial heading.
This uses exact unbounded rationals, not JavaScript rounding, overflow, or NaN.
The definitions are total and do not model the outer loop, obstacle clipping,
steering, prop callbacks, or rendering. brakeSplit covers any two successive
braking intervals with no input change, so it can be applied repeatedly.
-/
namespace Verifier.SquareMotion83fde9c

structure Motion where
  next : Rat
  travel : Rat
  deriving DecidableEq, Repr

def sign (v : Rat) : Rat := if v < 0 then -1 else if v = 0 then 0 else 1

def oldBrake (v dt : Rat) : Motion :=
  let speed := v + max (-(dt * 10)) (min (dt * 10) (0 - v))
  ⟨speed, speed * dt⟩

def integrate (value target rate dt : Rat) : Motion :=
  let duration := (target - value).abs / rate
  let next := if duration ≤ dt then target else value + sign (target - value) * rate * dt
  let ramp := min duration dt
  ⟨next, (value + next) * ramp / 2 + next * (dt - ramp)⟩

def brake (v dt : Rat) := integrate v 0 10 dt

def append (first second : Motion) : Motion :=
  ⟨second.next, first.travel + second.travel⟩

-- The input is the opposite direction, with the game's two different speed caps.
def changeDirection (v dt : Rat) : Motion :=
  let target : Rat := if 0 < v then -6 else 12
  let braking := if target * v < 0 then min dt (v.abs / 10) else 0
  let first := brake v braking
  let remaining := dt - braking
  if 0 < remaining then
    append first (integrate first.next target (47/10) remaining)
  else first

theorem lostFinalStep :
    oldBrake (-1/20) (1/100) = ⟨0, 0⟩ ∧
    brake (-1/20) (1/100) = ⟨0, -1/8000⟩ := by
  simp only [oldBrake, brake, integrate, sign, Rat.min_def, Rat.max_def]
  decide +kernel

private theorem forwardBrake (v t : Rat) (hv : 0 ≤ v) (ht : 0 ≤ t) :
    brake v t = let w := max 0 (v - 10*t); ⟨w, (v*v - w*w) / 20⟩ := by
  unfold brake integrate sign
  rw [Rat.abs_of_nonpos (show 0 - v ≤ 0 by grind)]
  by_cases done : v/10 ≤ t
  · rw [show max 0 (v - 10*t) = 0 by rw [Rat.max_def]; grind]
    simp only [Rat.min_def, Motion.mk.injEq]
    grind
  · rw [show max 0 (v - 10*t) = v - 10*t by rw [Rat.max_def]; grind]
    simp only [Rat.min_def, Motion.mk.injEq]
    grind

private theorem backwardBrake (v t : Rat) (hv : v ≤ 0) (ht : 0 ≤ t) :
    brake v t = let w := min 0 (v + 10*t); ⟨w, (w*w - v*v) / 20⟩ := by
  unfold brake integrate sign
  rw [Rat.abs_of_nonneg (show 0 ≤ 0 - v by grind)]
  by_cases done : -v/10 ≤ t
  · rw [show min 0 (v + 10*t) = 0 by rw [Rat.min_def]; grind]
    simp only [Rat.min_def, Motion.mk.injEq]
    grind
  · rw [show min 0 (v + 10*t) = v + 10*t by rw [Rat.min_def]; grind]
    simp only [Rat.min_def, Motion.mk.injEq]
    grind

theorem brakeSplit (v a b : Rat) (ha : 0 ≤ a) (hb : 0 ≤ b) :
    brake v (a+b) = append (brake v a) (brake (brake v a).next b) := by
  rcases Rat.le_total (a := 0) (b := v) with hp | hn
  · rw [forwardBrake v (a+b) hp (by grind), forwardBrake v a hp ha]
    have h : 0 ≤ max 0 (v - 10*a) := by rw [Rat.max_def]; grind
    rw [forwardBrake _ b h hb]
    simp only [append, Motion.mk.injEq]
    have hw : max 0 (max 0 (v - 10*a) - 10*b) = max 0 (v - 10*(a+b)) := by
      simp only [Rat.max_def]; grind
    rw [hw]
    grind
  · rw [backwardBrake v (a+b) hn (by grind), backwardBrake v a hn ha]
    have h : min 0 (v + 10*a) ≤ 0 := by rw [Rat.min_def]; grind
    rw [backwardBrake _ b h hb]
    simp only [append, Motion.mk.injEq]
    have hw : min 0 (min 0 (v + 10*a) + 10*b) = min 0 (v + 10*(a+b)) := by
      simp only [Rat.min_def]; grind
    rw [hw]
    grind

theorem stoppingDistance (v dt : Rat) (h : v.abs / 10 ≤ dt) :
    brake v dt = ⟨0, v * v.abs / 20⟩ := by
  unfold brake integrate
  rw [show 0 - v = -v by grind, Rat.abs_neg]
  simp only [Rat.min_def, ite_eq_left h, Motion.mk.injEq]
  grind

private theorem oppositeTarget (v : Rat) (hv : v ≠ 0) :
    (if 0 < v then -6 else 12) * v < 0 := by
  split <;> grind

theorem reversal (v dt : Rat) (hv : v ≠ 0) (ht : v.abs / 10 ≤ dt) (hstep : dt ≤ 1/90) :
    let rest := dt - v.abs / 10
    let accel : Rat := if 0 < v then -(47/10) else 47/10
    changeDirection v dt = ⟨accel*rest, v * v.abs / 20 + accel*rest*rest / 2⟩ := by
  have hd := Rat.abs_nonneg (x := v)
  simp only [changeDirection, ite_eq_left (oppositeTarget v hv)]
  rw [show min dt (v.abs / 10) = v.abs / 10 by rw [Rat.min_def]; grind]
  rw [stoppingDistance v _ (by grind)]
  dsimp only
  split
  · simp only [append, integrate, sign, Motion.mk.injEq]
    split <;> simp only [Rat.min_def]
    · rw [Rat.abs_of_nonpos (show (-6 : Rat) - 0 ≤ 0 by decide +kernel)]
      grind
    · rw [Rat.abs_of_nonneg (show 0 ≤ (12 : Rat) - 0 by decide +kernel)]
      grind
  · have : dt - v.abs / 10 = 0 := by grind
    rw [this]
    simp only [Motion.mk.injEq]
    grind

theorem beforeReversal (v dt : Rat) (hv : v ≠ 0) (h : dt ≤ v.abs / 10) :
    changeDirection v dt = brake v dt := by
  simp only [changeDirection, ite_eq_left (oppositeTarget v hv)]
  rw [Rat.min_def, ite_eq_left h, show dt - dt = 0 by grind]
  grind

theorem oldFrameDependence :
    oldBrake (1/10) (1/100) ≠
      append (oldBrake (1/10) (1/200)) (oldBrake (oldBrake (1/10) (1/200)).next (1/200)) := by
  simp only [oldBrake, append, Rat.min_def, Rat.max_def]
  decide +kernel

end Verifier.SquareMotion83fde9c

#print axioms Verifier.SquareMotion83fde9c.lostFinalStep
#print axioms Verifier.SquareMotion83fde9c.brakeSplit
#print axioms Verifier.SquareMotion83fde9c.stoppingDistance
#print axioms Verifier.SquareMotion83fde9c.reversal
#print axioms Verifier.SquareMotion83fde9c.beforeReversal
#print axioms Verifier.SquareMotion83fde9c.oldFrameDependence
