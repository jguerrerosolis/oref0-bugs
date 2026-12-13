# Carb-ratio bounds check never fires

**Where:** `lib/profile/carbs.js:20` (oref0 dev d219baf)

## What happens

The bounds check compares the schedule object with 3 and 150, so it never fires. Even fixed, it would not check the last (often the only) segment. `bin/oref0-meal.js:89` rejects < 3 later, so only the upper bound is left unchecked.

## Prior reports

PR openaps/oref0#1473 (2025-01-26, closed unmerged) and openaps/oref0#1477. Fixed in Swift.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h01_h04_profile.js
```

Look for the output line with `"id":"H1"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
