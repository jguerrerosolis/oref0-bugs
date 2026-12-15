# oref0 bugs

A collection of software-correctness bugs in [oref0](https://github.com/openaps/oref0) (OpenAPS), branch `dev` at commit d219baf. Each one compares what an oref0 function returns with what its own code, comments or callers say it should return, and each comes with a reproduction that loads oref0 unmodified.

This is code review of open-source software. It is not clinical software, it estimates no effect on insulin delivery, and it gives no advice to anyone using these systems.

## Bugs

| Bug | Where | Prior report |
|---|---|---|
| [IOB loses the last chunk of long temp basals (`splitTimespan`)](bugs/iob-split/) | `lib/iob/history.js:51-79` | Known: nightscout/Trio#1067; fixed in Trio v1.0 |
| [Insulin curve name is case-sensitive in calculate.js](bugs/iob-curve-case/) | `lib/iob/calculate.js:86,100` | None found |
| [Invalid newest CGM reading corrupts COB bucketing](bugs/cob-invalid-first-reading/) | `lib/determine-basal/cob.js:39-108` | None found |
| [maxCOBPredBG is not the maximum of the COB prediction](bugs/max-cob-pred-bg/) | `lib/determine-basal/determine-basal.js:647,649` | Known: openaps/oref0#1474 |
| [Undeclared variables in determine-basal become globals](bugs/implicit-globals/) | `lib/determine-basal/determine-basal.js:607,621,1108` | Same class as openaps/oref0#1459 |
| [Autosens misses a Rewind that is the newest pump event](bugs/autosens-rewind-index-0/) | `lib/determine-basal/autosens.js:35` | None found |
| [Boolean sort comparator in autosens temp-target lookup](bugs/autosens-temptarget-sort/) | `lib/determine-basal/autosens.js:432` | None found |
| [percentile() uses n·p instead of (n−1)·p](bugs/percentile-index/) | `lib/percentile.js:11` | None found |
| [Carb entries without timestamp are counted twice](bugs/meal-carbs-without-timestamp/) | `lib/meal/history.js:80,91` | None found |
| [journalCarbs counter is never reset](bugs/meal-journal-carbs-reset/) | `lib/meal/total.js:84-88` | None found |
| [Target and carb-ratio schedules shift on DST days](bugs/profile-dst-schedule-shift/) | `lib/medtronic-clock.js` | None found |
| [Active temp target is written into bg_targets](bugs/profile-temp-target-in-bg-targets/) | `lib/profile/targets.js:31,58-60` | None found |
| [Last basal segment of 0 makes basalLookup undefined](bugs/profile-zero-last-basal/) | `lib/profile/basal.js:15-18` | None found |
| [Carb-ratio bounds check never fires](bugs/profile-carb-ratio-bounds/) | `lib/profile/carbs.js:20` | Known: openaps/oref0#1477, PR #1473 |
| [Calibration check in glucose-get-last never runs](bugs/glucose-calibration-check-dead/) | `lib/glucose-get-last.js:6,27-30` | None found |
| [Glucose noise sorts readings by date string](bugs/glucose-noise-sort-by-string/) | `lib/calc-glucose-stats.js:9` | None found |
| [with-raw-glucose checks fields that are never set](bugs/raw-glucose-dead-fields/) | `lib/with-raw-glucose.js:10,31` | None found |
| [Autotune computes an average pump basal nobody reads](bugs/autotune-current-basal-unused/) | `lib/autotune-prep/categorize.js:194-205` | None found |

"None found" means no issue or pull request in openaps/oref0 describes the bug. Each folder has the details, the prior reports in other projects (Trio, AndroidAPS) and how to reproduce it.

## Method

- The hypothesis and its pass/fail criterion were written and hashed before any script ran.
- An independent review re-ran every script and checked each oracle.
- `iob-split` also has a Lean 4 model with machine-checked proofs, a closed-loop replay with SMB, a patch and regression tests (`bugs/iob-split/`).

Checked and not bugs: the exponential insulin curve is self-consistent; SMB rounding with `Math.floor` loses no increment for the increments oref0 uses (0.1, 0.05, 0.025); the ISF lookup cache is never shared between profiles; `medtronic-clock.js` keeps milliseconds, but its callers compare against times with the same milliseconds.

## Reproduce

Clone oref0 next to this repository:

```sh
git clone https://github.com/openaps/oref0.git
cd oref0 && git checkout d219baf && npm install && cd ..
```

For every bug except `iob-split`, the scripts are in `repro/` (Node ≥ 13; results were produced with Node v24.20.0):

```sh
cd oref0-bugs/repro
OREF0_DIR=../../oref0 node h01_h04_profile.js
OREF0_DIR=../../oref0 node h05_maxcobpredbg.js
OREF0_DIR=../../oref0 node h06_h10_autosens_meal.js
OREF0_DIR=../../oref0 node h11_h13_iob_numeric.js
OREF0_DIR=../../oref0 node r2_round2.js
```

Each output line is `{"id", "confirmed", "detail"}`; each bug's README gives its id. Where a function is not exported, the original source is compiled in memory with one export line appended. For `iob-split`, see [`bugs/iob-split/README.md`](bugs/iob-split/README.md).

## Limits

- Reproductions are function-level, with synthetic inputs. For the bugs listed above, how often each trigger occurs in real data has not been measured (but see the next section).
- Statements about Trio's Swift port come from reading its source, not from running it.

## Checked on real CGM data and left out

Two more candidates were measured on public CGM datasets that need no access request: AZT1D (Dexcom G6, 25 subjects, CC BY 4.0) and T1D-UOM (17 subjects, CC BY 4.0). Both are reproducible in synthetic tests but rare in real 5-minute data, so they are not listed as bugs. Criteria were hashed before each run, as above.

- **Autosens with gaps in the CGM trace** (`lib/determine-basal/autosens.js` assumes 5-minute deltas and does not fill gaps). In AZT1D, 25.5% of daily windows contain a gap, but the autosens ratio changes by 0.05 or more in only 2.5% of them (95% CI 1.6–3.4%, 1,053 windows). In T1D-UOM it is 1.5% for subjects sampled every 5 minutes, and 21–64% per subject for those sampled every 9 or 15 minutes. The issue only matters with sparse CGM data.
- **`cob.js` modifies the glucose array it is given** (`lib/meal/total.js` calls it once per carb entry, plus once more, so readings 2 minutes apart or less are merged again on every call). In AZT1D, mealCOB changes by at least 5 g, or currentDeviation by at least 2, at 7 of 25,056 hourly points (0.028%, 95% CI 0.008–0.053%). A random control of 300 points showed no change.

For `cob-invalid-first-reading`, the trigger cannot be measured from these datasets. The exports appear to drop CGM error codes: AZT1D has no reading below 39 mg/dL, and T1D-UOM has only 7 after converting from mmol/L.

## Layout

```
bugs/<name>/   one folder per bug (README; iob-split also has fix/, harness/, lean/, results/)
repro/         shared Node reproductions for all bugs except iob-split
```

## License

MIT, see `LICENSE`. `fix/splitTimespan.patch` and the two code excerpts in `harness/closed_loop.js` come from oref0 (MIT, Copyright (c) 2015-2019 OpenAPS Contributors).
