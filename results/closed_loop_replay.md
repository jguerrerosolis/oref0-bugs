# Closed-loop replay: SMBs above max_iob caused by the splitTimespan bug

With a user-set temp basal of more than 30 minutes, during which the loop does not act, oref0 can stop counting the temp's last chunk of insulin once the temp ends; in the witnesses, true IOB exceeded the IOB oref0 used by up to 2.53 U (1.56 U at the largest SMB). It then gives SMBs that it computes as within `max_iob` and that are not: up to 0.7 U while the real IOB was already above `max_iob`, and up to 0.40 U above `max_iob` where it was not. Temps set by the loop itself did not produce this in the replay.

## Setup

- oref0 dev d219baf with SMB and UAM (the oref1 features, in the same `determine-basal.js`), Node v24.20.0, Python 3.15.0. Code: `harness/closed_loop.js` and `harness/replay.py`.
- The real `lib/` code computes profile, IOB and `determine_basal` every 5 minutes from t = -360 to t = +180 min. Each decision is written to the pump history that the next cycle reads, so every loop temp and SMB respects oref0's own limits.
- Two arms with the same input: `lib/iob` as shipped, and the same code with the per-segment flag of `fix/splitTimespan.patch`. Afterwards the fixed code computes the true IOB of the shipped arm's own history at every cycle.
- The CGM is a synthetic trace that does not respond to insulin. There is no patient model, so nothing here is a statement about glucose.
- Strata: S1, loop only (1000 cases); S2, one random user temp (1500); S3, a user temp combined with inserted basal changes (1500). Time zones Europe/Madrid and UTC, the same cases in both. While a user temp runs the loop does not act.
- The criteria were fixed before the run and the run was done once (seed 20261217, 2026-12-13 16:36 to 17:45 CET, exit code 0, no exclusions).

## Results

`a` is the part of an SMB above `max_iob` by true IOB, counted only for SMBs that oref0 computed as within `max_iob`.

| Stratum | Zone | Cases with a > 0 | a >= 0.05 U | Largest a | Without prior excess: cases, largest a |
|---|---|---|---|---|---|
| S1 | Europe/Madrid | 0 | 0 | | |
| S1 | UTC | 0 | 0 | | |
| S2 | Europe/Madrid | 16 | 13 | 0.200 U | 10, 0.088 U |
| S2 | UTC | 8 | 8 | 0.396 U | 7, 0.396 U |
| S3 | Europe/Madrid | 150 | 143 | 0.700 U | 111, 0.293 U |
| S3 | UTC | 221 | 218 | 0.600 U | 152, 0.398 U |

The last column counts cases with at least one SMB above `max_iob` without prior excess. An earlier version counted only the SMB with the largest `a` in each case and gave 5, 3, 22 and 33 cases (largest 0.282 U in Europe/Madrid S3). `closed_loop_summary.json` and `harness/replay.py` keep that earlier definition: `a_positive_with_prior_excess` refers to the SMB with the largest `a` in each case.

"Prior excess" means the true IOB was already above `max_iob` before the SMB. That was the case in 332 of the 395 witnesses: the user temp had raised it, the bug hid it, and the loop kept adding SMBs.

- Largest witness, S3-152 in Europe/Madrid at t = -65: a user temp of 4.9 U/h for 60 min (10:05 to 11:05 local) crosses a basal change at 10:30. Believed IOB 3.58 U, true 5.14 U, `max_iob` 5, SMB 0.7 U. The fixed arm sees 5.14 U at the same moment and gives no SMB.
- Largest witness without prior excess, S2-1355 in UTC at t = -110: believed IOB 1.97 U, true 2.90 U, `max_iob` 3, SMB 0.5 U, of which 0.40 U is above `max_iob`.
- Seven witnesses, including the largest in each zone, were rerun independently and reproduced bit for bit.
- Delivered insulin from t = 0 to +180 min, shipped minus fixed: from -0.68 to +1.35 U in S3 and from -0.31 to +0.26 U in S1. In every witness and every S1 divergence checked, the first difference between the arms is an IOB difference, but the size and sign reflect decisions that drift apart with no physiological feedback. This is not a dose estimate, and the window misses the main SMB in 232 of the witnesses.

Full numbers: `closed_loop_summary.json`. Every witness with its full case, both arms' logs and the true IOB: `closed_loop_witnesses.json`.

## How to read it

- The fixed arm never gave an SMB above `max_iob`, but that check could not fail: `determine-basal.js` caps an SMB at half of `max_iob` minus IOB (lines 1069 to 1074 and 1111). It only confirms that the harness passes oref0 the IOB it uses.
- S1 = 0 is structural. The loop's own high temps last 30 minutes and lose nothing when the basal schedule is on the 30-minute grid (`lean/Oref0/Grid.lean`). Its long temps are low or zero temps, and losing one of their chunks overestimates IOB.
- The loss condition is a basal change inside the temp's second-to-last 30-minute chunk (`lean/Oref0/LossCondition.lean`). S3 placed one change in the first chunk, which meets the condition for the 60-minute temps, and a second change (for the other time zone) that met it in UTC for most of the 180-minute temps. S3 witnesses by temp duration: Europe/Madrid 60:130, 90:10, 120:2, 150:4, 180:4; UTC 60:120, 90:5, 120:4, 180:92. Every witness lies in a case where the model predicts a loss. S3 frequencies are conditional on this construction and do not estimate how often the situation occurs.
- The paused loop is an assumption of the harness. It matches Trio up to v0.8.4 with Omnipod, where a temp set from the pod's settings screen suspends enactment, SMB included, until it ends (see `trio_and_lean.md`). In setups where the next loop decision replaces the user temp, the loss is smaller.
- Other simplifications: `glucose_status` computed by the harness instead of oref0's glucose code, no carbs, autosens fixed at 1.
