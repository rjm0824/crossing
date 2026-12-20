# Routes Step 1: Route Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give beta the pieces every later routes step needs, with no screen changes: read a GPX file, thin and pack a route line, pick check points, and save up to 50 routes on the phone (moving the old drawn route in).

**Architecture:** Three new plain-JavaScript modules in `beta/js/`, each written like `trip-math.js` (a global object in the browser, `module.exports` in Node) so the same code runs on the phone and in `node --test`. No library, no network. A small test page measures how much the iPhone lets a web page store.

**Tech Stack:** Plain ES5-style JavaScript (as the rest of `beta/js/`), `node --test` with `node:assert`, browser `localStorage`.

**Spec:** `docs/designs/routes.md` (revision 5), build step 1. Sections used: "Load a route file", "Thinning a line", "Picking the check points", "My routes and saving".

## Global Constraints

- All work in `beta/` only (plus the CI workflow line in Task 5). Never touch `next/`, the live `index.html` or `original/`.
- Saved data under `cx:beta:` keys only; never read or write `next/`'s keys.
- Planning aid, never navigation: no bearings, headings, course-to-steer or wording that promises safety in any new text.
- Every changed page bumps its `?v=` tags; `beta/sw.js` `VERSION` equals `beta/version.json` `version`; new scripts join the `FILES` list in `beta/sw.js` (lines 20-30).
- Limits (verbatim from the spec): 5 MB file; 1,000 points stored per line; 300 points sent / kept with a trip; 2 to 30 check points; 50 saved routes; check-point names up to 30 characters; Douglas-Peucker from 10 yards, ×1.5 per try; evenly spaced points every 15 nm, rounded up, between 1 and 8; Gulf Stream box 80.1 W to 79.3 W, south of 28 N; waypoints within 0.25 nm of a route become named points; line stored as an encoded polyline, 5 decimals.
- Copy (verbatim): "That file is too big to be a route." · "This doesn't look like a route file. Plotters save routes as GPX." · "We joined these waypoints in the order they were saved. Check the line." · "You have 50 saved routes. Delete one to save this." · "Your phone's storage for this app is full. Delete a saved route or a past trip, then try again."
- Run `/pr-check` before the pull request. PR description starts with the 3 lines RJ asked for (what changed, what to test on the phone, the Menu version).

## Review Focus

1. **A GPX with odd but legal XML** (CDATA names, `&amp;` in names, single-quoted attributes, `lat`/`lon` in either order, Windows line endings) must still read. Test in Task 3.
2. **Our own export read back** (`map.js` 159-164: every line point named `GNO001`…, check points as `wpt`) must keep the real names, not the `GNO` ones. Test in Task 3.
3. **A line that loops back on itself or has repeated points** (a track sitting at the dock) must not break thinning or produce zero-length stretches. Test in Task 1.
4. **Storage full mid-save** must leave the old saved routes intact and return `full`, never throw. Test in Task 4.
5. **The migration running twice** (two pages opening, or after RJ deletes "mine") must never duplicate or resurrect the old drawn route. Test in Task 4.

---

## File Structure

| File | Responsibility |
|---|---|
| `beta/js/route-line.js` (new) | Line maths: length, Douglas-Peucker thinning to a count, encoded-polyline pack and unpack, Gulf Stream box, check-point picker. Global `RouteLine`. |
| `beta/js/gpx-import.js` (new) | Reads GPX text into choices (routes, tracks, waypoints) and turns one choice into a route candidate. Global `GpxImport`. Needs `RouteLine`. |
| `beta/js/my-routes.js` (new) | My routes storage under `cx:beta:routes`: list, get, save, rename, remove, the one-time move of `myRoute`. Global `MyRoutes`. Needs `RouteLine`. |
| `beta/test/routes.test.js` (new) | Node tests for the three modules. |
| `beta/test/gpx/*.gpx` (new) | Hand-written sample files. |
| `beta/storage-test.html` (new) | One-off page RJ opens on his iPhone to measure storage. |
| `beta/index.html`, `setup.html`, `live.html`, `mytrips.html` | Load the new scripts and run the move once. |
| `beta/sw.js`, `beta/version.json` | Offline list and version. |
| `.github/workflows/checks.yml` | Run every `beta/test/*.test.js`, not just `trip.test.js`. |

