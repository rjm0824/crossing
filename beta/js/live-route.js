// ---------- The route Live runs (routes design, build step 2) ----------
// Pure: a route (routes.js shape) plus a direction becomes what Live needs:
//   { abaco, id, dir, name, points, line, dest, finish, arrive }
// For Abaco it hands back Live's own globals unchanged (WP, TRACK, DEST, DIRS),
// so the Abaco crossing behaves exactly as before. Any other route: named
// "[Start] to [Finish]", arrives inside the captain's circle round the finish
// (arrive: null), and the trip home is the route reversed with its Gulf Stream
// ticks kept. Also the copy a trip keeps, and the Hide my home cut.
// Loaded as a plain script (global LiveRoute) and by Node for tests.
// Planning aid, not for navigation. The captain decides.
var LiveRoute = (function () {
  'use strict';

  var RL = (typeof module !== 'undefined' && typeof require === 'function')
    ? require('./route-line.js') : RouteLine;
  var COPY_MAX = 300;

  function livePoints(route) {
    return (route.points || []).map(function (p, i) {
      return { id: p.id || 'p' + (i + 1), name: p.name, lat: p.lat, lon: p.lon, stream: !!(p.stream || p.ocean) };
    });
  }

  function forRoute(route, dir, abaco) {
    dir = dir === 'home' ? 'home' : 'over';
    if (!route || route.id === 'abaco') {
      return { abaco: true, id: 'abaco', dir: dir, name: abaco.DIRS[dir].name, points: abaco.WP, line: abaco.TRACK,
               dest: abaco.DEST, arrive: abaco.DIRS[dir].arrive,
               finish: { lat: abaco.DIRS[dir].arrive.lat, lon: abaco.DIRS[dir].arrive.lon } };
    }
    var points = livePoints(route);
    var line = (route.track && route.track.length >= 2 ? route.track : points).map(function (p) { return { lat: p.lat, lon: p.lon }; });
    if (dir === 'home') { points = points.slice().reverse(); line = line.slice().reverse(); }
    var first = points[0], last = points[points.length - 1];
    return { abaco: false, id: route.id, dir: dir, name: first.name + ' to ' + last.name, points: points, line: line,
             dest: last.name, arrive: null, finish: { lat: last.lat, lon: last.lon } };
  }

  // What a trip keeps of its route, as run (already reversed for the trip home).
  function copyOf(lr) {
    var line = RL.thin(lr.line.map(function (p) { return [p.lat, p.lon]; }), COPY_MAX);
    return { id: lr.id, name: lr.name, points: lr.points.map(function (p) {
      return { id: p.id, name: p.name, lat: p.lat, lon: p.lon, stream: !!(p.stream || p.ocean) };
    }), line: line };
  }

  // Back to the routes.js shape; use it with dir 'over' (the copy is already as run).
  function fromCopy(copy) {
    return { id: copy.id, name: copy.name, points: copy.points.slice(),
             track: (copy.line || []).map(function (p) { return { lat: p[0], lon: p[1] }; }),
             asRun: true };   // already in the trip's direction: read it back with dir 'over' (review C1)
  }

  // Hide my home: drop check points and line points within radiusNm of any centre.
  // null when fewer than 2 line points are left (the route is all near home).
  function cutNearHome(points, line, centres, radiusNm) {
    function far(p) {
      return centres.every(function (c) { return RL.distNm([p.lat, p.lon], [c.lat, c.lon]) > radiusNm; });
    }
    var l = line.filter(far);
    if (l.length < 2) return null;
    var pts = points.filter(far);
    var a = l[0], b = l[l.length - 1];
    function same(p, q) { return p && q && p.lat === q.lat && p.lon === q.lon; }
    function mark(name, p) { return { id: name.toLowerCase(), name: name, lat: p.lat, lon: p.lon, stream: RL.inStreamBox(p.lat, p.lon) }; }
    if (!same(pts[0], a)) pts.unshift(mark('Start', a));
    if (!same(pts[pts.length - 1], b)) pts.push(mark('Finish', b));
    return { points: pts, line: l };
  }

  // What the tracker gets (routes step 5): the line as [lat, lon] pairs, 5 decimals,
  // at most `max` (300, the tracker's limit) with the ends kept; check points with
  // only name, place and a Gulf Stream tick.
  function r5(x) { return Math.round(x * 1e5) / 1e5; }
  function lineForSend(line, max) {
    var pairs = (line || []).map(function (p) { return [r5(p.lat), r5(p.lon)]; });
    pairs = RL.thin(pairs, max || COPY_MAX);
    return pairs.map(function (q) { return [r5(q[0]), r5(q[1])]; });
  }
  function pointsForSend(points) {
    return (points || []).map(function (p) {
      var o = { name: p.name, lat: p.lat, lon: p.lon };
      if (p.stream || p.ocean) o.stream = true;   // Abaco's points say ocean
      return o;
    });
  }

  // ---- Changing the route during a trip (routes step 5) ----
  // Routes here are { name, dest, points: [{id, name, lat, lon, stream}], line: [{lat, lon}] }.
  var NEAR_NM = 2;                         // the new route must pass this close to the boat
  var LEG_MAX_NM = 10;                     // a direct leg only under this (RJ, Dec 21)
  var CHANGED_NAME = 'Route changed here';
  var DIRECT_NAME = 'Direct line, not a route';
  var MIN = 60e3, HOUR = 3600e3, POINTS_MAX = 30, TINY_NM = 0.005;
  function pairs(line) { return line.map(function (p) { return [p.lat, p.lon]; }); }
  function pt(q) { return { lat: q[0], lon: q[1] }; }
  function lengthNm(line) { return RL.lengthNm(pairs(line)); }
  // The line split at `at` nm along it: { before, after }, both holding the split spot.
  function splitAt(line, at) {
    var pr = pairs(line), run = 0;
    for (var i = 1; i < pr.length; i++) {
      var seg = RL.distNm(pr[i - 1], pr[i]);
      if (run + seg >= at && seg > 0) {
        var t = Math.max(0, Math.min(1, (at - run) / seg)), a = pr[i - 1], b = pr[i];
        var m = { lat: a[0] + t * (b[0] - a[0]), lon: a[1] + t * (b[1] - a[1]) };
        var before = line.slice(0, t > 0 ? i : i - 1).concat([m]);   // m is line[i-1] when t is 0
        var after = [m].concat(line.slice(t === 1 ? i + 1 : i));
        return { before: before, after: after, spot: m };
      }
      run += seg;
    }
    var end = line[line.length - 1];
    return { before: line.slice(), after: [end], spot: end };
  }
  function nearLine(boat, line, maxNm) {
    var a = RL.along(pairs(line), [boat.lat, boat.lon]);
    return { ok: a.off <= (maxNm || NEAR_NM), off: a.off, at: a.at };
  }
  function mark(name, p) { return { id: name === CHANGED_NAME ? 'changed' : 'direct', name: name, lat: p.lat, lon: p.lon, stream: RL.inStreamBox(p.lat, p.lon) }; }
  function atOf(line, p) { return RL.along(pairs(line), [p.lat, p.lon]).at; }
  // The part of the route ahead of the boat, starting at the spot beside it.
  function fromBoat(route, boat) {
    var a = RL.along(pairs(route.line), [boat.lat, boat.lon]);
    var sp = splitAt(route.line, a.at);
    if (sp.after.length < 2 || lengthNm(sp.after) < TINY_NM) return null;
    // A direct leg's mark stays even when its spot is beside the boat (review 5).
    var ahead = route.points.filter(function (p) { return atOf(route.line, p) > a.at + (p.name === DIRECT_NAME ? -TINY_NM : TINY_NM); });
    return { name: route.name, dest: route.dest, points: [mark(CHANGED_NAME, sp.spot)].concat(ahead), line: sp.after };
  }
  // A spot off the route: the route up to its point nearest the spot, then one straight
  // leg to it (marked by a check point named DIRECT_NAME). null at LEG_MAX_NM or more.
  function directLeg(route, spot, maxNm) {
    var a = RL.along(pairs(route.line), [spot.lat, spot.lon]);
    if (!(a.off < (maxNm || LEG_MAX_NM))) return null;
    var sp = splitAt(route.line, a.at);
    var before = route.points.filter(function (p) { return atOf(route.line, p) < a.at - TINY_NM; });
    var end = { id: 'spot', name: String(spot.name).slice(0, 40), lat: spot.lat, lon: spot.lon, stream: RL.inStreamBox(spot.lat, spot.lon) };
    var points = before.concat([mark(DIRECT_NAME, sp.spot), end]);
    return { name: String(route.name || points[0].name).split(' to ')[0] + ' to ' + end.name,
             dest: end.name, points: points, line: sp.before.concat([{ lat: spot.lat, lon: spot.lon }]), legNm: a.off };
  }
  function capPoints(points) {
    return points.length <= POINTS_MAX ? points : [points[0]].concat(points.slice(points.length - (POINTS_MAX - 1)));
  }
  // Everything a whole-route change needs: the /v1/route body, the new times, the
  // trip's own copy (whole, this phone only) and the finish. { error: 'far' } when the
  // route doesn't pass within 2 nm of the boat; { error: 'home' } when Hide my home
  // would leave nothing to send.
  // o: { route, boat, now, speedKt, overdueMin, tripKey, id, cruiseKt, destName, hide: { centres, radiusNm } | null }
  function routeChange(o) {
    if (!nearLine(o.boat, o.route.line).ok) return { error: 'far' };
    var fb = fromBoat(o.route, o.boat);
    if (!fb) return { error: 'end' };          // the boat is at (or past) the end of this route
    fb.points = capPoints(fb.points);
    var send = fb;
    if (o.hide) {
      send = cutNearHome(fb.points, fb.line, o.hide.centres, o.hide.radiusNm);
      if (!send) return { error: 'home' };
      send = { points: capPoints(send.points), line: send.line };   // the cut can add Start and Finish (review 1)
    }
    var planned = Math.ceil((o.now + lengthNm(fb.line) / o.speedKt * HOUR) / MIN) * MIN;
    var overdue = Math.max(o.now + 30 * MIN, Math.ceil((planned + (o.overdueMin || 80) * MIN) / MIN) * MIN);
    var route = { name: String(fb.name).slice(0, 40), points: pointsForSend(send.points), line: lineForSend(send.line),
                  dest: String(o.destName || fb.dest).slice(0, 40) };
    if (o.cruiseKt) route.cruiseKt = o.cruiseKt;
    var last = fb.points[fb.points.length - 1];
    return {
      body: { tripKey: o.tripKey, id: o.id, t: o.now, route: route, plannedArrival: planned, overdueAt: overdue },
      plannedArrival: planned, overdueAt: overdue, finish: { lat: last.lat, lon: last.lon },
      copy: copyOf({ id: 'chg-' + o.id, name: fb.name, points: fb.points.map(function (p, i) {
        return { id: p.id || 'p' + (i + 1), name: p.name, lat: p.lat, lon: p.lon, stream: !!p.stream }; }), line: fb.line })
    };
  }

  return { forRoute: forRoute, copyOf: copyOf, fromCopy: fromCopy, cutNearHome: cutNearHome,
           lineForSend: lineForSend, pointsForSend: pointsForSend,
           nearLine: nearLine, fromBoat: fromBoat, directLeg: directLeg, routeChange: routeChange,
           lengthNm: lengthNm, distNm: RL.distNm, CHANGED_NAME: CHANGED_NAME, DIRECT_NAME: DIRECT_NAME, LEG_MAX_NM: LEG_MAX_NM };
})();
if (typeof module !== 'undefined') module.exports = LiveRoute;
