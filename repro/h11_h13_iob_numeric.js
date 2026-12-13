// H11-H13: IOB curve and SMB increment rounding. Run: node h11_h13_iob_numeric.js
'use strict';
process.env.TZ = 'UTC';
const C = require('./common');
const calculate = C.lib('iob/calculate');
const total = C.lib('iob/total');
const NOW = Date.UTC(2026, 2, 10, 12, 0);

// ---------- H11: curve name case ----------
{
  const tr = [{ insulin: 1, date: NOW - 60 * 60000 }];
  const run = (curve) => C.capture(() => total({ treatments: tr, calculate,
    profile: { dia: 5, curve, useCustomPeakTime: true, insulinPeakTime: 45 } }, new Date(NOW))).out.iob;
  const mixed = run('Ultra-Rapid'), lower = run('ultra-rapid');
  const default55 = C.capture(() => total({ treatments: tr, calculate,
    profile: { dia: 5, curve: 'ultra-rapid', useCustomPeakTime: false } }, new Date(NOW))).out.iob;
  C.verdict('H11', mixed !== lower && mixed === default55,
    { iob_Ultra_Rapid: mixed, iob_ultra_rapid_peak45: lower, iob_default_peak55: default55 });
}

// ---------- H12: exponential curve consistency (negative control) ----------
{
  let worst = 0, worstBulk = 0, iobEnd = null, iob0 = null;
  for (const [curve, peak] of [['rapid-acting', 75], ['ultra-rapid', 55], ['rapid-acting', 50], ['rapid-acting', 120]]) {
    for (const dia of [5, 6, 8]) {
      const prof = { curve, useCustomPeakTime: true, insulinPeakTime: peak };
      const at = (m) => calculate({ insulin: 1, date: NOW - m * 60000 }, new Date(NOW), curve, dia, peak, prof);
      iob0 = Math.max(iob0 || 0, Math.abs(at(0).iobContrib - 1));
      const e = at(dia * 60).iobContrib || 0; iobEnd = Math.max(iobEnd || 0, Math.abs(e));  // sealed: iob(end)
      for (let m = 2; m < dia * 60 - 2; m++) {
        const d = (at(m - 1).iobContrib - at(m + 1).iobContrib) / 2;
        const a = at(m).activityContrib;
        if (a > 0) { worst = Math.max(worst, Math.abs(d - a) / a); if (a > 1e-4) worstBulk = Math.max(worstBulk, Math.abs(d - a) / a); }
      }
    }
  }
  C.verdict('H12', !(iob0 < 1e-9 && iobEnd < 1e-6 && worst < 0.01),
    { max_abs_iob0_minus_1: iob0, iob_at_end: iobEnd, max_rel_err_all_points: worst, max_rel_err_activity_gt_1em4: worstBulk });
}

// ---------- H13: Math.floor(x*k)/k drops an increment on exact multiples ----------
{
  const bad = [];
  for (const inc of [0.1, 0.05, 0.025]) {
    const k = 1 / inc;
    for (let n = 1; n * inc <= 5 + 1e-9; n++) {
      for (const x of [n * inc, Math.round(n * inc * 1000) / 1000]) {   // both ways x can arise
        const r = Math.floor(x * k) / k;
        if (r < x - 1e-9) bad.push({ inc, x, rounded: r });
      }
    }
  }
  // also values produced by the maxBolus formula round(basal*30/60, 1)
  const round = (v, d) => Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
  for (let b = 0.05; b <= 5; b = round(b + 0.05, 2)) {
    const m = round(b * 30 / 60, 1);
    for (const inc of [0.1, 0.05, 0.025]) {
      const k = 1 / inc; const r = Math.floor(m * k) / k;
      if (r < m - 1e-9) bad.push({ inc, maxBolus: m, rounded: r });
    }
  }
  C.verdict('H13', bad.length > 0, { count: bad.length, examples: bad.slice(0, 8) });
}
