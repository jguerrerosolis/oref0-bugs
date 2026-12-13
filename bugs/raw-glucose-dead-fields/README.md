# with-raw-glucose checks fields that are never set

**Where:** `lib/with-raw-glucose.js:10,31` (oref0 dev d219baf)

## What happens

Checks `clean.unfiltered` and `cal.filtered`, fields `cleanCal` never sets, so both conditions are always false. With `filtered = 0`, `raw` comes out −432 where the Nightscout rule gives 120. Nothing in lib/ or bin/ reads `raw`.

## Prior reports

None found.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node r2_round2.js
```

Look for the output line with `"id":"R3"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
