# Autosens misses a Rewind that is the newest pump event

**Where:** `lib/determine-basal/autosens.js:35` (oref0 dev d219baf)

## What happens

The search for the last Rewind starts at `h = 1`. If the Rewind is the newest pump event, it is missed and `lastSiteChange` stays 24 h back. In practice this only lasts from the rewind until the next event (usually the prime).

## Prior reports

None as a bug. Trio's Swift port keeps it on purpose (`AutosensGenerator.swift:357-363`, comment "I'm not sure why").

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h06_h10_autosens_meal.js
```

Look for the output line with `"id":"H7"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
