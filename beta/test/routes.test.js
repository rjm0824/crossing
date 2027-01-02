// Route model tests (routes design, build step 1). Run: node --test beta/test/routes.test.js
const test = require('node:test');
const assert = require('node:assert');
const RL = require('../js/route-line.js');

test('lengthNm: one degree of latitude is about 60 nm', () => {
  assert.ok(Math.abs(RL.lengthNm([[26, -80], [27, -80]]) - 60) < 0.2);
});
test('thin keeps ends and fits the count', () => {
  const line = Array.from({ length: 3000 }, (_, i) => [26 + i * 0.0003, -80 + Math.sin(i / 50) * 0.01]);
  const out = RL.thin(line, 1000);
  assert.ok(out.length <= 1000 && out.length >= 2);
  assert.deepStrictEqual(out[0], line[0]);
  assert.deepStrictEqual(out[out.length - 1], line[2999]);
});
test('thin leaves short lines alone', () => {
  const line = [[26, -80], [26.1, -79.9], [26.2, -79.8]];
  assert.deepStrictEqual(RL.thin(line, 300), line);
});
test('thin copes with a loop and repeated points (Review Focus 3)', () => {
  const loop = [[26, -80], [26, -80], [26.01, -80], [26.01, -79.99], [26, -79.99], [26, -80]];
  const out = RL.thin(RL.dedupe(loop), 3);
  assert.ok(out.length >= 2 && out.length <= 3);
});
test('encode and decode round-trip at 5 decimals', () => {
  const line = [[26.77221, -80.03012], [26.8, -79.5], [26.77, -77.33]];
  assert.deepStrictEqual(RL.decode(RL.encode(line)), line);
  assert.strictEqual(RL.encode([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]), '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
});
test('dedupe drops bad and repeated points', () => {
  assert.deepStrictEqual(RL.dedupe([[26, -80], [26, -80], [91, 0], [NaN, 1], [26.1, -80]]), [[26, -80], [26.1, -80]]);
});

test('stream box', () => {
  assert.strictEqual(RL.inStreamBox(26.8, -79.8), true);
  assert.strictEqual(RL.inStreamBox(26.8, -80.2), false);
  assert.strictEqual(RL.inStreamBox(28.1, -79.8), false);
});
test('no names: start, finish and evenly spaced Mile points', () => {
  const line = [[26.77, -80.03], [26.77, -77.33]];           // about 145 nm east
  const pts = RL.pickCheckPoints(line, []);
  assert.strictEqual(pts[0].name, 'Start');
  assert.strictEqual(pts[pts.length - 1].name, 'Finish');
  assert.strictEqual(pts.length, 2 + Math.min(8, Math.max(1, Math.ceil(RL.lengthNm(line) / 15))));
  assert.match(pts[1].name, /^Mile \d+$/);
  assert.strictEqual(pts[1].stream, RL.inStreamBox(pts[1].lat, pts[1].lon));
});
test('170 nm route never exceeds 10 auto points', () => {
  const pts = RL.pickCheckPoints([[26.77, -80.03], [27.5, -77.2]], []);
  assert.ok(pts.length <= 10);
});
test('captain names are all kept, in order, up to 30', () => {
  const line = Array.from({ length: 40 }, (_, i) => [26.7, -80 + i * 0.05]);
  const named = line.map((p, i) => ({ name: 'P' + i, lat: p[0], lon: p[1] }));
  const pts = RL.pickCheckPoints(line, named);
  assert.strictEqual(pts.length, 30);
  assert.strictEqual(pts[0].name, 'P0');
  assert.strictEqual(pts[29].name, 'P39');
});
test('names are cut to 30 characters', () => {
  const pts = RL.pickCheckPoints([[26, -80], [26.5, -79.5]], [{ name: 'x'.repeat(50), lat: 26, lon: -80 }]);
  assert.strictEqual(pts[0].name.length, 30);
});

const GI = require('../js/gpx-import.js');
const fs = require('node:fs'); const path = require('node:path');
const gpx = f => fs.readFileSync(path.join(__dirname, 'gpx', f), 'utf8');

test('not GPX is refused with the plain message', () => {
  const r = GI.read(gpx('not-gpx.txt'));
  assert.strictEqual(r.ok, false); assert.strictEqual(r.error, 'not_gpx');
  assert.strictEqual(r.message, "This doesn't look like a route file. Plotters save routes as GPX.");
});
test('too big is refused', () => {
  const r = GI.read('<gpx>' + ' '.repeat(GI.MAX_BYTES) + '</gpx>');
  assert.strictEqual(r.error, 'too_big'); assert.strictEqual(r.message, 'That file is too big to be a route.');
});
test('Garmin route: one choice, names kept', () => {
  const r = GI.read(gpx('garmin-route.gpx'));
  assert.strictEqual(r.choices.length, 1); assert.strictEqual(r.choices[0].kind, 'rte');
  assert.ok(r.choices[0].named.length >= 2);
});
test('track only: no named points', () => {
  const c = GI.read(gpx('navionics-track.gpx')).choices[0];
  assert.strictEqual(c.kind, 'trk'); assert.strictEqual(c.named.length, 0);
});
test('our own export keeps the real names, not GNO (Review Focus 2)', () => {
  const route = GI.toRoute(GI.read(gpx('crossing-export.gpx')).choices[0]);
  assert.ok(route.points.every(p => !/^GNO\d+/.test(p.name)));
  assert.ok(route.points.some(p => p.name === 'Memory Rock'));
});
test('two routes give two choices', () => {
  assert.strictEqual(GI.read(gpx('two-routes.gpx')).choices.length, 2);
});
test('loose waypoints are joined with the note', () => {
  const route = GI.toRoute(GI.read(gpx('loose-waypoints.gpx')).choices[0]);
  assert.strictEqual(route.note, 'We joined these waypoints in the order they were saved. Check the line.');
});
test('odd but legal XML still reads (Review Focus 1)', () => {
  const c = GI.read(gpx('odd-xml.gpx')).choices[0];
  assert.ok(c.line.length >= 2); assert.ok(c.named.some(n => n.name.includes('&')));
});
test('a 3,000-point track is thinned to 1,000', () => {
  const pts = Array.from({ length: 3000 }, (_, i) => `<trkpt lat="${26 + i * 0.0003}" lon="${-80 + Math.sin(i / 40) * 0.01}"/>`).join('');
  const route = GI.toRoute(GI.read(`<gpx><trk><trkseg>${pts}</trkseg></trk></gpx>`).choices[0]);
  assert.ok(route.line.length <= 1000);
});
test('automatic names do not count', () => {
  for (const n of ['GNO001', 'WPT012', 'RTE 3', '0042']) assert.strictEqual(GI.isAutoName(n), true);
  assert.strictEqual(GI.isAutoName('Memory Rock'), false);
});

const MR = require('../js/my-routes.js');
function fakeStore(limit) {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null),
    setItem: (k, v) => { if (limit && v.length > limit) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m[k] = v; }, m };
}
const sample = { name: 'Test', source: 'file', file: 't.gpx', line: [[26, -80], [26.5, -79.5]], points: [{ name: 'Start', lat: 26, lon: -80, stream: false }, { name: 'Finish', lat: 26.5, lon: -79.5, stream: true }] };

