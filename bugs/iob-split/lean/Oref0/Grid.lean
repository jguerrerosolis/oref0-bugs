import Oref0.Split

/-!
# When the shipped `splitTimespan` loses nothing

oref0's own high temps last 30 min, and the pumps oref0 and Trio drive schedule basal changes
on a 30-min grid. `iterB_eq_iterF_grid` proves that, under those two conditions, the shipped
loop returns exactly the oracle's segments for a single temp: no loss, midnight included.
The examples at the end show that the grid hypothesis is needed.
Same model and hypotheses as `Oref0.Split`.
-/

open Oref0.Split

namespace Oref0.Split

def OnGrid (P : List ℕ) : Prop := ∀ p ∈ P, p % 30 = 0 ∧ p < 1440

theorem splitOne_grid_pieces {p q s d : ℕ} {a b : Seg} (hp : p % 30 = 0) (hp' : p < 1440)
    (hq : q % 30 = 0) (hq' : q < 1440) (hs : s < 1440) (hd : d ≤ 30)
    (h : splitOne p ⟨s, d⟩ = some (a, b)) :
    splitOne q a = none ∧ splitOne q b = none := by
  unfold splitOne at h
  dsimp only at h
  split_ifs at h with h1 h2 h3 <;> simp only [Option.some.injEq, Prod.mk.injEq] at h <;>
    obtain ⟨rfl, rfl⟩ := h <;> constructor <;> unfold splitOne <;> dsimp only <;>
    (rw [ite_eq_right_of_eq_false _ _ (eq_false (by omega))])

theorem firstSplit_grid_pieces {P : List ℕ} (hP : OnGrid P) {o a b : Seg} (hs : o.start < 1440)
    (hd : o.dur ≤ 30) (h : firstSplit P o = some (a, b)) :
    NoSplit P [a, b] := by
  obtain ⟨p, hpP, hp⟩ := List.exists_of_findSome?_eq_some h
  intro x hx
  unfold firstSplit
  rw [List.findSome?_eq_none_iff]
  intro q hqP
  obtain ⟨hp1, hp2⟩ := hP p hpP
  obtain ⟨hq1, hq2⟩ := hP q hqP
  have := splitOne_grid_pieces (s := o.start) (d := o.dur) hp1 hp2 hq1 hq2 hs hd hp
  simp only [List.mem_cons, List.not_mem_nil, or_false] at hx
  rcases hx with rfl | rfl
  · exact this.1
  · exact this.2

theorem iter_eq_of_noSplit_B {P : List ℕ} {L : List Seg} (h : NoSplit P L) (n : ℕ) :
    (passB P)^[n] L = L := by
  induction n with
  | zero => rfl
  | succ n ih => rw [Function.iterate_succ_apply', ih, passB_eq_self h]

theorem iter_eq_of_noSplit_F {P : List ℕ} {L : List Seg} (h : NoSplit P L) (n : ℕ) :
    (passF P)^[n] L = L := by
  induction n with
  | zero => rfl
  | succ n ih => rw [Function.iterate_succ_apply', ih, passF_eq_self h]

/-- **With every basal change on the 30-min grid, a temp of at most 30 min loses nothing:**
after any number of passes the shipped loop gives exactly the oracle's segments. -/
theorem iterB_eq_iterF_grid {P : List ℕ} (hP : OnGrid P) {o : Seg} (hs : o.start < 1440)
    (hd : o.dur ≤ 30) (n : ℕ) : (passB P)^[n] [o] = (passF P)^[n] [o] := by
  cases n with
  | zero => rfl
  | succ n =>
    rw [Function.iterate_succ_apply, Function.iterate_succ_apply]
    cases h : firstSplit P o with
    | none =>
      have h0 : NoSplit P [o] := by intro x hx; simp at hx; subst hx; exact h
      rw [passB_eq_self h0, passF_eq_self h0, iter_eq_of_noSplit_B h0, iter_eq_of_noSplit_F h0]
    | some ab =>
      obtain ⟨a, b⟩ := ab
      have hB : passB P [o] = [a, b] := by simp [passB, passBAux, h]
      have hF : passF P [o] = [a, b] := by simp [passF, pieces, h]
      have hN := firstSplit_grid_pieces hP hs hd h
      rw [hB, hF, iter_eq_of_noSplit_B hN, iter_eq_of_noSplit_F hN]

/-- Off the grid the statement fails: the loop's own 30-min temp at 23:40 with a basal change
at 23:45 loses its 10 min after midnight (also checked against lib/iob). -/
example : (passB [0, 1425])^[3] [⟨1420, 30⟩] = [⟨1420, 5⟩, ⟨1425, 15⟩] := by decide
example : (passF [0, 1425])^[3] [⟨1420, 30⟩] = [⟨1420, 5⟩, ⟨1425, 15⟩, ⟨0, 10⟩] := by decide

end Oref0.Split
