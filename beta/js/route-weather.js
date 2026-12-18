// ---------- Route weather on Live (Batch 9) ----------
// Calculations only, for the Route weather view during a trip: which route
// points are still ahead of the boat, when it would pass each at its current
// speed, and how each hour's forecast rates against the captain's limits (the
// same colours and words as the Plan page's route points, plan.js and
// forecast.js). No screen code, no saved data. Loaded as a plain script
// (defines the global RouteWeather) and by Node for tests.
// Planning aid, not for navigation. The captain decides.
var RouteWeather = (function () {
  'use strict';
  var TM = typeof TripMath !== 'undefined' ? TripMath
    : (typeof require === 'function' ? require('./trip-math.js') : null);

  var PASSED_NM = 0.1;     // a point the boat is this close to (or past) counts as passed
  var MOVING_KT = 3;       // under this the boat is stopped (TripMath's STOPPED_KT)
  var LV = ['go', 'maybe', 'no'], WORD = ['GO', 'CROSSABLE', 'NO-GO'];
  var isNum = function (v) { return typeof v === 'number' && isFinite(v); };

  // The route points still ahead of pos, in route order, each with nm: the
  // distance along the route to it. No position yet: the whole route.
  function ahead(pos, points) {
    if (!points || !points.length) return [];
    var along = pos ? TM.alongLine(pos, points).alongNm : -1;
    var out = [], run = 0;
    for (var i = 0; i < points.length; i++) {
      if (i > 0) run += TM.distNm(points[i - 1], points[i]);
      if (pos && run <= along + PASSED_NM) continue;
      var p = points[i], o = {};
      for (var k in p) o[k] = p[k];
      o.i = i; o.nm = pos ? run - along : run;
      out.push(o);
    }
    return out;
  }

  // The speed the times are worked out at: the boat's own while it moves, else cruise.
  function speedFor(sogKt, cruiseKt) {
    if (isNum(sogKt) && sogKt >= MOVING_KT) return { kt: sogKt, atCruise: false };
    return { kt: cruiseKt, atCruise: true };
  }

  function withTimes(list, nowMs, kt) {
    return list.map(function (p) {
      var o = {};
      for (var k in p) o[k] = p[k];
      o.t = nowMs + Math.round(p.nm / kt * 3600e3);
      return o;
    });
  }

  // The captain's saved limits (cx:beta:setup, as mysetup.js reads them), else the Plan page's own.
  function limits(setup) {
    var L = setup && setup.limits;
    var num = function (v, lo, hi) { return isNum(v) && v >= lo && v <= hi ? v : null; };
    return {
      seasFt: (L && num(L.seasFt, 1, 8)) || 4,
      windKt: (L && num(L.windKt, 5, 30)) || 15,
      noNorth: !L || L.noNorthInStream !== false,
      windRule: !!L
    };
  }

  function cls(v, lo, hi) { return v == null ? '' : v > hi ? 'n' : v >= lo ? 'm' : 'g'; }
  function northish(d) { return d != null && (d >= 300 || d <= 60); }

  // One point's forecast hour against the limits: seas and wind colours
  // (g, m, n as the Plan page's table) and its level (0 GO, 1 CROSSABLE, 2 NO-GO, -1 no forecast).
  function levelOf(v, wp, L) {
    v = v || {};
    var stream = !!(wp && (wp.ocean || wp.id === 'inlet'));
    var north = L.noNorth && northish(v.dir) && stream;
    var out = {
      seas: cls(v.wave, L.seasFt - 1, L.seasFt),
      wind: north ? cls(v.wind, L.windKt - 5, L.windKt - 0.1) : cls(v.wind, L.windKt, L.windKt + 5),
      lv: 0
    };
    if (v.wave == null && v.wind == null) { out.lv = -1; return out; }
    var lv = 0;
    if (v.wave != null) { if (v.wave > L.seasFt) lv = 2; else if (v.wave >= L.seasFt - 1) lv = Math.max(lv, 1); }
    if (north && v.wind != null) { if (v.wind >= L.windKt) lv = 2; else if (v.wind >= L.windKt - 5) lv = Math.max(lv, 1); }
    else if (L.windRule && v.wind != null && v.wind > L.windKt) lv = Math.max(lv, 1);
    if (v.code != null && v.code >= 95) lv = Math.max(lv, 1);
    if (v.gust != null && v.gust >= 25) lv = Math.max(lv, 1);
    out.lv = lv;
    return out;
  }

  // The line under the heading: when the forecast is from, or that there is none.
  function fromLine(info, fmt) {
    if (!info || !info.at) return 'No forecast on this phone yet, and no signal to get one. It shows here once there is signal.';
    return 'Forecast from ' + fmt(info.at) + (info.saved ? ', saved on this phone (no signal for a newer one).' : '.');
  }

  return { ahead: ahead, speedFor: speedFor, withTimes: withTimes, limits: limits, levelOf: levelOf, fromLine: fromLine,
    LV: LV, WORD: WORD, MOVING_KT: MOVING_KT };
})();
if (typeof module !== 'undefined') module.exports = RouteWeather;
