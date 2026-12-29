// ---------- The closer track (save a trip as a route, build 3) ----------
// While a real trip runs, the phone keeps a more detailed track than the one followers
// get: a fix about every 10 seconds while the boat moves. On this phone only
// ('cx:beta:finetrack'): never sent, never in a link, never handed to another device.
// live.js adds to it under the same rule as shared positions, so Hide my home stops it
// too. When the trip ends mytrips.js keeps a shortened copy with the past trip, and this
// working copy goes once Resume is no longer offered.
//   { s: the trip's startedAt, f: [[t, u, lat, lon], ...] }  recorded at t, still there at u
// Needs TripRoute (trip-route.js) for its numbers and RouteLine for distance.
var FineTrack = (function () {
  'use strict';
  var node = typeof module !== 'undefined' && typeof require === 'function';
  var N = (node ? require('./trip-route.js') : TripRoute).N, RL = node ? require('./route-line.js') : RouteLine;
  var KEY = 'cx:beta:finetrack', WRITE_MS = 60e3, KEEP_MS = 10 * 60e3, THIN_MS = 3 * 60e3;   // KEEP_MS: as long as Resume is offered
  var mem = null, wroteAt = 0, dirty = false, kept = false;

  function storeOf(s) { return s || localStorage; }
  function read(store) {
    try {
      var d = JSON.parse(storeOf(store).getItem(KEY) || 'null');
      return d && typeof d.s === 'number' && Array.isArray(d.f) ? d : null;
    } catch (e) { return null; }
  }
  function r5(x) { return Math.round(x * 1e5) / 1e5; }

  // Too many: every other fix of the older half goes (of all of it, once the older half is
  // thin already). Never one where the boat stopped, and never so many that the spacing passes
  // 3 minutes, so stops and slow stretches can still be found and no gap is made up.
  function thinTo(f, upto) {
    var out = [];
    for (var i = 0; i < f.length; i++) {
      var last = out[out.length - 1], next = f[i + 1];
      if (i < upto && i % 2 === 1 && next && f[i][1] - f[i][0] < 60e3 && next[0] - last[1] <= THIN_MS) continue;
      out.push(f[i]);
    }
    return out;
  }
  function thinOlder(f) {
    var out = thinTo(f, Math.floor(f.length / 2));
    return out.length > 0.9 * f.length ? thinTo(f, f.length) : out;
  }

  // Everything recorded so far, on the phone now. False when the phone refuses it, or when
  // the copy was taken away to make room (queue.js): then recording stops for this trip.
  function flush(store) {
    if (!mem || !dirty) return true;
    try {
      if (kept && storeOf(store).getItem(KEY) === null) return false;
      storeOf(store).setItem(KEY, JSON.stringify(mem)); dirty = false; kept = true; return true;
    } catch (e) { return false; }
  }
  // False only when a write was refused.
  function add(startedAt, r, now, store) {
    if (!mem || mem.s !== startedAt) {
      var d = read(store);
      mem = d && d.s === startedAt ? d : { s: startedAt, f: [] };
      wroteAt = 0; kept = false;
    }
    var f = mem.f, last = f[f.length - 1];
    if (last) {
      if (now - last[0] < N.EVERY_MS || now <= last[1]) return true;
      if (RL.distNm([last[2], last[3]], [r.lat, r.lon]) < N.MOVE_NM && now - last[1] < N.GAP_MS) last[1] = now;
      else f.push([now, now, r5(r.lat), r5(r.lon)]);
    } else f.push([now, now, r5(r.lat), r5(r.lon)]);
    if (f.length > N.WORK_MAX) mem.f = thinOlder(f);
    dirty = true;
    if (now - wroteAt < WRITE_MS) return true;
    wroteAt = now;
    return flush(store);
  }
  // This trip's fixes; none if what is kept belongs to another trip.
  function load(startedAt, store) { var d = read(store); return d && d.s === startedAt ? d.f : []; }
  function forget() { mem = null; dirty = false; wroteAt = 0; kept = false; }
  function clear(store) { forget(); try { storeOf(store).removeItem(KEY); } catch (e) {} }
  // Never left behind: cleared when its trip is gone, or ended more than 10 minutes ago.
  function tidy(trip, now, store) {
    var d = read(store);
    if (!d) return;
    if (!trip || trip.startedAt !== d.s || (trip.status === 'ended' && now - trip.endedAt > KEEP_MS)) clear(store);
  }

  return { KEY: KEY, add: add, flush: flush, load: load, forget: forget, clear: clear, tidy: tidy };
})();
if (typeof module !== 'undefined') module.exports = FineTrack;