Shared types used below:

- `LatLon` = `[lat, lon]` (numbers).
- `CheckPoint` = `{ name: string (≤30), lat, lon, stream: boolean }`.
- `SavedRoute` = `{ id, name, source: 'file'|'drawn'|'copy'|'shared', file: string|null, createdAt: ms, line: string (encoded polyline), points: CheckPoint[] }`.

---

### Task 1: Line maths (`route-line.js`)

**Files:**
- Create: `beta/js/route-line.js`
- Test: `beta/test/routes.test.js`

**Interfaces:**
- Produces:
  - `RouteLine.lengthNm(line: LatLon[]) -> number`
  - `RouteLine.thin(line: LatLon[], maxCount: number) -> LatLon[]` (always keeps first and last; returns input unchanged when `length <= maxCount`)
  - `RouteLine.encode(line: LatLon[]) -> string` and `RouteLine.decode(s: string) -> LatLon[]` (Google encoded polyline, precision 5)
  - `RouteLine.dedupe(line: LatLon[]) -> LatLon[]` (drops consecutive points closer than 1 m and invalid positions)

- [ ] **Step 1: Write the failing tests** in `beta/test/routes.test.js` (create it with `const test = require('node:test'); const assert = require('node:assert'); const RL = require('../js/route-line.js');`):

```js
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
```

- [ ] **Step 2: Run** `node --test beta/test/routes.test.js` — expected: FAIL, cannot find `../js/route-line.js`.

- [ ] **Step 3: Implement `RouteLine` in `beta/js/route-line.js`**, wrapped like `trip-math.js` (`var RouteLine = (function () { ... })(); if (typeof module !== 'undefined') module.exports = RouteLine;`). Distances by haversine with R = 3440.065 nm (as `routes.js` `routeNm`). `thin`: Douglas-Peucker with perpendicular distance in yards on a local flat projection; start tolerance 10 yards, multiply by 1.5 until `result.length <= maxCount`. `encode`/`decode`: standard polyline algorithm, rounding to 5 decimals.

- [ ] **Step 4: Run** `node --test beta/test/routes.test.js` — expected: all PASS. Also `node --check beta/js/route-line.js`.

- [ ] **Step 5: Commit** `git add beta/js/route-line.js beta/test/routes.test.js && git commit -m "beta: route line maths (thin, pack, length)"`

### Task 2: Check-point picker and Gulf Stream box

**Files:**
- Modify: `beta/js/route-line.js`
- Test: `beta/test/routes.test.js`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `RouteLine.inStreamBox(lat, lon) -> boolean` (true when `-80.1 <= lon <= -79.3 && lat < 28`)
  - `RouteLine.pickCheckPoints(line: LatLon[], named: {name, lat, lon, stream?}[]) -> CheckPoint[]` (2 to 30, in order along the line)

- [ ] **Step 1: Write the failing tests:**

```js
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
```

- [ ] **Step 2: Run** `node --test beta/test/routes.test.js` — expected: the new tests FAIL (`pickCheckPoints is not a function`).

- [ ] **Step 3: Implement** in `route-line.js`. Rules (spec, "Picking the check points"): start and finish always (a named point within 0.25 nm of an end gives its name, else "Start"/"Finish"); all named points between, ordered by distance along the line; if more than 28 between, keep 28 evenly spaced; if none between, add `clamp(ceil(lengthNm / 15), 1, 8)` points evenly spaced by distance along the line, named `"Mile " + Math.round(nm)`. `stream`: the named point's own value if given, else `inStreamBox`.

- [ ] **Step 4: Run** `node --test beta/test/routes.test.js` — expected: all PASS.

- [ ] **Step 5: Commit** `git commit -am "beta: check-point picker and Gulf Stream box"`

### Task 3: GPX reader (`gpx-import.js`)

**Files:**
- Create: `beta/js/gpx-import.js`, `beta/test/gpx/garmin-route.gpx`, `navionics-track.gpx`, `aquamap-route.gpx`, `crossing-export.gpx`, `long-track.gpx` (generated by the test from code, not committed, if simpler), `loose-waypoints.gpx`, `two-routes.gpx`, `odd-xml.gpx`, `not-gpx.txt`
- Test: `beta/test/routes.test.js`