test('save, list, get and decode', () => {
  const s = fakeStore(); const r = MR.save(sample, s);
  assert.ok(r.ok); assert.match(r.id, /^r[0-9a-z]+/);
  assert.strictEqual(MR.list(s).length, 1);
  assert.deepStrictEqual(MR.lineOf(MR.get(r.id, s)), sample.line);
});
test('51st route is refused with the message', () => {
  const s = fakeStore(); for (let i = 0; i < 50; i++) assert.ok(MR.save(sample, s).ok);
  const r = MR.save(sample, s);
  assert.deepStrictEqual([r.ok, r.reason, r.message], [false, 'limit', 'You have 50 saved routes. Delete one to save this.']);
});
test('storage full keeps old routes and says so (Review Focus 4)', () => {
  const s = fakeStore(600); assert.ok(MR.save(sample, s).ok);
  const big = Object.assign({}, sample, { line: Array.from({ length: 1000 }, (_, i) => [26 + i * 0.001, -80]) });
  const r = MR.save(big, s);
  assert.strictEqual(r.reason, 'full');
  assert.strictEqual(r.message, "Your phone's storage for this app is full. Delete a saved route or a past trip, then try again.");
  assert.strictEqual(MR.list(s).length, 1);
});
test('move the old drawn route once, never twice, never back after delete (Review Focus 5)', () => {
  const s = fakeStore();
  const setup = { myRoute: { name: 'Old', points: [{ name: 'A', lat: 26, lon: -80, stream: false }, { name: 'B', lat: 26.2, lon: -79.9, stream: true }] } };
  assert.strictEqual(MR.moveOldRoute(setup, s), true);
  assert.strictEqual(MR.get('mine', s).points.length, 2);
  assert.strictEqual(MR.moveOldRoute(setup, s), false);
  assert.ok(MR.remove('mine', s));
  assert.strictEqual(MR.moveOldRoute(setup, s), false);
  assert.strictEqual(MR.get('mine', s), null);
});
test('stored line is the packed form, at most 1,000 points', () => {
  const s = fakeStore(); const long = Object.assign({}, sample, { line: Array.from({ length: 2500 }, (_, i) => [26 + i * 0.0004, -80 + (i % 7) * 0.0002]) });
  const id = MR.save(long, s).id;
  assert.strictEqual(typeof MR.get(id, s).line, 'string');
  assert.ok(MR.lineOf(MR.get(id, s)).length <= 1000);
});
test('rename keeps names to 30 characters', () => {
  const s = fakeStore(); const id = MR.save(sample, s).id;
  assert.ok(MR.rename(id, 'y'.repeat(40), s));
  assert.strictEqual(MR.get(id, s).name.length, 30);
});

