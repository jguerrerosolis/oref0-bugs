"""Closed-loop replay: does the splitTimespan bug push the real IOB above max_iob when oref0
(with SMB, the oref1 features) decides every 5 min on its own pump history?

CLAIM: with the bug, the loop gives SMBs that it computes as within max_iob and that exceed
max_iob by the real IOB (the fixed code's IOB of the same history).
MEASURE: attributable excess of each SMB u given at t: a = min(u, IOB_true(t) + u - max_iob),
only when IOB_believed(t) + u <= max_iob + 0.001 and a > 0.

CODE: oref0 dev d219baf (SMB and UAM are the oref1 features, in the same determine-basal.js),
Node v24.20.0, Python 3.15.0, harness harness/closed_loop.js.

SIMULATION. Base clock 1781518200000 (10:10 UTC on 2026-06-15); time zones Europe/Madrid and
UTC. Cycles every 5 min from t = -360 to t = +180 min (109 cycles), empty history at the start.
At each cycle: profile (lib/profile, which reads the clock), IOB (lib/iob) of the history before
t, current temp taken from the same history, determine_basal with microBolusAllowed true,
autosens 1 and no carbs; the output is written to the history: rT.units as a bolus at t and
rT.rate/rT.duration as a temp at t. Two arms with the same input: "sim" (lib/iob as shipped)
and "sim_oracle" (history.js with a per-segment split flag). The true IOB of the shipped arm is
computed afterwards with the fixed code on its own history, at every cycle.
- Exogenous CGM (no physiology; glucose does not respond to insulin): t = -405 to +180, initial
  bg 80 to 250; AR(1) slope d <- 0.9 d + N(0, 2) per cycle; with probability 0.01 per cycle a
  rise of 30 to 100 mg/dL starts, spread over 12 cycles; bounds 40 to 400; integers. The 15 and
  45 min averages are (bg(t) - bg(t-15))/3 and (bg(t) - bg(t-45))/9.
- Profile: 1 to 6 basal segments on half hours, 0.3 to 2.0 U/h; maxBasal = 3 x the highest
  basal; DIA 5 or 6; ISF 20 to 150; target 90 to 130; max_iob 1, 2, 3 or 5; enableSMB_always
  with probability 0.7; enableUAM with probability 0.5.
- S1: no external commands. S2: one user temp starting between t = -300 and -60 (multiple of 5),
  lasting 30 to 180 min, at 0 to 3 times the profile's highest basal (rounded to 0.05, at most
  maxBasal); while it runs, the loop does not act (assumption).
- S3: like S2, but the user temp lasts 60 to 180 min at 1.5 to 3 times the highest basal, and
  the profile gets basal changes k minutes after its start (k from 5 to 25), in local time of
  both zones: at minute (730 + start + k) and (610 + start + k), which fall on the 30-min grid
  because start + k = 20 (mod 30). Note: the loss condition is a change inside the temp's
  second-to-last 30-min chunk (see results/trio_and_lean.md), so this construction meets it for
  the 60-min temps and, through the second inserted change, for part of the others. S3
  frequencies are conditional on the construction.
- Cases: S1 1000, S2 1500, S3 1500; seed 20261217; the same cases in both zones. Run in 5
  Node processes at once, batches of 50 cases.

OUTCOMES:
- E1: some case in any stratum and zone where the shipped arm gives an SMB with a >= 0.05 U.
- C (wiring check): SMBs of the fixed arm with IOB(t) + u > max_iob + 0.001. determine-basal.js
  caps SMBs at (max_iob - IOB)/2, so C = 0 only confirms that the harness passes oref0 the same
  IOB it uses.
- E2: per stratum and zone, cases with some a > 0; with a >= 0.1 and >= 0.3; the largest a; and
  how many of those cases already had true IOB above max_iob before the SMB.
- E3: largest (IOB_true - max_iob) over the run, shipped arm against fixed arm, in cases with
  a > 0: mean and maximum of the difference (includes the effect of temps).
- E4: insulin delivered from t = 0 to +180 (temps cut by the next command, scheduled basal
  outside them, SMBs): shipped minus fixed, minimum, maximum and number of cases with
  |difference| >= 0.1 U. Its size and sign reflect diverging decisions; it is not a dose estimate.
- Exclusions: cases with an exception in either arm or a determine_basal error.

OUTPUTS: results/closed_loop_summary.json; results/closed_loop_witnesses.json with the full
case, both arms' logs and the true IOB of each case with a > 0.

The published results were produced by the original version of this script, which differed
only in identifier and key names (Spanish); `--dev` gives identical numbers in both versions.
"""
import json
import os
import random
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HARNESS = ROOT / "harness" / "closed_loop.js"
NOW = 1781518200000
ZONES = ("Europe/Madrid", "UTC")
METAS = []
T0, T1, CGM0 = -360, 180, -405


