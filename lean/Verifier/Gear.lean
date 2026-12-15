import Verifier.SquareMotion83fde9c

/-!
Shared speedometer in src/hud.ts. Velocity is signed m/s. The display rounds
the magnitude in km/h, with ties upward. This models exact arithmetic, not
floating-point conversion near a rounding boundary or writes to the DOM.
-/
namespace Verifier.Gear
open Verifier.SquareMotion83fde9c

inductive Gear where
  | neutral | drive | reverse
  deriving DecidableEq

def kmh (v : Rat) := (v.abs * (18/5) + 1/2).floor

def desired (v : Rat) : Gear :=
  if kmh v = 0 then .neutral else if 0 < v then .drive else .reverse

def update (old : Gear) (v : Rat) :=
  if old = desired v then old else desired v

-- On an open straight, one 1/12 s acceleration interval followed by a
-- reversal. The old speed-only guard skips the gear write on the second frame.
theorem sameDigits :
    let v := (integrate 0 12 (47/10) (1/12)).next
    let w := (changeDirection v (1/12)).next
    kmh v = 1 ∧ kmh w = kmh v ∧ desired v = .drive ∧ desired w = .reverse := by
  decide +kernel

theorem direction (old : Gear) (v : Rat) :
    (update old v = .neutral ↔ v.abs < 5/36) ∧
    (update old v = .drive ↔ 5/36 ≤ v) ∧
    (update old v = .reverse ↔ v ≤ -5/36) := by
  have zero : kmh v = 0 ↔ v.abs < 5/36 := by
    have h : 0 ≤ kmh v := by
      rw [kmh, Rat.le_floor_iff]
      have := Rat.abs_nonneg (x := v)
      grind
    rw [show kmh v = 0 ↔ kmh v < 1 by omega, kmh, Rat.floor_lt_iff]
    grind
  have current : update old v = desired v := by unfold update; split <;> simp_all
  rw [current, desired]
  by_cases h : 0 ≤ v
  · rw [Rat.abs_of_nonneg h] at *
    grind
  · rw [Rat.abs_of_nonpos (show v ≤ 0 by grind)] at *
    grind

end Verifier.Gear

#print axioms Verifier.Gear.sameDigits
#print axioms Verifier.Gear.direction
