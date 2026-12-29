// Closer track maths and storage (save a trip as a route, build 3).
// Run: node --test beta/test/trip-route.test.js
const test = require('node:test');
const assert = require('node:assert');
const TR = require('../js/trip-route.js');
const RL = require('../js/route-line.js');

const SEC = 1000, MIN = 60 * SEC;
const T0 = Date.UTC(2026, 11, 20, 14, 0, 0);
// Drives a made-up boat: legs of { kt, min, brg } (brg in degrees), a fix every 10 s when it moved 20 yards.
function run(legs, lat = 26.8, lon = -79.9) {
  const f = [[T0, T0, lat, lon]];
  let t = T0;
  for (const g of legs) {
    if (g.gap) { t += g.gap * MIN; const nm = (g.kt || 0) * g.gap / 60; lon += nm / 60 / Math.cos(lat * Math.PI / 180); f.push([t, t, lat, lon]); continue; }
    for (let s = 0; s < g.min * 60; s += 10) {
      t += 10 * SEC;
      const nm = g.kt * 10 / 3600, b = (g.brg == null ? 90 : g.brg) * Math.PI / 180;
      lat += nm * Math.cos(b) / 60; lon += nm * Math.sin(b) / 60 / Math.cos(lat * Math.PI / 180);
      const last = f[f.length - 1];
      if (RL.distNm([last[2], last[3]], [lat, lon]) * 2025.37 >= 20) f.push([t, t, lat, lon]); else last[1] = t;
    }
  }
  return f;
}
const at = (f, min) => { const t = T0 + min * MIN; const p = f.filter((x) => x[0] <= t).pop(); return [p[2], p[3]]; };
const A = (f, home) => TR.analyse(f, { home: home || null });
const RUN = { kt: 25, min: 20 };

