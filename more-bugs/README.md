# More oref0 bugs (beyond splitTimespan)

Software-correctness findings in oref0 `dev` at commit d219baf, outside `lib/iob/history.js`. Each one compares what an oref0 function returns with what its own code, comments or callers say it should return. This is a code review, not a clinical assessment: nothing here estimates an effect on insulin delivery, and nothing here is advice for anyone using these systems.

The hypotheses and pass/fail criteria were written and hashed before any script ran, in two rounds (H1–H14, then R1–R8). An independent review re-ran the scripts and checked each oracle. In round one it found four problems in the scripts, which were fixed; in round two it refuted R7 and showed R6 cannot be reached with oref0's settings.

## How to reproduce

```
git clone https://github.com/openaps/oref0 && cd oref0 && git checkout d219baf && npm install
cd <this repo>/more-bugs/repro
OREF0_DIR=/path/to/oref0 node h01_h04_profile.js
OREF0_DIR=/path/to/oref0 node h06_h10_autosens_meal.js
OREF0_DIR=/path/to/oref0 node h11_h13_iob_numeric.js
OREF0_DIR=/path/to/oref0 node h05_maxcobpredbg.js
OREF0_DIR=/path/to/oref0 node r2_round2.js
```

Each line of output is `{"id", "confirmed", "detail"}`. For R6 and R7 the sealed criterion is met but the bug claim is not (see below), so they print `"confirmed": false` with `sealed_criterion_met: true`. oref0 files are loaded unmodified; where a function is not exported, the original source is compiled in memory with one export line appended. Node ≥ 13 is needed (the scripts set `TZ` at run time). Results were produced with Node v24.20.0.

## Findings

