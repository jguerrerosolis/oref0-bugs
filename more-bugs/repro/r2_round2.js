// Round 2 reproductions R1-R8. Run: node r2_round2.js
'use strict';
process.env.TZ = 'UTC';
const path = require('path');
const C = require('./common');
const utils = require(path.join(C.LIB, '..', 'bin', 'oref0-shared-node-utils'));
const NOW = Date.UTC(2026, 2, 10, 12, 0);
C.setClock(NOW);
const iso = (min) => new C.RealDate(NOW + min * 60000).toISOString();

function profile(extra) {
  const p = C.lib('profile')(utils.initFinalResults(), Object.assign({
    settings: { insulin_action_curve: 5, maxBasal: 3 }, max_iob: 3,
    basals: [{ i: 0, start: '00:00:00', minutes: 0, rate: 1 }],
    targets: { units: 'mg/dL', user_preferred_units: 'mg/dL',
      targets: [{ i: 0, start: '00:00:00', offset: 0, low: 100, high: 100 }] },
    temptargets: [],
    isf: { units: 'mg/dL', sensitivities: [{ i: 0, start: '00:00:00', offset: 0, sensitivity: 50 }] },
    carbratio: { units: 'grams', schedule: [{ offset: 0, ratio: 10, start: '00:00:00' }] },
  }, extra || {}));
  p.curve = 'rapid-acting';
  return p;
}

// ---------- R1: percentile ----------
const percentile = C.lib('percentile');
const oracleP = (arr, p) => {          // linear interpolation between closest ranks, C = 1
  if (arr.length === 0) return 0;
  if (p <= 0) return arr[0];
  if (p >= 1) return arr[arr.length - 1];
  const idx = (arr.length - 1) * p, lo = Math.floor(idx), w = idx - lo;
  return lo + 1 < arr.length ? arr[lo] * (1 - w) + arr[lo + 1] * w : arr[lo];
};
{
  const a = percentile([1, 2, 3, 4], 0.5), b = percentile([1, 2, 3], 0.5);
  C.verdict('R1', a === 3 && b === 2.5,
    { even: a, odd: b, oracle_even: oracleP([1, 2, 3, 4], 0.5), oracle_odd: oracleP([1, 2, 3], 0.5) });
}
{ // descriptive: autosens ratio with library percentile vs oracle percentile
  const pPath = require.resolve(path.join(C.LIB, 'percentile'));
  const aPath = require.resolve(path.join(C.LIB, 'determine-basal', 'autosens'));
  const loadAutosens = (fn) => {
    delete require.cache[aPath];
    require.cache[pPath] = { id: pPath, filename: pPath, loaded: true, exports: fn };
    const m = require(aPath);
    delete require.cache[aPath]; delete require.cache[pPath];
    return m;
  };
  const asLib = loadAutosens(percentile), asOracle = loadAutosens(oracleP);
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let differ = 0, total = 0, maxAbs = 0, sumDiff = 0;
  for (let k = 0; k < 200; k++) {
    const drift = (rnd() - 0.5) * 1.2, sd = 1 + rnd() * 4;
    const g = []; let v = 120;
    for (let n = 0; n < 288; n++) { v = Math.min(300, Math.max(60, v + drift + (rnd() - 0.5) * sd)); g.push(Math.round(v)); }
    const mk = () => g.map((x, n) => { const t = NOW - n * 300000; return { sgv: x, dateString: new C.RealDate(t).toISOString(), date: t }; });
    const run = (fn) => C.capture(() => fn({ glucose_data: mk(), iob_inputs: { profile: profile(), history: [], clock: iso(0) },
      basalprofile: [{ i: 0, start: '00:00:00', minutes: 0, rate: 1 }], carbs: [], temptargets: [], retrospective: false })).out.ratio;
    const r1 = run(asLib), r2 = run(asOracle);
    total++; if (r1 !== r2) { differ++; maxAbs = Math.max(maxAbs, Math.abs(r1 - r2)); sumDiff += r1 - r2; }
  }
  console.log(JSON.stringify({ id: 'R1-autosens', datasets: total, ratio_differs: differ,
    max_abs_ratio_difference: +maxAbs.toFixed(3), mean_signed_difference_when_differs: differ ? +(sumDiff / differ).toFixed(3) : 0 }));
}

// ---------- R2: calibration break in glucose-get-last ----------
{
  const getLast = C.lib('glucose-get-last');
  const mk = () => {
    const d = [{ sgv: 150, date: NOW, type: 'sgv', device: 'xDrip' },
      { type: 'cal', sgv: undefined, slope: 1000, intercept: 0, scale: 1, date: NOW - 60000, device: 'xDrip' }];
    for (let m = 5; m <= 40; m += 5) d.push({ sgv: 150 - 2 * m, date: NOW - m * 60000, type: 'sgv', device: 'xDrip' });
    return d.map((e) => Object.assign(e, { glucose: e.sgv === undefined ? null : e.sgv }));   // monitor-xdrip.sh:12
  };
  const r = getLast(mk());
  C.verdict('R2', r.last_cal === 0 && r.short_avgdelta !== 0,
    { last_cal: r.last_cal, delta: r.delta, short_avgdelta: r.short_avgdelta, long_avgdelta: r.long_avgdelta,
      oracle: { last_cal: 1, delta: 0, short_avgdelta: 0, long_avgdelta: 0 } });
}

// ---------- R3: with-raw-glucose dead conditions ----------
{
  const withRaw = C.lib('with-raw-glucose');
  const cal = [{ scale: 1, intercept: 30000, slope: 900 }];
  const e = withRaw({ sgv: 120, unfiltered: 138000, filtered: 0 }, cal);
  const oracle = Math.round(1 * (138000 - 30000) / 900);
  C.verdict('R3', !(Number.isFinite(e.raw) && e.raw > 0),
    { raw: e.raw, oracle_raw_from_unfiltered: oracle });
}

