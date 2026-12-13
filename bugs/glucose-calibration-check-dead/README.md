# Calibration check in glucose-get-last never runs

**Where:** `lib/glucose-get-last.js:6,27-30` (oref0 dev d219baf)

## What happens

The first filter drops entries with no `glucose`/`sgv`, and calibration records (`type: "cal"`) carry none. So the branch meant to stop at the last calibration never runs: `last_cal` is always 0 and deltas use readings from before the calibration (10 mg/dL/5 min in the test case, where the code intends 0). Real path: the G4 loop (`bin/oref0-g4-loop.sh:107-118`) keeps `cal` records in `cgm/glucose.json`. The Nightscout path carries no calibrations.

## Prior reports

None found. Trio and AAPS compute glucose status with their own code.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node r2_round2.js
```

Look for the output line with `"id":"R2"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
