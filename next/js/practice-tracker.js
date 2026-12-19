// ---------- Practice trips never reach the tracker (Batch 13) ----------
// A practice trip (live.html?practice=1) needs no invite code and sends nothing:
// Start is answered here with "practice-" keys, and every later call for a
// practice key (positions, check-ins, reads, delete) is answered here too.
// A real trip's key always goes to the real tracker, even on the practice page.
// Loaded after tracker-api.js; wraps Tracker.call and Tracker.sendNow.
// Loaded by Node for tests (no Tracker there).
var PracticeTracker = (function () {
  'use strict';
  var PREFIX = 'practice-';

  function isKey(k) { return typeof k === 'string' && k.indexOf(PREFIX) === 0; }
  // onPracticePage: the page was opened with ?practice=1.
  function isPractice(path, body, onPracticePage) {
    if (path === '/v1/start') return !!onPracticePage;
    body = body || {};
    return isKey(body.tripKey) || isKey(body.familyKey);
  }
  function rnd(n) {
    var c = 'abcdefghijklmnopqrstuvwxyz0123456789', s = '';
    for (var i = 0; i < n; i++) s += c[Math.floor(Math.random() * c.length)];
    return s;
  }
  // What the tracker would have said, made up here.
  function answer(path, body, nowMs) {
    body = body || {};
    if (path === '/v1/start') return { ok: true, data: { tripKey: PREFIX + rnd(16), familyKey: PREFIX + rnd(12), startedAt: nowMs } };
    if (path === '/v1/add') return { ok: true, data: { results: (body.items || []).map(function (it) { return { id: it.id, r: 'stored' }; }) } };
    if (path === '/v1/read') return { ok: true, data: { status: 'underway', items: [], now: nowMs } };
    if (path === '/v1/delete') return { ok: true, data: {} };
    return { ok: false, error: 'practice' };
  }

  if (typeof window !== 'undefined' && window.Tracker) {
    var onPage = /[?&]practice=1(&|$)/.test(location.search);
    var realCall = Tracker.call, realSend = Tracker.sendNow;
    Tracker.call = function (path, body) {
      if (isPractice(path, body, onPage)) return Promise.resolve(answer(path, body, Date.now()));
      return realCall(path, body);
    };
    Tracker.sendNow = function (path, body) {
      if (isPractice(path, body, onPage)) return;
      realSend(path, body);
    };
  }
  return { PREFIX: PREFIX, isPractice: isPractice, answer: answer, isKey: isKey };
})();
if (typeof module !== 'undefined') module.exports = PracticeTracker;
