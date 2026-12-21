// Where to logic (routes step 4). Run: node --test beta/test/where-to.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const WT = require('../js/where-to-data.js');
const MR = require('../js/my-routes.js');
const RL = require('../js/route-line.js');

function fakeStore(seed) {
  const m = new Map(Object.entries(seed || {}));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, _m: m };
}
const pt = (name, lat, lon, stream) => ({ name, lat, lon, stream: !!stream });
const route = (id, name, points, extra) => Object.assign({ id, name, points, track: points.map(p => ({ lat: p.lat, lon: p.lon })), ready: true }, extra || {});
const ABACO = route('abaco', 'West Palm → Abaco via Green Turtle',
  [pt('Palm Beach Inlet', 26.7722, -80.0301, true), pt('Whale Cay Passage', 26.74, -77.19), pt('Green Turtle Cay', 26.77, -77.33)],
  { aka: ['GTC', 'Green Turtle'], checked: { by: 'captain', how: 'run on a real crossing', date: '2026-08-14' } });
const BIMINI = route('r1', 'Bimini run', [pt('Government Cut', 25.7625, -80.1265), pt('Alice Town', 25.726, -79.298)],
  { mine: true, source: 'file', file: 'bimini.gpx', createdAt: Date.UTC(2026, 11, 20, 15) });

test('addRecent keeps 5, newest first, one per id and direction', () => {
  const s = fakeStore();
  ['a', 'b', 'c', 'd', 'e', 'f'].forEach((id, i) => WT.addRecent(id, 'over', 1000 + i, s));
  let r = JSON.parse(s.getItem('cx:beta:recent'));
  assert.strictEqual(r.length, 5);
  assert.strictEqual(r[0].id, 'f');
  WT.addRecent('c', 'over', 2000, s);
  r = JSON.parse(s.getItem('cx:beta:recent'));
  assert.deepStrictEqual(r.map(x => x.id), ['c', 'f', 'e', 'd', 'b']);
  WT.addRecent('c', 'home', 3000, s);
  r = JSON.parse(s.getItem('cx:beta:recent'));
  assert.deepStrictEqual(r.slice(0, 2).map(x => x.id + '/' + x.dir), ['c/home', 'c/over']);
});

test('recentList drops a route that no longer resolves', () => {
  const s = fakeStore();
  WT.addRecent('abaco', 'over', 1, s);
  WT.addRecent('gone', 'over', 2, s);
  const list = WT.recentList(id => (id === 'abaco' ? ABACO : null), s);
  assert.deepStrictEqual(list.map(x => x.id), ['abaco']);
  assert.strictEqual(list[0].route.name, ABACO.name);
});

test('recentList reads a broken store as empty', () => {
  assert.deepStrictEqual(WT.recentList(() => ABACO, fakeStore({ 'cx:beta:recent': '{nope' })), []);
});

test('search matches names, check points and aka', () => {
  const all = [ABACO, BIMINI];
  assert.deepStrictEqual(WT.search('gtc', all).map(r => r.id), ['abaco']);
  assert.deepStrictEqual(WT.search('WHALE', all).map(r => r.id), ['abaco']);
  assert.deepStrictEqual(WT.search('alice', all).map(r => r.id), ['r1']);
  assert.deepStrictEqual(WT.search('zzz', all), []);
  assert.strictEqual(WT.search('  ', all).length, 2);
});

test('nearFrom uses 15 nm', () => {
  const home = { lat: 26.7722, lon: -80.0301 };
  const at = nm => route('x', 'x', [pt('S', 26.7722 + nm / 60, -80.0301), pt('F', 25, -79)]);
  assert.strictEqual(WT.nearFrom(at(14), home), true);
  assert.strictEqual(WT.nearFrom(at(16), home), false);
  assert.strictEqual(WT.nearFrom(at(16), null), true);
});

test('sections: Recent, My routes and Ready-made; a search with no match says empty', () => {
  const s = fakeStore();
  WT.addRecent('abaco', 'home', 5, s);
  const resolve = id => [ABACO, BIMINI].find(r => r.id === id) || null;
  const sec = WT.sections({ query: '', homePort: null, ready: [ABACO], mine: [BIMINI], resolve, store: s });
  assert.deepStrictEqual(sec.recent.map(x => x.id + '/' + x.dir), ['abaco/home']);
  assert.deepStrictEqual(sec.mine.map(r => r.id), ['r1']);
  assert.deepStrictEqual(sec.ready.map(r => r.id), ['abaco']);
  assert.strictEqual(sec.empty, false);
  const none = WT.sections({ query: 'zzz', homePort: null, ready: [ABACO], mine: [BIMINI], resolve, store: s });
  assert.strictEqual(none.empty, true);
  assert.strictEqual(none.recent.length, 0);
  assert.strictEqual(WT.EMPTY_TEXT, 'No ready-made route to there yet. Load a route file or draw one.');
});

