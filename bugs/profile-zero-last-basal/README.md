# Last basal segment of 0 makes basalLookup undefined

**Where:** `lib/profile/basal.js:15-18`, `lib/profile/index.js:139` (oref0 dev d219baf)

## What happens

If the last basal segment is 0, `basalLookup` returns `undefined` at every time of day; a 0 in an earlier segment is accepted. `generate` only rejects `current_basal === 0`, so it returns a profile with `current_basal` undefined and no error; the failure appears later. The intent is unclear, so this is an inconsistency in validation.

## Prior reports

None found. Ported unchanged to Swift (`Basal.swift`).

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h01_h04_profile.js
```

Look for the output line with `"id":"H4"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
