import Mathlib

/-!
# `splitTimespan` of lib/iob/history.js: the shipped loop and the per-segment-flag oracle

Reference: oref0 dev, commit d219baf9559d62a8bb0bd42014192a2d7c0839ef,
lib/iob/history.js:8-79 (`splitTimespanWithOneSplitter`, `splitTimespan`).

Model (translation hypotheses):
* A segment is its start as minute of the day (`getHours()*60 + getMinutes()`, history.js:14)
  and its duration in whole minutes. Seconds do not enter the split decision; adding `u`
  whole minutes to the real start moves the minute of the day to `(start + u) % 1440`.
* No daylight-saving change inside the event.
* Splitters are the `recurring` basal-change minutes, in list order.
* `_.forEach ... return false` stops at the first splitter that splits: `List.findSome?`.
* The `while (splitFound)` loop is iteration of one pass. A pass in which no segment splits is
  the identity in both versions (`passB_eq_self`, `passF_eq_self`), so iterating further
  changes nothing and every statement below holds for the result of the `while` loop.
-/

namespace Oref0.Split

open List

structure Seg where
  start : ℕ
  dur : ℕ
  deriving DecidableEq, Repr

/-- history.js:8-48, one splitter. `none` when the event is returned unsplit. -/
def splitOne (p : ℕ) (o : Seg) : Option (Seg × Seg) :=
  let e := o.start + o.dur
  if 30 < o.dur ∨ (o.start < p ∧ p < e) ∨ (1440 < e ∧ p < e - 1440) then
    let u := if 30 < o.dur then 30 else if 1440 < e then 1440 - o.start else p - o.start
    some (⟨o.start, u⟩, ⟨(o.start + u) % 1440, o.dur - u⟩)
  else none

/-- The first splitter that splits `o`. -/
def firstSplit (P : List ℕ) (o : Seg) : Option (Seg × Seg) := P.findSome? (fun p => splitOne p o)

def pieces (P : List ℕ) (o : Seg) : List Seg :=
  match firstSplit P o with
  | some (a, b) => [a, b]
  | none => [o]

/-- Oracle pass: the flag is per segment, so an unsplit segment is always kept. -/
def passF (P : List ℕ) (L : List Seg) : List Seg := L.flatMap (pieces P)

/-- Shipped pass (history.js:57-76): one flag `splitFound` for the whole pass. Once any
segment has split, every later segment that does not split is dropped. -/
def passBAux (P : List ℕ) : Bool → List Seg → List Seg
  | _, [] => []
  | f, o :: L =>
    match firstSplit P o with
    | some (a, b) => a :: b :: passBAux P true L
    | none => (if f then [] else [o]) ++ passBAux P f L

def passB (P : List ℕ) (L : List Seg) : List Seg := passBAux P false L

def total (L : List Seg) : ℕ := (L.map Seg.dur).sum

/-- No segment of `L` splits: the condition that ends the `while` loop. -/
def NoSplit (P : List ℕ) (L : List Seg) : Prop := ∀ o ∈ L, firstSplit P o = none

/-! ## Each split keeps the duration -/

theorem splitOne_dur {p : ℕ} {o a b : Seg} (h : splitOne p o = some (a, b)) :
    a.dur + b.dur = o.dur := by
  unfold splitOne at h
  dsimp only at h
  by_cases hc : 30 < o.dur ∨ (o.start < p ∧ p < o.start + o.dur) ∨
      (1440 < o.start + o.dur ∧ p < o.start + o.dur - 1440)
  · rw [ite_eq_left_of_eq_true _ _ (eq_true hc)] at h
    simp only [Option.some.injEq, Prod.mk.injEq] at h
    obtain ⟨ha, hb⟩ := h
    subst ha
    subst hb
    dsimp only
    by_cases h30 : 30 < o.dur
    · simp only [h30, ite_true]
      omega
    · simp only [h30, ite_false]
      by_cases hm : 1440 < o.start + o.dur
      · simp only [hm, ite_true]
        omega
      · simp only [hm, ite_false]
        omega
  · rw [ite_eq_right_of_eq_false _ _ (eq_false hc)] at h
    exact absurd h (by simp)

theorem firstSplit_dur {P : List ℕ} {o a b : Seg} (h : firstSplit P o = some (a, b)) :
    a.dur + b.dur = o.dur := by
  obtain ⟨p, -, hp⟩ := List.exists_of_findSome?_eq_some h
  exact splitOne_dur hp

theorem total_pieces (P : List ℕ) (o : Seg) : total (pieces P o) = o.dur := by
  unfold pieces total
  cases h : firstSplit P o with
  | none => simp
  | some ab =>
    obtain ⟨a, b⟩ := ab
    simp [firstSplit_dur h]

theorem total_cons (o : Seg) (L : List Seg) : total (o :: L) = o.dur + total L := by
  simp [total]

theorem total_append (L M : List Seg) : total (L ++ M) = total L + total M := by
  simp [total]

/-- **The oracle keeps the total duration of the temp basal, in every pass.** -/
theorem passF_cons (P : List ℕ) (o : Seg) (L : List Seg) :
    passF P (o :: L) = pieces P o ++ passF P L := by
  simp [passF]

theorem total_passF (P : List ℕ) (L : List Seg) : total (passF P L) = total L := by
  induction L with
  | nil => simp [passF, total]
  | cons o L ih =>
    rw [passF_cons, total_append, total_pieces, ih, total_cons]

