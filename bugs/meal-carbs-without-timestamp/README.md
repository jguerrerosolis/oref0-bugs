# Carb entries without timestamp are counted twice

**Where:** `lib/meal/history.js:80,91` (oref0 dev d219baf)

## What happens

Carb entries without a `timestamp` field are de-duplicated by looking up `current.timestamp` (undefined), so two copies are both kept. Only reachable when Nightscout treatments are passed as pump history, which autotune does (`bin/oref0-autotune.sh:239`).

## Prior reports

None found. Fixed in Trio's Swift port.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h06_h10_autosens_meal.js
```

Look for the output line with `"id":"H9"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