def batch(mode, cases, tz, k):
    stdin = "\n".join(json.dumps(c) for c in cases) + "\n"
    env = dict(os.environ, TZ=tz)
    r = subprocess.run(["node", str(HARNESS), mode, str(NOW)], input=stdin, env=env,
                       capture_output=True, text=True, encoding="utf-8", check=True)
    rows = [json.loads(l) for l in r.stdout.splitlines() if l.strip()]
    meta = rows.pop()["meta"]
    meta.update({"mode": mode, "batch": k})
    return rows, meta


def run(mode, cases, tz):
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(5) as ex:
        res = list(ex.map(lambda k: batch(mode, cases[k:k + 50], tz, k), range(0, len(cases), 50)))
    out = []
    for rows, meta in res:
        METAS.append(meta)
        if meta["tz"] != tz:
            raise SystemExit("TZ not applied")
        if mode in ("sim_oracle", "trueiob") and meta["oracle_calls"] == 0:
            raise SystemExit("INVALID: the fixed history.js was not used")
        out += rows
    return out


def cgm(rng):
    n = (T1 - CGM0) // 5 + 1
    bg, d, rise, xs = rng.uniform(80, 250), 0.0, [], []
    for _ in range(n):
        d = 0.9 * d + rng.gauss(0, 2)
        if rng.random() < 0.01:
            rise += [rng.uniform(30, 100) / 12] * 12
        extra = rise.pop(0) if rise else 0.0
        bg = min(400.0, max(40.0, bg + d + extra))
        xs.append(int(round(bg)))
    return xs


def make_case(rng, stratum, i):
    n = rng.randint(1, 6)
    mins = sorted(rng.sample(range(1, 48), n - 1)) if n > 1 else []
    basals = [{"minutes": 0, "rate": rng.randint(6, 40) * 0.05}] + \
        [{"minutes": m * 30, "rate": rng.randint(6, 40) * 0.05} for m in mins]
    bmax = max(b["rate"] for b in basals)
    maxb = round(3 * bmax * 20) / 20
    c = {"id": f"{stratum}-{i}", "basals": basals, "dia": rng.choice([5, 6]), "maxBasal": maxb,
         "isf": rng.choice(range(20, 151, 5)), "target": rng.choice(range(90, 131, 5)),
         "preferences": {"max_iob": rng.choice([1, 2, 3, 5]),
                         "enableSMB_always": rng.random() < 0.7, "enableUAM": rng.random() < 0.5},
         "cgm": cgm(rng), "cgm_from": CGM0, "t0": T0, "t1": T1, "manual": None}
    if stratum == "S2":
        c["manual"] = {"at": rng.randrange(-300, -59, 5),
                       "duration": rng.choice([30, 60, 90, 120, 150, 180]),
                       "rate": min(maxb, round(bmax * rng.uniform(0, 3) * 20) / 20)}
    if stratum == "S3":
        at = rng.choice([m for m in range(-300, -59, 5) if m % 30 != 20])
        k = (20 - at) % 30
        changes = {((730 + at + k) % 1440), ((610 + at + k) % 1440)}
        mins = {b["minutes"] for b in basals}
        for m in sorted(changes - mins):
            basals.append({"minutes": m, "rate": rng.randint(6, 40) * 0.05})
        basals.sort(key=lambda b: b["minutes"])
        bmax = max(b["rate"] for b in basals)
        maxb = round(3 * bmax * 20) / 20
        c["basals"], c["maxBasal"] = basals, maxb
        c["manual"] = {"at": at, "duration": rng.choice([60, 90, 120, 150, 180]),
                       "rate": min(maxb, round(bmax * rng.uniform(1.5, 3) * 20) / 20)}
    return c


def scheduled_basal(basals, minute):
    r = basals[0]["rate"]
    for b in basals:
        if b["minutes"] <= minute:
            r = b["rate"]
    return r


def delivered(c, ev, local_now, start=0, end=T1):
    temps = sorted(ev["temps"], key=lambda x: x["at"])
    total = 0.0
    for m in range(start, end):
        tr = None
        for k, x in enumerate(temps):
            stop = x["at"] + x["duration"]
            if k + 1 < len(temps):
                stop = min(stop, temps[k + 1]["at"])
            if x["at"] <= m < stop:
                tr = x["rate"]
        r = tr if tr is not None else scheduled_basal(c["basals"], (local_now + m) % 1440)
        total += r / 60
    total += sum(b["amount"] for b in ev["boluses"] if start <= b["at"] < end)
    return total


