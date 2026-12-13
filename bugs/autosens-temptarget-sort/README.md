# Boolean sort comparator in autosens temp-target lookup

**Where:** `lib/determine-basal/autosens.js:432` (oref0 dev d219baf)

## What happens

The `sort` comparator returns a boolean. On Node ≥ 11, with temp targets in ascending order, `tempTargetRunning` returns a 160 mg/dL temp target instead of seeing the later cancellation. On Node ≤ 10, or with newest-first input (what `bin/oref0-ns-loop.sh:116` produces), the result is correct. Latent.

## Prior reports

None found. Fixed in Trio's Swift port.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h06_h10_autosens_meal.js
```

Look for the output line with `"id":"H6"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
