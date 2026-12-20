import Std

/-!
Wave 35 combat ordering in survival/run.ts and encounters.ts (base 049076b).
One live phantom, one unexpired vanish, no other effects. Times are rational
seconds; `none` is the spent deadline (Infinity, saved as null). The two
sites are far enough apart that a hit covers at most one. We model contact
eligibility on the return tick, not collision geometry or later pursuit.
-/
namespace Verifier.PhantomArrival

inductive Site where
  | origin | destination
  deriving DecidableEq

structure State where
  site : Site
  hiddenUntil : Rat
  attackAt : Rat
  next : Option Rat

def eps : Rat := 1 / 1000000000

def waiting (due ready : Rat) : State := ⟨.origin, due, ready, some due⟩

def arrive (s : State) (now cooldown : Rat) : State × Bool :=
  match s.next with
  | some due =>
    if now + eps ≥ due then (⟨.destination, 0, now + cooldown, none⟩, true)
    else (s, false)
  | none => (s, false)

def target (s : State) (now : Rat) : Option Site :=
  if now < s.hiddenUntil then none else some s.site

def hitSite (s : State) (now : Rat) : Option Site :=
  if now + eps < s.hiddenUntil then none else some s.site

-- In melee range, a warning blocks the attack through its exact deadline.
def armor (s : State) (now due : Rat) (placed : Bool) : Nat :=
  if placed || now ≤ due || now + eps < s.attackAt then 100 else 100 - 109

-- Old tick: attacks and blasts used the original site before resolveEffects.
theorem lethalOrigin :
    let s := waiting (251/100) 1
    armor s (252/100) (251/100) false = 0 ∧
    hitSite s (252/100) = some .origin := by
  decide +kernel

theorem hidden (now due ready cooldown : Rat) (early : now + eps < due) :
    let (s, placed) := arrive (waiting due ready) now cooldown
    target s now = none ∧ hitSite s now = none ∧ armor s now due placed = 100 := by
  have h : now < due := by unfold eps at early; grind
  simp [arrive, waiting, target, hitSite, armor, early, h, Rat.le_of_lt h, Rat.not_le.mpr early]

theorem landing (now due ready cooldown later : Rat) (time : 0 ≤ now)
    (reached : due ≤ now + eps) :
    let (s, placed) := arrive (waiting due ready) now cooldown
    target s now = some .destination ∧ hitSite s now = some .destination ∧
    armor s now due placed = 100 ∧ s.attackAt = now + cooldown ∧
    arrive s later cooldown = (s, false) := by
  have h : 0 ≤ now + eps := by unfold eps; grind
  simp [arrive, waiting, target, hitSite, armor, reached, Rat.not_lt.mpr time, Rat.not_lt.mpr h]

end Verifier.PhantomArrival

#print axioms Verifier.PhantomArrival.lethalOrigin
#print axioms Verifier.PhantomArrival.hidden
#print axioms Verifier.PhantomArrival.landing
