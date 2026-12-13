# Target and carb-ratio schedules shift on DST days

**Where:** `lib/medtronic-clock.js`, used by `lib/profile/targets.js` and `lib/profile/carbs.js` (oref0 dev d219baf)

## What happens

`getTime` adds minutes to local midnight. On a spring DST day (Europe/Madrid, 2026-03-29) a target schedule that changes at 10:00 changes at 11:00 wall-clock time: 60 minutes on the wrong segment. Basal and ISF lookups use wall-clock time and change at 10:00. In autumn the offset reverses.

## Prior reports

None found.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h01_h04_profile.js
```

Look for the output line with `"id":"H3"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