| Id | Location | What happens | Prior report |
|---|---|---|---|
| H8 | `lib/determine-basal/cob.js:39-108` | If the newest CGM reading is invalid (< 39, e.g. an error code) and the data carry `dateString` but no `display_time` (Nightscout format), that reading is averaged with the next one into the first bucket. In the test case the current deviation changes from 1 to −27 mg/dL/5 min. With `display_time` and a gap over 8 min, the function throws `TypeError` (it reads `glucose_data[-1]`). `bin/monitor-xdrip.sh:14` does not stop such a reading from reaching this code. | None found. nightscout/Trio#672 and #1072 list six other bugs in the same loop. Trio's Swift port behaves differently in this case: with an invalid first reading it skips every reading (`MealCob.swift:113-151`; read, not run). |
| H3 | `lib/medtronic-clock.js`, used by `lib/profile/targets.js` and `lib/profile/carbs.js` | `getTime` adds minutes to local midnight. On a spring DST day (Europe/Madrid, 2026-03-29) a target schedule that changes at 10:00 changes at 11:00 wall-clock time: 60 minutes on the wrong segment. Basal and ISF lookups use wall-clock time and change at 10:00. In autumn the offset reverses. | None found. |
| H2 | `lib/profile/targets.js:31,58-60` | An active temp target is written into the schedule entry, so `profile.bg_targets` contains 140 where the schedule said 100. `high` is also overwritten with `low` in the current entry even with no temp target. That `bg_targets` is read by `bin/oref0-upload-profile.js:148` and `bin/oref0-simulator.sh:33`. | None found. Trio's Swift port copies the entries. |
| H7 | `lib/determine-basal/autosens.js:35` | The search for the last Rewind starts at `h = 1`. If the Rewind is the newest pump event, it is missed and `lastSiteChange` stays 24 h back. In practice this only lasts from the rewind until the next event (usually the prime). | None as a bug. Trio's Swift port keeps it on purpose (`AutosensGenerator.swift:357-363`, comment "I'm not sure why"). |
| H6 | `lib/determine-basal/autosens.js:432` | The `sort` comparator returns a boolean. On Node ≥ 11, with temp targets in ascending order, `tempTargetRunning` returns a 160 mg/dL temp target instead of seeing the later cancellation. On Node ≤ 10, or with newest-first input (what `bin/oref0-ns-loop.sh:116` produces), the result is correct. Latent. | None found. Fixed in Trio's Swift port. |
| H9 | `lib/meal/history.js:80,91` | Carb entries without a `timestamp` field are de-duplicated by looking up `current.timestamp` (undefined), so two copies are both kept. Only reachable when Nightscout treatments are passed as pump history, which autotune does (`bin/oref0-autotune.sh:239`). | None found. Fixed in Trio's Swift port. |
| H4 | `lib/profile/basal.js:15-18`, `lib/profile/index.js:139` | If the last basal segment is 0, `basalLookup` returns `undefined` at every time of day; a 0 in an earlier segment is accepted. `generate` only rejects `current_basal === 0`, so it returns a profile with `current_basal` undefined and no error; the failure appears later. The intent is unclear, so this is an inconsistency in validation. | None found. Ported unchanged to Swift (`Basal.swift`). |
| H10 | `lib/meal/total.js:84-88` | `journalCarbsToRemove` is not reset with the other counters, so `journalCarbs` reports 0 where it should report 20. Only that output field is affected. | None found. |
| H11 | `lib/iob/calculate.js:86,100` | `total.js` lowercases the curve name; `calculate.js` does not. With `curve: "Ultra-Rapid"`, `insulinPeakTime` is ignored and the default peak is used (IOB 0.668 instead of 0.588 for a 45-min peak, 1 U at 60 min). | No report. PR openaps/oref0#1437 (2022, closed) would have touched it in passing. |
| H1 | `lib/profile/carbs.js:20` | The bounds check compares the schedule object with 3 and 150, so it never fires. Even fixed, it would not check the last (often the only) segment. `bin/oref0-meal.js:89` rejects < 3 later, so only the upper bound is left unchecked. | PR openaps/oref0#1473 (2025-01-26, closed unmerged) and openaps/oref0#1477. Fixed in Swift. |
| H5 | `lib/determine-basal/determine-basal.js:647,649` | `maxCOBPredBG` is not the maximum of the COB prediction (33 of 81 test cases). Replacing the comparison changed no output in 108 cases. `maxUAMPredBG` is never read. | openaps/oref0#1474. |
| R2 | `lib/glucose-get-last.js:6,27-30` | The first filter drops entries with no `glucose`/`sgv`, and calibration records (`type: "cal"`) carry none. So the branch meant to stop at the last calibration never runs: `last_cal` is always 0 and deltas use readings from before the calibration (10 mg/dL/5 min in the test case, where the code intends 0). Real path: the G4 loop (`bin/oref0-g4-loop.sh:107-118`) keeps `cal` records in `cgm/glucose.json`. The Nightscout path carries no calibrations. | None found. Trio and AAPS compute glucose status with their own code. |
| R1 | `lib/percentile.js:11` | The comment says "linear interpolation between closest ranks", but the index is `n*p` instead of `(n-1)*p`: the median of [1,2,3,4] is 3 (should be 2.5) and of [1,2,3] is 2.5 (should be 2). It matches none of the nine Hyndman–Fan definitions. Autosens and autotune use it as the median. In 200 synthetic 24 h series, the autosens `ratio` changed in 3 when the correct median was used. | None in oref0. It has been this way since 2016; the gist it cites as its source uses `(n-1)*p`. AAPS keeps `n*p` on purpose, with a comment asking not to change it so results match oref0 (`Percentile.kt`). Trio's Swift port copies it. |
| R5 | `lib/autotune-prep/categorize.js:194-205` | The comment says autotune's IOB uses the 4-hour average of pump basal "to help convergence". The average is computed and stored in `profile.currentBasal`, but nothing in oref0 reads that field: IOB is identical with 0.1 and with 5. Dead code that contradicts its comment. | None in oref0. AAPS's port commented it out with the note "currentPumpBasal never used in oref0 Autotune code". |
| R8 | `lib/determine-basal/determine-basal.js:607,621,1108` | `COBpredBG`, `UAMpredBG` and `bolusIncrement` are assigned without a declaration and become globals. Under strict mode (e.g. importing oref0 with Vite) they throw `ReferenceError`. | openaps/oref0#1459 (2023) fixed the same problem for `csf`; these three remain. |
| R4 | `lib/calc-glucose-stats.js:9` | Sorts by the `dateString` text. If strings mix offsets (`Z` and `+01:00`), the order is not chronological and noise comes out 2 instead of 1 for the same instants. Only used when `calc_glucose_noise` is on (default off). | None found. |
| R3 | `lib/with-raw-glucose.js:10,31` | Checks `clean.unfiltered` and `cal.filtered`, fields `cleanCal` never sets, so both conditions are always false. With `filtered = 0`, `raw` comes out −432 where the Nightscout rule gives 120. Nothing in lib/ or bin/ reads `raw`. | None found. |

Checked and not bugs: the exponential insulin curve is self-consistent (iob(0) = 1, iob(end) = 0, derivative matches activity within 0.32 %); SMB rounding with `Math.floor` loses no increment for exact multiples of 0.1, 0.05 or 0.025 up to 75 U (it does for 0.01: 0.29 → 0.28); the ISF lookup cache would return a wrong value if shared between profiles, but no oref0 caller shares it; `medtronic-clock.js` keeps milliseconds, but callers compare against `new Date()` with the same milliseconds, so the schedule boundary is exact (R7); the 0.01 rounding loss (R6) needs an increment oref0 never sets.

## Limits

- Function-level reproductions with synthetic inputs. How often each trigger occurs in real data has not been measured.
- Statements about Trio's Swift port come from reading the `main` branch, not from running it.
- None of these findings has been sent to the oref0 maintainers yet.
