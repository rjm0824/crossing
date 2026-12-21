// ---------- Where to: the logic behind the sheet (routes design, build step 4) ----------
// Search, Recent, the groups in the sheet, the words under each route, and
// saving the captain's choice. No screen code here (that is where-to.js), so
// it runs in the Node tests. Planning aid, not for navigation.
var WhereTo = (function () {
  'use strict';

  var RECENT_KEY = 'cx:beta:recent', SETUP_KEY = 'cx:beta:setup', PICK_KEY = 'cx:beta:pick';
  var RECENT_MAX = 5, NEAR_NM = 15;   // trip-events.js HOME_PORT_NM
  var EMPTY_TEXT = 'No ready-made route to there yet. Load a route file or draw one.';
  var YOURS_TEXT = 'Your route. Not checked by Crossing.';
  var MSG_FULL = "Your phone's storage for this app is full. Delete a saved route or a past trip, then try again.";
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function storeOf(store) { return store || localStorage; }
  function readJSON(store, key) {
    try { var raw = storeOf(store).getItem(key); return raw == null ? null : JSON.parse(raw); } catch (e) { return null; }
  }
  function writeJSON(store, key, value) {
    try { storeOf(store).setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  function distNm(a, b) {
    var R = 3440.065, rad = function (d) { return d * Math.PI / 180; };
    var dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    var x = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.pow(Math.sin(dLon / 2), 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  // ---- Recent: up to 5 { id, dir, t }, newest first, one per id and direction ----
  function recentRaw(store) {
    var r = readJSON(store, RECENT_KEY);
    return Array.isArray(r) ? r.filter(function (x) { return x && typeof x.id === 'string' && (x.dir === 'over' || x.dir === 'home'); }) : [];
  }
  function addRecent(id, dir, now, store) {
    var d = dir === 'home' ? 'home' : 'over';
    var list = recentRaw(store).filter(function (x) { return !(x.id === id && x.dir === d); });
    list.unshift({ id: id, dir: d, t: now });
    return writeJSON(store, RECENT_KEY, list.slice(0, RECENT_MAX));
  }
  // resolve(id) gives the route, or null if it is gone (then the entry is skipped).
  function recentList(resolve, store) {
    return recentRaw(store).map(function (x) {
      var r = resolve(x.id);
      return r ? { id: x.id, dir: x.dir, t: x.t, route: r } : null;
    }).filter(Boolean);
  }

  // ---- Search: route names, check-point names and other names (aka) ----
  function matches(route, q) {
    var hay = [route.name].concat((route.points || []).map(function (p) { return p.name; }), route.aka || []);
    return hay.some(function (s) { return String(s || '').toLowerCase().indexOf(q) !== -1; });
  }
  function search(query, routes) {
    var q = String(query || '').trim().toLowerCase();
    return q ? routes.filter(function (r) { return matches(r, q); }) : routes.slice();
  }

  function nearFrom(route, homePort) {
    if (!homePort || !route || !route.points || !route.points.length) return true;
    return distNm(route.points[0], homePort) <= NEAR_NM;
  }

  // opts: { query, homePort, ready: [routes], mine: [routes], resolve(id), store }
  function sections(opts) {
    var q = String(opts.query || '').trim();
    var mine = search(q, opts.mine || []);
    var ready = search(q, (opts.ready || []).filter(function (r) { return nearFrom(r, opts.homePort); }));
    var recent = q ? [] : recentList(opts.resolve, opts.store);
    return { recent: recent, mine: mine, ready: ready, empty: !!q && !mine.length && !ready.length };
  }

  // ---- Words under each route ----
  function shortDate(ms) {
    try {
      return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
    } catch (e) { var d = new Date(ms); return MONTHS[d.getMonth()] + ' ' + d.getDate(); }
  }
  function sourceText(saved) {
    var s = saved || {};
    if (s.source === 'drawn') return 'Drawn on the map';
    if (s.source === 'copy') return 'A copy of ' + (s.copyOf || 'a ready-made route');
    if (s.source === 'shared') return 'Shared as check points';
    return 'Loaded ' + shortDate(s.createdAt || Date.now()) + ' from ' + (s.file || 'a GPX file');
  }
  function longDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : String(iso || '');
  }
  function checkText(route) {
    var c = route && !route.mine && route.checked;
    // "Captain-checked" (RJ, Dec 21): says where a ready-made route came from; it is not a promise about the route.
    return c ? 'Captain-checked: ' + (c.how || 'run on a real crossing') + ', ' + longDate(c.date) : YOURS_TEXT;
  }

  // ---- Saving the choice: setup.route = { id, dir }, then Recent ----
  function useRoute(id, dir, now, store) {
    var d = dir === 'home' ? 'home' : 'over';
    var su = readJSON(store, SETUP_KEY);
    // No setup on this phone yet: keep the pick on its own (review #4), so the setup offer still comes.
    var ok = su && typeof su === 'object'
      ? writeJSON(store, SETUP_KEY, Object.assign(su, { route: { id: id, dir: d } }))
      : writeJSON(store, PICK_KEY, { id: id, dir: d });
    if (!ok) return { ok: false, message: MSG_FULL };
    addRecent(id, d, now, store);
    return { ok: true };
  }

  return { RECENT_KEY: RECENT_KEY, EMPTY_TEXT: EMPTY_TEXT, YOURS_TEXT: YOURS_TEXT, NEAR_NM: NEAR_NM,
           addRecent: addRecent, recentList: recentList, search: search, nearFrom: nearFrom, sections: sections,
           sourceText: sourceText, checkText: checkText, useRoute: useRoute, distNm: distNm };
})();
if (typeof module !== 'undefined') module.exports = WhereTo;

// ---- Shared helpers for the sheet (routes step 4) ----
(function (W) {
  'use strict';
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }
  // A route's line as [[lat, lon], ...], from routes.js's track.
  function lineOf(route) {
    var t = route && route.track && route.track.length >= 2 ? route.track : (route && route.points) || [];
    return t.map(function (p) { return Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lon]; });
  }
  function lengthNm(route) {
    var l = lineOf(route), n = 0;
    for (var i = 1; i < l.length; i++) n += W.distNm({ lat: l[i - 1][0], lon: l[i - 1][1] }, { lat: l[i][0], lon: l[i][1] });
    return n;
  }
  // "From Palm Beach Inlet · 168 nm" (or reversed: from the far end, or from the trip home's own start).
  function ends(route, dir) {
    var p = route.points || [], a = p[0] ? p[0].name : 'Start', b = p.length ? p[p.length - 1].name : 'Finish';
    if (dir === 'home') return { from: (route.home && route.home.from) || b, to: a };
    return { from: a, to: b };
  }
  function summary(route, dir) {
    return 'From ' + ends(route, dir).from + ' \u00b7 ' + Math.round(lengthNm(route)) + ' nm';
  }
  // "about 6 h 10 at 28 kt" and "about 140 gal", when the boat's speed and burn are set.
  function timeFuel(nm, boat) {
    var kt = boat && +boat.cruiseKt, gph = boat && +boat.burnGph, out = { time: '', fuel: '' };
    if (kt > 0) {
      var mins = Math.round(nm / kt * 60), h = Math.floor(mins / 60), m = mins % 60;
      out.time = 'about ' + (h ? h + ' h ' + (m < 10 ? '0' : '') + m : m + ' min') + ' at ' + kt + ' kt';
      if (gph > 0) out.fuel = 'about ' + Math.round(nm / kt * gph) + ' gal';
    }
    return out;
  }
  // A GPX file of the route, the same shape map.js writes: check points as wpt, the line as rte.
  function gpxOf(route) {
    var wps = (route.points || []).map(function (p) { return '<wpt lat="' + p.lat + '" lon="' + p.lon + '"><name>' + esc(p.name) + '</name></wpt>'; }).join('\n');
    var pts = lineOf(route).map(function (p, i) { return '  <rtept lat="' + p[0] + '" lon="' + p[1] + '"><name>GNO' + ('00' + (i + 1)).slice(-3) + '</name></rtept>'; }).join('\n');
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Crossing" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      wps + '\n<rte><name>' + esc(route.name) + '</name>\n' + pts + '\n</rte>\n</gpx>\n';
  }
  function fileName(name) { return (String(name || 'route').replace(/[^A-Za-z0-9 _-]+/g, ' ').trim().replace(/\s+/g, '-') || 'route') + '.gpx'; }
  W.esc = esc; W.lineOf = lineOf; W.lengthNm = lengthNm; W.ends = ends; W.summary = summary;
  W.timeFuel = timeFuel; W.gpxOf = gpxOf; W.fileName = fileName;
})(WhereTo);
// The pick list for a file with several routes: name, length and number of points.
WhereTo.choiceRows = function (choices) {
  return (choices || []).map(function (c) {
    return { name: c.name, nm: Math.round(WhereTo.lengthNm({ track: c.line })), points: c.line.length };
  });
};
