// Shared helpers for the oref0 bug-hunt reproductions.
// oref0 code is loaded unmodified. Set OREF0_DIR to an oref0 checkout (commit d219baf).
'use strict';
const path = require('path');
const fs = require('fs');
const Module = require('module');

const LIB = process.env.OREF0_DIR ? path.join(process.env.OREF0_DIR, 'lib')
  : (() => { throw new Error('set OREF0_DIR to an oref0 checkout'); })();

// Fixed wall clock: new Date() with no arguments and Date.now() return FIXED.
const RealDate = Date;
let FIXED = RealDate.now();
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) { super(FIXED); } else { super(...a); } }
  static now() { return FIXED; }
}
global.Date = FixedDate;
function setClock(ms) { FIXED = ms; }

// Load an oref0 file with extra exports appended in memory (file on disk untouched).
function loadWithExports(rel, names) {
  const file = path.join(LIB, rel);
  const src = fs.readFileSync(file, 'utf8') +
    '\n;module.exports.__exp = {' + names.join(',') + '};\n';
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  m._compile(src, file);
  return m.exports.__exp;
}

function lib(rel) { return require(path.join(LIB, rel)); }

// Capture console.error / stderr output during fn().
function capture(fn) {
  const logs = [];
  const ce = console.error, cl = console.log, sw = process.stderr.write;
  console.error = (...a) => logs.push(a.map(String).join(' '));
  console.log = (...a) => logs.push(a.map(String).join(' '));
  process.stderr.write = (s) => { logs.push(String(s)); return true; };
  let out, err;
  try { out = fn(); } catch (e) { err = e; }
  finally { console.error = ce; console.log = cl; process.stderr.write = sw; }
  return { out, err, logs };
}

function verdict(id, ok, detail) {
  const r = { id, confirmed: ok, detail };
  console.log(JSON.stringify(r));
  return r;
}

module.exports = { LIB, setClock, loadWithExports, lib, capture, verdict, RealDate };
