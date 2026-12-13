import Oref0.Split

/-!
# Which chunk the shipped `splitTimespan` loses (exhaustive check, not a proof)

For one temp starting at minute 600 with a single basal change at minute `600 + c` (plus the
midnight entry at minute 0), every duration from 31 to 180 min and every change offset
`0 < c < dur`: the shipped loop loses duration exactly when the change lies strictly inside
the second-to-last 30-min chunk. `#guard` makes the build fail if any case disagrees.
With several changes inside one temp, other chunks can be lost; that case is not covered here.
-/

namespace Oref0.Split

/-- Minutes the shipped loop loses against the fixed loop (12 passes is more than enough
for temps up to 180 min). -/
def lost (P : List ℕ) (o : Seg) : ℕ := total ((passF P)^[12] [o]) - total ((passB P)^[12] [o])

/-- The change lies strictly inside the second-to-last 30-min chunk of a temp of `dur` min. -/
def inSecondToLast (dur c : ℕ) : Bool :=
  let pen := ((dur + 29) / 30 - 2) * 30
  pen < c && c < pen + 30

def mismatches : ℕ := Id.run do
  let mut bad := 0
  for d in List.range 150 do
    let dur := d + 31
    for c in List.range dur do
      if c ≠ 0 then
        if decide (0 < lost [0, 600 + c] ⟨600, dur⟩) ≠ inSecondToLast dur c then
          bad := bad + 1
  return bad

#guard mismatches = 0

-- A 180-min temp at 11:10 with one change in chunk k (k = 0..5) loses 30 min only for k = 4,
-- the second-to-last chunk.
#guard (List.range 6).map (fun k => lost [0, 690 + 30 * k] ⟨670, 180⟩) = [0, 0, 0, 0, 30, 0]

end Oref0.Split
