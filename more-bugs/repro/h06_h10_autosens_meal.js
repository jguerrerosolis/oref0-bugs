// H6-H10: autosens, COB detection, meal history/total. Run: node h06_h10_autosens_meal.js
'use strict';
process.env.TZ = 'UTC';
const path = require('path');
const C = require('./common');
const utils = require(path.join(C.LIB, '..', 'bin', 'oref0-shared-node-utils'));

const NOW = Date.UTC(2026, 2, 10, 12, 0);
C.setClock(NOW);
const iso = (min) => new C.RealDate(NOW + min * 60000).toISOString();

function profile() {
  const generate = C.lib('profile');
  const inputs = {
    settings: { insulin_action_curve: 5, maxBasal: 3 },
    basals: [{ i: 0, start: '00:00:00', minutes: 0, rate: 1 }],
    targets: { units: 'mg/dL', user_preferred_units: 'mg/dL',
      targets: [{ i: 0, start: '00:00:00', offset: 0, low: 100, high: 100 }] },
    temptargets: [],
    isf: { units: 'mg/dL', sensitivities: [{ i: 0, start: '00:00:00', offset: 0, sensitivity: 50 }] },
    carbratio: { units: 'grams', schedule: [{ offset: 0, ratio: 10, start: '00:00:00' }] },
  };
  const p = generate(utils.initFinalResults(), inputs);
  p.curve = 'rapid-acting';
  return p;
}
const basalprofile = [{ i: 0, start: '00:00:00', minutes: 0, rate: 1 }];

// ---------- H6: tempTargetRunning comparator ----------
{
  const { tempTargetRunning } = C.loadWithExports('determine-basal/autosens.js', ['tempTargetRunning']);
  const t0 = NOW - 120 * 60000;
  const mk = () => [
    { created_at: new C.RealDate(t0).toISOString(), duration: 120, targetTop: 160, targetBottom: 160 },
    { created_at: new C.RealDate(t0 + 30 * 60000).toISOString(), duration: 0, targetTop: 0, targetBottom: 0 },
  ];
  const q = new C.RealDate(t0 + 60 * 60000);
  const asc = tempTargetRunning(mk(), q);
  const desc = tempTargetRunning(mk().reverse(), q);
  // oracle: numeric descending sort, then same scan
  const o = mk().sort((a, b) => new C.RealDate(b.created_at) - new C.RealDate(a.created_at));
  const oracle = (o[0].duration === 0 && q >= new C.RealDate(o[0].created_at)) ? 0 : 'other';
  C.verdict('H6', asc === 160 && oracle === 0,
    { ascending_input: asc, descending_input: desc, oracle });
}

// Synthetic glucose: newest first, every 5 min, Nightscout style (sgv + dateString + date).
function glucose(n, f) {
  const g = [];
  for (let k = 0; k < n; k++) {
    const t = NOW - k * 5 * 60000;
    g.push({ sgv: f(k), dateString: new C.RealDate(t).toISOString(), date: t });
  }
  return g;
}

// ---------- H7: rewind at history[0] ignored ----------
{
  const detectSensitivity = C.lib('determine-basal/autosens');
  function run(history) {
    const p = profile(); p.rewind_resets_autosens = true;
    const inputs = { glucose_data: glucose(60, () => 120), iob_inputs: { profile: p, history, clock: iso(0) },
      basalprofile, carbs: [], temptargets: [], retrospective: false };
    const r = C.capture(() => detectSensitivity(inputs));
    if (r.err) throw r.err;
    const set = r.logs.find((l) => /Setting lastSiteChange/.test(l));
    const since = r.logs.find((l) => /deviations since/.test(l));
    return { setLog: set || null, since };
  }
  const only = run([{ _type: 'Rewind', timestamp: iso(-60) }]);
  const behind = run([{ _type: 'Prime', timestamp: iso(-59) }, { _type: 'Rewind', timestamp: iso(-60) }]);
  C.verdict('H7', only.setLog === null && behind.setLog !== null,
    { rewind_at_index_0: only, rewind_at_index_1: behind, oracle: 'lastSiteChange = rewind time in both' });
}