def main():
    dev = "--dev" in sys.argv
    rng = random.Random(9 if dev else 20261217)
    size = {"S1": 4, "S2": 6, "S3": 6} if dev else {"S1": 1000, "S2": 1500, "S3": 1500}
    cases = {s: [make_case(rng, s, i) for i in range(size[s])] for s in ("S1", "S2", "S3")}
    res = {"zones": {}}
    witnesses = []
    control = 0
    for tz in ZONES:
        res["zones"][tz] = {}
        for stratum in ("S1", "S2", "S3"):
            A = {o["id"]: o for o in run("sim", cases[stratum], tz)}
            B = {o["id"]: o for o in run("sim_oracle", cases[stratum], tz)}
            ok = [c for c in cases[stratum] if "exc" not in A[c["id"]] and "exc" not in B[c["id"]]
                  and not any(r.get("error") for r in A[c["id"]]["log"] + B[c["id"]]["log"])]
            req = [{"id": c["id"], "case": c, "events": A[c["id"]]["events"],
                    "times": [r["t"] for r in A[c["id"]]["log"]]} for c in ok]
            V = {o["id"]: o for o in run("trueiob", req, tz)}
            local_now = [m["local_now"] for m in METAS if m["tz"] == tz][0]
            rows = []
            for c in ok:
                a, b, v = A[c["id"]], B[c["id"]], V[c["id"]]
                if "exc" in v:
                    continue
                true_iob = dict(zip([r["t"] for r in a["log"]], v["iob"]))
                a_max, prior = 0.0, False
                for r in a["log"]:
                    u, mx = r["units"], r["max_iob"]
                    if u > 0 and r["iob0"] + u <= mx + 0.001:
                        at = min(u, true_iob[r["t"]] + u - mx)
                        if at > a_max + 1e-12:
                            a_max, prior = at, true_iob[r["t"]] > mx + 0.001
                for r in b["log"]:
                    if r["units"] > 0 and r["iob0"] + r["units"] > r["max_iob"] + 0.001:
                        control += 1
                exc_a = max(true_iob[r["t"]] - r["max_iob"] for r in a["log"])
                exc_b = max(r["iob0"] - r["max_iob"] for r in b["log"])
                dE = delivered(c, a["events"], local_now) - delivered(c, b["events"], local_now)
                f = {"id": c["id"], "a": round(a_max, 4), "prior_excess": prior,
                     "max_excess_true_shipped": round(exc_a, 4), "max_excess_fixed": round(exc_b, 4),
                     "dE": round(dE, 4)}
                rows.append(f)
                if a_max > 0:
                    witnesses.append(dict(f, zone=tz, case=c, shipped=a, fixed=b, true_iob=v["iob"]))
            pos = [f for f in rows if f["a"] > 0]
            res["zones"][tz][stratum] = {
                "cases": len(rows), "excluded": size[stratum] - len(rows),
                "a_positive": len(pos), "a_ge_0_05": sum(1 for f in pos if f["a"] >= 0.05),
                "a_ge_0_1": sum(1 for f in pos if f["a"] >= 0.1),
                "a_ge_0_3": sum(1 for f in pos if f["a"] >= 0.3),
                "a_max": max([f["a"] for f in pos] or [None], key=lambda x: x or 0),
                "a_positive_with_prior_excess": sum(1 for f in pos if f["prior_excess"]),
                "E3_mean_difference": round(sum(f["max_excess_true_shipped"] - f["max_excess_fixed"]
                                                for f in pos) / len(pos), 4) if pos else None,
                "E3_max_difference": max([f["max_excess_true_shipped"] - f["max_excess_fixed"]
                                          for f in pos] or [None], key=lambda x: x or 0),
                "E4_dE_min": min([f["dE"] for f in rows] or [None], key=lambda x: x or 0),
                "E4_dE_max": max([f["dE"] for f in rows] or [None], key=lambda x: x or 0),
                "E4_abs_ge_0_1": sum(1 for f in rows if abs(f["dE"]) >= 0.1)}
    res["control_C"] = control
    res["E1_holds"] = any(z[s]["a_ge_0_05"] > 0 for z in res["zones"].values() for s in z)
    res["meta"] = sorted({(m["tz"], m["node"], m["local_now"]) for m in METAS})
    res["oracle_calls_min"] = min(m["oracle_calls"] for m in METAS if m["mode"] != "sim")
    print(json.dumps(res, indent=1, default=list))
    if dev:
        return 0
    (ROOT / "results" / "closed_loop_summary.json").write_text(
        json.dumps(res, indent=1, default=list), encoding="utf-8")
    (ROOT / "results" / "closed_loop_witnesses.json").write_text(
        json.dumps(witnesses, indent=0), encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
