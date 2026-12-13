# Undeclared variables in determine-basal become globals

**Where:** `lib/determine-basal/determine-basal.js:607,621,1108` (oref0 dev d219baf)

## What happens

`COBpredBG`, `UAMpredBG` and `bolusIncrement` are assigned without a declaration and become globals. Under strict mode (e.g. importing oref0 with Vite) they throw `ReferenceError`.

## Prior reports

openaps/oref0#1459 (2023) fixed the same problem for `csf`; these three remain.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node r2_round2.js
```

Look for the output line with `"id":"R8"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