// ---- Final review fixes ----
test('out-and-back route keeps check points in route order (review 1)', () => {
  const line = [[26.77, -80.05], [26.6, -79.5], [26.77, -80.05]];
  const named = [{ name: 'Out', lat: 26.70, lon: -79.82 }, { name: 'Turn', lat: 26.6, lon: -79.5 }, { name: 'Back', lat: 26.72, lon: -79.88 }];
  assert.deepStrictEqual(RL.pickCheckPoints(line, named).map(p => p.name), ['Start', 'Out', 'Turn', 'Back', 'Finish']);
});
test('a route with its own names ignores nearby loose waypoints (review 2)', () => {
  const marks = Array.from({ length: 40 }, (_, i) => `<wpt lat="${26.767 + i * 0.0001}" lon="-80.03"><name>Fish ${i}</name></wpt>`).join('');
  const r = GI.read(`<gpx>${marks}<rte><name>Home</name><rtept lat="26.7665" lon="-80.0335"><name>Inlet</name></rtept><rtept lat="26.9210" lon="-79.0080"><name>Memory Rock</name></rtept><rtept lat="26.7810" lon="-77.3350"><name>Green Turtle</name></rtept></rte></gpx>`);
  assert.deepStrictEqual(r.choices[0].named.map(n => n.name), ['Inlet', 'Memory Rock', 'Green Turtle']);
});
test('the moved drawn route follows later edits until it is changed in My routes (review 3)', () => {
  const s = fakeStore();
  const setup = { myRoute: { name: 'Old', points: [{ name: 'A', lat: 26, lon: -80 }, { name: 'B', lat: 26.2, lon: -79.9 }] } };
  MR.moveOldRoute(setup, s);
  setup.myRoute = { name: 'Newer', points: [{ name: 'A', lat: 26, lon: -80 }, { name: 'C', lat: 26.3, lon: -79.8 }, { name: 'D', lat: 26.5, lon: -79.5 }] };
  MR.moveOldRoute(setup, s);
  assert.strictEqual(MR.list(s).length, 1);
  assert.deepStrictEqual(MR.get('mine', s).points.map(p => p.name), ['A', 'C', 'D']);
  assert.strictEqual(MR.get('mine', s).name, 'Newer');
});
test('renaming the moved drawn route stops it following Setup (review 3)', () => {
  const s = fakeStore();
  const setup = { myRoute: { name: 'Old', points: [{ name: 'A', lat: 26, lon: -80 }, { name: 'B', lat: 26.2, lon: -79.9 }] } };
  MR.moveOldRoute(setup, s); MR.rename('mine', 'Bimini run', s);
  setup.myRoute.points.push({ name: 'C', lat: 26.4, lon: -79.7 });
  assert.strictEqual(MR.moveOldRoute(setup, s), false);
  assert.strictEqual(MR.get('mine', s).name, 'Bimini run');
  assert.strictEqual(MR.get('mine', s).points.length, 2);
});

// ---- Step 2: LiveRoute ----
const LV = require('../js/live-route.js');
const ABACO = {
  WP: [{ id: 'pbi', name: 'Palm Beach Inlet', lat: 26.7722, lon: -80.0301, ocean: false }, { id: 'gt', name: 'Green Turtle', lat: 26.77, lon: -77.33, ocean: false }],
  TRACK: [{ lat: 26.7722, lon: -80.0301 }, { lat: 26.77, lon: -77.33 }],
  DEST: 'Green Turtle',
  DIRS: { over: { name: 'Crossing over: Palm Beach Inlet to Green Turtle Cay', arrive: { lat: 26.77, lon: -77.33, pastSide: 'east', pastLon: -77.325 } },
          home: { name: 'Crossing home: Guana Cay to Palm Beach Inlet', arrive: { lat: 26.7722, lon: -80.0301, pastSide: 'west', pastLon: -80.035 } } }
};
const TEST = { id: 'test-boynton', name: 'Test', points: [
  { id: 'inlet', name: 'Inlet', lat: 26.7665, lon: -80.0335, stream: false },
  { id: 'mid', name: 'Mid', lat: 26.6500, lon: -79.9900, stream: true },
  { id: 'boy', name: 'Boynton', lat: 26.5450, lon: -80.0430, stream: false }],
  track: [{ lat: 26.7665, lon: -80.0335 }, { lat: 26.70, lon: -80.01 }, { lat: 26.6500, lon: -79.9900 }, { lat: 26.60, lon: -80.02 }, { lat: 26.5450, lon: -80.0430 }] };

test('Abaco comes back unchanged', () => {
  const lr = LV.forRoute({ id: 'abaco' }, 'over', ABACO);
  assert.strictEqual(lr.abaco, true); assert.strictEqual(lr.points, ABACO.WP);
  assert.strictEqual(lr.line, ABACO.TRACK); assert.strictEqual(lr.dest, 'Green Turtle');
  assert.strictEqual(lr.arrive, ABACO.DIRS.over.arrive);
  assert.strictEqual(lr.name, ABACO.DIRS.over.name);
});
test('another route: name from the ends, no past-a-line arrival', () => {
  const lr = LV.forRoute(TEST, 'over', ABACO);
  assert.strictEqual(lr.abaco, false);
  assert.strictEqual(lr.name, 'Inlet to Boynton'); assert.strictEqual(lr.dest, 'Boynton');
  assert.strictEqual(lr.arrive, null); assert.deepStrictEqual(lr.finish, { lat: 26.5450, lon: -80.0430 });
});
test('trip home is the route reversed, ticks kept (step 2 Review Focus 4)', () => {
  const lr = LV.forRoute(TEST, 'home', ABACO);
  assert.deepStrictEqual(lr.points.map(p => p.name), ['Boynton', 'Mid', 'Inlet']);
  assert.strictEqual(lr.points[1].stream, true);
  assert.deepStrictEqual(lr.finish, { lat: 26.7665, lon: -80.0335 });
  assert.deepStrictEqual(lr.line[0], { lat: 26.5450, lon: -80.0430 });
  assert.strictEqual(lr.name, 'Boynton to Inlet');
});
test('copy keeps at most 300 line points and round-trips', () => {
  const big = Object.assign({}, TEST, { track: Array.from({ length: 900 }, (_, i) => ({ lat: 26.77 - i * 0.0003, lon: -80.03 + Math.sin(i / 30) * 0.002 })) });
  const c = LV.copyOf(LV.forRoute(big, 'over', ABACO));
  assert.ok(c.line.length <= 300 && c.line.length >= 2);
  assert.deepStrictEqual(LV.forRoute(LV.fromCopy(c), 'over', ABACO).points.map(p => p.name), ['Inlet', 'Mid', 'Boynton']);
});
test('cut near home drops points inside the circles', () => {
  const lr = LV.forRoute(TEST, 'over', ABACO);
  const home = [26.7665, -80.0335];
  const cut = LV.cutNearHome(lr.points, lr.line, [{ lat: home[0], lon: home[1] }], 0.5);
  assert.ok(!cut.points.some(p => p.name === 'Inlet'));
  assert.strictEqual(cut.points[0].name, 'Start');
  assert.strictEqual(cut.points[cut.points.length - 1].name, 'Boynton');
  assert.ok(cut.line.every(p => RL.distNm([p.lat, p.lon], home) > 0.5));
});
test('a route all inside the circle gives null, never home (step 2 Review Focus 3)', () => {
  const lr = LV.forRoute(TEST, 'over', ABACO);
  assert.strictEqual(LV.cutNearHome(lr.points, lr.line, [{ lat: 26.6, lon: -80.0 }], 100), null);
});

