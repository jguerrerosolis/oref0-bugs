# oref0 IOB split bug: formal model, closed-loop replay and fix

`splitTimespan` in oref0's `lib/iob/history.js` uses one `splitFound` flag for the whole pass. Once any segment of a pass has been split, every later segment of that pass that needs no split is dropped. For a temp basal longer than 30 minutes, the final chunk (up to 30 minutes) disappears from insulin on board (IOB) whenever the temp's second-to-last 30-minute chunk contains a basal schedule change.

This repository contains:

- a Lean 4 model of the splitter with machine-checked proofs: the shipped loop can only lose duration, and a temp of 30 minutes or less loses nothing when every basal change is on the 30-minute grid;
- an exhaustive check of the exact loss condition in the same model (temps starting at 10:00; not a proof);
- a closed-loop replay of the real oref0 code (with SMB, the oref1 features) showing SMBs that oref0 computes as within `max_iob` and that exceed it by true IOB;
- a static check of which Trio releases shipped the same code;
- a five-line patch and regression tests (run with a minimal describe/it runner; oref0's own test suite was not run with mocha).
- `more-bugs/`: 17 other bugs found in oref0 outside `splitTimespan`, each with a Node reproduction.

The bug is known: nightscout/Trio#1067 describes it, and kingst/trio-oref commit 3460e97c (2025-03-01) fixes it in a fork. It is still present in openaps/oref0 (master and dev d219baf).

## Results

| Finding | Where |
|---|---|
| A 3.0 U/h temp of 60 min at 11:10 with a basal change at 11:30 gives IOB 0.873 U at 12:40; the same delivery as two 30-min temps gives 2.038 U. With the patch both give 2.038 U. | `results/trio_and_lean.md` |
| With one basal change inside the temp, the last chunk is lost exactly when the change lies strictly inside the second-to-last 30-min chunk (31 to 180 min, every offset of the change, temps starting at 10:00; evaluated, not proved). Several changes can drop several chunks, more than 30 min in total. | `lean/Oref0/LossCondition.lean` |
| On the 30-min grid, temps of 30 min or less lose nothing, midnight included. Off the grid they can (23:40 temp, change at 23:45). | `lean/Oref0/Grid.lean` |
| In the closed-loop replay, loop-only cases gave no SMB above `max_iob`. With a user temp of more than 30 min and the loop paused, SMBs went above `max_iob` by up to 0.40 U where true IOB was below it, and SMBs of up to 0.7 U were given while true IOB was already above it. The fixed code gave none, but that check could not fail (see the replay notes). | `results/closed_loop_replay.md` |
| Trio v0.2.0 to v0.8.4 shipped the same splitter; Trio v1.0 computes IOB in Swift without the bug. Up to v0.8.4, a temp set from the Omnipod settings screen paused the loop, SMB included. | `results/trio_and_lean.md` |

## Other oref0 bugs

`more-bugs/` lists 17 more software-correctness bugs in oref0 dev d219baf; no prior report was found for 15 of them. The most relevant:

- **`cob.js`**: an invalid newest CGM reading (< 39) is averaged into the first bucket and changes the current deviation; with `display_time` and a gap, the function throws.
- **`medtronic-clock.js`**: on DST days, target and carb-ratio schedules switch one hour off from basal and ISF.
- **`profile/targets.js`**: an active temp target is written into `bg_targets`, which is then saved and uploaded as if it were the schedule.
- **`glucose-get-last.js`**: calibration records are filtered out before the check that should stop at them, so that check never runs.
- **`percentile.js`**: the median used by autosens and autotune is not a median (n·p instead of (n−1)·p).

Full table, prior reports and reproduction steps: [`more-bugs/README.md`](more-bugs/README.md).

## Scope

This is software verification work on open-source code. It is not clinical software and gives no dosing advice. The replay uses a synthetic CGM trace that does not respond to insulin, so it says nothing about glucose outcomes, and its frequencies are conditional on how the cases were generated.

## Layout

```
fix/        splitTimespan.patch, iob-split.test.js, run_mocha_shim.js
harness/    closed_loop.js (Node harness around oref0's lib/), replay.py (case generator and analysis)
lean/       Lean 4 project: Oref0/Split.lean, Oref0/Grid.lean, Oref0/LossCondition.lean
results/    closed_loop_replay.md, trio_and_lean.md, closed_loop_summary.json, closed_loop_witnesses.json
more-bugs/  other oref0 findings outside splitTimespan, with reproductions (see more-bugs/README.md)
```

## Reproduce

oref0 at the tested commit, next to this repository (or point `OREF0_DIR` at it):

```sh
git clone https://github.com/openaps/oref0.git
cd oref0 && git checkout d219baf && npm install && cd ..
```

Closed-loop replay (Node 24 and Python 3; `--dev` runs 16 cases in about a minute, the full run takes about 70 minutes on 6 cores):

```sh
python harness/replay.py --dev
python harness/replay.py
```

The harness reads the time zone from `TZ`, which `replay.py` sets for each run. The full run writes `results/closed_loop_summary.json` and `results/closed_loop_witnesses.json`.

Lean (toolchain in `lean/lean-toolchain`, Mathlib v4.36.0):

```sh
cd lean
lake exe cache get
lake build
```

Regression tests, from the oref0 checkout:

```sh
cp ../oref0-iob-split-bug/fix/iob-split.test.js tests/
TZ=UTC node ../oref0-iob-split-bug/fix/run_mocha_shim.js tests/iob-split.test.js   # 2 of 3 fail
git apply ../oref0-iob-split-bug/fix/splitTimespan.patch
TZ=UTC node ../oref0-iob-split-bug/fix/run_mocha_shim.js tests/iob-split.test.js   # all pass
```

With mocha and should installed, `npx mocha tests/iob-split.test.js` runs the same file.

## License

MIT, see `LICENSE`. `fix/splitTimespan.patch` and the two code excerpts in `harness/closed_loop.js` come from oref0 (MIT, Copyright (c) 2015-2019 OpenAPS Contributors).
