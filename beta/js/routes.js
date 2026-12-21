// ---------- Routes (MVP row 9) ----------
// One shape for every route, so Setup, the Plan page and later saved trips
// read routes the same way. Loaded after settings.js on the Plan and Setup
// pages only. settings.js is not changed: the Live screen reads its Abaco
// numbers and is in a code freeze until after the crossing.
//
// Route shape:
// {
//   id, name, sub,                // 'abaco', 'West Palm → Abaco via Green Turtle', a one-line summary
//   ready,                        // false until RJ has checked the points against charts
//   points: [ { id, name, lat, lon, stream } ],  // in order; stream: the "no north wind in the
//                                                //  Gulf Stream" rule applies here (inlets too)
//   track: [ { lat, lon }, ... ], // the line run along (straight between points if none)
//   arriveYards,                  // counts as arrived within this of the last point
//   tide: { noaa, note },         // NOAA station on the Florida side; the far side uses the ocean model
//   home: { from, points }        // the trip home: the route reversed, plus any extra start points
// }
const ROUTES = (function () {
  const fromWP = p => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, stream: !!p.ocean || p.id === 'inlet' });
  const straight = pts => pts.map(p => ({ lat: p.lat, lon: p.lon }));
  const pt = (id, name, lat, lon, stream) => ({ id, name, lat, lon, stream: !!stream });

  const abaco = {
    id: 'abaco',
    name: 'West Palm → Abaco via Green Turtle',
    sub: 'Palm Beach Inlet · Memory Rock · the Bank · Green Turtle Cay',
    ready: true,
    // Where to (routes step 4): other names it answers to, and who checked it against what.
    aka: ['GTC', 'Green Turtle', 'Abaco', 'PBI'],
    checked: { by: 'captain', how: 'run on a real crossing', date: '2026-08-14' },   // RJ, Dec 21: "Captain-checked"
    points: WP_OUT.map(fromWP),          // from settings.js, read only
    track: TRACK_OUT,                    // RJ's own Aug 14 Garmin line
    arriveYards: 500,
    tide: { noaa: NOAA_TIDE_STATION, note: 'NOAA Lake Worth Pier; Green Turtle from the ocean model' },
    home: { from: 'Guana Cay', points: [pt('guana', 'Guana Cay', 26.6950, -77.1300), pt('whale', 'Whale Cay Passage', 26.7400, -77.1900)] }
  };

  // DRAFT points (docs/route-points.md), not chart-checked: ready stays false
  // until RJ approves them. Nothing offers a route that isn't ready.
  const ftl = [pt('inlet', 'Port Everglades Inlet', 26.0936, -80.1085, true), pt('buoy', 'Port Everglades sea buoy', 26.0930, -80.0870, true),
    pt('stream', 'Gulf Stream (mid)', 25.9100, -79.7200, true), pt('approach', 'Bimini approach (outside)', 25.7050, -79.3150), pt('bimini', 'Bimini (Alice Town)', 25.7260, -79.2980)];
  const mia = [pt('inlet', 'Government Cut', 25.7625, -80.1265, true), pt('buoy', 'Miami sea buoy', 25.7600, -80.0900, true),
    pt('stream', 'Gulf Stream (mid)', 25.7400, -79.7000, true), pt('approach', 'Bimini approach (outside)', 25.7050, -79.3150), pt('bimini', 'Bimini (Alice Town)', 25.7260, -79.2980)];

  return [
    abaco,
    { id: 'ftl-bimini', name: 'Fort Lauderdale → Bimini', sub: 'Port Everglades · the Stream · Alice Town', ready: false,
      points: ftl, track: straight(ftl), arriveYards: 500, tide: { noaa: null, note: 'station to confirm' }, home: { from: null, points: [] } },
    { id: 'mia-bimini', name: 'Miami → Bimini', sub: 'Government Cut · the Stream · Alice Town', ready: false,
      points: mia, track: straight(mia), arriveYards: 500, tide: { noaa: null, note: 'station to confirm' }, home: { from: null, points: [] } }
  ];
})();