**Interfaces:**
- Consumes: Task 1 and 2 (`RouteLine.dedupe`, `thin`, `lengthNm`, `pickCheckPoints`).
- Produces:
  - `GpxImport.read(text: string) -> { ok: true, choices: Choice[] } | { ok: false, error: 'too_big'|'not_gpx'|'empty', message: string }`
  - `Choice = { name: string, kind: 'rte'|'trk'|'wpt', line: LatLon[], named: {name, lat, lon}[], joined: boolean }`
  - `GpxImport.toRoute(choice: Choice) -> { name, line: LatLon[] (≤1000), points: CheckPoint[], note: string|null }` (`note` is the joined-waypoints copy when `joined`)
  - `GpxImport.MAX_BYTES = 5 * 1024 * 1024`

- [ ] **Step 1: Write the sample files** by hand in each style: Garmin (`<rte><name>` with named `<rtept>`), Navionics (`<trk><trkseg>` only, no names), Aqua Map (`<rte>` plus `<wpt>`), our own export (copy the shape `map.js` 159-164 writes: `<wpt>` check points, `<rte>` with every `<rtept>` named `GNO001`…), two routes in one file, waypoints only, and `odd-xml.gpx` with CDATA name, `&amp;`, single quotes, `lon` before `lat`, CRLF endings.

- [ ] **Step 2: Write the failing tests:**

```js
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
```

- [ ] **Step 3: Run** `node --test beta/test/routes.test.js` — expected: FAIL, cannot find `../js/gpx-import.js`.

- [ ] **Step 4: Implement `GpxImport`** (same wrapper; in Node it `require`s `./route-line.js`, in the browser it uses the global). A small reader, not `DOMParser`: find `<gpx` (else `not_gpx`); match `<(rte|trk)>…</\1>` blocks and their `rtept`/`trkpt`; match `wpt` elements; read `lat`/`lon` attributes in any order and quote style; read `<name>` with CDATA and the five XML entities decoded. Choices: each `rte`, each `trk` (all segments joined); if neither, one `wpt` choice with `joined: true`. For an `rte` choice, waypoints within 0.25 nm of its line are added to `named`; points whose name `isAutoName` are dropped from `named`. `isAutoName(n)`: `/^(GNO|WPT|RTE|TRK|PT)\s*\d+$/i` or `/^\d+$/`. Choice `name`: the block's `<name>`, else the file's first `<name>`, else "Route". `toRoute`: `dedupe`, `thin(…, 1000)`, `pickCheckPoints(line, named)`. Empty after cleaning: `{ ok: false, error: 'empty', message: "This doesn't look like a route file. Plotters save routes as GPX." }`.

- [ ] **Step 5: Run** `node --test beta/test/routes.test.js` — expected: all PASS.

- [ ] **Step 6: Commit** `git add beta/js/gpx-import.js beta/test && git commit -m "beta: GPX reader with sample files"`

### Task 4: My routes storage and the move (`my-routes.js`)

**Files:**
- Create: `beta/js/my-routes.js`
- Test: `beta/test/routes.test.js`

**Interfaces:**
- Consumes: Task 1 (`encode`, `decode`, `thin`).
- Produces (all take an optional `store` with `getItem`/`setItem`, defaulting to `localStorage`, so Node tests pass a fake):
  - `MyRoutes.KEY = 'cx:beta:routes'`, `MyRoutes.MAX = 50`
  - `MyRoutes.list(store) -> SavedRoute[]` (newest first)
  - `MyRoutes.get(id, store) -> SavedRoute|null`
  - `MyRoutes.lineOf(saved) -> LatLon[]` (decoded)
  - `MyRoutes.save({ name, source, file, line: LatLon[], points }, store) -> { ok: true, id } | { ok: false, reason: 'limit'|'full', message }`
  - `MyRoutes.rename(id, name, store) -> boolean`, `MyRoutes.remove(id, store) -> boolean`
  - `MyRoutes.moveOldRoute(setup, store) -> boolean` (true if it moved something)
  - Stored shape: `{ v: 1, moved: boolean, routes: SavedRoute[] }`; ids `'r' + Date.now().toString(36)` (add a suffix if taken); the moved route's id is `'mine'`.