test('sections: ready-made routes far from the home port are left out', () => {
  const far = { lat: 30, lon: -81 };
  const sec = WT.sections({ query: '', homePort: far, ready: [ABACO], mine: [BIMINI], resolve: () => null, store: fakeStore() });
  assert.strictEqual(sec.ready.length, 0);
  assert.strictEqual(sec.mine.length, 1);   // My routes always show
});

test('sourceText words', () => {
  const t = Date.UTC(2026, 11, 20, 15);
  assert.strictEqual(WT.sourceText({ source: 'file', file: null, createdAt: t }), 'Loaded Dec 20 from a GPX file');
  assert.strictEqual(WT.sourceText({ source: 'file', file: 'bimini.gpx', createdAt: t }), 'Loaded Dec 20 from bimini.gpx');
  assert.strictEqual(WT.sourceText({ source: 'drawn', createdAt: t }), 'Drawn on the map');
  assert.strictEqual(WT.sourceText({ source: 'copy', copyOf: 'West Palm → Abaco', createdAt: t }), 'A copy of West Palm → Abaco');
  assert.strictEqual(WT.sourceText({ source: 'shared', createdAt: t }), 'Shared as check points');
});

test('checkText: ready-made with a stamp, and your own route', () => {
  assert.strictEqual(WT.checkText(ABACO), 'Captain-checked: run on a real crossing, Aug 14, 2026');
  assert.strictEqual(WT.checkText(BIMINI), 'Your route. Not checked by Crossing.');
});

test('useRoute keeps the rest of the setup and adds to Recent', () => {
  const s = fakeStore({ 'cx:beta:setup': JSON.stringify({ boat: { name: 'Goof' }, route: { id: 'abaco' } }) });
  const r = WT.useRoute('r1', 'home', 9, s);
  assert.strictEqual(r.ok, true);
  const su = JSON.parse(s.getItem('cx:beta:setup'));
  assert.deepStrictEqual(su.boat, { name: 'Goof' });
  assert.deepStrictEqual(su.route, { id: 'r1', dir: 'home' });
  assert.strictEqual(JSON.parse(s.getItem('cx:beta:recent'))[0].id, 'r1');
});

test('useRoute with no setup yet saves only the route; a failed write says so', () => {
  const s = fakeStore();
  assert.strictEqual(WT.useRoute('abaco', 'home', 1, s).ok, true);
  // Review #4: no setup is made (the setup offer must still come); the pick is kept on its own.
  assert.strictEqual(s.getItem('cx:beta:setup'), null);
  assert.deepStrictEqual(JSON.parse(s.getItem('cx:beta:pick')), { id: 'abaco', dir: 'home' });
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  const r = WT.useRoute('abaco', 'over', 1, full);
  assert.strictEqual(r.ok, false);
  assert.match(r.message, /storage for this app is full/);
});

// ---- routes.js: ready routes carry a checked stamp (spec, "Ready-made routes") ----
function loadRoutes() {
  const ctx = {
    WP_OUT: [{ id: 'inlet', name: 'Palm Beach Inlet', lat: 26.7722, lon: -80.0301, ocean: false }, { id: 'gtc', name: 'Green Turtle Cay', lat: 26.77, lon: -77.33, ocean: false }],
    TRACK_OUT: [{ lat: 26.7722, lon: -80.0301 }, { lat: 26.77, lon: -77.33 }], NOAA_TIDE_STATION: '8722670',
    MyRoutes: { get: () => null, lineOf: MR.lineOf }, RouteLine: RL, location: { search: '' }, URLSearchParams
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'routes.js'), 'utf8'), ctx);
  return ctx;
}
test('every ready route has a checked stamp; Abaco answers to GTC', () => {
  const ctx = loadRoutes();
  const routes = vm.runInContext('ROUTES', ctx);
  routes.filter(r => r.ready).forEach(r => {
    assert.ok(r.checked && r.checked.by && r.checked.date && r.checked.how, r.id + ' needs a checked stamp');
  });
  const abaco = routes.find(r => r.id === 'abaco');
  assert.ok(abaco.aka.indexOf('GTC') !== -1);
});
test('a My routes entry keeps where it came from', () => {
  const s = fakeStore();
  const id = MR.save({ name: 'Copy', source: 'copy', copyOf: 'West Palm → Abaco', line: [[26, -80], [26.5, -79.5]],
    points: [pt('A', 26, -80), pt('B', 26.5, -79.5)] }, s).id;
  const saved = MR.get(id, s);
  assert.strictEqual(saved.copyOf, 'West Palm → Abaco');
  const ctx = loadRoutes();
  ctx.MyRoutes = { get: () => saved, lineOf: MR.lineOf };
  const r = ctx.routeFromMyRoutes(id);
  assert.strictEqual(r.source, 'copy');
  assert.strictEqual(r.copyOf, 'West Palm → Abaco');
  assert.strictEqual(typeof r.createdAt, 'number');
});