// The captain's own route, tapped on the map in Setup and saved in the setup
// as myRoute = { name, points: [ { name, lat, lon, stream } ] }. 2 to 30 points.
const MY_ROUTE_MAX = 30;   // routes step 4 (was 12)
function myRouteFrom(saved) {
  const m = saved && saved.myRoute;
  if (!m || !Array.isArray(m.points)) return null;
  const ok = v => typeof v === 'number' && isFinite(v);
  const points = m.points.filter(p => p && ok(p.lat) && ok(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
    .slice(0, MY_ROUTE_MAX)
    .map((p, i) => ({ id: 'p' + (i + 1), name: String(p.name || 'Point ' + (i + 1)).slice(0, 30), lat: p.lat, lon: p.lon, stream: !!p.stream }));
  if (points.length < 2) return null;
  const name = String(m.name || 'My route').slice(0, 40);
  return { id: 'mine', name, sub: points[0].name + ' \u2192 ' + points[points.length - 1].name, ready: true, mine: true,
    points, track: points.map(p => ({ lat: p.lat, lon: p.lon })), arriveYards: 500,
    tide: { noaa: null, note: 'nearest station picked later' }, home: { from: null, points: [] } };
}
// Routes a captain can pick today: the ready presets, then their own route if saved.
function readyRoutes(saved) { const mine = myRouteFrom(saved); return ROUTES.filter(r => r.ready).concat(mine ? [mine] : []); }
// A route saved in My routes (my-routes.js), in this file's shape; null if none.
function routeFromMyRoutes(id) {
  if (typeof MyRoutes === 'undefined' || !id) return null;
  const s = MyRoutes.get(id);
  if (!s || !Array.isArray(s.points) || s.points.length < 2) return null;
  const points = s.points.map((p, i) => ({ id: 'p' + (i + 1), name: p.name, lat: p.lat, lon: p.lon, stream: !!p.stream }));
  const line = MyRoutes.lineOf(s);
  return { id: s.id, name: s.name, sub: points[0].name + ' \u2192 ' + points[points.length - 1].name, ready: true, mine: true,
    source: s.source || 'file', file: s.file || null, copyOf: s.copyOf || null, createdAt: s.createdAt || 0,
    points, track: (line.length >= 2 ? line.map(p => ({ lat: p[0], lon: p[1] })) : points.map(p => ({ lat: p.lat, lon: p.lon }))),
    arriveYards: 500, tide: { noaa: null, note: 'not set' }, home: { from: null, points: [] } };
}
// A hidden route for testing Live on something other than Abaco (routes step 2):
// only with ?testroute=1 in the address. Palm Beach Inlet to Boynton Inlet, offshore.
var TEST_ROUTE = { id: 'test-boynton', name: 'Test: Palm Beach Inlet → Boynton Inlet', sub: 'Hidden test route', ready: false,
  points: [{ id: 'p1', name: 'Palm Beach Inlet', lat: 26.7665, lon: -80.0335, stream: false },
           { id: 'p2', name: 'Offshore', lat: 26.6500, lon: -79.9900, stream: false },
           { id: 'p3', name: 'Boynton Inlet', lat: 26.5450, lon: -80.0430, stream: false }],
  track: [{ lat: 26.7665, lon: -80.0335 }, { lat: 26.6500, lon: -79.9900 }, { lat: 26.5450, lon: -80.0430 }],
  arriveYards: 500, tide: { noaa: null, note: 'not set' }, home: { from: null, points: [] } };
function testRouteOn() {
  try { return new URLSearchParams(location.search).get('testroute') === '1'; } catch (e) { return false; }
}
// A running trip's route (routes step 2): ready-made routes, then My routes,
// then the trip's own copy. null if none has it (the page then says so).
function findRoute(id, saved, tripCopy) {
  const preset = ROUTES.find(r => r.id === id);
  if (preset) return preset.ready ? preset : null;   // draft routes never run on Live (review I4)
  if (id === 'test-boynton') return testRouteOn() ? TEST_ROUTE : (tripCopy && tripCopy.id === id && typeof LiveRoute !== 'undefined' ? LiveRoute.fromCopy(tripCopy) : null);
  const legacy = id === 'mine' ? myRouteFrom(saved) : null;
  return legacy || routeFromMyRoutes(id) || (tripCopy && tripCopy.id === id && typeof LiveRoute !== 'undefined' ? LiveRoute.fromCopy(tripCopy) : null);
}
// The route for a saved id (the Plan page's choice); anything unknown or not ready falls back to Abaco.
// The route the captain last picked (routes step 4): the setup's { id, dir }, or, on a phone with
// no setup yet, cx:beta:pick (so picking a route never creates a setup and skips the setup offer).
const PICK_KEY = 'cx:beta:pick';
function routeChoice(setup, store) {
  if (setup && setup.route && setup.route.id) return setup.route;
  try { const st = store || localStorage; const p = JSON.parse(st.getItem(PICK_KEY) || 'null'); if (p && typeof p.id === 'string') return { id: p.id, dir: p.dir === 'home' ? 'home' : 'over' }; } catch (e) {}
  return null;
}
function routeById(id, saved) { return readyRoutes(saved).find(r => r.id === id) || routeFromMyRoutes(id) || ROUTES[0]; }
// Length along the route's line, in nautical miles.
function routeNm(r) {
  const R = 3440.065, rad = d => d * Math.PI / 180;
  let total = 0;
  for (let i = 1; i < r.track.length; i++) {
    const a = r.track[i - 1], b = r.track[i];
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    total += 2 * R * Math.asin(Math.sqrt(x));
  }
  return total;
}