theorem total_iterF (P : List ℕ) (n : ℕ) (L : List Seg) :
    total ((passF P)^[n] L) = total L := by
  induction n generalizing L with
  | zero => rfl
  | succ n ih => rw [Function.iterate_succ_apply, ih, total_passF]

/-! ## The shipped result is a sublist of the oracle's -/

theorem passBAux_sublist (P : List ℕ) (f : Bool) (L : List Seg) :
    passBAux P f L <+ passF P L := by
  induction L generalizing f with
  | nil => simp [passBAux, passF]
  | cons o L ih =>
    rw [passF_cons]
    unfold pieces
    cases h : firstSplit P o with
    | none =>
      cases f
      · simp only [passBAux, h, Bool.false_eq_true, ite_false, List.singleton_append]
        exact (ih false).cons_cons o
      · simp only [passBAux, h, ite_true, List.nil_append, List.singleton_append]
        exact (ih true).cons o
    | some ab =>
      obtain ⟨a, b⟩ := ab
      simp only [passBAux, h, List.cons_append, List.nil_append]
      exact ((ih true).cons_cons b).cons_cons a

theorem passB_sublist (P : List ℕ) (L : List Seg) : passB P L <+ passF P L :=
  passBAux_sublist P false L

theorem passF_mono (P : List ℕ) {L M : List Seg} (h : L <+ M) : passF P L <+ passF P M := by
  induction h with
  | slnil => simp [passF]
  | cons a _ ih =>
    rw [passF_cons]
    exact ih.trans (List.sublist_append_right _ _)
  | cons_cons a _ ih =>
    rw [passF_cons, passF_cons]
    exact ih.append_left _

/-- **After any number of passes, every segment the shipped loop keeps is one the oracle
keeps, in the same order.** -/
theorem iterB_sublist_iterF (P : List ℕ) (n : ℕ) (L : List Seg) :
    (passB P)^[n] L <+ (passF P)^[n] L := by
  induction n generalizing L with
  | zero => exact List.Sublist.refl _
  | succ n ih =>
    rw [Function.iterate_succ_apply', Function.iterate_succ_apply']
    exact (passB_sublist P _).trans (passF_mono P (ih L))

theorem total_le_of_sublist {L M : List Seg} (h : L <+ M) : total L ≤ total M := by
  unfold total
  exact (h.map _).sum_le_sum (fun _ _ => Nat.zero_le _)

/-- **The shipped loop never adds duration: it can only lose it.** -/
theorem total_iterB_le (P : List ℕ) (n : ℕ) (L : List Seg) :
    total ((passB P)^[n] L) ≤ total L :=
  (total_le_of_sublist (iterB_sublist_iterF P n L)).trans (total_iterF P n L).le

/-! ## The loop ends where it should, and what is lost is short -/

theorem passF_eq_self {P : List ℕ} {L : List Seg} (h : NoSplit P L) : passF P L = L := by
  induction L with
  | nil => rfl
  | cons o L ih =>
    rw [passF_cons, ih (fun x hx => h x (by simp [hx]))]
    simp [pieces, h o (by simp)]

theorem passBAux_eq_self {P : List ℕ} {L : List Seg} (h : NoSplit P L) (f : Bool) :
    passBAux P f L = (if f then [] else L) := by
  induction L generalizing f with
  | nil => cases f <;> rfl
  | cons o L ih =>
    simp only [passBAux]
    rw [h o (by simp), ih (fun x hx => h x (by simp [hx])) f]
    cases f <;> simp

theorem passB_eq_self {P : List ℕ} {L : List Seg} (h : NoSplit P L) : passB P L = L := by
  show passBAux P false L = L
  simpa using passBAux_eq_self h false

/-- With at least one basal change, a segment longer than 30 min always splits
(history.js:16, `event.duration > 30`). So in a finished result every segment is ≤ 30 min.
Not proved here, only argued: with `iterB_sublist_iterF`, `passF_mono` and termination of
both loops (not formalized), every segment the shipped loop drops from the oracle's result
is ≤ 30 min. This bounds each dropped segment, not the total: with several basal changes
several segments can be dropped (a 90-min temp at 10:00 with changes at 10:10 and 10:20
loses 60 min). -/
theorem dur_le_30_of_noSplit {P : List ℕ} (hP : P ≠ []) {L : List Seg} (h : NoSplit P L) :
    ∀ o ∈ L, o.dur ≤ 30 := by
  intro o ho
  by_contra hlt
  have hlt : 30 < o.dur := by omega
  obtain ⟨p, P', rfl⟩ := List.exists_cons_of_ne_nil hP
  have := h o ho
  unfold firstSplit at this
  rw [List.findSome?_cons] at this
  cases hq : splitOne p o with
  | none =>
    unfold splitOne at hq
    simp [hlt] at hq
  | some ab => simp [hq] at this

/-! ## Worked example -/

/-- Temp of 60 min starting at 11:00 local, basal change at 11:15: the shipped loop keeps
15 + 15 min, the oracle 15 + 15 + 30 min. -/
example : (passB [675])^[3] [⟨660, 60⟩] = [⟨660, 15⟩, ⟨675, 15⟩] := by decide
example : (passF [675])^[3] [⟨660, 60⟩] = [⟨660, 15⟩, ⟨675, 15⟩, ⟨690, 30⟩] := by decide
example : NoSplit [675] [⟨660, 15⟩, ⟨675, 15⟩] := by
  intro o ho; simp at ho; rcases ho with rfl | rfl <;> decide

end Oref0.Split