test('slow spot: 45 min at 2 kt is one spot, where the drift began', () => {
  const f = run([RUN, { kt: 2, min: 45, brg: 0 }, RUN]), r = A(f);
  assert.strictEqual(r.spots.length, 1);
  assert.ok(Math.abs(r.spots[0].min - 45) <= 2, String(r.spots[0].min));
  assert.strictEqual(r.spots[0].name, 'Slow spot, ' + r.spots[0].min + ' min');
  assert.ok(RL.distNm([r.spots[0].lat, r.spots[0].lon], at(f, 20)) < 0.1);
});
test('no spot for 13 min slow, or for an hour at 7 kt', () => {
  assert.strictEqual(A(run([RUN, { kt: 2, min: 13 }, RUN])).spots.length, 0);
  assert.strictEqual(A(run([RUN, { kt: 7, min: 60 }, RUN])).spots.length, 0);
});
test('a 90 s burst inside a 40 min drift stays one spot', () => {
  const r = A(run([RUN, { kt: 2, min: 20 }, { kt: 12, min: 1.5 }, { kt: 2, min: 20 }, RUN]));
  assert.strictEqual(r.spots.length, 1);
  assert.ok(r.spots[0].min >= 38, String(r.spots[0].min));
});
test('two stops 0.2 nm apart become one, minutes added', () => {
  // Off the first spot for 4 min and back near it.
  const r = A(run([RUN, { kt: 0, min: 20 }, { kt: 20, min: 4, brg: 0 }, { kt: 20, min: 3.4, brg: 180 }, { kt: 0, min: 20 }, RUN]));
  assert.strictEqual(r.spots.length, 1);
  assert.ok(r.spots[0].min >= 36 && r.spots[0].min <= 44, String(r.spots[0].min));
});
test('no spot within 500 yd of either end, or inside the home circle', () => {
  assert.strictEqual(A(run([{ kt: 0, min: 30 }, RUN, { kt: 0, min: 30 }])).spots.length, 0);
  const f = run([RUN, { kt: 0, min: 30 }, RUN]), s = at(f, 20);
  assert.strictEqual(A(f).spots.length, 1);
  assert.strictEqual(A(f, { lat: s[0], lon: s[1], nm: 0.25 }).spots.length, 0);
});
test('a stop is not a gap; 18 min with nothing recorded is', () => {
  assert.strictEqual(A(run([RUN, { kt: 0, min: 40 }, RUN])).gaps.length, 0);
  const g = A(run([RUN, { gap: 18, kt: 25 }, RUN])).gaps;
  assert.strictEqual(g.length, 1);
  assert.strictEqual(g[0].min, 18);
  assert.ok(RL.distNm(g[0].from, g[0].to) > 7);
});
test('a gap is never counted as a slow spot', () => {
  assert.strictEqual(A(run([RUN, { gap: 40, kt: 0.5 }, RUN])).spots.length, 0);
});
test('sitting still drops out of the line', () => {
  const still = []; for (let i = 0; i < 60; i++) still.push({ kt: 1.3, min: 0.5, brg: i % 2 ? 270 : 90 });
  const f = run([RUN].concat(still, [RUN])), stop = at(f, 35);
  const near = A(f).line.filter((p) => RL.distNm(p, stop) * 2025.37 < 45);
  assert.ok(near.length <= 3, 'points left at the stop: ' + near.length);
});
test('the line drops a bad fix and keeps to 1,000 points', () => {
  const f = run([{ kt: 25, min: 400 }]);
  f.splice(500, 0, [f[499][0] + 5 * SEC, f[499][0] + 5 * SEC, 30, -70]);
  const l = A(f).line;
  assert.ok(l.length >= 2 && l.length <= 1000);
  assert.ok(l.every((p) => p[0] < 27));
});
test('nothing recorded gives an empty result, never an error', () => {
  assert.deepStrictEqual(A([]), { line: [], spots: [], gaps: [] });
  assert.strictEqual(A([[T0, T0, 26, -80]]).spots.length, 0);
});
test('covers: not when shared positions fall inside a hole in the closer track (two tabs)', () => {
  const trail = Array.from({ length: 121 }, (_, m) => ({ t: T0 + m * MIN, lat: 26, lon: -80 }));
  const full = run([{ kt: 25, min: 120 }]), hole = full.filter((x) => x[0] < T0 + 30 * MIN || x[0] > T0 + 90 * MIN);
  assert.strictEqual(TR.covers(full, trail), true);
  assert.strictEqual(TR.covers(hole, trail), false);
  // A real lock: neither track has anything for that hour.
  assert.strictEqual(TR.covers(hole, trail.filter((p) => p.t < T0 + 30 * MIN || p.t > T0 + 90 * MIN)), true);
});
test('covers: the whole run, not half of it', () => {
  const f = run([{ kt: 25, min: 60 }]), trail = [0, 20, 40, 60].map((m) => ({ t: T0 + m * MIN, lat: 26, lon: -80 }));
  assert.strictEqual(TR.covers(f, trail), true);
  assert.strictEqual(TR.covers(f.filter((x) => x[0] >= T0 + 20 * MIN), trail), false);
  assert.strictEqual(TR.covers(f.filter((x) => x[0] <= T0 + 40 * MIN), trail), false);
  assert.strictEqual(TR.covers([], trail), false);
  assert.strictEqual(TR.covers(f, []), false);
});

// ---- fine-track.js: the working copy on the phone ----
const FT = require('../js/fine-track.js');
function fakeStore() {
  const d = {}; let writes = 0, full = false;
  return { getItem: (k) => (k in d ? d[k] : null), removeItem: (k) => { delete d[k]; },
    setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); writes++; d[k] = String(v); },
    get writes() { return writes; }, fill: () => { full = true; }, data: d };
}
const pt = (i, yd) => ({ lat: 26.8, lon: -79.9 + i * (yd || 30) / 2025.37 / 60 / Math.cos(26.8 * Math.PI / 180) });

