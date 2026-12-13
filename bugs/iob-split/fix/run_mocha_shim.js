// Minimal describe/it runner and should-style assertions, only for running a test file here
// without installing mocha or should. Usage: node run_mocha_shim.js <test file>
const assert = require('assert');
Object.defineProperty(Object.prototype, 'should', { configurable: true, get() {
  const v = this.valueOf();
  const s = { equal: (x) => assert.strictEqual(v, x), be: { greaterThan: (x) => assert.ok(v > x, v + ' > ' + x),
    lessThan: (x) => assert.ok(v < x, v + ' < ' + x) } };
  return s; } });
const Module = require('module'); const orig = Module._load;
Module._load = function (r, ...a) { return r === 'should' ? {} : orig.call(this, r, ...a); };
let fails = 0;
global.describe = (n, f) => { console.log(n); f(); };
global.it = (n, f) => { try { f(); console.log('  ok   ' + n); } catch (e) { fails++; console.log('  FAIL ' + n + ': ' + e.message.split('\n')[0]); } };
require(require('path').resolve(process.argv[2]));
process.exitCode = fails ? 1 : 0;
