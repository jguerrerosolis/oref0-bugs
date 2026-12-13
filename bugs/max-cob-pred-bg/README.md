# maxCOBPredBG is not the maximum of the COB prediction

**Where:** `lib/determine-basal/determine-basal.js:647,649` (oref0 dev d219baf)

## What happens

`maxCOBPredBG` is not the maximum of the COB prediction (33 of 81 test cases). Replacing the comparison changed no output in 108 cases. `maxUAMPredBG` is never read.

## Prior reports

openaps/oref0#1474.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h05_maxcobpredbg.js
```

Look for the output line with `"id":"H5"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