// ---- Step 2: finding a route (routes.js runs in a sandbox with stub globals) ----
const vm = require('node:vm');
function savedRoute(name) {
  const s = fakeStore();
  const id = MR.save({ name, source: 'file', line: [[25.76, -80.13], [25.74, -79.7], [25.73, -79.3]], points: [
    { name: 'Government Cut', lat: 25.76, lon: -80.13 }, { name: 'Alice Town', lat: 25.73, lon: -79.3 }] }, s).id;
  return MR.get(id, s);
}
function loadRoutes(opts) {
  const mine = opts.myRoutes || {};
  const ctx = {
    WP_OUT: [{ id: 'inlet', name: 'Palm Beach Inlet', lat: 26.7722, lon: -80.0301, ocean: false }, { id: 'gtc', name: 'Green Turtle', lat: 26.77, lon: -77.33, ocean: false }],
    TRACK_OUT: [{ lat: 26.7722, lon: -80.0301 }, { lat: 26.77, lon: -77.33 }],
    NOAA_TIDE_STATION: '8722670',
    MyRoutes: { get: id => mine[id] || null, lineOf: MR.lineOf },
    RouteLine: RL, LiveRoute: LV,
    location: { search: opts.search || '' }, URLSearchParams
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'routes.js'), 'utf8'), ctx);
  return ctx;
}
test('findRoute: ready-made, then My routes, then the trip copy (step 2 Review Focus 2)', () => {
  const ctx = loadRoutes({ myRoutes: { r1: savedRoute('Bimini run') } });
  assert.strictEqual(ctx.findRoute('abaco', null, null).id, 'abaco');
  const r1 = ctx.findRoute('r1', null, null);
  assert.strictEqual(r1.name, 'Bimini run'); assert.ok(r1.track.length >= 3);
  assert.deepStrictEqual(r1.points.map(p => p.name), ['Government Cut', 'Alice Town']);
  const copy = { id: 'gone', name: 'Old', points: [{ id: 'a', name: 'A', lat: 26, lon: -80, stream: false }, { id: 'b', name: 'B', lat: 26.5, lon: -79.5, stream: true }], line: [[26, -80], [26.5, -79.5]] };
  assert.strictEqual(ctx.findRoute('gone', null, copy).name, 'Old');
  assert.strictEqual(ctx.findRoute('gone', null, null), null);
});
test('the test route only with ?testroute=1', () => {
  assert.strictEqual(loadRoutes({}).findRoute('test-boynton', null, null), null);
  const t = loadRoutes({ search: '?testroute=1' }).findRoute('test-boynton', null, null);
  assert.strictEqual(t.points.map(p => p.name).join('|'), 'Palm Beach Inlet|Offshore|Boynton Inlet');
});
test('routeById still falls back to Abaco and now sees My routes', () => {
  const ctx = loadRoutes({ myRoutes: { r1: savedRoute('Bimini run') } });
  assert.strictEqual(ctx.routeById('nope', null).id, 'abaco');
  assert.strictEqual(ctx.routeById('r1', null).name, 'Bimini run');
});

// ---- Step 2: past trips keep their route (mytrips.js in a sandbox) ----
function loadMyTrips(seed) {
  const m = Object.assign({}, seed);
  const ctx = { localStorage: { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } },
    etDate: d => d.toISOString().slice(0, 10), Date, JSON, Math, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'mytrips.js'), 'utf8'), ctx);
  return { MT: vm.runInContext('MyTrips', ctx), m };
}
function endedTrip(extra) {
  return JSON.stringify(Object.assign({ tripKey: 'k', familyKey: 'f', dir: 'over', startedAt: Date.now() - 3 * 3600e3, endedAt: Date.now() - 3600e3,
    status: 'ended', endedHow: 'arrived', practice: false }, extra));
}
test('a past trip keeps its route id and copy', () => {
  const copy = { id: 'test-boynton', name: 'Palm Beach Inlet to Boynton Inlet', points: [{ name: 'A', lat: 26.7, lon: -80 }, { name: 'B', lat: 26.6, lon: -80 }, { name: 'C', lat: 26.5, lon: -80 }], line: [[26.7, -80], [26.5, -80]] };
  const { MT } = loadMyTrips({ 'cx:beta:trip': endedTrip({ routeId: 'test-boynton', routeCopy: copy }), 'cx:beta:trail': '[]' });
  MT.capture();
  const p = MT.loadPast()[0];
  assert.strictEqual(p.routeId, 'test-boynton');
  assert.strictEqual(p.route, 'abaco');      // review M1: My Trips and Share keep reading a known route
  assert.strictEqual(p.routeCopy.points.length, 3);
});
test('an old ended trip with no route id is still filed as Abaco', () => {
  const { MT } = loadMyTrips({ 'cx:beta:trip': endedTrip({}), 'cx:beta:trail': '[]' });
  MT.capture();
  assert.strictEqual(MT.loadPast()[0].route, 'abaco');
  assert.strictEqual(MT.loadPast()[0].routeCopy, null);
  assert.strictEqual(MT.loadPast()[0].routeId, null);
});
test('a trip home copy comes back as run, not reversed twice (review C1)', () => {
  const c = LV.copyOf(LV.forRoute(TEST, 'home', ABACO));
  const back = LV.fromCopy(c);
  assert.strictEqual(back.asRun, true);
  const ctx = loadRoutes({});
  assert.strictEqual(ctx.findRoute('test-boynton', null, c).asRun, true);
});
test('routes not marked ready never run on Live (review I4)', () => {
  const ctx = loadRoutes({});
  assert.strictEqual(ctx.findRoute('ftl-bimini', null, null), null);
  assert.strictEqual(ctx.findRoute('mia-bimini', null, null), null);
  assert.strictEqual(ctx.findRoute('abaco', null, null).id, 'abaco');
});