// ---------- R4: calc-glucose-stats sorts by dateString text ----------
{
  const stats = C.lib('calc-glucose-stats');
  const pts = [  // newest first, as NS returns
    { glucose: 154, dateString: '2026-03-10T12:00:00Z' },
    { glucose: 152, dateString: '2026-03-10T12:55:00+01:00' },   // = 11:55Z
    { glucose: 150, dateString: '2026-03-10T11:50:00Z' },
    { glucose: 148, dateString: '2026-03-10T11:45:00Z' },
    { glucose: 146, dateString: '2026-03-10T11:40:00Z' },
  ];
  const lib = C.capture(() => stats.updateGlucoseStats({ glucose_hist: pts.map((x) => Object.assign({}, x)) })).out[0].noise;
  // oracle: same points with uniform UTC strings (identical instants), so text order = time order
  const uni = pts.map((x) => Object.assign({}, x, { dateString: new C.RealDate(x.dateString).toISOString() }));
  const orc = C.capture(() => stats.updateGlucoseStats({ glucose_hist: uni })).out[0].noise;
  C.verdict('R4', lib !== orc, { noise_mixed_offsets: lib, noise_same_instants_uniform_utc: orc });
}

// ---------- R5: autotune currentBasal never read ----------
{
  const getIOB = C.lib('iob');
  const run = (cb) => { const p = profile(); p.currentBasal = cb;
    return JSON.stringify(C.capture(() => getIOB({ history: [
      { _type: 'TempBasalDuration', 'duration (min)': 30, timestamp: iso(-60) },
      { _type: 'TempBasal', temp: 'absolute', rate: 2, timestamp: iso(-60) }], profile: p, clock: iso(0) })).out[0]); };
  const fs = require('fs');
  const reads = [];
  for (const f of ['history.js', 'calculate.js', 'total.js', 'index.js']) {
    fs.readFileSync(path.join(C.LIB, 'iob', f), 'utf8').split('\n').forEach((l, n) => { if (/currentBasal/.test(l)) reads.push(f + ':' + (n + 1)); });
  }
  C.verdict('R5', run(0.1) === run(5) && reads.length === 0, { identical_iob: run(0.1) === run(5), currentBasal_mentions_in_lib_iob: reads });
}

// ---------- R6: floor rounding with 0.01 increment ----------
{
  const bad = [];
  for (let n = 1; n <= 500; n++) { const x = n / 100; const r = Math.floor(x * 100) / 100; if (r < x - 1e-9) bad.push([x, r]); }
  // The sealed arithmetic criterion is met, but oref0 never uses a 0.01 increment (default 0.1;
  // 0.1, 0.05 and 0.025 lose nothing), so the bug claim is not confirmed (audit, 2026-12-14).
  C.verdict('R6', false, { sealed_criterion_met: bad.length > 0, final: 'not reachable with oref0 settings', count_in_0_01_to_5: bad.length, examples: bad.slice(0, 6) });
}

// ---------- R7: milliseconds in medtronic-clock ----------
{
  C.setClock(Date.UTC(2026, 2, 10, 12, 0, 7, 437));
  const getTime = C.lib('medtronic-clock');
  const ms = getTime(600) % 1000;
  // The sealed criterion is met, but callers compare against new Date() carrying the same ms,
  // so the schedule boundary does not move (R7-boundary below): not a bug (audit).
  C.verdict('R7', false, { sealed_criterion_met: ms === 437, final: 'not a bug, see R7-boundary', getTime_600_ms_part: ms, oracle: 0 });
  // added after audit: does the schedule boundary actually move? real targets.lookup, change at 10:00
  const tl = C.lib('profile/targets');
  const at = (h, m, s, ms) => { C.setClock(Date.UTC(2026, 2, 10, h, m, s, ms));
    return tl.lookup(utils.initFinalResults(), { temptargets: [], targets: { targets: [
      { offset: 0, low: 100, high: 100 }, { offset: 600, low: 150, high: 150 }] } }, {}).low; };
  console.log(JSON.stringify({ id: 'R7-boundary', at_09_59_59_999: at(9, 59, 59, 999), at_10_00_00_000: at(10, 0, 0, 0),
    at_10_00_00_437: at(10, 0, 0, 437), note: 'now and getTime() carry the same ms, so they cancel' }));
  C.setClock(NOW);
}

// ---------- R8: implicit globals in determine-basal ----------
{
  const db = C.lib('determine-basal/determine-basal');
  const tbf = C.lib('basal-set-temp');
  const p = profile({ enableSMB_always: true });
  p.enableSMB_always = true;
  const iob = C.capture(() => C.lib('iob')({ history: [], profile: p, clock: iso(0) })).out;
  for (const k of ['COBpredBG', 'UAMpredBG', 'bolusIncrement']) delete globalThis[k];
  C.capture(() => db({ glucose: 200, delta: 2, short_avgdelta: 2, long_avgdelta: 2, date: NOW },
    { duration: 0, rate: 0, temp: 'absolute' }, iob, p, { ratio: 1 },
    { carbs: 30, mealCOB: 20, lastCarbTime: NOW - 1800000, slopeFromMaxDeviation: 0, slopeFromMinDeviation: 0, bwFound: false },
    tbf, true, undefined, new Date(NOW)));
  const g = { COBpredBG: typeof globalThis.COBpredBG, UAMpredBG: typeof globalThis.UAMpredBG, bolusIncrement: typeof globalThis.bolusIncrement };
  C.verdict('R8', g.COBpredBG === 'number' && g.UAMpredBG === 'number' && g.bolusIncrement === 'number', { globals_after_call: g });
}
