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
  // Live screen words (owner decision pending; this is the default): mid-crossing, a plain
  // statement against the captain's own limits, never GO / NO-GO (that can read as an
  // instruction). Same colours and shapes as the Plan page. The Plan page keeps its words.
  var LV = ['go', 'maybe', 'no'], WORD = ['Within your limits', 'Near your limits', 'Over your limits'];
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

  // The captain's saved cruise speed (cx:beta:setup boat.cruiseKt, 5 to 60 kt, as mysetup.js), else the fallback.
  function cruiseKt(setup, fallback) {
    var v = setup && setup.boat && setup.boat.cruiseKt;
    return isNum(v) && v >= 5 && v <= 60 ? v : fallback;
  }

  function cls(v, lo, hi) { return v == null ? '' : v > hi ? 'n' : v >= lo ? 'm' : 'g'; }
  function northish(d) { return d != null && (d >= 300 || d <= 60); }

  // One point's forecast hour against the limits: seas and wind colours
  // (g, m, n as the Plan page's table) and its level (0 GO, 1 CROSSABLE, 2 NO-GO, -1 no forecast).
  // pOpts: { on } for the wave period rule (Batch 8, period.js); left out, it follows the
  // Settings switch when period.js is loaded, else off. Same rule as scoreRun: a short, steep
  // point is lowered one step (level, and the seas colour as on the Plan page).
  var PER = typeof WavePeriod !== 'undefined' ? WavePeriod
    : (typeof require === 'function' ? (function () { try { return require('./period.js'); } catch (e) { return null; } })() : null);
  function levelOf(v, wp, L, pOpts) {
    v = v || {};
    var stream = !!(wp && (wp.ocean || wp.id === 'inlet'));
    var north = L.noNorth && northish(v.dir) && stream;
    var out = {
      seas: cls(v.wave, L.seasFt - 1, L.seasFt),
      wind: north ? cls(v.wind, L.windKt - 5, L.windKt - 0.1) : cls(v.wind, L.windKt, L.windKt + 5),
      lv: 0
    };
    // The rules themselves live in trip-math.js (pointLevel, Batch 7), shared with the Plan page's GO call.
    out.lv = TM.pointLevel(v, L, north).level;
    var on = pOpts ? pOpts.on === true : !!(PER && typeof localStorage !== 'undefined' && PER.isOn());
    if (on && PER && PER.step({ wave: v.wave, per: v.per, name: wp && wp.name }, { on: true }).step) {
      out.lv = PER.lower(out.lv, { wave: v.wave, per: v.per, name: wp && wp.name }, { on: true });
      if (out.seas) out.seas = out.seas === 'g' ? 'm' : 'n';
    }
    return out;
  }

  // The line under the heading: when the forecast is from, or that there is none.
  // why: 'server' when the forecast service answered with an error or took too long
  // (not a lack of signal); anything else when there was no signal.
  function fromLine(info, fmt, why) {
    if (!info || !info.at) return why === 'server' ? 'Couldn\'t get the forecast right now.'
      : 'No forecast on this phone yet, and no signal to get one. It shows here once there is signal.';
    return 'Forecast from ' + fmt(info.at) + (!info.saved ? '.' : why === 'server' ? ', saved on this phone (couldn\'t get a newer one).'
      : ', saved on this phone (no signal for a newer one).');
  }

  return { ahead: ahead, speedFor: speedFor, withTimes: withTimes, limits: limits, cruiseKt: cruiseKt, levelOf: levelOf, fromLine: fromLine,
    LV: LV, WORD: WORD, MOVING_KT: MOVING_KT };
})();
if (typeof module !== 'undefined') module.exports = RouteWeather;
