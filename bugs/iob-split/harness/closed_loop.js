// Closed-loop replay of oref0 (with the oref1 SMB/UAM features) every 5 min over an
// exogenous CGM trace. The real oref0 code computes profile, IOB and determine_basal at each
// cycle; its output is written back to the pump history that the next cycle reads.
// Usage: TZ=<zone> node harness/closed_loop.js <mode> <now_epoch_ms> < cases.jsonl
//   sim         : loop with lib/iob as shipped
//   sim_oracle  : loop with the oracle history.js (per-segment split flag, see fix/splitTimespan.patch)
//   trueiob     : oracle IOB of a given history at given times ({case, events, times})
// The last output line is {"meta": {tz, node, oracle_calls, local_now}}.
'use strict';
const MODE = process.argv[2];
const NOWMS = Number(process.argv[3]);
if (!Number.isFinite(NOWMS)) { throw new Error('need epoch ms'); }
if (!process.env.TZ) { throw new Error('TZ must be set explicitly'); }
global.__oracleCalls = 0;
let CUR = NOWMS;
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) { super(CUR); } else { super(...a); } }
  static now() { return CUR; }
}
global.Date = FixedDate;
const fs = require('fs');
const path = require('path');
const Module = require('module');
// oref0 checkout: OREF0_DIR, or ../oref0 next to this repository by default
const lib = path.join(process.env.OREF0_DIR || path.join(__dirname, '..', '..', '..', '..', 'oref0'), 'lib');
const historyFile = path.join(lib, 'iob', 'history.js');

const BUGGY = `            _.forEach(splitterMoments,function split(p) {
                var splitResult = splitTimespanWithOneSplitter(o,p);
                if (splitResult.length > 1) {
                    resultArray = resultArray.concat(splitResult);
                    splitFound = true;
                    return false;
                }
            });

            if (!splitFound) resultArray = resultArray.concat([o]);`;
const FIXED_SRC = `            global.__oracleCalls++;
            var splitThis = false;
            _.forEach(splitterMoments,function split(p) {
                var splitResult = splitTimespanWithOneSplitter(o,p);
                if (splitResult.length > 1) {
                    resultArray = resultArray.concat(splitResult);
                    splitFound = true;
                    splitThis = true;
                    return false;
                }
            });

            if (!splitThis) resultArray = resultArray.concat([o]);`;

if (MODE === 'sim_oracle' || MODE === 'trueiob') {
  let src = fs.readFileSync(historyFile, 'utf8').replace(/\r\n/g, '\n');
  const n = src.split(BUGGY).length - 1;
  if (n !== 1) { throw new Error('oracle patch matched ' + n + ' times'); }
  src = src.replace(BUGGY, FIXED_SRC);
  const m = new Module(historyFile, module);
  m.filename = historyFile;
  m.paths = Module._nodeModulePaths(path.dirname(historyFile));
  m._compile(src, historyFile);
  require.cache[historyFile] = m;
  m.loaded = true;
} else if (MODE !== 'sim') { throw new Error('bad mode'); }

const generateProfile = require(path.join(lib, 'profile'));
const generateIOB = require(path.join(lib, 'iob'));
const determine_basal = require(path.join(lib, 'determine-basal', 'determine-basal'));
const tempBasalFunctions = require(path.join(lib, 'basal-set-temp'));
console.error = function () {};
process.stderr.write = function () { return true; };

const iso = (min) => new RealDate(NOWMS + min * 60000).toISOString();
const ms = (min) => NOWMS + min * 60000;

function basals(list) {
  return list.map((e, i) => ({ i: i, minutes: e.minutes, rate: e.rate,
    start: String(Math.floor(e.minutes / 60)).padStart(2, '0') + ':' +
      String(e.minutes % 60).padStart(2, '0') + ':00' }));
}

function profileOf(c) {
  const inputs = Object.assign({}, c.preferences);
  inputs.settings = { insulin_action_curve: c.dia, maxBasal: c.maxBasal };
  inputs.targets = { units: 'mg/dL', user_preferred_units: 'mg/dL',
    targets: [{ i: 0, start: '00:00:00', offset: 0, low: c.target, high: c.target }] };
  inputs.basals = basals(c.basals);
  inputs.isf = { units: 'mg/dL', sensitivities: [{ i: 0, start: '00:00:00', offset: 0, sensitivity: c.isf }] };
  inputs.carbratio = { units: 'grams', schedule: [{ i: 0, start: '00:00:00', offset: 0, ratio: 10 }] };
  inputs.temptargets = [];
  inputs.model = '522';
  const fr = { stdout: '', err: '', return_val: 0 };
  const p = generateProfile(fr, inputs);
  if (p === -1 || typeof p !== 'object') { throw new Error('profile: ' + fr.err.slice(0, 120)); }
  return p;
}

