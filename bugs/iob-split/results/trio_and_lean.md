# Where the bug reaches, when it loses insulin, and the fix

Static reading of public source code through the GitHub API (no Trio code was run), a Lean 4 model of the splitter, and a patch with regression tests.

## Trio shipped the same code for two years

- All 16 non-prerelease Trio releases from v0.2.0 (2024-08-17) to v0.8.4 (2026-07-02) compute IOB with a bundled JavaScript (`FreeAPS/Resources/javascript/bundle/iob.js` in v0.2.x, `Trio/Resources/javascript/bundle/iob.js` from v0.7.0) whose minified `splitTimespan` has the same shared flag. The app calls it for IOB (`OpenAPS.swift`, v0.8.4 lines 711 to 716; v0.2.0 lines 433 to 437).
- `trio-oref/lib/iob/{history,index,total,calculate}.js` at v0.8.4 differ from oref0 d219baf only by `'use strict'`, one removed unused declaration and one `var`.
- From v1.0 (2026-09-15) Trio computes IOB in Swift (`IobGenerator`, `IobHistory.swift`), splitting each segment separately, so the shared-flag bug is gone. The v1.0 release notes do not mention it.
- Trio's `determine-basal.js` caps SMBs through `max_iob - iob_data.iob` like oref0 (trio-oref lines 1466 to 1469), so a hidden IOB lets SMBs exceed `max_iob` in the same way.
- In Trio up to v0.8.4 with Omnipod, a temp basal set from the pod's settings screen (30 min to 12 h) sets a manual-temp flag that blocks enactment, SMB included, until the temp ends ("Loop not possible during the manual basal temp", `APSManager.swift`; flag set in `DeviceDataManager.swift` v0.8.4 lines 523 to 533). That is the paused loop assumed in the closed-loop replay. Trio's own manual temp screen is only available in open loop, and with other pumps before v1.0 the flag was not set.

## When the shipped splitter loses insulin

`splitTimespan` is called once per temp event (`history.js` lines 412 to 414 and 498 to 500), with the basal schedule minutes as splitters (lines 399 to 406). The Lean model in `lean/Oref0/Split.lean` follows `history.js` lines 8 to 79 with these hypotheses: integer minutes of the local day, no DST change during the temp, splitters in schedule order, and `_.forEach ... return false` read as "first splitter that splits".

Proved in `Split.lean` (axioms: propext, Quot.sound):

- the fixed loop keeps the total duration of the temp after any number of passes (`total_iterF`);
- after any number of passes the shipped loop returns a sublist of the fixed loop's segments, so it can only lose duration (`iterB_sublist_iterF`, `total_iterB_le`);
- a finished result has no segment longer than 30 min (`dur_le_30_of_noSplit`). Together with the sublist theorem and termination of both loops (argued, not formalized), every dropped segment is at most 30 min. This bounds each dropped segment, not the total: with several basal changes, several segments can be dropped (a 90-min temp at 10:00 with changes at 10:10 and 10:20 loses 60 min).

Proved in `Grid.lean`: if every basal change is on the 30-minute grid, a temp of 30 minutes or less loses nothing, midnight included (`iterB_eq_iterF_grid`). Off the grid this fails. A 30-minute temp at 23:40 with a change at 23:45 loses the 10 minutes after midnight; real `lib/iob` gives 0.436 U shipped against 0.577 U fixed at 00:30 UTC for a 2 U/h temp over a 1.0/0.5 U/h schedule. The theorem does not cover the zero temps that `history.js` builds from pump suspends, which can be longer than 30 minutes.

Checked exhaustively in `LossCondition.lean` (`#guard`, not a proof): with one basal change inside the temp, a temp of 31 to 180 minutes loses its last chunk exactly when the change lies strictly inside the second-to-last 30-minute chunk. The midnight entry of the schedule also splits. With several changes inside one temp, other chunks can be lost.

In practice the lost chunk comes from temps longer than 30 minutes: user temps, and the long low or zero temps oref0 sets itself. For low temps the dropped chunk carries negative net insulin, so IOB is overestimated.

## Minimal reproduction

Schedule 1.0 U/h from 00:00 and 0.5 U/h from 11:30, DIA 5 h. A temp of 3.0 U/h at 11:10 local time for 60 minutes. IOB at 12:40 local time:

| History | dev d219baf | with the patch |
|---|---|---|
| one 60-min temp at 11:10 | 0.873 U | 2.038 U |
| the same delivery as two 30-min temps | 2.038 U | 2.038 U |

Identical with `TZ` set to UTC, Europe/Madrid and America/New_York.

## Fix and regression test

`fix/splitTimespan.patch` tracks the split per segment and keeps the shared flag only as the loop condition. It is the same logic as the fixed arm of the replay and as kingst/trio-oref commit 3460e97c.

`fix/iob-split.test.js` follows `tests/iob.test.js` (mocha and should). Test 1 is the reproduction above. Test 2 compares a 180-minute temp with a change in its second-to-last chunk against the same delivery as six 30-minute temps. Test 3 is a smoke test. Tests 1 and 2 fail on dev d219baf and pass with the patch, in Europe/Madrid, UTC, America/New_York, Asia/Kolkata and Australia/Adelaide. They were run with `fix/run_mocha_shim.js`, a minimal describe/it runner, not with mocha. The rest of the oref0 test suite has not been run with the patch.

## Prior reports

- The loop dates from oref0 commit 0a018df6 (2016-08-28). There is no issue or PR about it in openaps/oref0 as of 2026-12-13.
- nightscout/Trio#1067 (opened 2026-04-07) describes the mechanism.
- kingst/trio-oref commit 3460e97c ("Fix for iob splitting bug"; authored 2025-03-01, committed 2025-11-20) has the same fix, on a fork branch linked from Trio#1067. Its test (`tests/iob-suspend-split.test.js`) covers suspends, not the lost final chunk.
- Trio v1.0's Swift `IobHistory.swift` has a comment describing the bug ("a tempBasal longer than 30 minutes and has a profile basal rate change in the middle") and saying the author saw it in their own data.
- Screven et al., "A Principled Framework for Safe Algorithm Updates in Automated Insulin Delivery Systems" (arXiv 2606.13882, 2026-06-11), compared Trio's JavaScript oref with its bug-fixed Swift port by shadow execution on 736,480 invocations from eight Trio users: the IOB results differed in 0.43% of invocations, with clinically meaningful differences in 0.03%. Samuel T. King, an author of that paper, also wrote Trio#1067 and the kingst commit.

What this repository adds: the loss condition (evaluated, not proved), the proofs for the model, a closed-loop replay with SMB on synthetic cases (Screven et al. already measured IOB mismatches on real data), and the list of affected Trio releases.
