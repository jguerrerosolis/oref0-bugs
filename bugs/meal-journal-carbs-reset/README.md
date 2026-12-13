# journalCarbs counter is never reset

**Where:** `lib/meal/total.js:84-88` (oref0 dev d219baf)

## What happens

`journalCarbsToRemove` is not reset with the other counters, so `journalCarbs` reports 0 where it should report 20. Only that output field is affected.

## Prior reports

None found.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h06_h10_autosens_meal.js
```

Look for the output line with `"id":"H10"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
