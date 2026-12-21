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
      return { id: p.id, name: p.name, lat: p.lat, lon: p.lon, stream: !!p.stream };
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
      if (p.stream) o.stream = true;
      return o;
    });
  }

  return { forRoute: forRoute, copyOf: copyOf, fromCopy: fromCopy, cutNearHome: cutNearHome,
           lineForSend: lineForSend, pointsForSend: pointsForSend };
})();
if (typeof module !== 'undefined') module.exports = LiveRoute;
