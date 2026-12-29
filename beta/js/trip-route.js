// ---------- A recorded trip, worked out (save a trip as a route, build 3) ----------
// Calculations only: no screen code, no saved data. From the closer track the phone
// kept during a trip (fine-track.js) to a tidy line, the places the boat stayed slow
// and the stretches where nothing was recorded.
// A fix is [t, u, lat, lon]: recorded at t, still there at u (ms).
// Loaded as a plain script (defines the global TripRoute) and by Node for tests.
// Needs RouteLine (route-line.js). Planning aid, not for navigation. The captain decides.
var TripRoute = (function () {
  'use strict';
  var RL = (typeof module !== 'undefined' && typeof require === 'function')
    ? require('./route-line.js') : RouteLine;

  var SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, YD = 1 / 2025.37;   // YD: a yard in nm
  // Every number in one place, so they are easy to change after a real day on the water.
  var N = {
    EVERY_MS: 10 * SEC, MOVE_NM: 20 * YD,          // a new fix: this long after the last, this far from it
    WORK_MAX: 6000, LINE_MAX: 1000,                // fixes kept during a trip; points kept with a past trip
    SLOW_KT: 4, SLOW_AVG_MS: 5 * MIN, SLOW_MS: 15 * MIN, BURST_MS: 2 * MIN,
    MERGE_NM: 0.25, END_NM: 500 * YD,
    GAP_MS: 7 * MIN,                               // a still boat may only be asked for a position every 5 minutes
    STILL_NM: 50 * YD, STILL_MS: 5 * MIN,
    MAX_KT: 70                                     // faster than this between two fixes is a bad one (as mytrips.js)
  };
  var STEP = 30 * SEC;

  function place(f) { return [f[2], f[3]]; }
  function between(a, b) { return RL.distNm(place(a), place(b)); }
  function r5(x) { return Math.round(x * 1e5) / 1e5; }

  function good(fixes) {
    var out = [];
    (fixes || []).forEach(function (f) {
      if (!Array.isArray(f) || f.length < 4 || !f.slice(0, 4).every(function (x) { return typeof x === 'number' && isFinite(x); })) return;
      var last = out[out.length - 1];
      if (last) {
        var hrs = (f[0] - last[1]) / HOUR;
        if (hrs <= 0 || between(last, f) / hrs > N.MAX_KT) return;
      }
      out.push(f);
    });
    return out;
  }

  // Where the boat sat still (inside 50 yards for 5 minutes or more), only the first fix stays.
  function withoutStops(f) {
    var out = [], i = 0;
    while (i < f.length) {
      out.push(f[i]);
      var j = i;
      while (j + 1 < f.length && between(f[i], f[j + 1]) <= N.STILL_NM) j++;
      i = f[j][1] - f[i][0] >= N.STILL_MS ? j + 1 : i + 1;
    }
    return out;
  }

  function gapsIn(f) {
    var out = [];
    for (var i = 1; i < f.length; i++) {
      var ms = f[i][0] - f[i - 1][1];
      if (ms >= N.GAP_MS) out.push({ from: place(f[i - 1]), to: place(f[i]), min: Math.round(ms / MIN) });
    }
    return out;
  }

  // Under 4 knots for 15 minutes or more. Looked at every 30 seconds: slow when the minute
  // round it, or the 5 minutes round it, averages under 4 knots; a faster burst of up to
  // 2 minutes doesn't end it. A stretch with nothing recorded always does.
  function slowSpots(f, home) {
    if (f.length < 2) return [];
    var cum = [0], i;
    for (i = 1; i < f.length; i++) cum.push(cum[i - 1] + between(f[i - 1], f[i]));
    var t0 = f[0][0], t1 = f[f.length - 1][1];
    // Distance run by time t. `k` only moves forward, so each of these is one pass.
    function runner() {
      var k = 0;
      return function (t) {
        if (t <= t0) return 0;
        if (t >= t1) return cum[f.length - 1];
        while (k + 1 < f.length && f[k + 1][0] <= t) k++;
        if (t <= f[k][1] || k + 1 >= f.length) return cum[k];
        return cum[k] + (cum[k + 1] - cum[k]) * (t - f[k][1]) / (f[k + 1][0] - f[k][1]);
      };
    }
    var a1 = runner(), b1 = runner(), a5 = runner(), b5 = runner();
    function kt(lo, hi, from, to) { var a = Math.max(t0, from), b = Math.min(t1, to); return b > a ? (hi(b) - lo(a)) / ((b - a) / HOUR) : 0; }
    var stretches = [], cur = null, g = 0;
    function close() { if (cur && cur.to - cur.from >= N.SLOW_MS) stretches.push(cur); cur = null; }
    for (var t = t0; t <= t1; t += STEP) {
      while (g + 1 < f.length && f[g + 1][0] <= t) g++;
      var blank = g + 1 < f.length && t > f[g][1] && f[g + 1][0] - f[g][1] >= N.GAP_MS;
      var one = kt(a1, b1, t - MIN / 2, t + MIN / 2), five = kt(a5, b5, t - N.SLOW_AVG_MS / 2, t + N.SLOW_AVG_MS / 2);
      if (blank) { close(); continue; }
      if (one < N.SLOW_KT || five < N.SLOW_KT) { if (cur) cur.to = t; else cur = { from: t, to: t, i: g }; }
      else if (cur && t - cur.to > N.BURST_MS) close();
    }
    close();
    var first = place(f[0]), last = place(f[f.length - 1]), spots = [];
    stretches.forEach(function (s) {
      var p = place(f[s.i]);
      if (RL.distNm(p, first) <= N.END_NM || RL.distNm(p, last) <= N.END_NM) return;
      if (home && RL.distNm(p, [home.lat, home.lon]) <= home.nm) return;
      var min = (s.to - s.from) / MIN;
      var near = spots.filter(function (x) { return RL.distNm(p, [x.lat, x.lon]) <= N.MERGE_NM; })[0];
      if (near) near.min += min; else spots.push({ lat: r5(p[0]), lon: r5(p[1]), min: min });
    });
    return spots.map(function (x) {
      var m = Math.round(x.min);
      return { name: 'Slow spot, ' + m + ' min', lat: x.lat, lon: x.lon, min: m };
    });
  }

  // home: { lat, lon, nm } (the home port and its circle) or null.
  function analyse(fixes, o) {
    var f = good(fixes);
    return { line: RL.thin(RL.dedupe(withoutStops(f).map(place)), N.LINE_MAX),
             spots: slowSpots(f, o && o.home), gaps: gapsIn(f) };
  }

  // Does the closer track hold the whole run? Not when the app was updated or storage
  // filled up part way: then the shared track, which has all of it, is the better line.
  function covers(fixes, trail) {
    if (!fixes || !fixes.length || !trail || !trail.length) return false;
    if (fixes[0][0] > trail[0].t + 2 * MIN || fixes[fixes.length - 1][1] < trail[trail.length - 1].t - 6 * MIN) return false;
    // A hole the shared track can fill (Live open in two tabs, one writing over the other) is not a real gap.
    for (var i = 1; i < fixes.length; i++) {
      var from = fixes[i - 1][1], to = fixes[i][0];
      if (to - from >= N.GAP_MS && trail.some(function (p) { return p.t > from + MIN && p.t < to - MIN; })) return false;
    }
    return true;
  }

  return { N: N, analyse: analyse, covers: covers };
})();
if (typeof module !== 'undefined') module.exports = TripRoute;
