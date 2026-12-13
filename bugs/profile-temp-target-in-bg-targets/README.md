# Active temp target is written into bg_targets

**Where:** `lib/profile/targets.js:31,58-60` (oref0 dev d219baf)

## What happens

An active temp target is written into the schedule entry, so `profile.bg_targets` contains 140 where the schedule said 100. `high` is also overwritten with `low` in the current entry even with no temp target. That `bg_targets` is read by `bin/oref0-upload-profile.js:148` and `bin/oref0-simulator.sh:33`.

## Prior reports

None found. Trio's Swift port copies the entries.

## Reproduce

From the repository root, with an oref0 checkout at d219baf:

```
cd repro
OREF0_DIR=/path/to/oref0 node h01_h04_profile.js
```

Look for the output line with `"id":"H2"`. Each line is `{"id", "confirmed", "detail"}`; the pass/fail criterion was written and hashed before the script ran.
