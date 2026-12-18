// ---------- The boat's real speed, for arrival times (Batch 13) ----------
// RJ, Dec 18: every time and estimate follows the real boat, its tracked speed
// and movement, as soon as it is moving. The captain's saved cruise speed (Setup)
// is only the fallback before the boat moves and while it is stopped. The overdue
// time is never moved by this: it stays as planned at Start unless the captain changes it.
// Calculations only: no screen code, reads no saved data itself.
// Loaded as a plain script (defines the global BoatSpeed) and by Node for tests.
// Planning aid, not for navigation.
var BoatSpeed = (function () {
  'use strict';

  var WINDOW_MS = 12 * 60e3;     // smoothed over the last 12 minutes of fixes
  var MIN_SPAN_MS = 3 * 60e3;    // under 3 minutes of fixes: the GPS speed readings instead
  var MAX_KT = 80;               // faster than this is a GPS jump, not the boat
  var STOPPED_KT = 3;            // the same line as TripMath (stopped below 3 kt)
  var FRESH_MS = 15 * 60e3;      // a live estimate saved by Live is used for 15 minutes
  var GOOD_ACC_M = 200;

  var isNum = function (v) { return typeof v === 'number' && isFinite(v); };
  var rad = function (d) { return d * Math.PI / 180; };
  function distNm(a, b) {
    var R = 3440.065, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    var x = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.pow(Math.sin(dLon / 2), 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }

  // The captain's cruise speed from the saved setup (5 to 60 kt), else the fallback.
  function cruiseKt(setup, fallback) {
    var v = setup && setup.boat ? Number(setup.boat.cruiseKt) : NaN;
    return isFinite(v) && v >= 5 && v <= 60 ? v : fallback;
  }

  // Could the boat have gone from prev to r? Not if it means more than 80 kt,
  // or the GPS itself says more than 80 kt.
  function plausible(prev, r) {
    if (!r) return false;
    if (isNum(r.speedKt) && r.speedKt > MAX_KT) return false;
    if (!prev || !isNum(prev.t) || !isNum(r.t)) return true;
    var hours = (r.t - prev.t) / 3600e3;
    var d = distNm(prev, r);
    if (hours <= 0) return d < 0.05;
    return d / hours <= MAX_KT;
  }

  // Smoothed speed (knots): distance run over the last 12 minutes of good fixes,
  // leaving out any fix that would mean a jump over 80 kt. With under 3 minutes
  // of fixes, the average of the GPS speed readings. Null when there is nothing to go on.
  function smoothKt(readings, nowMs) {
    var rs = (readings || []).filter(function (r) {
      return r && isNum(r.t) && isNum(r.lat) && isNum(r.lon) && r.t <= nowMs && nowMs - r.t <= WINDOW_MS &&
        (!isNum(r.accM) || r.accM <= GOOD_ACC_M);
    }).sort(function (a, b) { return a.t - b.t; });
    var kept = [];
    rs.forEach(function (r) { if (plausible(kept[kept.length - 1] || null, r)) kept.push(r); });
    if (kept.length >= 2) {
      var span = kept[kept.length - 1].t - kept[0].t;
      if (span >= MIN_SPAN_MS) {
        var run = 0;
        for (var i = 1; i < kept.length; i++) run += distNm(kept[i - 1], kept[i]);
        return run / (span / 3600e3);
      }
    }
    var given = kept.filter(function (r) { return isNum(r.speedKt) && r.speedKt >= 0; });
    if (given.length) return given.reduce(function (a, r) { return a + r.speedKt; }, 0) / given.length;
    if (kept.length >= 2) {
      var sp = kept[kept.length - 1].t - kept[0].t, d = 0;
      for (var j = 1; j < kept.length; j++) d += distNm(kept[j - 1], kept[j]);
      return sp > 0 ? d / (sp / 3600e3) : null;
    }
    return null;
  }

  // The arrival estimate. Moving (3 kt or more): from the boat's own speed.
  // Not moving yet, or stopped: at the cruise speed, and it says which.
  // o: { nowMs, leftNm, speedKt, cruiseKt, everMoved }.
  // Returns { etaMs, basis: 'boat' | 'cruise', state: 'moving' | 'notYet' | 'stopped' }.
  function estimate(o) {
    var left = isNum(o.leftNm) ? Math.max(0, o.leftNm) : null;
    if (isNum(o.speedKt) && o.speedKt >= STOPPED_KT) {
      return { etaMs: left == null ? null : Math.round(o.nowMs + left / o.speedKt * 3600e3), basis: 'boat', state: 'moving' };
    }
    var c = isNum(o.cruiseKt) && o.cruiseKt > 0 ? o.cruiseKt : null;
    return { etaMs: left == null || !c ? null : Math.round(o.nowMs + left / c * 3600e3), basis: 'cruise', state: o.everMoved ? 'stopped' : 'notYet' };
  }

  // What the Family tab and the text to family say: Live's estimate from the
  // boat's speed while it is fresh, else the planned arrival from Start.
  function arrivalFor(trip, nowMs) {
    var e = trip && trip.liveEta;
    if (e && e.basis === 'boat' && isNum(e.etaMs) && isNum(e.at) && nowMs - e.at >= 0 && nowMs - e.at < FRESH_MS) return { ms: e.etaMs, live: true };
    return { ms: trip ? trip.plannedArrival : null, live: false };
  }

  // Followers think in miles and mph (the captain keeps nm and kt).
  function miles(nm) { return Math.round(nm * 1.150779); }
  function mph(kt) { return Math.round(kt * 1.150779); }

  return {
    MAX_KT: MAX_KT, WINDOW_MS: WINDOW_MS,
    cruiseKt: cruiseKt, plausible: plausible, smoothKt: smoothKt, estimate: estimate,
    arrivalFor: arrivalFor, miles: miles, mph: mph
  };
})();
if (typeof module !== 'undefined') module.exports = BoatSpeed;
