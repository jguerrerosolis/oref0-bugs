// H1-H4, H14: lib/profile. Run: node h01_h04_profile.js
'use strict';
process.env.TZ = 'Europe/Madrid';
const C = require('./common');
const utils = require(require('path').join(C.LIB, '..', 'bin', 'oref0-shared-node-utils'));
const local = (y, mo, d, h, mi) => new C.RealDate(y, mo - 1, d, h, mi).getTime();

// ---------- H1: carb ratio bounds check ----------
const carbs = C.lib('profile/carbs');
C.setClock(local(2026, 3, 10, 10, 0));
for (const bad of [1, 200]) {
  const fr = utils.initFinalResults();
  const inputs = { carbratio: { units: 'grams', schedule: [
    { offset: 0, ratio: bad, start: '00:00:00' }, { offset: 720, ratio: 10, start: '12:00:00' }] } };
  const got = carbs.carbRatioLookup(fr, inputs, {});
  // oracle: same lookup with the bounds check on .ratio
  const oracle = (bad < 3 || bad > 150) ? undefined : bad;
  C.verdict('H1', got === bad && !/out of bounds/.test(fr.err) && oracle === undefined,
    { ratio: bad, returned: got, err: fr.err, oracle });
}

// ---------- H2: temp target written into profile.bg_targets ----------
const generate = C.lib('profile');
function baseInputs(now) {
  return {
    settings: { insulin_action_curve: 5, maxBasal: 3 },
    basals: [{ i: 0, start: '00:00:00', minutes: 0, rate: 1 }],
    targets: { units: 'mg/dL', user_preferred_units: 'mg/dL',
      targets: [{ i: 0, start: '00:00:00', offset: 0, low: 100, high: 100 }] },
    temptargets: [{ created_at: new C.RealDate(now - 10 * 60000).toISOString(), duration: 60,
      targetTop: 140, targetBottom: 140 }],
    isf: { units: 'mg/dL', sensitivities: [{ i: 0, start: '00:00:00', offset: 0, sensitivity: 50 }] },
    carbratio: { units: 'grams', schedule: [{ offset: 0, ratio: 10, start: '00:00:00' }] },
  };
}
{
  const now = local(2026, 3, 10, 10, 0);
  C.setClock(now);
  const fr = utils.initFinalResults();
  const p = generate(fr, baseInputs(now));
  const e = p.bg_targets.targets[0];
  C.verdict('H2', e.low === 140 || e.high === 140,
    { profile_min_bg: p.min_bg, temptargetSet: p.temptargetSet,
      stored_schedule_entry: { low: e.low, high: e.high, min_bg: e.min_bg, max_bg: e.max_bg },
      oracle_schedule_entry: { low: 100, high: 100 } });
}

// ---------- H3: DST day, targets vs basal schedule boundary ----------
const targets = C.lib('profile/targets');
const basal = C.lib('profile/basal');
function h3(day) {
  const now = local(2026, 3, day, 10, 30);
  C.setClock(now);
  const inputs = { targets: { targets: [
    { offset: 0, low: 100, high: 100 }, { offset: 600, low: 120, high: 120 }] }, temptargets: [] };
  const fr = utils.initFinalResults();
  const t = targets.lookup(fr, inputs, {});
  const b = basal.basalLookup([{ i: 0, minutes: 0, rate: 1 }, { i: 1, minutes: 600, rate: 2 }],
    new Date());
  return { local_time: new Date().toString(), target_low: t.low, basal: b };
}
{
  const dst = h3(29), ctrl = h3(28);
  C.verdict('H3', dst.target_low === 100 && dst.basal === 2 && ctrl.target_low === 120 && ctrl.basal === 2,
    { dst_day: dst, control_day: ctrl, oracle: { target_low: 120, basal: 2 } });
  // Extent of the mismatch on the DST day: scan minutes 0..1439.
  const wrong = [];
  for (let m = 0; m < 1440; m++) {
    const now = local(2026, 3, 29, 0, 0) + m * 60000;
    C.setClock(now);
    const d = new Date();
    const inputs = { targets: { targets: [
      { offset: 0, low: 100, high: 100 }, { offset: 600, low: 120, high: 120 }] }, temptargets: [] };
    const t = targets.lookup(utils.initFinalResults(), inputs, {});
    const clockMin = d.getHours() * 60 + d.getMinutes();
    const oracle = clockMin >= 600 ? 120 : 100;
    if (t.low !== oracle) wrong.push(d.toTimeString().slice(0, 5));
  }
  console.log(JSON.stringify({ id: 'H3-extent', wrong_minutes: wrong.length, first: wrong[0], last: wrong[wrong.length - 1] }));
}

// ---------- H4: zero rate in the last basal segment ----------
{
  C.setClock(local(2026, 3, 10, 10, 0));
  const r = C.capture(() => basal.basalLookup([{ i: 0, minutes: 0, rate: 1.0 }, { i: 1, minutes: 1320, rate: 0 }], new Date()));
  const r2 = C.capture(() => basal.basalLookup([{ i: 0, minutes: 0, rate: 0 }, { i: 1, minutes: 1320, rate: 1.0 }], new Date()));
  C.verdict('H4', r.out === undefined,
    { last_zero_at_10h: r.out, first_zero_at_10h: r2.out, oracle_last_zero_at_10h: 1.0, log: r.logs[0] });
  // What generate() does with it
  const now = local(2026, 3, 10, 10, 0);
  const inp = baseInputs(now); inp.temptargets = [];
  inp.basals = [{ i: 0, start: '00:00:00', minutes: 0, rate: 1.0 }, { i: 1, start: '22:00:00', minutes: 1320, rate: 0 }];
  const fr = utils.initFinalResults();
  const p = C.capture(() => generate(fr, inp)).out;
  console.log(JSON.stringify({ id: 'H4-generate', returned: p === -1 ? -1 : 'profile', current_basal: p && p.current_basal, err: fr.err }));
}

// ---------- H14: ISF cache ----------
const isf = C.lib('profile/isf');
{
  const a = { sensitivities: [{ offset: 0, sensitivity: 50 }, { offset: 720, sensitivity: 40 }] };
  const b = { sensitivities: [{ offset: 0, sensitivity: 90 }] };
  const t = new C.RealDate(2026, 2, 10, 10, 0);
  let [s1, cache] = isf.isfLookup(a, t, null);
  let [s2] = isf.isfLookup(b, t, cache);
  // Sealed rule: every oref0 caller uses a fresh cache per profile (autosens.js:148, cob.js:121,
  // autotune-prep/categorize.js:127, profile/index.js:168), so this is recorded as not a bug.
  C.verdict('H14', false, { first: s1, second_with_shared_cache: s2, oracle_second: 90,
    shared_cache_effect: s2 !== 90, note: 'no oref0 caller shares a cache across profiles' });
}
