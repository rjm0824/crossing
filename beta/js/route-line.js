// ---------- Route line maths (routes design, build step 1) ----------
// Calculations only: no screen code, no saved data. A line is a list of [lat, lon].
// Length, thinning a long line to a set number of points, packing a line small
// (encoded polyline, 5 decimals), the Gulf Stream box and picking check points.
// Loaded as a plain script (defines the global RouteLine) and by Node for tests.
// Planning aid, not for navigation. The captain decides.
var RouteLine = (function () {
  'use strict';

  var R_NM = 3440.065;          // earth radius in nautical miles (as routes.js routeNm)
  var YD_PER_NM = 2025.37;
  var START_TOL_YD = 10;        // thinning starts at 10 yards, x1.5 per try
  var SAME_NM = 1 / 1852;       // points closer than 1 metre count as the same point

  function rad(d) { return d * Math.PI / 180; }

  function distNm(a, b) {
    var dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function lengthNm(line) {
    var t = 0;
    for (var i = 1; i < line.length; i++) t += distNm(line[i - 1], line[i]);
    return t;
  }

  function valid(p) {
    return p && isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  }

  function dedupe(line) {
    var out = [];
    (line || []).forEach(function (p) {
      if (!valid(p)) return;
      if (out.length && distNm(out[out.length - 1], p) < SAME_NM) return;
      out.push([p[0], p[1]]);
    });
    return out;
  }

  // Distance in yards from p to the stretch a-b, on a flat projection around a.
  function offYd(p, a, b) {
    var k = Math.cos(rad(a[0])) * 60 * YD_PER_NM, m = 60 * YD_PER_NM;
    var px = (p[1] - a[1]) * k, py = (p[0] - a[0]) * m;
    var bx = (b[1] - a[1]) * k, by = (b[0] - a[0]) * m;
    var len2 = bx * bx + by * by;
    var t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
    var dx = px - t * bx, dy = py - t * by;
    return Math.sqrt(dx * dx + dy * dy);
  }

  // Douglas-Peucker, without recursion so a 100,000-point track cannot overflow the stack.
  function simplify(line, tolYd) {
    var keep = new Array(line.length), stack = [[0, line.length - 1]];
    keep[0] = keep[line.length - 1] = true;
    while (stack.length) {
      var s = stack.pop(), first = s[0], last = s[1], best = 0, idx = -1;
      for (var i = first + 1; i < last; i++) {
        var d = offYd(line[i], line[first], line[last]);
        if (d > best) { best = d; idx = i; }
      }
      if (idx > 0 && best > tolYd) {
        keep[idx] = true;
        stack.push([first, idx], [idx, last]);
      }
    }
    return line.filter(function (_, i) { return keep[i]; });
  }

  function thin(line, maxCount) {
    if (line.length <= maxCount) return line;
    var tol = START_TOL_YD, out = simplify(line, tol);
    while (out.length > maxCount) { tol *= 1.5; out = simplify(line, tol); }
    return out;
  }

  function encNum(v, out) {
    v = v < 0 ? ~(v << 1) : (v << 1);
    while (v >= 0x20) { out.push(String.fromCharCode((0x20 | (v & 0x1f)) + 63)); v >>= 5; }
    out.push(String.fromCharCode(v + 63));
  }

  function encode(line) {
    var out = [], pLat = 0, pLon = 0;
    line.forEach(function (p) {
      var lat = Math.round(p[0] * 1e5), lon = Math.round(p[1] * 1e5);
      encNum(lat - pLat, out); encNum(lon - pLon, out);
      pLat = lat; pLon = lon;
    });
    return out.join('');
  }

  function decode(s) {
    var line = [], i = 0, lat = 0, lon = 0;
    function next() {
      var r = 0, sh = 0, b;
      do { b = s.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20);
      return (r & 1) ? ~(r >> 1) : (r >> 1);
    }
    while (i < s.length) {
      lat += next(); lon += next();
      line.push([lat / 1e5, lon / 1e5]);
    }
    return line;
  }


  // ---------- Gulf Stream box and check points ----------
  var NEAR_END_NM = 0.25;       // a named point this close to an end names that end
  var MAX_POINTS = 30, NAME_MAX = 30, EVERY_NM = 15, MIN_AUTO = 1, MAX_AUTO = 8;

  function inStreamBox(lat, lon) { return lon >= -80.1 && lon <= -79.3 && lat < 28; }

  // How far along the line (nm) the nearest spot to p is, and how far off it p sits.
  function along(line, p) {
    var best = { off: Infinity, at: 0 }, run = 0;
    for (var i = 1; i < line.length; i++) {
      var a = line[i - 1], b = line[i], seg = distNm(a, b);
      var k = Math.cos(rad(a[0]));
      var bx = (b[1] - a[1]) * k, by = b[0] - a[0], px = (p[1] - a[1]) * k, py = p[0] - a[0];
      var len2 = bx * bx + by * by;
      var t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
      var off = distNm(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      if (off < best.off) best = { off: off, at: run + t * seg };
      run += seg;
    }
    return best;
  }

  // The spot `nm` along the line.
  function pointAt(line, nm) {
    var run = 0;
    for (var i = 1; i < line.length; i++) {
      var seg = distNm(line[i - 1], line[i]);
      if (run + seg >= nm && seg > 0) {
        var t = (nm - run) / seg, a = line[i - 1], b = line[i];
        return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      }
      run += seg;
    }
    return line[line.length - 1];
  }

  function cp(name, lat, lon, stream) {
    return { name: String(name).slice(0, NAME_MAX), lat: lat, lon: lon,
             stream: typeof stream === 'boolean' ? stream : inStreamBox(lat, lon) };
  }

  // Start and finish always; the captain's named points in order along the line
  // (28 evenly spaced ones if there are more); with none, "Mile N" points every
  // 15 nm (1 to 8). 2 to 30 points in all.
  function pickCheckPoints(line, named) {
    var total = lengthNm(line), first = line[0], last = line[line.length - 1];
    var list = (named || []).filter(function (n) { return n && valid([n.lat, n.lon]) && n.name; })
      .map(function (n) { return { n: n, at: along(line, [n.lat, n.lon]).at }; });
    function nearest(end) {
      var best = null, bd = NEAR_END_NM;
      list.forEach(function (x) { var d = distNm(end, [x.n.lat, x.n.lon]); if (d <= bd) { bd = d; best = x; } });
      return best;
    }
    var s = nearest(first);
    if (s) list = list.filter(function (x) { return x !== s; });
    var f = nearest(last);
    if (f) list = list.filter(function (x) { return x !== f; });
    var start = s ? cp(s.n.name, first[0], first[1], s.n.stream) : cp('Start', first[0], first[1]);
    var finish = f ? cp(f.n.name, last[0], last[1], f.n.stream) : cp('Finish', last[0], last[1]);
    list.sort(function (a, b) { return a.at - b.at; });
    var mid;
    if (list.length) {
      var room = MAX_POINTS - 2;
      if (list.length > room) {
        var picked = [];
        for (var i = 0; i < room; i++) picked.push(list[Math.round(i * (list.length - 1) / (room - 1))]);
        list = picked;
      }
      mid = list.map(function (x) { return cp(x.n.name, x.n.lat, x.n.lon, x.n.stream); });
    } else {
      var n = Math.min(MAX_AUTO, Math.max(MIN_AUTO, Math.ceil(total / EVERY_NM)));
      mid = [];
      for (var j = 1; j <= n; j++) {
        var nm = total * j / (n + 1), p = pointAt(line, nm);
        mid.push(cp('Mile ' + Math.round(nm), p[0], p[1]));
      }
    }
    return [start].concat(mid, [finish]);
  }

  return { inStreamBox: inStreamBox, pickCheckPoints: pickCheckPoints, along: along,
           lengthNm: lengthNm, distNm: distNm, dedupe: dedupe, thin: thin, encode: encode, decode: decode };
})();
if (typeof module !== 'undefined') module.exports = RouteLine;