test('summary, time and fuel, and the trip home starts where the route says', () => {
  assert.match(WT.summary(BIMINI, 'over'), /^From Government Cut · \d+ nm$/);
  assert.match(WT.summary(BIMINI, 'home'), /^From Alice Town/);
  const ab = Object.assign({}, ABACO, { home: { from: 'Guana Cay' } });
  assert.match(WT.summary(ab, 'home'), /^From Guana Cay/);
  assert.deepStrictEqual(WT.timeFuel(56, { cruiseKt: 28, burnGph: 30 }), { time: 'about 2 h 00 at 28 kt', fuel: 'about 60 gal' });
  assert.deepStrictEqual(WT.timeFuel(14, { cruiseKt: 28 }), { time: 'about 30 min at 28 kt', fuel: '' });
  assert.deepStrictEqual(WT.timeFuel(14, null), { time: '', fuel: '' });
});
test('gpxOf writes a file our own reader loads back', () => {
  const GI = require('../js/gpx-import.js');
  const r = route('r2', 'Bimini & back', [pt('Government Cut', 25.7625, -80.1265), pt('Mid', 25.74, -79.7, true), pt('Alice Town', 25.726, -79.298)]);
  const back = GI.read(WT.gpxOf(r));
  assert.strictEqual(back.ok, true);
  assert.strictEqual(back.choices[0].name, 'Bimini & back');
  assert.deepStrictEqual(back.choices[0].named.map(p => p.name), ['Government Cut', 'Mid', 'Alice Town']);
  assert.strictEqual(WT.fileName('Bimini & back!'), 'Bimini-back.gpx');
});
test('choiceRows lists name, nm and points', () => {
  const GI = require('../js/gpx-import.js');
  const rows = WT.choiceRows(GI.read(fs.readFileSync(path.join(__dirname, 'gpx', 'two-routes.gpx'), 'utf8')).choices);
  assert.strictEqual(rows.length, 2);
  rows.forEach(r => { assert.ok(r.name); assert.ok(r.nm >= 0); assert.ok(r.points >= 2); });
});

// ---- Task 3: Load a route file ----
const GI = require('../js/gpx-import.js');
const gpxFile = f => fs.readFileSync(path.join(__dirname, 'gpx', f), 'utf8');
test('choiceRows lists all twelve routes of a file', () => {
  const r = GI.read(gpxFile('many-routes.gpx'));
  assert.strictEqual(WT.choiceRows(r.choices).length, 12);
  assert.strictEqual(WT.choiceRows(r.choices)[0].name, 'Route A');
});
test("RJ's Abaco file loads as one route from Palm Beach Inlet to Green Turtle", () => {
  const r = GI.read(gpxFile('rj-garmin-abaco.gpx'));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.choices.length, 1);
  const route = GI.toRoute(r.choices[0]);
  const first = route.line[0], last = route.line[route.line.length - 1];
  assert.ok(WT.distNm({ lat: first[0], lon: first[1] }, { lat: 26.7722, lon: -80.0301 }) < 0.5, 'starts at the inlet');
  assert.ok(WT.distNm({ lat: last[0], lon: last[1] }, { lat: 26.77, lon: -77.33 }) < 0.5, 'ends at Green Turtle');
  const nm = WT.lengthNm({ track: route.line });
  assert.ok(Math.abs(nm - 153) < 5, 'length ' + nm);
  assert.deepStrictEqual([route.points[0].name, route.points[route.points.length - 1].name], ['Start', 'Finish']);
});
test('a 2,000-point route saves at 1,000 or fewer, and the 51st save is refused', () => {
  const line = Array.from({ length: 2000 }, (_, i) => '<rtept lat="' + (26 + i * 0.0005).toFixed(5) + '" lon="' + (-80 + Math.sin(i / 40) * 0.02).toFixed(5) + '"/>').join('');
  const route = GI.toRoute(GI.read('<gpx><rte><name>Long</name>' + line + '</rte></gpx>').choices[0]);
  const s = fakeStore();
  const res = MR.save({ name: route.name, source: 'file', line: route.line, points: route.points }, s);
  assert.strictEqual(res.ok, true);
  assert.ok(MR.lineOf(MR.get(res.id, s)).length <= 1000);
  for (let i = 1; i < 50; i++) MR.save({ name: 'R' + i, source: 'file', line: [[26, -80], [26.1, -80]], points: [pt('A', 26, -80), pt('B', 26.1, -80)] }, s);
  assert.strictEqual(MR.list(s).length, 50);
  const no = MR.save({ name: 'One more', source: 'file', line: [[26, -80], [26.1, -80]], points: [pt('A', 26, -80), pt('B', 26.1, -80)] }, s);
  assert.strictEqual(no.ok, false);
  assert.strictEqual(no.message, 'You have 50 saved routes. Delete one to save this.');
  assert.strictEqual(MR.list(s).length, 50);
});
test('odd XML keeps a name with an ampersand', () => {
  const c = GI.read(gpxFile('odd-xml.gpx')).choices[0];
  assert.strictEqual(GI.toRoute(c).points[0].name, 'Port Everglades & buoy');
});
test('Windows line endings and an ampersand in the route name', () => {
  const r = GI.read(gpxFile('crlf-amp.gpx'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.choices[0].name, 'Bimini & back');
  const pts = GI.toRoute(r.choices[0]).points;
  assert.deepStrictEqual([pts[0].name, pts[pts.length - 1].name], ['Government Cut', 'Alice Town']);
});
test('a file with only a track still loads as a route', () => {
  const r = GI.read(gpxFile('track-only.gpx'));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.choices[0].name, 'Morning run');
  assert.ok(GI.toRoute(r.choices[0]).line.length >= 3);
});

