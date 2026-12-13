// H5: is maxCOBPredBG (determine-basal.js:647) the maximum of the COB prediction?
// determine-basal.js is loaded from its original text with one trace statement appended
// to line 647 (in memory; the file on disk is untouched). Only the variable is compared.
'use strict';
process.env.TZ = 'UTC';
const path = require('path');
const fs = require('fs');
const Module = require('module');
const C = require('./common');
const utils = require(path.join(C.LIB, '..', 'bin', 'oref0-shared-node-utils'));

const NOW = Date.UTC(2026, 2, 10, 12, 0);
C.setClock(NOW);
const iso = (min) => new C.RealDate(NOW + min * 60000).toISOString();

const file = path.join(C.LIB, 'determine-basal', 'determine-basal.js');
const src = fs.readFileSync(file, 'utf8');
const L647 = 'if ( (cid || remainingCIpeak > 0) && COBpredBG > maxIOBPredBG ) { maxCOBPredBG = COBpredBG; }';
if (src.split(L647).length !== 2) throw new Error('line 647 not found once');
const traced = src.replace(L647, L647 +
  ' global.__trace.push({ COBpredBG: COBpredBG, maxIOBPredBG: maxIOBPredBG, maxCOBPredBG: maxCOBPredBG, active: !!(cid || remainingCIpeak > 0) });');
const m = new Module(file, module); m.filename = file;
m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(traced, file);
const determine_basal = m.exports;
const tempBasalFunctions = C.lib('basal-set-temp');
const generateIOB = C.lib('iob');
const generateProfile = C.lib('profile');

function profile() {
  const p = generateProfile(utils.initFinalResults(), {
    settings: { insulin_action_curve: 5, maxBasal: 3 }, max_iob: 3,
    basals: [{ i: 0, start: '00:00:00', minutes: 0, rate: 1 }],
    targets: { units: 'mg/dL', user_preferred_units: 'mg/dL',
      targets: [{ i: 0, start: '00:00:00', offset: 0, low: 100, high: 100 }] },
    temptargets: [],
    isf: { units: 'mg/dL', sensitivities: [{ i: 0, start: '00:00:00', offset: 0, sensitivity: 50 }] },
    carbratio: { units: 'grams', schedule: [{ offset: 0, ratio: 10, start: '00:00:00' }] },
  });
  p.curve = 'rapid-acting';
  return p;
}

const cases = [];
for (const bg of [110, 140, 180]) for (const delta of [-2, 0, 3, 6]) for (const cob of [20, 50, 80])
  for (const bolus of [0, 2, 4]) cases.push({ bg, delta, cob, bolus });

let mismatches = 0, active = 0; const examples = [];
for (const c of cases) {
  const p = profile();
  const history = c.bolus ? [{ _type: 'Bolus', amount: c.bolus, timestamp: iso(-20) }] : [];
  const iob = C.capture(() => generateIOB({ history, profile: p, clock: iso(0) })).out;
  const gs = { glucose: c.bg, delta: c.delta, short_avgdelta: c.delta, long_avgdelta: c.delta, date: NOW };
  const meal = { carbs: c.cob + 10, mealCOB: c.cob, lastCarbTime: NOW - 30 * 60000,
    slopeFromMaxDeviation: 0, slopeFromMinDeviation: 0, bwFound: false };
  global.__trace = [];
  C.capture(() => determine_basal(gs, { duration: 0, rate: 0, temp: 'absolute' }, iob, p,
    { ratio: 1 }, meal, tempBasalFunctions, false, undefined, new Date(NOW)));
  const t = global.__trace.filter((x) => x.active);
  if (!t.length) continue;
  active++;
  const finalVar = global.__trace[global.__trace.length - 1].maxCOBPredBG;
  const trueMax = Math.max(c.bg, ...t.map((x) => x.COBpredBG));  // variable starts at bg
  if (Math.abs(finalVar - trueMax) > 1e-9) {
    mismatches++;
    if (examples.length < 5) examples.push({ case: c, maxCOBPredBG: +finalVar.toFixed(1), max_of_COB_prediction: +trueMax.toFixed(1) });
  }
}
C.verdict('H5', mismatches > 0, { cases: cases.length, cases_with_COB_prediction: active, mismatches, examples });