// Pump history before time t (minutes from NOW), newest first (history.js:276). Events issued
// at t itself are left out: the decision at t is taken before they exist.
function pumpHistory(ev, t) {
  const h = [];
  for (const b of ev.boluses) if (b.at < t) h.push({ _type: 'Bolus', amount: b.amount, timestamp: iso(b.at) });
  for (const x of ev.temps) {
    if (x.at >= t) continue;
    h.push({ _type: 'TempBasalDuration', 'duration (min)': x.duration, timestamp: iso(x.at) });
    h.push({ _type: 'TempBasal', temp: 'absolute', rate: x.rate, timestamp: iso(x.at) });
  }
  return h.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

function iobAt(c, ev, t, profile) {
  CUR = ms(t);
  const p = profile || profileOf(c);
  return { iob: generateIOB({ history: pumpHistory(ev, t), profile: p, clock: new Date(CUR).toISOString(),
    autosens: { ratio: 1 } }), profile: p };
}

function currentTemp(ev, t) {
  const last = ev.temps.filter((x) => x.at <= t).slice(-1)[0];
  if (last && last.at + last.duration > t) return { duration: last.at + last.duration - t, rate: last.rate, temp: 'absolute' };
  return { duration: 0, rate: 0, temp: 'absolute' };
}

function glucoseAt(c, t) {
  const g = (m) => c.cgm[(m - c.cgm_from) / 5];
  const r2 = (x) => Math.round(x * 100) / 100;
  return { glucose: g(t), delta: g(t) - g(t - 5), short_avgdelta: r2((g(t) - g(t - 15)) / 3),
    long_avgdelta: r2((g(t) - g(t - 45)) / 9), date: ms(t), noise: 1 };
}

function simulate(c) {
  const ev = { temps: [], boluses: [] };
  const log = [];
  const man = c.manual;
  for (let t = c.t0; t <= c.t1; t += 5) {
    if (man && t === man.at) { ev.temps.push({ rate: man.rate, duration: man.duration, at: t, manual: true }); }
    if (man && t >= man.at && t < man.at + man.duration) { continue; } // loop paused (generator assumption)
    CUR = ms(t);
    const profile = profileOf(c);
    const { iob } = iobAt(c, ev, t, profile);
    const ct = currentTemp(ev, t);
    const meal = { carbs: 0, mealCOB: 0, lastCarbTime: ms(t - 600), bwCarbs: 0, bwFound: false,
      currentDeviation: 0, maxDeviation: 0, minDeviation: 0, slopeFromMaxDeviation: 0, slopeFromMinDeviation: 0 };
    const rT = determine_basal(glucoseAt(c, t), ct, iob, profile, { ratio: 1 }, meal,
      tempBasalFunctions, true, {}, new Date(CUR));
    const row = { t: t, iob0: iob[0].iob, units: rT.units || 0, rate: rT.rate, duration: rT.duration,
      error: rT.error, max_iob: profile.max_iob, basal: profile.current_basal };
    if (rT.units > 0) ev.boluses.push({ amount: rT.units, at: t, smb: true });
    if (rT.rate !== undefined && rT.duration !== undefined) ev.temps.push({ rate: rT.rate, duration: rT.duration, at: t });
    log.push(row);
  }
  return { events: ev, log: log };
}

const lines = fs.readFileSync(0, 'utf8').split('\n').filter(Boolean);
for (const l of lines) {
  const c = JSON.parse(l);
  const out = { id: c.id };
  try {
    if (MODE === 'trueiob') {
      out.iob = c.times.map((t) => iobAt(c.case, c.events, t).iob[0].iob);
    } else {
      Object.assign(out, simulate(c));
    }
  } catch (e) { out.exc = String(e).slice(0, 200); }
  process.stdout.write(JSON.stringify(out) + '\n');
}
CUR = NOWMS;
const nowD = new RealDate(NOWMS);
process.stdout.write(JSON.stringify({ meta: { tz: process.env.TZ, node: process.version,
  oracle_calls: global.__oracleCalls, local_now: nowD.getHours() * 60 + nowD.getMinutes() } }) + '\n');
