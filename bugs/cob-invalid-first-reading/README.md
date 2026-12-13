# Invalid newest CGM reading corrupts COB bucketing

**Where:** `lib/determine-basal/cob.js:39-108` (oref0 dev d219baf)

## What happens

If the newest CGM reading is invalid (< 39, e.g. an error code) and the data carry `dateString` but no `display_time` (Nightscout format), that reading is averaged with the next one into the first bucket. In the test case the current deviation changes from 1 to −27 mg/dL/5 min. With `display_time` and a gap over 8 min, the function throws `TypeError` (it reads `glucose_data[-1]`). `bin/monitor-xdrip.sh:14` does not stop such a reading from reaching this code.

## Prior reports

None found. nightscout/Trio#672 and #1072 list six other bugs in the same loop. Trio's Swift port behaves differently in this case: with an invalid first reading it skips every reading (`MealCob.swift:113-151`; read, not run).

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h06_h10_autosens_meal.js
```

Look for the output line with `"id":"H8"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