// ---------- H8: invalid newest CGM value averaged into first bucket ----------
{
  const detect = C.lib('determine-basal/cob');
  function run(g) {
    const p = profile();
    const r = C.capture(() => detect({ glucose_data: g, iob_inputs: { profile: p, history: [] },
      basalprofile, mealTime: NOW - 6 * 3600000, ciTime: NOW }));
    return r.err ? { error: String(r.err) } : { currentDeviation: r.out.currentDeviation };
  }
  const rising = (k) => 120 + (59 - k);     // valid readings, rising 1 mg/dL per 5 min
  const withErr = glucose(60, rising); withErr[0].sgv = 10;  // Dexcom-style error code at the head
  const filtered = glucose(60, rising).slice(1);
  const a = run(withErr), b = run(filtered);
  // display_time variant with a gap > 8 min after the invalid head
  const g2 = glucose(60, rising).map((e) => Object.assign({}, e, { display_time: e.dateString }));
  g2[0].sgv = 10; g2.splice(1, 2);  // next valid reading is 15 min older
  const c = run(g2);
  C.verdict('H8', a.currentDeviation !== b.currentDeviation,
    { head_invalid_dateString: a, head_removed_first: b, display_time_with_gap: c });
}

// ---------- H9: duplicate carb entries without timestamp ----------
{
  const findMealInputs = C.lib('meal/history');
  const e = { enteredBy: 'xdrip', created_at: iso(-30), carbs: 30, insulin: 0 };
  const g = { created_at: iso(-90), carbs: 20 };
  const m1 = findMealInputs({ history: [Object.assign({}, e), Object.assign({}, e)], carbs: [], profile: {} });
  const m2 = findMealInputs({ history: [Object.assign({}, g), Object.assign({}, g)], carbs: [], profile: {} });
  const m3 = findMealInputs({ history: [], carbs: [Object.assign({}, g), Object.assign({}, g)], profile: {} });
  const n = (m) => m.filter((x) => x.carbs).length;
  C.verdict('H9', n(m1) === 2 && n(m2) === 2,
    { xdrip_entries_kept: n(m1), generic_entries_kept: n(m2), same_via_carbhistory_kept: n(m3), oracle: 1 });
}

// ---------- H10: journalCarbsToRemove not reset ----------
{
  const cobPath = require.resolve(path.join(C.LIB, 'determine-basal', 'cob'));
  const seq = [0, 45, 45];  // carbsAbsorbed per meal, newest first; non-decreasing as in cob.js (audit fix)
  let call = 0;
  require.cache[cobPath] = { id: cobPath, filename: cobPath, loaded: true, exports: function () {
    if (call < seq.length) return { carbsAbsorbed: seq[call++] };
    return { carbsAbsorbed: 0, currentDeviation: 1, maxDeviation: 1, minDeviation: 0,
      slopeFromMaxDeviation: 0, slopeFromMinDeviation: 0, allDeviations: [] };
  } };
  const total = require(path.join(C.LIB, 'meal', 'total'));
  const treatments = [
    { timestamp: iso(-30), carbs: 30, nsCarbs: 30 },
    { timestamp: iso(-60), carbs: 20, journalCarbs: 20 },
    { timestamp: iso(-90), carbs: 40, nsCarbs: 40 },
  ];
  const r = C.capture(() => total({ treatments, profile: { maxCOB: 120 }, pumphistory: [], glucose: [], basalprofile }, new Date(NOW))).out;
  // oracle: after the third meal resets the removal counters, nothing is removed
  C.verdict('H10', r.carbs === 90 && r.journalCarbs === 0,
    { carbs: r.carbs, nsCarbs: r.nsCarbs, journalCarbs: r.journalCarbs, oracle: { carbs: 90, nsCarbs: 70, journalCarbs: 20 } });
  delete require.cache[cobPath];
}