test('add: every 10 s and 20 yards, else the last fix is only extended', () => {
  const s = fakeStore(); FT.clear(s);
  FT.add(T0, pt(0), T0, s); FT.add(T0, pt(1), T0 + 5 * SEC, s);
  FT.add(T0, pt(1), T0 + 10 * SEC, s); FT.add(T0, pt(1), T0 + 40 * SEC, s);
  FT.flush(s);
  const f = FT.load(T0, s);
  assert.strictEqual(f.length, 2);
  assert.deepStrictEqual([f[0][0] - T0, f[1][0] - T0, f[1][1] - T0], [0, 10 * SEC, 40 * SEC]);
});
test('add writes at most once a minute; flush writes now', () => {
  const s = fakeStore(); FT.clear(s);
  for (let i = 0; i <= 17; i++) FT.add(T0, pt(i), T0 + i * 10 * SEC, s);
  assert.ok(s.writes <= 3, String(s.writes));
  FT.flush(s);
  assert.strictEqual(FT.load(T0, s).length, 18);
});
test('picks up after a reload, and never mixes two trips', () => {
  const s = fakeStore(); FT.clear(s);
  FT.add(T0, pt(0), T0, s); FT.flush(s); FT.forget();
  FT.add(T0, pt(1), T0 + 10 * SEC, s); FT.flush(s);
  assert.strictEqual(FT.load(T0, s).length, 2);
  assert.deepStrictEqual(FT.load(T0 + 1, s), []);
  FT.add(T0 + 1, pt(0), T0 + 60 * SEC, s); FT.flush(s);
  assert.strictEqual(FT.load(T0 + 1, s).length, 1);
});
test('past 6,000 fixes the older half is thinned, with no made-up gap', () => {
  const s = fakeStore(); FT.clear(s);
  for (let i = 0; i <= 14000; i++) FT.add(T0, pt(i), T0 + i * 10 * SEC, s);
  FT.flush(s);
  const f = FT.load(T0, s);
  assert.ok(f.length <= 6000 && f.length > 4000, String(f.length));
  assert.strictEqual(f[0][0], T0); assert.strictEqual(f[f.length - 1][0], T0 + 140000 * SEC);
  const r = TR.analyse(f, { home: null });
  assert.strictEqual(r.gaps.length, 0);
  assert.ok(Math.abs(RL.lengthNm(r.line) - 14000 * 30 / 2025.37) < 1, String(RL.lengthNm(r.line)));
});
test('thinning keeps a real gap', () => {
  const s = fakeStore(); FT.clear(s);
  for (let i = 0; i <= 6100; i++) FT.add(T0, pt(i), T0 + i * 10 * SEC + (i > 100 ? 20 * MIN : 0), s);
  FT.flush(s);
  assert.strictEqual(TR.analyse(FT.load(T0, s), { home: null }).gaps.length, 1);
});
test('storage full: false, never an error', () => {
  const s = fakeStore(); FT.clear(s); s.fill();
  assert.strictEqual(FT.add(T0, pt(0), T0, s), false);
  assert.strictEqual(FT.flush(s), false);
});
test('flush with nothing recorded writes nothing', () => {
  const s = fakeStore(); FT.clear(s);
  assert.strictEqual(FT.flush(s), true);
  assert.strictEqual(s.writes, 0);
});
test('tidy: kept underway and for 10 min after the end, else cleared', () => {
  const s = fakeStore(), put = () => { FT.clear(s); FT.add(T0, pt(0), T0, s); FT.flush(s); }, left = () => FT.load(T0, s).length;
  const end = T0 + 60 * MIN, trip = { startedAt: T0, status: 'ended', endedAt: end };
  put(); FT.tidy({ startedAt: T0, status: 'underway' }, end, s); assert.strictEqual(left(), 1);
  FT.tidy(trip, end + 9 * MIN, s); assert.strictEqual(left(), 1);
  FT.tidy(trip, end + 11 * MIN, s); assert.strictEqual(left(), 0);
  put(); FT.tidy(null, end, s); assert.strictEqual(left(), 0);
  put(); FT.tidy({ startedAt: T0 + 5, status: 'underway' }, end, s); assert.strictEqual(left(), 0);
});