- [ ] **Step 1: Write the failing tests** (a fake store: `function fakeStore(limit){ const m = {}; return { getItem: k => k in m ? m[k] : null, setItem: (k, v) => { if (limit && v.length > limit) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m[k] = v; }, m }; }`):

```js
const MR = require('../js/my-routes.js');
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
```

- [ ] **Step 2: Run** `node --test beta/test/routes.test.js` — expected: FAIL, cannot find `../js/my-routes.js`.

- [ ] **Step 3: Implement `MyRoutes`** (same wrapper). Every write goes through one `write(data, store)` that catches any exception and returns `false`; `save` returns `full` when `write` fails and leaves the earlier stored value untouched (build the new string first, write once). `moveOldRoute`: does nothing if `moved` is true or there is no valid `myRoute`; otherwise adds the route with id `'mine'`, `source: 'drawn'`, its points kept as check points (names cut to 30) and its line made from those points, sets `moved: true`. `setup.myRoute` is not changed.

- [ ] **Step 4: Run** `node --test beta/test/routes.test.js` — expected: all PASS.

- [ ] **Step 5: Commit** `git add beta/js/my-routes.js beta/test/routes.test.js && git commit -m "beta: My routes storage and the one-time move"`

### Task 5: Wire in, storage measurement, checks

**Files:**
- Create: `beta/storage-test.html`
- Modify: `beta/index.html` (after `js/routes.js`, line 155), `beta/setup.html` (after line 22), `beta/live.html` (before `js/setup.js`, line 397), `beta/mytrips.html` (after line 73); `beta/sw.js` (`FILES`, `VERSION`), `beta/version.json`; `.github/workflows/checks.yml` (the "Trip maths… (beta/)" step)

**Interfaces:**
- Consumes: `RouteLine`, `GpxImport` (only `index.html` and `setup.html` need it for later steps; load it on those two), `MyRoutes.moveOldRoute`.

- [ ] **Step 1:** Add `<script src="js/route-line.js?v=r1"></script>` and `<script src="js/my-routes.js?v=r1"></script>` to the four pages (and `js/gpx-import.js?v=r1` on `index.html` and `setup.html`), then one line after them: `<script>try{MyRoutes.moveOldRoute(JSON.parse(localStorage.getItem('cx:beta:setup')||'null'))}catch(e){}</script>`.

- [ ] **Step 2:** Create `beta/storage-test.html`: a plain page (BETA banner, "Planning aid, not for navigation" line) with one button, "Measure storage". It writes growing strings to the key `cx:beta:storagetest` until `setItem` throws, shows the largest size that fitted in characters and in MB, then deletes the key. Text explains: "This checks how much this app can save on this phone. It deletes its test data when done." Not added to `sw.js` `FILES` and not linked from menus.

- [ ] **Step 3:** Add `'js/route-line.js', 'js/gpx-import.js', 'js/my-routes.js'` to `FILES` in `beta/sw.js`; set `VERSION` and `version.json` to `2026-12-21-r1` (or the day it ships, `-r1`).

- [ ] **Step 4:** In `.github/workflows/checks.yml`, change `node --test beta/test/trip.test.js` to `node --test beta/test/*.test.js`.

- [ ] **Step 5: Run** `node --test beta/test/*.test.js` (expected: all PASS, trip tests unchanged) and `for f in beta/js/*.js; do node --check "$f"; done` (expected: no output). Open `beta/index.html`, `setup.html`, `live.html` and `mytrips.html` with Playwright at 390 px and iPad size, on a page whose `localStorage` already has a setup with `myRoute` and an ended trip: no console errors, nothing looks different, and `cx:beta:routes` holds the moved route once.

- [ ] **Step 6: Commit** `git add -A beta .github/workflows/checks.yml && git commit -m "beta: load the route modules, move the old drawn route, storage test page"`

- [ ] **Step 7:** Run `/pr-check`, push the branch, and (with RJ's OK) open the pull request. Description's first three lines: what changed (route reading and saving, nothing on screen yet), what to test on the phone (open `/crossing/beta/storage-test.html`, tap Measure storage, send RJ's number back; open the app and check nothing changed), the Menu version (`2026-12-21-r1`). Then plain English, a 5-minute iPhone test, and how to undo (revert the pull request; the moved route sits unused under `cx:beta:routes`, and `myRoute` is untouched).
