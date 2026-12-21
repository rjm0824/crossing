// ---------- My routes (routes design, build step 1) ----------
// The captain's saved routes, kept on this phone only under cx:beta:routes:
//   { v: 1, moved: true?, routes: [ { id, name, source, file, createdAt, line, points } ] }
// line is packed (encoded polyline, 5 decimals, up to 1,000 points);
// points are the 2 to 30 check points { name, lat, lon, stream }.
// Up to 50 routes. A save that does not fit says so and keeps what was there.
// Needs RouteLine (route-line.js). Planning aid, not for navigation.
var MyRoutes = (function () {
  'use strict';

  var RL = (typeof module !== 'undefined' && typeof require === 'function')
    ? require('./route-line.js') : RouteLine;

  var KEY = 'cx:beta:routes';
  var MAX = 50, LINE_MAX = 1000, POINTS_MAX = 30, NAME_MAX = 30;
  var MSG_LIMIT = 'You have 50 saved routes. Delete one to save this.';
  var MSG_FULL = "Your phone's storage for this app is full. Delete a saved route or a past trip, then try again.";

  function storeOf(store) { return store || localStorage; }

  function load(store) {
    try {
      var d = JSON.parse(storeOf(store).getItem(KEY) || 'null');
      if (d && d.v === 1 && Array.isArray(d.routes)) return d;
    } catch (e) { /* unreadable: start fresh */ }
    return { v: 1, routes: [] };
  }

  // One write; false (never an error) when the phone refuses it.
  function write(data, store) {
    try { storeOf(store).setItem(KEY, JSON.stringify(data)); return true; }
    catch (e) { return false; }
  }

  function cleanName(n, fallback) { return String(n || fallback || '').trim().slice(0, NAME_MAX) || fallback; }

  function cleanPoints(points) {
    return (points || []).filter(function (p) { return p && isFinite(p.lat) && isFinite(p.lon); })
      .slice(0, POINTS_MAX)
      .map(function (p) { return { name: cleanName(p.name, 'Point'), lat: +p.lat, lon: +p.lon, stream: !!p.stream }; });
  }

  function newId(routes) {
    var base = 'r' + Date.now().toString(36), id = base, n = 0;
    while (routes.some(function (r) { return r.id === id; })) id = base + (++n).toString(36);
    return id;
  }

  function list(store) {
    return load(store).routes.slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
  }

  function get(id, store) {
    return load(store).routes.filter(function (r) { return r.id === id; })[0] || null;
  }

  function lineOf(saved) { return saved && saved.line ? RL.decode(saved.line) : []; }

  function add(data, entry, store) {
    if (data.routes.length >= MAX) return { ok: false, reason: 'limit', message: MSG_LIMIT };
    var next = { v: 1, moved: data.moved, routes: data.routes.concat([entry]) };
    if (!next.moved) delete next.moved;
    if (!write(next, store)) return { ok: false, reason: 'full', message: MSG_FULL };
    return { ok: true, id: entry.id };
  }

  function save(route, store) {
    var data = load(store);
    var line = RL.thin(RL.dedupe(route.line || []), LINE_MAX);
    return add(data, {
      id: newId(data.routes), name: cleanName(route.name, 'My route'), source: route.source || 'file',
      file: route.file || null, copyOf: route.copyOf ? String(route.copyOf).trim().slice(0, 60) : null, createdAt: Date.now(), line: RL.encode(line), points: cleanPoints(route.points)
    }, store);
  }

  function change(id, fn, store) {
    var data = load(store), hit = false;
    data.routes = fn(data.routes, function () { hit = true; });
    return hit && write(data, store);
  }

  function rename(id, name, store) {
    return change(id, function (routes, found) {
      return routes.map(function (r) {
        if (r.id !== id) return r;
        found(); return Object.assign({}, r, { name: cleanName(name, r.name), edited: true });
      });
    }, store);
  }

  // Change points (routes step 4, review #2): new points and line under the same id, so the
  // setup, Recent and trips that name it keep working, and the 50-route limit doesn't apply.
  function update(id, route, store) {
    var line = RL.thin(RL.dedupe(route.line || []), LINE_MAX);
    var ok = change(id, function (routes, found) {
      return routes.map(function (r) {
        if (r.id !== id) return r;
        found();
        return Object.assign({}, r, { name: cleanName(route.name, r.name), line: RL.encode(line), points: cleanPoints(route.points), edited: true });
      });
    }, store);
    return ok ? { ok: true, id: id } : { ok: false, reason: 'full', message: MSG_FULL };
  }

  function remove(id, store) {
    return change(id, function (routes, found) {
      return routes.filter(function (r) { if (r.id === id) { found(); return false; } return true; });
    }, store);
  }

  // Once: the route drawn in Setup (setup.myRoute) becomes saved route "mine".
  // setup.myRoute itself is left as it is.
  // Until "mine" is changed in My routes (renamed: edited true), it follows later
  // edits to the drawn route, because Setup keeps drawing there until step 4.
  function moveOldRoute(setup, store) {
    var data = load(store);
    var m = setup && setup.myRoute, pts = cleanPoints(m && m.points);
    if (data.moved) {
      var mine = data.routes.filter(function (r) { return r && r.id === 'mine' && r.source === 'drawn' && !r.edited; })[0];
      if (!mine || pts.length < 2) return false;
      var line = RL.encode(pts.map(function (p) { return [p.lat, p.lon]; })), name = cleanName(m.name, 'My route');
      if (mine.line === line && mine.name === name && JSON.stringify(mine.points) === JSON.stringify(pts)) return false;
      mine.line = line; mine.name = name; mine.points = pts;
      return write(data, store);
    }
    if (pts.length < 2 || data.routes.some(function (r) { return r.id === 'mine'; })) {
      if (pts.length >= 2) { data.moved = true; write(data, store); }
      return false;
    }
    data.moved = true;
    var r = add(data, {
      id: 'mine', name: cleanName(m.name, 'My route'), source: 'drawn', file: null, createdAt: Date.now(),
      line: RL.encode(pts.map(function (p) { return [p.lat, p.lon]; })), points: pts
    }, store);
    return r.ok;
  }

  return { KEY: KEY, MAX: MAX, list: list, get: get, lineOf: lineOf, save: save, update: update,
           rename: rename, remove: remove, moveOldRoute: moveOldRoute };
})();
// On each page that loads this file: move the old drawn route in, once.
if (typeof window !== 'undefined') {
  try { MyRoutes.moveOldRoute(JSON.parse(localStorage.getItem('cx:beta:setup') || 'null')); } catch (e) { /* never block the page */ }
}
if (typeof module !== 'undefined') module.exports = MyRoutes;
