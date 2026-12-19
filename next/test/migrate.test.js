// Checks for the one-time move of what the old /next/ saved (js/migrate.js).
// Node: node --test next/test/migrate.test.js
// The browser side (pages opened on old saved data) is in migrate-screens.js.
'use strict';
var test = require('node:test');
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var M = require('../js/migrate.js');
var oldNextData = require('./old-next-data.js');
var DIR = path.join(__dirname, '..');

function fakeStorage(seed, opts) {
  var d = Object.assign({}, seed || {});
  return {
    data: d,
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
    setItem: function (k, v) { if (opts && opts.full) throw new Error('QuotaExceededError'); d[k] = String(v); },
    removeItem: function (k) { delete d[k]; }
  };
}
var NOW = Date.UTC(2026, 11, 18, 17, 0);

test('migrate: My Boat is copied into the setup; every old value is kept as it was', function () {
  var old = oldNextData(NOW);
  var ls = fakeStorage(old);
  var r = M.run(ls, NOW);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.to, M.VERSION);
  var s = JSON.parse(ls.getItem('cx:next:setup'));
  assert.deepStrictEqual(s.boat, { name: "Goof n' Off", make: 'Center console 39', length: '39', engines: 'Twin 300 hp outboards', colour: 'White with a blue stripe', marina: 'North Palm Beach' });
  assert.strictEqual(s.v, 1);
  assert.strictEqual(s.savedAt, JSON.parse(old['cx:next:boat']).savedAt);
  Object.keys(old).forEach(function (k) { assert.strictEqual(ls.getItem(k), old[k], k + ' changed'); });
  assert.strictEqual(JSON.parse(ls.getItem('cx:next:startedHere')), true);
  assert.strictEqual(ls.getItem(M.MARK), String(M.VERSION));
});

test('migrate: runs once; a second run changes nothing', function () {
  var ls = fakeStorage(oldNextData(NOW));
  M.run(ls, NOW);
  var after = JSON.stringify(ls.data);
  var r = M.run(ls, NOW + 1000);
  assert.strictEqual(r.ran, 0);
  assert.strictEqual(JSON.stringify(ls.data), after);
});

test('migrate: never overwrites a setup the new pages already saved', function () {
  var seed = oldNextData(NOW);
  seed['cx:next:setup'] = JSON.stringify({ v: 1, boat: { name: 'New name' }, followers: [{ name: 'Haile' }], route: { id: 'abaco' } });
  seed['cx:next:startedHere'] = 'false';
  var ls = fakeStorage(seed);
  M.run(ls, NOW);
  assert.strictEqual(ls.getItem('cx:next:setup'), seed['cx:next:setup']);
  assert.strictEqual(ls.getItem('cx:next:startedHere'), 'false');
});

test('migrate: a fresh phone (nothing saved) gets only the done mark', function () {
  var ls = fakeStorage({});
  M.run(ls, NOW);
  assert.deepStrictEqual(Object.keys(ls.data), [M.MARK]);
});

test('migrate: an underway trip is left exactly as it was', function () {
  var old = oldNextData(NOW, { underway: true });
  var ls = fakeStorage(old);
  M.run(ls, NOW);
  ['cx:next:trip', 'cx:next:trail', 'cx:next:queue', 'cx:next:log', 'cx:next:lastrx', 'cx:next:invite'].forEach(function (k) {
    assert.strictEqual(ls.getItem(k), old[k], k);
  });
});

test('migrate: when the phone cannot save, nothing is marked done (it tries again next time)', function () {
  var ls = fakeStorage(oldNextData(NOW), { full: true });
  var r = M.run(ls, NOW);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(ls.getItem(M.MARK), null);
});

test('migrate: a broken old boat record is skipped, not a crash', function () {
  var ls = fakeStorage({ 'cx:next:boat': '{not json', 'cx:next:trip': 'also not json' });
  assert.strictEqual(M.run(ls, NOW).ok, true);
  assert.strictEqual(ls.getItem('cx:next:setup'), null);
  assert.strictEqual(ls.getItem('cx:next:startedHere'), null);
});

test('rebuilt next/: every captain page loads js/migrate.js first; the family page does not load it', function () {
  fs.readdirSync(DIR).filter(function (f) { return /\.html$/.test(f); }).forEach(function (f) {
    var html = fs.readFileSync(path.join(DIR, f), 'utf8');
    var first = (/<script src="([^"]+)"/.exec(html) || [])[1] || '';
    if (f === 'family.html') assert.ok(html.indexOf('migrate.js') < 0, 'family.html loads migrate.js');
    else assert.ok(/^js\/migrate\.js\?v=/.test(first), f + ': first script is ' + first);
  });
  assert.ok(fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8').indexOf("'js/migrate.js'") >= 0, 'sw.js FILES lists js/migrate.js');
});

test('rebuilt next/: the new code reads every name the old next/ saved', function () {
  var src = fs.readdirSync(path.join(DIR, 'js')).map(function (f) { return fs.readFileSync(path.join(DIR, 'js', f), 'utf8'); }).join('\n');
  var queue = fs.readFileSync(path.join(DIR, 'js', 'queue.js'), 'utf8');
  assert.ok(/var PREFIX = 'cx:next:';/.test(queue), 'queue.js saves under cx:next:');
  // Names read through Queue.store (cx:next: + name).
  ['trip', 'trail', 'invite', 'homeport'].forEach(function (n) { assert.ok(src.indexOf("store.get('" + n + "')") >= 0, 'store.get ' + n); });
  ['queue', 'log', 'lastrx'].forEach(function (n) { assert.ok(queue.indexOf("store.get('" + n + "')") >= 0, 'queue.js reads ' + n); });
  // Names read straight from localStorage.
  ["'cx:next:prefs'", "'cx:next:safety'", "'cx:next:crosslog'", "'cx:next:boat'", "'cx:next:trip'", "'cx:next:trail'",
    "localStorage.getItem('crossDay')", "DEPKEY='crossDep'", "KEY='goday-ticks'"].forEach(function (n) { assert.ok(src.indexOf(n) >= 0, n); });
  assert.ok(!/cx:next:(crossDay|crossDep|goday-ticks)/.test(src), 'day, departure and go-day keep next/\'s own names');
});
