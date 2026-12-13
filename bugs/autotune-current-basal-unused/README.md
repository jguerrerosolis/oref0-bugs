# Autotune computes an average pump basal nobody reads

**Where:** `lib/autotune-prep/categorize.js:194-205` (oref0 dev d219baf)

## What happens

The comment says autotune's IOB uses the 4-hour average of pump basal "to help convergence". The average is computed and stored in `profile.currentBasal`, but nothing in oref0 reads that field: IOB is identical with 0.1 and with 5. Dead code that contradicts its comment.

## Prior reports

None in oref0. AAPS's port commented it out with the note "currentPumpBasal never used in oref0 Autotune code".

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node r2_round2.js
```

Look for the output line with `"id":"R5"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