// Routes step 5, Task 1: what Start sends.
test('lineForSend thins a 1,000-point line to 300 and keeps the ends', () => {
  const line = []; for (let i = 0; i < 1000; i++) line.push({ lat: 26.5 + i * 0.001 + Math.sin(i) * 0.0003, lon: -80 + i * 0.001 });
  const out = LV.lineForSend(line);
  assert.ok(out.length <= 300 && out.length >= 2);
  assert.deepStrictEqual(out[0], [26.5, -80]);
  const e = line[999]; assert.deepStrictEqual(out[out.length - 1], [Math.round(e.lat * 1e5) / 1e5, Math.round(e.lon * 1e5) / 1e5]);
});
test('lineForSend rounds to 5 decimals', () => {
  const out = LV.lineForSend([{ lat: 26.7654321, lon: -80.0512349 }, { lat: 26.8, lon: -79.9 }]);
  assert.deepStrictEqual(out[0], [26.76543, -80.05123]);
});
test('pointsForSend keeps stream ticks and drops other fields', () => {
  const out = LV.pointsForSend([{ id: 'p1', name: 'GS in', lat: 26.7, lon: -79.8, stream: true, extra: 1 }, { name: 'B', lat: 26.8, lon: -79.5, stream: false }]);
  assert.deepStrictEqual(out[0], { name: 'GS in', lat: 26.7, lon: -79.8, stream: true });
  assert.deepStrictEqual(out[1], { name: 'B', lat: 26.8, lon: -79.5 });
});

