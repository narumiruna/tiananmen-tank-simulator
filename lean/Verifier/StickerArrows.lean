import Std

/-!
Arrow keydowns delivered to the studio canvas. eligible combines selection,
gesture and modifier checks in painting.ts. nudge includes the direction,
Shift step and panel clamp; the argument works for any such edit. The camera
state is sampled at each event, not inferred from earlier keyboard events.
-/
namespace Verifier.StickerArrows

structure Arrow (α : Type) where
  eligible : Bool
  drawing : Bool
  space : Bool
  orbitPointers : Nat
  nudge : α → α

variable {α : Type}

-- The capture handler at c5f38dd ignores the preview's input mode.
def old (s : α) (a : Arrow α) := if a.eligible then a.nudge s else s

def canDraw (a : Arrow α) := a.drawing && !a.space && a.orbitPointers == 0

def step (s : α) (a : Arrow α) :=
  if !a.eligible || !canDraw a then s else a.nudge s

theorem rotateRight :
    let key : Arrow Nat := ⟨true, false, false, 0, fun x => min 768 (x + 1)⟩
    old 384 key = 385 ∧ step 384 key = 384 := by decide

-- Removing camera inputs entirely leaves exactly the old placement behavior.
theorem onlyPlacement (keys : List (Arrow α)) (s : α) :
    keys.foldl step s =
      (keys.filter fun a => !(!a.drawing || a.space || a.orbitPointers != 0)).foldl old s := by
  rw [List.foldl_filter]
  congr 1
  funext pos a
  cases a with
  | mk eligible drawing space pointers nudge =>
    cases eligible <;> cases drawing <;> cases space <;> simp [step, old, canDraw]

end Verifier.StickerArrows

#print axioms Verifier.StickerArrows.rotateRight
#print axioms Verifier.StickerArrows.onlyPlacement