// ---- Review fixes (4a) ----
test('MyRoutes.update keeps the id, works at 50 routes, and keeps where it came from', () => {
  const s = fakeStore();
  const two = [pt('A', 26, -80), pt('B', 26.1, -80)];
  const first = MR.save({ name: 'Mine', source: 'copy', copyOf: 'Abaco', line: [[26, -80], [26.1, -80]], points: two }, s);
  for (let i = 1; i < 50; i++) MR.save({ name: 'R' + i, source: 'file', line: [[26, -80], [26.1, -80]], points: two }, s);
  const three = two.concat([pt('C', 26.2, -79.9)]);
  const res = MR.update(first.id, { name: 'Mine 2', line: [[26, -80], [26.1, -80], [26.2, -79.9]], points: three }, s);
  assert.deepStrictEqual(res, { ok: true, id: first.id });
  const r = MR.get(first.id, s);
  assert.strictEqual(r.points.length, 3);
  assert.strictEqual(r.name, 'Mine 2');
  assert.strictEqual(r.source, 'copy');
  assert.strictEqual(r.copyOf, 'Abaco');
  assert.strictEqual(MR.list(s).length, 50);
  assert.strictEqual(MR.update('nope', { line: [], points: [] }, s).ok, false);
});
test('routeChoice: the setup wins, then the pick, then nothing', () => {
  const ctx = loadRoutes();
  const s = fakeStore({ 'cx:beta:pick': JSON.stringify({ id: 'r9', dir: 'home' }) });
  assert.deepStrictEqual({ ...ctx.routeChoice({ route: { id: 'abaco', dir: 'over' } }, s) }, { id: 'abaco', dir: 'over' });
  assert.deepStrictEqual({ ...ctx.routeChoice(null, s) }, { id: 'r9', dir: 'home' });
  assert.strictEqual(ctx.routeChoice(null, fakeStore()), null);
  assert.strictEqual(ctx.routeChoice(null, fakeStore({ 'cx:beta:pick': '{bad' })), null);
});

// ---- Task 5: the drawing limit rises to 30 everywhere ----
test('share keeps up to 30 points; routes.js reads 30', () => {
  // share.js wires its page as it loads, so it is checked by its text here (the Setup screen checks cover the rest).
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'share.js'), 'utf8');
  assert.match(src, /p\.myRoute\.points\.slice\(0, 30\)/);
  const points = Array.from({ length: 31 }, (_, i) => ({ name: 'P' + i, lat: 26 + i * 0.01, lon: -80 }));
  const mine = loadRoutes().myRouteFrom({ myRoute: { name: 'Long', points } });
  assert.strictEqual(mine.points.length, 30);
});

// ---- Task 6 (4b): one look for routes on a map ----
test('RouteDraw.stretches: Stream only between two Stream check points', () => {
  const RD = require('../js/route-draw.js');
  const line = [[26, -80], [26, -79.8], [26, -79.6], [26, -79.4], [26, -79.2], [26, -79]];
  const pts = [pt('Inlet', 26, -80, false), pt('Stream in', 26, -79.8, true), pt('Stream out', 26, -79.4, true), pt('End', 26, -79, false)];
  const s = RD.stretches(line, pts);
  assert.deepStrictEqual(s.map(x => x.stream), [false, true, false]);
  assert.deepStrictEqual(s[1].line, [[26, -79.8], [26, -79.6], [26, -79.4]]);
  assert.deepStrictEqual(s[0].line[s[0].line.length - 1], s[1].line[0], 'stretches meet');
  assert.deepStrictEqual(RD.stretches(line, [pt('A', 26, -80), pt('B', 26, -79)]).map(x => x.stream), [false]);
  assert.deepStrictEqual(RD.stretches([[26, -80]], []), []);
});
