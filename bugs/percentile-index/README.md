# percentile() uses n·p instead of (n−1)·p

**Where:** `lib/percentile.js:11` (oref0 dev d219baf)

## What happens

The comment says "linear interpolation between closest ranks", but the index is `n*p` instead of `(n-1)*p`: the median of [1,2,3,4] is 3 (should be 2.5) and of [1,2,3] is 2.5 (should be 2). It matches none of the nine Hyndman–Fan definitions. Autosens and autotune use it as the median. In 200 synthetic 24 h series, the autosens `ratio` changed in 3 when the correct median was used.

## Prior reports

None in oref0. It has been this way since 2016; the gist it cites as its source uses `(n-1)*p`. AAPS keeps `n*p` on purpose, with a comment asking not to change it so results match oref0 (`Percentile.kt`). Trio's Swift port copies it.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node r2_round2.js
```

Look for the output line with `"id":"R1"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
