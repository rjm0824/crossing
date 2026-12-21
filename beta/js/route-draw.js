// ---------- One look for a route on a map (routes design, build step 4b) ----------
// "On the map": the line in one colour, Gulf Stream stretches in the Stream
// colour (look.css --stream), a start mark (round), a finish mark (square)
// and a small dot at each check point, nowhere else. Used by the Where to
// preview. stretches() has no map code, so it runs in the Node tests.
// A stretch between two check points is Stream when both ends are marked
// Stream. Planning aid, not for navigation.
var RouteDraw = (function () {
  'use strict';
  var RL = (typeof module !== 'undefined' && typeof require === 'function') ? require('./route-line.js') : RouteLine;

  function asLine(route) {
    var t = route && route.track && route.track.length >= 2 ? route.track : (route && route.points) || [];
    return t.map(function (p) { return Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lon]; });
  }
  // The line cut into runs: [{ stream: bool, line: [[lat, lon], ...] }], neighbours sharing their end point.
  function stretches(line, points) {
    if (!line || line.length < 2) return [];
    var cps = (points || []).map(function (p) { return { at: RL.along(line, [p.lat, p.lon]).at, stream: !!p.stream }; })
      .sort(function (a, b) { return a.at - b.at; });
    function streamAt(nm) {
      for (var k = 0; k + 1 < cps.length; k++) if (nm >= cps[k].at && nm <= cps[k + 1].at) return cps[k].stream && cps[k + 1].stream;
      return false;
    }
    var out = [], run = 0, cur = null;
    for (var i = 1; i < line.length; i++) {
      var seg = RL.distNm(line[i - 1], line[i]), mid = run + seg / 2, s = streamAt(mid);
      if (!cur || cur.stream !== s) { cur = { stream: s, line: [line[i - 1]] }; out.push(cur); }
      cur.line.push(line[i]);
      run += seg;
    }
    return out;
  }
  function add(map, route) {
    var g = L.layerGroup().addTo(map), pts = route.points || [];
    stretches(asLine(route), pts).forEach(function (s) {
      L.polyline(s.line, { className: s.stream ? 'rd-line rd-stream' : 'rd-line', weight: 5, lineCap: 'round', interactive: false }).addTo(g);
    });
    pts.forEach(function (p, i) {
      if (i === 0 || i === pts.length - 1) return;
      L.circleMarker([p.lat, p.lon], { radius: 4, className: 'rd-dot', interactive: false }).addTo(g);
    });
    if (pts.length) {
      var a = pts[0], b = pts[pts.length - 1];
      L.circleMarker([a.lat, a.lon], { radius: 8, className: 'rd-start', interactive: false }).addTo(g);
      L.marker([b.lat, b.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'rd-finish', iconSize: [16, 16] }) }).addTo(g);
    }
    return g;
  }
  return { stretches: stretches, add: add };
})();
if (typeof module !== 'undefined') module.exports = RouteDraw;
