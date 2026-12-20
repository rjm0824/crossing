// ---------- Load a route file (routes design, build step 1) ----------
// Reads a GPX file's text (from a plotter, a phone app or our own export) into
// choices the captain can pick from, and turns one choice into a route:
// a line of up to 1,000 points plus 2 to 30 check points. Nothing leaves the phone.
// A small reader of its own (no DOMParser) so Node tests run the same code.
// Needs RouteLine (route-line.js). Planning aid, not for navigation.
var GpxImport = (function () {
  'use strict';

  var RL = (typeof module !== 'undefined' && typeof require === 'function')
    ? require('./route-line.js') : RouteLine;

  var MAX_BYTES = 5 * 1024 * 1024;
  var STORE_MAX = 1000;
  var NEAR_LINE_NM = 0.25;
  var MSG_BIG = 'That file is too big to be a route.';
  var MSG_NOT = "This doesn't look like a route file. Plotters save routes as GPX.";
  var MSG_JOINED = 'We joined these waypoints in the order they were saved. Check the line.';

  function isAutoName(n) {
    n = String(n || '').trim();
    return /^(GNO|WPT|RTE|TRK|PT)\s*\d+$/i.test(n) || /^\d+$/.test(n);
  }

  function text(s) {
    s = s.trim();
    var c = /^<!\[CDATA\[([\s\S]*?)\]\]>$/.exec(s);
    if (c) return c[1].trim();
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); })
            .replace(/&amp;/g, '&').trim();
  }

  function nameOf(body) {
    var m = /<name\b[^>]*>([\s\S]*?)<\/name>/i.exec(body || '');
    return m ? text(m[1]) : '';
  }

  function attr(attrs, key) {
    var m = new RegExp('\\b' + key + '\\s*=\\s*(["\'])([^"\']*)\\1', 'i').exec(attrs);
    return m ? parseFloat(m[2]) : NaN;
  }

  // Every <tag ...>...</tag> or <tag .../> inside s, as { lat, lon, name }.
  function points(s, tag) {
    var re = new RegExp('<' + tag + '\\b([^>]*?)(?:/>|>([\\s\\S]*?)</' + tag + '\\s*>)', 'gi'), out = [], m;
    while ((m = re.exec(s))) out.push({ lat: attr(m[1], 'lat'), lon: attr(m[1], 'lon'), name: nameOf(m[2]) });
    return out;
  }

  function blocks(s, tag) {
    var re = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '\\s*>', 'gi'), out = [], m;
    while ((m = re.exec(s))) out.push(m[1]);
    return out;
  }

  function realNames(pts) {
    return pts.filter(function (p) { return p.name && !isAutoName(p.name) && isFinite(p.lat) && isFinite(p.lon); })
              .map(function (p) { return { name: p.name, lat: p.lat, lon: p.lon }; });
  }

  function lineOf(pts) { return RL.dedupe(pts.map(function (p) { return [p.lat, p.lon]; })); }

  function read(src) {
    src = String(src || '');
    if (src.length > MAX_BYTES) return { ok: false, error: 'too_big', message: MSG_BIG };
    if (!/<gpx\b/i.test(src)) return { ok: false, error: 'not_gpx', message: MSG_NOT };
    var fileName = nameOf(src.replace(/<(rte|trk|wpt)\b[\s\S]*?<\/\1\s*>/gi, '')) || 'Route';
    var wpts = points(src.replace(/<(rte|trk)\b[\s\S]*?<\/\1\s*>/gi, ''), 'wpt');
    var choices = [];
    blocks(src, 'rte').forEach(function (b) {
      var pts = points(b, 'rtept'), line = lineOf(pts);
      var own = nameOf(b.replace(/<rtept\b[\s\S]*?(?:\/>|<\/rtept\s*>)/gi, ''));
      var named = realNames(pts);
      // Loose waypoints only name a route whose own points have automatic names
      // (our own export: every line point is GNO001...). Otherwise a plotter's
      // fishing marks near the inlet would crowd out the captain's turning points.
      if (!named.length) realNames(wpts).forEach(function (w) {
        if (line.length < 2 || RL.along(line, [w.lat, w.lon]).off > NEAR_LINE_NM) return;
        var dup = named.some(function (n) { return RL.distNm([n.lat, n.lon], [w.lat, w.lon]) < NEAR_LINE_NM; });
        if (!dup) named.push(w);
      });
      choices.push({ name: own || fileName, kind: 'rte', line: line, named: named, joined: false });
    });
    blocks(src, 'trk').forEach(function (b) {
      var own = nameOf(b.replace(/<trkseg\b[\s\S]*?<\/trkseg\s*>/gi, ''));
      choices.push({ name: own || fileName, kind: 'trk', line: lineOf(points(b, 'trkpt')), named: [], joined: false });
    });
    if (!choices.length && wpts.length) {
      choices.push({ name: fileName, kind: 'wpt', line: lineOf(wpts), named: realNames(wpts), joined: true });
    }
    choices = choices.filter(function (c) { return c.line.length >= 2; });
    if (!choices.length) return { ok: false, error: 'empty', message: MSG_NOT };
    return { ok: true, choices: choices };
  }

  function toRoute(choice) {
    var line = RL.thin(RL.dedupe(choice.line), STORE_MAX);
    return { name: choice.name, line: line, points: RL.pickCheckPoints(line, choice.named),
             note: choice.joined ? MSG_JOINED : null };
  }

  return { read: read, toRoute: toRoute, isAutoName: isAutoName, MAX_BYTES: MAX_BYTES };
})();
if (typeof module !== 'undefined') module.exports = GpxImport;