// Routes step 5, Task 3: changing the route during a trip (pure parts in LiveRoute).
// A straight test route due east along 26.5N: 0.5 degree of longitude is about 26.8 nm there.
function eastRoute(name, lon0, lon1) {
  const line = []; for (let i = 0; i <= 30; i++) line.push({ lat: 26.5, lon: lon0 + (lon1 - lon0) * i / 30 });
  return { name: name, dest: 'Finish', line: line,
    points: [{ id: 'p1', name: 'Start', lat: 26.5, lon: lon0 }, { id: 'p2', name: 'Middle', lat: 26.5, lon: (lon0 + lon1) / 2, stream: true }, { id: 'p3', name: 'Finish', lat: 26.5, lon: lon1 }] };
}
const NM_LAT = 1 / 60;   // one nautical mile of latitude, in degrees
test('nearLine: 1.9 nm off is ok, 2.1 nm is not', () => {
  const r = eastRoute('A to B', -80, -79.5);
  assert.strictEqual(LV.nearLine({ lat: 26.5 + 1.9 * NM_LAT, lon: -79.8 }, r.line).ok, true);
  assert.strictEqual(LV.nearLine({ lat: 26.5 + 2.1 * NM_LAT, lon: -79.8 }, r.line).ok, false);
});
test('fromBoat: the new line starts beside the boat and keeps the real finish', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const fb = LV.fromBoat(r, { lat: 26.51, lon: -79.8 });
  assert.ok(Math.abs(fb.line[0].lon - (-79.8)) < 0.001, 'starts beside the boat: ' + fb.line[0].lon);
  assert.strictEqual(fb.points[0].name, 'Route changed here');
  assert.strictEqual(fb.points[fb.points.length - 1].name, 'Finish');
  assert.ok(fb.points.every(p => p.lon >= -79.8 - 1e-9), 'nothing behind the boat');
  assert.strictEqual(fb.points.filter(p => p.name === 'Start').length, 0);
});
test('routeChange: arrival is measured along the new line from the boat', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const len = LV.lengthNm(r.line.slice(10));   // boat at point 10, cruise 20 kt
  const now = 1_000_000_000_000;
  const c = LV.routeChange({ route: r, boat: { lat: 26.5, lon: r.line[10].lon }, now: now, speedKt: 20, overdueMin: 80,
    tripKey: 'k', id: 'id1', cruiseKt: 20, destName: 'Finish' });
  const want = Math.ceil((now + len / 20 * 3600e3) / 60e3) * 60e3;
  assert.strictEqual(c.plannedArrival, want);
  assert.strictEqual(c.overdueAt, want + 80 * 60e3);
  assert.strictEqual(c.body.tripKey, 'k'); assert.strictEqual(c.body.id, 'id1'); assert.strictEqual(c.body.t, now);
  assert.strictEqual(c.body.route.dest, 'Finish');
  assert.ok(c.body.route.line.length >= 2 && c.body.route.line.length <= 300);
  assert.ok(c.body.route.points.length >= 2 && c.body.route.points.length <= 30);
  assert.strictEqual(c.body.route.points.find(p => p.name === 'Middle').stream, true);
  assert.deepStrictEqual(c.finish, { lat: 26.5, lon: -79.5 });
  assert.strictEqual(c.copy.points[0].name, 'Route changed here');
});
test('routeChange: a route too far from the boat is refused', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const c = LV.routeChange({ route: r, boat: { lat: 26.6, lon: -79.8 }, now: 1e12, speedKt: 20, overdueMin: 80, tripKey: 'k', id: 'x', destName: 'Finish' });
  assert.deepStrictEqual(c, { error: 'far' });
});
test('routeChange: Hide my home cuts the new line near home but keeps the real finish name', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const home = { lat: 26.5, lon: -79.5 };
  const c = LV.routeChange({ route: r, boat: { lat: 26.5, lon: -79.8 }, now: 1e12, speedKt: 20, overdueMin: 80, tripKey: 'k', id: 'x',
    destName: 'Home', hide: { centres: [home], radiusNm: 1 } });
  assert.ok(c.body.route.line.every(q => LV.distNm(q, [home.lat, home.lon]) > 1), 'line near home');
  assert.ok(c.body.route.points.every(p => LV.distNm([p.lat, p.lon], [home.lat, home.lon]) > 1), 'point near home');
  assert.strictEqual(c.body.route.dest, 'Home');
  // The trip's own copy (this phone only) keeps the whole line.
  assert.ok(c.copy.line.length > c.body.route.line.length - 1);
});
test('directLeg: follows the route to its point nearest the spot, then one straight leg', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const spot = { name: 'Spanish', lat: 26.5 + 5 * NM_LAT, lon: -79.7 };
  const d = LV.directLeg(r, spot);
  assert.ok(d, 'leg made');
  const last = d.line[d.line.length - 1], before = d.line[d.line.length - 2];
  assert.deepStrictEqual(last, { lat: spot.lat, lon: spot.lon });
  assert.ok(Math.abs(before.lon - (-79.7)) < 0.001 && Math.abs(before.lat - 26.5) < 1e-6, 'leg starts on the route: ' + JSON.stringify(before));
  assert.ok(Math.abs(d.legNm - 5) < 0.05, 'leg: ' + d.legNm);
  const names = d.points.map(p => p.name);
  assert.strictEqual(names[names.length - 1], 'Spanish');
  assert.strictEqual(names[names.length - 2], LV.DIRECT_NAME);
  assert.strictEqual(LV.DIRECT_NAME, 'Direct line, not a route');
  assert.strictEqual(d.dest, 'Spanish');
});
test('directLeg: 9.9 nm leg is drawn, 10.1 nm is null', () => {
  const r = eastRoute('A to B', -80, -79.5);
  assert.ok(LV.directLeg(r, { name: 'S', lat: 26.5 + 9.9 * NM_LAT, lon: -79.7 }));
  assert.strictEqual(LV.directLeg(r, { name: 'S', lat: 26.5 + 10.1 * NM_LAT, lon: -79.7 }), null);
});
test('routeChange: a direct leg route starting at the boat goes through', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const boat = { lat: 26.5, lon: -79.9 };
  const d = LV.directLeg(LV.fromBoat(r, boat), { name: 'Spanish', lat: 26.5 + 5 * NM_LAT, lon: -79.7 });
  const c = LV.routeChange({ route: d, boat: boat, now: 1e12, speedKt: 20, overdueMin: 80, tripKey: 'k', id: 'x', destName: 'Spanish' });
  assert.ok(!c.error, JSON.stringify(c));
  const names = c.body.route.points.map(p => p.name);
  assert.deepStrictEqual(names.slice(-2), [LV.DIRECT_NAME, 'Spanish']);
  assert.strictEqual(names.filter(n => n === 'Route changed here').length, 1);
});

// Routes step 5 review fixes.
test('routeChange: never sends more than 30 points, even when Hide my home adds Start and Finish', () => {
  const line = [], points = [];
  for (let i = 0; i <= 70; i++) line.push({ lat: 26.5, lon: -80 + i * 0.01 });
  for (let i = 1; i <= 35; i++) points.push({ id: 'p' + i, name: 'P' + i, lat: 26.5 + 0.0005, lon: -80 + i * 0.019 });
  const r = { name: 'Long', dest: 'P35', line, points };
  const c = LV.routeChange({ route: r, boat: { lat: 26.5, lon: -79.99 }, now: 1e12, speedKt: 20, overdueMin: 80, tripKey: 'k', id: 'x',
    destName: 'P35', hide: { centres: [{ lat: 26.5, lon: -80 }], radiusNm: 1 } });
  assert.ok(!c.error, JSON.stringify(c.error));
  assert.ok(c.body.route.points.length <= 30, 'points: ' + c.body.route.points.length);
});
test('routeChange: a direct leg whose spot is beside the boat keeps its Direct line mark', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const boat = { lat: 26.5, lon: -79.8 };
  const d = LV.directLeg(LV.fromBoat(r, boat), { name: 'Beside', lat: 26.5 + 3 * NM_LAT, lon: -79.8 });
  const c = LV.routeChange({ route: d, boat, now: 1e12, speedKt: 20, overdueMin: 80, tripKey: 'k', id: 'x', destName: 'Beside' });
  assert.ok(!c.error, JSON.stringify(c));
  assert.deepStrictEqual(c.body.route.points.map(p => p.name).slice(-2), [LV.DIRECT_NAME, 'Beside']);
});
test('routeChange: a boat at the end of the route gets its own answer', () => {
  const r = eastRoute('A to B', -80, -79.5);
  const c = LV.routeChange({ route: r, boat: { lat: 26.5, lon: -79.5 }, now: 1e12, speedKt: 20, overdueMin: 80, tripKey: 'k', id: 'x', destName: 'Finish' });
  assert.deepStrictEqual(c, { error: 'end' });
});
test('pointsForSend and copyOf keep the Abaco Gulf Stream marks (ocean)', () => {
  assert.strictEqual(LV.pointsForSend([{ name: 'GS', lat: 26.8, lon: -79.7, ocean: true }])[0].stream, true);
  const cp = LV.copyOf({ id: 'a', name: 'A', points: [{ id: 'p1', name: 'GS', lat: 26.8, lon: -79.7, ocean: true }, { id: 'p2', name: 'B', lat: 26.9, lon: -79 }], line: [{ lat: 26.8, lon: -79.7 }, { lat: 26.9, lon: -79 }] });
  assert.strictEqual(cp.points[0].stream, true);
});

