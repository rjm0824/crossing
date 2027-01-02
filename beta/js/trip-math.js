// ---------- Trip maths (Live page, family page and the Plan page departure times) ----------
// Calculations only: no screen code, no saved data, reads no other file.
// The route, gate line and arrival rule are passed in by the page.
// Loaded as a plain script (defines the global TripMath) and by Node for tests.
// Planning aid, not for navigation. The captain decides.
var TripMath = (function () {
  'use strict';

  var GATE_NM = 0.247;          // 500 yards
  var GOOD_ACC_M = 200;         // a reading is good at 200 m accuracy or better
  var SPEED_WINDOW_MS = 10 * 60e3;
  var STOPPED_KT = 3;
  var SLOW_SHARE = 0.4;         // under 40% of cruise speed is "slow"
  var QUIET_MS = 20 * 60e3;     // family page: last position older than this is "quiet"
  var LATE_NO_POS_MS = 60 * 60e3;
  var NEAR_DEST_NM = 4;
  var HOME_PORT_NM = 15;        // a home port is used when the route ends within 15 nm of it

  var rad = function (d) { return d * Math.PI / 180; };
  var isNum = function (v) { return typeof v === 'number' && isFinite(v); };

  // Great-circle distance in nautical miles. (A copy of nm() in helpers.js,
  // which the family page cannot load; to be merged in Sprint 2.)
  function distNm(a, b) {
    var R = 3440.065, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    var x = Math.pow(Math.sin(dLat / 2), 2) +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.pow(Math.sin(dLon / 2), 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }

  function lineLength(points) {
    var total = 0;
    for (var i = 1; i < points.length; i++) total += distNm(points[i - 1], points[i]);
    return total;
  }

  // The place on the line through the points nearest pos, checking every
  // straight segment (not only the corners). alongNm: distance along the line
  // from its start to that place. offNm: how far pos is from it.
  function alongLine(pos, points) {
    if (!points || points.length === 0) return { alongNm: 0, offNm: 0 };
    if (points.length === 1) return { alongNm: 0, offNm: distNm(pos, points[0]) };
    var best = null, run = 0;
    for (var i = 1; i < points.length; i++) {
      var a = points[i - 1], b = points[i];
      var segNm = distNm(a, b);
      // A flat local picture of this segment, in nautical miles.
      var k = Math.cos(rad((a.lat + b.lat) / 2)) * 60;
      var bx = (b.lon - a.lon) * k, by = (b.lat - a.lat) * 60;
      var px = (pos.lon - a.lon) * k, py = (pos.lat - a.lat) * 60;
      var len2 = bx * bx + by * by;
      var t = len2 > 0 ? (px * bx + py * by) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      var foot = { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
      var off = distNm(pos, foot);
      if (!best || off < best.offNm) best = { alongNm: run + segNm * t, offNm: off };
      run += segNm;
    }
    return best;
  }

  function leftNm(pos, points) {
    return Math.max(0, lineLength(points) - alongLine(pos, points).alongNm);
  }

  // A reading is { t, lat, lon, speedKt, accM }.
  function isGood(reading) {
    return !!reading && isNum(reading.lat) && isNum(reading.lon) &&
      isNum(reading.accM) && reading.accM <= GOOD_ACC_M;
  }

  // Average speed (knots) over the last 10 minutes: the GPS speed readings
  // where the device gives them, otherwise worked out from the distance run.
  // Null when there is nothing to go on.
  function avgSpeed(readings, nowMs) {
    var recent = (readings || []).filter(function (r) {
      return r && isNum(r.t) && r.t <= nowMs && nowMs - r.t <= SPEED_WINDOW_MS;
    });
    var given = recent.filter(function (r) { return isNum(r.speedKt); });
    if (given.length) {
      var sum = 0;
      given.forEach(function (r) { sum += r.speedKt; });
      return sum / given.length;
    }
    var placed = recent.filter(function (r) { return isNum(r.lat) && isNum(r.lon); });
    if (placed.length < 2) return null;
    placed.sort(function (x, y) { return x.t - y.t; });
    var hours = (placed[placed.length - 1].t - placed[0].t) / 3600e3;
    if (hours <= 0) return null;
    var run = 0;
    for (var i = 1; i < placed.length; i++) run += distNm(placed[i - 1], placed[i]);
    return run / hours;
  }

  function motion(sogKt, cruiseKt) {
    if (!isNum(sogKt)) return 'unknown';
    if (sogKt < STOPPED_KT) return 'stopped';
    if (isNum(cruiseKt) && sogKt < SLOW_SHARE * cruiseKt) return 'slow';
    return 'underway';
  }

  // Arrival estimate: a time, or null when there is no speed or the boat is
  // stopped ("On hold").
  function etaMs(fromMs, left, sogKt) {
    if (!isNum(fromMs) || !isNum(left) || !isNum(sogKt) || sogKt < STOPPED_KT) return null;
    return Math.round(fromMs + left / sogKt * 3600e3);
  }

  function pastLine(pos, side, lon) {
    return side === 'west' ? pos.lon < lon : pos.lon > lon;
  }

  // Start gate. True only when this reading may be recorded and shared.
  // RJ, Dec 16 2026: followers see the whole trip, dock to dock. Only with
  // "Hide my home" on is anything held back: readings within the arrival
  // circle (radiusNm, default 500 yards) of where the trip started. The old
  // Green Turtle line is gone.
  // trip: { status, hideStart, startPoint, gateOpened }.
  function mayShare(reading, trip, rules, radiusNm) {
    if (!trip || trip.status !== 'underway') return false;
    if (!isGood(reading)) return false;
    if (trip.hideStart !== true) return true;
    // Picked up on another device with no start point carried: follow what
    // the first device knew.
    if (!trip.startPoint) return !!trip.gateOpened;
    return distNm(reading, trip.startPoint) > (isNum(radiusNm) ? radiusNm : GATE_NM);
  }

  // Direction guard: is this reading nearer the route's first point than its last?
  function nearerStart(reading, points) {
    return distNm(reading, points[0]) < distNm(reading, points[points.length - 1]);
  }

  // One reading inside the arrival zone: within 500 yards of the arrival
  // point, or past it. The "two readings 5 seconds apart, after the gate has
  // opened" count is kept by live.js.
  // A route other than Abaco (routes step 2) has no line to pass: only its
  // finish circle counts, sized by the captain (rules.arriveNm), else 500 yards.
  function inArrivalZone(reading, rules) {
    var a = rules.arrive;
    if (!a.pastSide) return distNm(reading, a) <= (isNum(rules.arriveNm) ? rules.arriveNm : GATE_NM);
    if (distNm(reading, a) <= GATE_NM) return true;
    return pastLine(reading, a.pastSide, a.pastLon);
  }

  // Home port (D15). The ending rule for this trip: the route's end, or the
  // home port when the route's last point is within 15 nm of it.
  // homePort: { lat, lon } saved on the captain's device only, or null.
  function endRule(rules, homePort) {
    var last = rules.points[rules.points.length - 1];
    if (homePort && isNum(homePort.lat) && isNum(homePort.lon) && distNm(homePort, last) <= HOME_PORT_NM) {
      return { kind: 'home', lat: homePort.lat, lon: homePort.lon };
    }
    return { kind: 'route' };
  }
  // One reading inside the ending zone for this trip. With a home port only
  // the 500 yards round it count (not the route's end, nor "past it").
  function inEndZone(reading, rules, rule) {
    // 'dest': a destination changed underway (piece 6b): the 500 yards round it.
    // The circle is the captain's choice (piece 4: 250, 500 or 1,000 yards), else 500.
    if (rule && (rule.kind === 'home' || rule.kind === 'dest')) return distNm(reading, rule) <= (isNum(rule.r) ? rule.r : GATE_NM);
    return inArrivalZone(reading, rules);
  }

  // Degrees and decimal minutes, for reading aloud: 26° 48.74' N, 079° 27.40' W
  function fmtLatLon(lat, lon) {
    function part(v, width, pos, neg) {
      var a = Math.abs(v), d = Math.floor(a);
      var m = Math.round((a - d) * 6000) / 100;
      if (m >= 60) { d += 1; m = 0; }
      var ds = String(d);
      while (ds.length < width) ds = '0' + ds;
      var ms = m.toFixed(2);
      if (m < 10) ms = '0' + ms;
      return ds + '° ' + ms + "' " + (v < 0 ? neg : pos);
    }
    return part(lat, 2, 'N', 'S') + ', ' + part(lon, 3, 'E', 'W');
  }

  // What the family page should show. read is the last good Read answer the
  // page holds, plus error (the service's word, 'network', or 'nokey') when
  // the latest read failed. nowMs is in service time.
  // state: badlink, unavailable, closed, arrived, stopped, started, underway,
  // heading-in (past the route's end on the way to a home port, read.passedLast), quiet.
  // unavailable is also true when the latest read failed but older data is shown.
  function familyState(read, nowMs) {
    var out = {
      state: 'badlink', overdue: false, unavailable: false,
      leftNm: null, etaMs: null, etaPast: false, ageMs: null,
      sogKt: null, motion: 'unknown', nearDest: false,
      sinceStartMs: null, noPosLate: false
    };
    if (!read || read.error === 'not_found' || read.error === 'nokey') return out;
    out.unavailable = !!read.error;
    if (!read.status) { out.state = 'unavailable'; return out; }
    if (read.status === 'closed' || read.status === 'arrived' || read.status === 'stopped') {
      out.state = read.status;
      return out;
    }
    out.overdue = read.overdue === true || (isNum(read.overdueAt) && nowMs > read.overdueAt);
    if (isNum(read.startedAt)) out.sinceStartMs = nowMs - read.startedAt;
    var last = read.last;
    if (!last || !isNum(last.lat) || !isNum(last.lon)) {
      out.state = 'started';
      out.noPosLate = isNum(out.sinceStartMs) && out.sinceStartMs > LATE_NO_POS_MS;
      return out;
    }
    var route = read.route || {};
    var points = route.points || [];
    out.leftNm = points.length ? leftNm(last, points) : null;
    out.sogKt = isNum(last.sog) && last.sog <= 80 ? last.sog : null;   // over 80 kt is a GPS jump (Batch 13)
    out.motion = motion(out.sogKt, route.cruiseKt);
    out.etaMs = etaMs(last.t, out.leftNm, out.sogKt);
    out.etaPast = out.etaMs !== null && out.etaMs < nowMs;
    out.ageMs = isNum(last.t) ? nowMs - last.t : null;
    out.nearDest = out.leftNm !== null && out.leftNm <= NEAR_DEST_NM;
    out.state = out.ageMs !== null && out.ageMs > QUIET_MS ? 'quiet'
      : read.passedLast ? 'heading-in' : 'underway';
    return out;
  }

  // ---------- Plan page: departure times (F5, F7) ----------
  // Hours are decimals in Eastern time (5.5 = 5:30 AM).
  // Other days: every half hour 5:30 to 11:00. Today: every half hour from the
  // next half hour after now up to one hour before sunset at the departure point
  // (rounded down to the half hour), never before 5:30. No sunset known: 11:00.
  function depHours(isToday, nowHour, sunsetHour) {
    var first = 5.5, last = 11, out = [];
    if (isToday) {
      if (isNum(nowHour)) first = Math.max(first, Math.floor(nowHour * 2) / 2 + 0.5);
      if (isNum(sunsetHour)) last = Math.floor((sunsetHour - 1) * 2 + 1e-9) / 2;
    }
    for (var h = first; h <= last + 1e-9; h += 0.5) out.push(h);
    return out;
  }

  // True when the arrival is after sunset (both in the same units). Unknown: false.
  function afterDark(arrive, sunset) {
    return isNum(arrive) && isNum(sunset) && arrive > sunset;
  }

  // Lowest level, then lowest worst wave, then earliest.
  function better(a, b) {
    if (a.level !== b.level) return a.level - b.level;
    if (a.worstWave !== b.worstWave) return a.worstWave - b.worstWave;
    return Number(a.dep) - Number(b.dep);
  }
  // The ★ Best departure: forecast data, not the captain's own extra time and
  // not arriving after dark. allowDark: the one to show when every time arrives after dark.
  function bestDep(options, allowDark) {
    var c = (options || []).filter(function (o) { return o.level >= 0 && !o.extra && (allowDark || !o.dark); });
    return c.length ? c.sort(better)[0] : null;
  }
  // The onboarding first verdict: the same rule as Plan. Score each departure hour,
  // mark the ones that arrive after dark, name the Best (never an after-dark one) or null.
  function firstBest(hours, scoreAt, sunsetMs) {
    var opts = (hours || []).map(function (h) {
      var o = scoreAt(h);
      o.dark = o.level >= 0 && afterDark(o.rows[o.rows.length - 1].t.getTime(), sunsetMs);
      return o;
    });
    return bestDep(opts);
  }
  // The short list: the 3 best (after-dark times only behind the daylight ones),
  // plus the saved or LEFT time(s) when not among them, in clock order.
  // keepMs: a time, an array of times, or null.
  function shortDeps(options, keepMs) {
    var keep = keepMs == null ? [] : [].concat(keepMs).map(Number);
    var c = (options || []).filter(function (o) { return o.level >= 0 && !o.extra; });
    var top = c.filter(function (o) { return !o.dark; }).sort(better)
      .concat(c.filter(function (o) { return o.dark; }).sort(better)).slice(0, 3);
    (options || []).forEach(function (o) {
      if (top.indexOf(o) < 0 && keep.indexOf(Number(o.dep)) >= 0) top.push(o);
    });
    return top.sort(function (a, b) { return Number(a.dep) - Number(b.dep); });
  }

  // ---- The GO call's rules for one route point (Batch 7: shared by the call and the route colours) ----
  // v: the forecast at the hour the boat passes the point (wave ft, wind kt, gust kt, rain %, code);
  // my: the captain's limits {seasFt, windKt, noNorth, windRule}; northInStream: a Gulf Stream point
  // (or the inlet) with the wind from the north. level: 0 within the limits, 1 crossable not
  // comfortable, 2 over a limit, -1 the seas or the wind forecast is missing, so there is no call (RJ,
  // Jan 2, 2027). What is known can still say 2: a missing number never hides a limit already passed.
  // 0.0 ft is a real forecast, not a missing one. why: what raised it, for the flag lines.
  function pointLevel(v, my, northInStream) {
    var level = 0, why = [];
    var up = function (l, k) { if (l > level) level = l; if (k) why.push(k); };
    if (v.wave != null) {
      if (v.wave > my.seasFt) up(2, 'seas');
      else if (v.wave >= my.seasFt - 1) up(1);
    }
    if (my.noNorth && northInStream && v.wind != null) {
      if (v.wind >= my.windKt) up(2, 'north');
      else if (v.wind >= my.windKt - 5) up(1, 'northNear');
    } else if (my.windRule && v.wind != null && v.wind > my.windKt) up(1, 'wind');   // CROSSABLE, not NO-GO (RJ, Nov 27)
    if (v.code != null && v.code >= 95) up(1, 'storm');
    else if (v.rain != null && v.rain >= 60) why.push('rain');
    if (v.gust != null && v.gust >= 25) up(1, 'gust');
    var gap = missingPart(v);
    return { level: gap && (gap === 'both' || level < 2) ? -1 : level, why: why };
  }
  // What the forecast lacks at a point: 'seas', 'wind', 'both' or ''. A wind with no direction counts as
  // missing: the north-wind rule can't be checked without it.
  function missingPart(v) {
    var noWind = v.wind == null || (v.wind > 0 && v.dir == null);
    return v.wave == null ? (v.wind == null ? 'both' : 'seas') : noWind ? 'wind' : '';
  }
  // The route coloured by leg: for each leg between two route points, the worse of its two ends
  // ('go', 'maybe', 'no'), or 'none' when either end has no forecast. points: the scored rows.
  var LEG_NAMES = ['go', 'maybe', 'no'];
  function legLevels(points) {
    var lv = function (p) { return p && isNum(p.level) && p.level >= 0 && p.level <= 2 ? p.level : -1; };
    var out = [];
    for (var i = 1; i < (points || []).length; i++) {
      var a = lv(points[i - 1]), b = lv(points[i]);
      out.push(a < 0 || b < 0 ? 'none' : LEG_NAMES[Math.max(a, b)]);
    }
    return out;
  }

  return {
    depHours: depHours,
    pointLevel: pointLevel, missingPart: missingPart, legLevels: legLevels, afterDark: afterDark, bestDep: bestDep, firstBest: firstBest, shortDeps: shortDeps,
    GATE_NM: GATE_NM, QUIET_MS: QUIET_MS,
    distNm: distNm, lineLength: lineLength, alongLine: alongLine, leftNm: leftNm,
    isGood: isGood, avgSpeed: avgSpeed, motion: motion, etaMs: etaMs,
    mayShare: mayShare, pastLine: pastLine, nearerStart: nearerStart, inArrivalZone: inArrivalZone,
    fmtLatLon: fmtLatLon, familyState: familyState,
    endRule: endRule, inEndZone: inEndZone, HOME_PORT_NM: HOME_PORT_NM
  };
})();
if (typeof module !== 'undefined') module.exports = TripMath;
