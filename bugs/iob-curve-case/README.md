# Insulin curve name is case-sensitive in calculate.js

**Where:** `lib/iob/calculate.js:86,100` (oref0 dev d219baf)

## What happens

`total.js` lowercases the curve name; `calculate.js` does not. With `curve: "Ultra-Rapid"`, `insulinPeakTime` is ignored and the default peak is used (IOB 0.668 instead of 0.588 for a 45-min peak, 1 U at 60 min).

## Prior reports

No report. PR openaps/oref0#1437 (2022, closed) would have touched it in passing.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h11_h13_iob_numeric.js
```

Look for the output line with `"id":"H11"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