// Routes step 6, Task 1: a ready-made route is offered only with a captain's check stamp.
test('every ready route carries a check stamp', () => {
  const ctx = loadRoutes({});
  const routes = vm.runInContext('ROUTES', ctx);
  routes.filter(r => r.ready).forEach(r => {
    assert.ok(r.checked && typeof r.checked.how === 'string' && r.checked.how.trim(), r.id + ': checked.how');
    assert.match(String(r.checked.date), /^\d{4}-\d{2}-\d{2}$/, r.id + ': checked.date');
  });
});
test('draft routes are never offered', () => {
  const ctx = loadRoutes({});
  const offered = vm.runInContext('readyRoutes(null)', ctx);
  assert.ok(offered.every(r => r.ready), JSON.stringify(offered.map(r => [r.id, r.ready])));
  assert.ok(!offered.some(r => r.id === 'ftl-bimini' || r.id === 'mia-bimini'), 'Bimini is not ready yet');
});

// ---- Three fixes (Dec 28): resumed trips saved whole; Hide my home whatever the destination ----
test('a trip carried on with Resume sharing replaces its short copy, keeping name and fuel', () => {
  const start = Date.now() - 3 * 3600e3, at = (min, lon) => ({ lat: 26.9, lon, t: start + min * 60e3 });
  const first = JSON.parse(endedTrip({ startedAt: start, endedAt: start + 60 * 60e3 }));
  const { MT, m } = loadMyTrips({ 'cx:beta:trip': JSON.stringify(first), 'cx:beta:trail': JSON.stringify([at(0, -79), at(30, -79.2)]) });
  assert.strictEqual(MT.loadPast()[0].positions, 2);
  MT.updatePast(MT.loadPast()[0].id, { fuelGal: 160, name: 'Home run' });
  m['cx:beta:trail'] = JSON.stringify([at(0, -79), at(30, -79.2), at(80, -79.5)]);
  assert.strictEqual(MT.capture(), false);                       // same end: nothing rewritten
  m['cx:beta:trip'] = JSON.stringify(Object.assign({}, first, { status: 'underway', endedAt: null }));
  assert.strictEqual(MT.capture(), false);                       // under way again: left alone
  m['cx:beta:trip'] = JSON.stringify(Object.assign({}, first, { endedAt: start + 90 * 60e3, endedHow: 'stopped' }));
  assert.strictEqual(MT.capture(), true);
  const p = MT.loadPast();
  assert.strictEqual(p.length, 1);
  assert.deepStrictEqual([p[0].positions, p[0].durationMin, p[0].endedHow, p[0].fuelGal, p[0].name], [3, 90, 'stopped', 160, 'Home run']);
});
test('Hide my home hides the dock wherever the trip ends', () => {
  const TE = require('../js/trip-events.js'), TM = require('../js/trip-math.js');
  const home = { lat: 26.78, lon: -80.04 }, dock = { lat: 26.7801, lon: -80.0401 }, off = { lat: 26.8, lon: -80 };
  const far = { hideStart: true, endRule: { kind: 'dest', lat: 27.47, lon: -80.29, r: 0.25 } };
  const inside = (r, t, h) => TE.insideHiddenHome(r, t, h, 0.25, TM.distNm);
  assert.strictEqual(inside(dock, far, home), true);
  assert.strictEqual(inside(off, far, home), false);
  assert.strictEqual(inside(dock, { hideStart: true, endRule: { kind: 'route' } }, home), true);
  assert.strictEqual(inside(dock, { hideStart: true, endRule: { kind: 'home', lat: 26.78, lon: -80.04, r: 0.25 } }, null), true);
  assert.strictEqual(inside(dock, Object.assign({}, far, { hideStart: false }), home), false);
  assert.strictEqual(inside(dock, far, null), false);            // no home port set: nothing to hide
});

