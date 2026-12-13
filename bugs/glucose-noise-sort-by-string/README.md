# Glucose noise sorts readings by date string

**Where:** `lib/calc-glucose-stats.js:9` (oref0 dev d219baf)

## What happens

Sorts by the `dateString` text. If strings mix offsets (`Z` and `+01:00`), the order is not chronological and noise comes out 2 instead of 1 for the same instants. Only used when `calc_glucose_noise` is on (default off).

## Prior reports

None found.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node r2_round2.js
```

Look for the output line with `"id":"R4"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
