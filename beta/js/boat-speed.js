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
  var DOPPLER_MS = 5 * 60e3;     // the phone's own speed readings: median over the last 5 minutes
  var BUCKET_MS = 60e3;          // fixes are averaged per minute before measuring distance
  var HYST_KT = 0.5;             // moving from 3.5 kt, stopped again below 2.5 kt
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
  // or the GPS itself says more than 80 kt. The reported accuracy of both fixes
  // is allowed for (a fix 50 m off is not a jump).
  function plausible(prev, r) {
    if (!r) return false;
    if (isNum(r.speedKt) && r.speedKt > MAX_KT) return false;
    if (!prev || !isNum(prev.t) || !isNum(r.t)) return true;
    var hours = (r.t - prev.t) / 3600e3;
    var d = distNm(prev, r);
    var slackNm = ((isNum(prev.accM) ? prev.accM : 0) + (isNum(r.accM) ? r.accM : 0)) / 1852;
    if (hours <= 0) return d < 0.05 + slackNm;
    return d <= MAX_KT * hours + slackNm;
  }

  function median(xs) {
    var a = xs.slice().sort(function (x, y) { return x - y; }), n = a.length;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }

  // Smoothed speed (knots), with GPS wander at rest kept out (review fix, Dec 18):
  //  1. When most fixes carry the phone's own speed reading (coords.speed), the
  //     median of those over the last 5 minutes. That reading does not wander at rest.
  //  2. Otherwise distance run over the last 12 minutes, measured between the
  //     average spots of each minute (so second-to-second jitter cancels out). If
  //     that path zigzags (the straight line is under half of it), the boat is
  //     wandering on one spot: the straight line from the first minute to the last is used.
  // Fixes that would mean a jump over 80 kt are left out. Null when there is nothing to go on.
  function smoothKt(readings, nowMs) {
    var rs = (readings || []).filter(function (r) {
      return r && isNum(r.t) && isNum(r.lat) && isNum(r.lon) && r.t <= nowMs && nowMs - r.t <= WINDOW_MS &&
        (!isNum(r.accM) || r.accM <= GOOD_ACC_M);
    }).sort(function (a, b) { return a.t - b.t; });
    var kept = [];
    rs.forEach(function (r) { if (plausible(kept[kept.length - 1] || null, r)) kept.push(r); });
    if (!kept.length) return null;
    var lastT = kept[kept.length - 1].t;
    var recent = kept.filter(function (r) { return lastT - r.t <= DOPPLER_MS; });
    var given = recent.filter(function (r) { return isNum(r.speedKt) && r.speedKt >= 0; });
    if (given.length && given.length * 2 >= recent.length) return median(given.map(function (r) { return r.speedKt; }));
    if (kept.length < 2) return null;
    // One average spot per minute.
    var spots = [], cur = null;
    kept.forEach(function (r) {
      if (!cur || r.t - cur.t0 >= BUCKET_MS) { cur = { t0: r.t, n: 0, lat: 0, lon: 0, t: 0 }; spots.push(cur); }
      cur.n++; cur.lat += r.lat; cur.lon += r.lon; cur.t += r.t;
    });
    spots.forEach(function (b) { b.lat /= b.n; b.lon /= b.n; b.t /= b.n; });
    var first = spots[0], last = spots[spots.length - 1], span = last.t - first.t;
    if (spots.length < 2 || span < BUCKET_MS) {
      // Under 2 minutes of fixes: the straight line between the first and last fix.
      var sp = lastT - kept[0].t;
      return sp > 0 ? distNm(kept[0], kept[kept.length - 1]) / (sp / 3600e3) : null;
    }
    var path = 0;
    for (var i = 1; i < spots.length; i++) path += distNm(spots[i - 1], spots[i]);
    var straight = distNm(first, last);
    var run = straight < path / 2 ? straight : path;
    return run / (span / 3600e3);
  }

  // Moving or not, with a margin round the 3 kt line so the label and the
  // estimate do not flip back and forth: it starts moving at 3.5 kt and only
  // counts as stopped again below 2.5 kt.
  function isMoving(kt, wasMoving) {
    if (!isNum(kt)) return false;
    return wasMoving ? kt >= STOPPED_KT - HYST_KT : kt >= STOPPED_KT + HYST_KT;
  }

  // The arrival estimate. Moving (3 kt or more): from the boat's own speed.
  // Not moving yet, or stopped: at the cruise speed, and it says which.
  // o: { nowMs, leftNm, speedKt, cruiseKt, everMoved, moving }. moving (optional):
  // the caller's own moving/stopped call with its margin (isMoving), else the 3 kt line.
  // Returns { etaMs, basis: 'boat' | 'cruise', state: 'moving' | 'notYet' | 'stopped' }.
  function estimate(o) {
    var left = isNum(o.leftNm) ? Math.max(0, o.leftNm) : null;
    var moving = typeof o.moving === 'boolean' ? o.moving && isNum(o.speedKt) && o.speedKt > 0 : isNum(o.speedKt) && o.speedKt >= STOPPED_KT;
    if (moving) {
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
    cruiseKt: cruiseKt, plausible: plausible, smoothKt: smoothKt, isMoving: isMoving, estimate: estimate,
    arrivalFor: arrivalFor, miles: miles, mph: mph
  };
})();
if (typeof module !== 'undefined') module.exports = BoatSpeed;