// ---- The family message: Live's "Send link to family" and the Family tab's "Share again" ----
// Both real scripts run on the same saved trip, so the two can't drift apart again.
const jsFile = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
function pageFor(trip, page) {
  const els = {}, shared = [];
  const el = id => els[id] || (els[id] = { style: {}, setAttribute() {}, textContent: '', hidden: false });
  const ctx = { document: { getElementById: el }, URLSearchParams, Intl, console, module: undefined,
    localStorage: { getItem: k => (k === 'cx:beta:trip' ? JSON.stringify(trip) : null), setItem() {} },
    location: { search: trip.dir === 'home' ? '?trip=home' : '', hash: '', origin: 'https://x.test', pathname: '/beta/' + page, replace() { throw new Error('redirected'); } },
    navigator: { share: o => { shared.push(o.text); return Promise.resolve(); } } };
  vm.createContext(ctx);
  ['settings.js', 'helpers.js', 'boat-speed.js'].forEach(f => vm.runInContext(jsFile(f), ctx));
  return { ctx, els, shared };
}
function shareAgain(trip) {
  const p = pageFor(trip, 'family-tab.html');
  vm.runInContext(jsFile('familytab.js'), p.ctx);
  p.els.famShare.onclick();
  return { text: p.shared[0], route: p.els.famRoute.textContent };
}
function liveMessage(trip, route) {
  const src = jsFile('live.js'), fn = src.match(/\n  function familyText\(\) \{[\s\S]*?\n  \}\n/)[0];
  const p = pageFor(trip, 'live.html');
  Object.assign(p.ctx, { trip, LiveRoute: LV, ROUTE: route, MIN: 60e3, HOUR: 3600e3 });
  vm.runInContext("var DIR = HOME ? 'home' : 'over';" +
    "var LR = LiveRoute.forRoute(ROUTE, ROUTE && ROUTE.asRun ? 'over' : DIR, { WP: WP, TRACK: TRACK, DEST: DEST, DIRS: { over: { name: 'o', arrive: {} }, home: { name: 'h', arrive: {} } } });" +
    'var RULES = { points: LR.points };' +
    src.match(/\n  function tz\(ms\).*\n/)[0] + src.match(/\n  function since\(tr\).*\n/)[0] +
    src.match(/\n  function familyLink\(\) \{[\s\S]*?\n  \}\n/)[0] +
    "function svcNow() { return Date.now(); } function boatName() { return 'My boat'; }" + fn, p.ctx);
  return vm.runInContext('familyText()', p.ctx);
}
const T0 = Date.now() - 20 * 60e3;
const clock = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const famTrip = o => Object.assign({ tripKey: 'trip-key-1', familyKey: 'family-key-1', dir: 'over', status: 'underway', type: 'crossing', boat: 'Sea Breeze',
  startedAt: T0, leftAt: T0, plannedArrival: T0 + 6 * 3600e3, overdueAt: T0 + 7.5 * 3600e3, routeId: 'abaco' }, o);
const BIMINI = { id: 'r9', name: 'Bimini run', points: [
  { id: 'a', name: 'Government Cut', lat: 25.7617, lon: -80.1300, stream: false }, { id: 'b', name: 'Alice Town', lat: 25.7270, lon: -79.3000, stream: false }] };
const onRoute = (dir, o) => famTrip(Object.assign({ dir, routeId: 'r9', routeCopy: LV.copyOf(LV.forRoute(BIMINI, dir, ABACO)) }, o));
const rest = t => 'You can follow the boat live here, no app needed: https://x.test/beta/family.html#k=family-key-1\n' +
  "If you haven't heard from me by " + clock(t.overdueAt) + ', check the link first, then give me a call.';

test('family message: Abaco stays word for word, both ways, on both screens', () => {
  const over = famTrip(), home = famTrip({ dir: 'home' }), old = famTrip({ leftAt: null }); delete old.routeId;   // a trip from before routes
  const at = t => ' on Sea Breeze at ' + clock(T0) + ', aiming for ' + t + ' around ' + clock(over.plannedArrival) + '. ' + rest(over);
  const want = [[over, 'Heading to Abaco! Left Palm Beach Inlet' + at('Green Turtle Cay')],
    [home, 'Heading home! Left Guana Cay' + at('Palm Beach Inlet')],
    [old, 'Heading to Abaco! Leaving Palm Beach Inlet' + at('Green Turtle Cay')]];
  want.forEach(([t, text]) => { assert.strictEqual(shareAgain(t).text, text); assert.strictEqual(liveMessage(t, null), text); });
});
test('family message: another route names its own start and finish, both ways, the same on both screens', () => {
  const over = onRoute('over'), home = onRoute('home');
  const a = shareAgain(over), b = shareAgain(home);
  assert.ok(a.text.startsWith('Heading to Alice Town! Left Government Cut on Sea Breeze at ' + clock(T0) + ', aiming for Alice Town around '), a.text);
  assert.ok(b.text.startsWith('Heading home! Left Alice Town on Sea Breeze at ' + clock(T0) + ', aiming for Government Cut around '), b.text);
  assert.strictEqual(a.route, 'Government Cut \u2192 Alice Town'); assert.strictEqual(b.route, 'Alice Town \u2192 Government Cut');
  assert.strictEqual(a.text, liveMessage(over, BIMINI)); assert.strictEqual(b.text, liveMessage(home, BIMINI));
  // Live run from the trip's own copy (the route was deleted from My routes).
  assert.strictEqual(a.text, liveMessage(over, LV.fromCopy(over.routeCopy))); assert.strictEqual(b.text, liveMessage(home, LV.fromCopy(home.routeCopy)));
});
test('family message: Just tracking names no place, the same on both screens', () => {
  const t = famTrip({ type: 'track' }); delete t.routeId;
  const s = shareAgain(t);
  assert.strictEqual(s.text, 'Out on Sea Breeze from ' + clock(T0) + ', back by ' + clock(t.plannedArrival) + '. ' + rest(t));
  assert.strictEqual(s.text, liveMessage(t, null)); assert.strictEqual(s.route, 'Just tracking');
});
test('family message: a route this device does not have is never called Abaco on the Family tab', () => {
  [[{ routeId: undefined, routeOther: true }, 'Route from the other device'], [{ routeId: 'r9' }, "This trip's route is no longer saved"]].forEach(([o, label]) => {
    const s = shareAgain(famTrip(o));
    assert.ok(!/Abaco|Palm Beach|Green Turtle|undefined/.test(s.text), s.text); assert.strictEqual(s.route, label);
    assert.ok(s.text.startsWith('On the way! Left on Sea Breeze at ' + clock(T0) + ', aiming to arrive around '), s.text);
  });
});
