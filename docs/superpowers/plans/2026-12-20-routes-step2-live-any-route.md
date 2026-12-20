# Routes Step 2: Live Runs Any Route Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Live, the Plan page, My Trips, the Family tab and hand-over work for any route, not only Abaco. Abaco behaves exactly as today. Only Abaco is offered on screen; a hidden test route (`?testroute=1`) exercises the new paths.

**Architecture:** A new pure module `beta/js/live-route.js` (global `LiveRoute`, Node-testable like `trip-math.js`) turns a route plus a direction into everything Live needs: points, line, finish, names, and the Hide-my-home cut. For Abaco it hands back today's globals (`WP`, `TRACK`, `DEST`, Live's `DIRS`) unchanged, so Live's code reads one object `LR` instead of the Abaco globals. `routes.js` learns to find saved routes (My routes) and the trip's own copy; trips keep their route.

**Tech Stack:** Plain ES5-style JavaScript, `node --test`, the Playwright screen harness `beta/test/screens.js`.

**Spec:** `docs/designs/routes.md` (revision 5): "Running any route", "What the family sees" (the check-point cut only; the line is sent in step 5), "Build steps and files" step 2.

## Global Constraints

- `beta/` only. `next/`, the live `index.html`, `original/` and `tracker-service/` are not touched (the tracker changes are step 3).
- Abaco unchanged: same trip name, arrival rule (500 yards or past the longitude, twice), home points (Guana Cay, Whale Cay), tide, weather points and extras. Every existing test in `beta/test/trip.test.js` and `beta/test/screens.js` keeps passing untouched.
- Any other route (spec table, verbatim): trip name "[Start] to [Finish]", from the first and last check points; arrived = within the captain's arrival circle (250 / 500 / 1,000 yards) of the finish, twice, no "past a line"; trip home = the route reversed (line and check points in reverse order, Gulf Stream ticks kept); tide "Tide: not set for this route"; fuel from Setup and the route's length; weather points = the check points.
- Copy (verbatim): "This trip's route is no longer saved" · "Save a home port in Setup to hide where you keep the boat at both ends."
- Hide my home cut: before Start sends them, check points inside `circle()` round (a) the phone's position at Start and (b) the home port if saved are dropped; if fewer than 2 remain, the first and last of what's left of the line become "Start" and "Finish". The trip-home destination is still sent as "Home".
- Saved data under `cx:beta:` only. The setup's route becomes `route: { id, dir }` (`dir` "over" | "home"); a missing `dir` means "over".
- Planning aid, never navigation: no new bearings, headings or wording that promises safety.
- Every change: bump changed `?v=` tags; `beta/sw.js` `VERSION` = `beta/version.json` (`2026-12-2x-r2`, the day it ships); new files in `sw.js` `FILES`; run `/pr-check`.

## Review Focus

1. **A trip started before this update** (no `routeId`, `dir` set, Abaco) must resume and end exactly as before. Test in Task 4.
2. **A route whose saved copy was deleted** while a trip was running must keep running from the trip's own copy, and a past trip must not be mis-filed as Abaco. Test in Task 2.
3. **Hide my home with the whole route inside the circle** (a short test run from the dock) must not send home's position and must not crash Start. Test in Task 1.
4. **The trip home on another route** must arrive at the reversed route's finish, not Abaco's Palm Beach point. Test in Task 1.
5. **A hand-over link from a phone with a My routes id** must not make the other device pick a different route of the same id. Test in Task 4.

---

## File Structure

| File | Responsibility |
|---|---|
| `beta/js/live-route.js` (new) | Pure: route + direction → Live's route object `LR`; arrival check for non-Abaco; Hide-my-home cut. Global `LiveRoute`. |
| `beta/js/routes.js` | `findRoute` (ready-made → My routes → trip copy), the hidden test route, `routeById` sees My routes. |
| `beta/js/trip-math.js` | `inArrivalZone` handles a circle-only arrival. |
| `beta/js/live.js` | Reads `LR` instead of `WP` / `TRACK` / `DEST` / `DIRS`; trip keeps its route; cut at Start. |
| `beta/js/views.js`, `beta/js/familytab.js` | Route names and weather points from the trip's route. |
| `beta/js/trip-events.js` | Hand-over carries the route id. |
| `beta/js/mytrips.js` | Planned and past trips keep `routeId` and a route copy. |
| `beta/js/active-route.js`, `beta/js/mysetup.js` | Plan page draws the route's own line; reads `route.dir`. |
| `beta/test/routes.test.js`, `beta/test/trip.test.js`, `beta/test/screens.js` | Tests. |

Shared shapes:

- `LivePoint` = `{ id, name, lat, lon, stream: boolean }`.
- `LR` (Live route) = `{ abaco: boolean, id, dir: 'over'|'home', name: string, points: LivePoint[], line: {lat,lon}[], dest: string, finish: {lat, lon}, arrive: object|null }`. For Abaco `points` = `WP`, `line` = `TRACK`, `dest` = `DEST`, `name` = `DIRS[dir].name`, `arrive` = `DIRS[dir].arrive`. For others `arrive` = `null`.
- `RouteCopy` (kept with a trip) = `{ id, name, points: LivePoint[] (as run, already reversed for home), line: [lat, lon][] (≤300) }`.

---

### Task 1: `LiveRoute` and the circle arrival

**Files:**
- Create: `beta/js/live-route.js`
- Modify: `beta/js/trip-math.js:136-141` (`inArrivalZone`)
- Test: `beta/test/routes.test.js`, `beta/test/trip.test.js`

**Interfaces:**
- Produces:
  - `LiveRoute.forRoute(route, dir, abaco) -> LR` where `route` is a routes.js route (`{ id, name, points, track }`, `track` = `{lat,lon}[]`) and `abaco` = `{ WP, TRACK, DEST, DIRS }` (Live passes its globals). For `route.id === 'abaco'` (or no route) returns the Abaco `LR`.
  - `LiveRoute.copyOf(lr) -> RouteCopy` (line thinned with `RouteLine.thin(…, 300)`).
  - `LiveRoute.fromCopy(copy) -> route` (back to the routes.js shape, `dir` already applied: `fromCopy` output is used with `dir = 'over'`).
  - `LiveRoute.cutNearHome(points, line, centres: {lat,lon}[], radiusNm) -> { points: LivePoint[], line: {lat,lon}[] } | null` (`null` when fewer than 2 line points are left).
  - `TripMath.inArrivalZone(reading, rules)`: when `rules.arrive` has no `pastSide`, true only within `rules.arriveNm` (else 500 yards) of `rules.arrive`.

- [ ] **Step 1: Write the failing tests** in `beta/test/routes.test.js` (`const LV = require('../js/live-route.js');`, an `ABACO` fixture `{ WP:[…2 points…], TRACK:[…], DEST:'Green Turtle', DIRS:{ over:{ name:'Crossing over: …', arrive:{lat:26.77,lon:-77.33,pastSide:'east',pastLon:-77.325} }, home:{…} } }` and a `TEST` route of 3 points Inlet → Mid (stream true) → Boynton):

```js
test('Abaco comes back unchanged', () => {
  const lr = LV.forRoute({ id: 'abaco' }, 'over', ABACO);
  assert.strictEqual(lr.abaco, true); assert.strictEqual(lr.points, ABACO.WP);
  assert.strictEqual(lr.line, ABACO.TRACK); assert.strictEqual(lr.dest, 'Green Turtle');
  assert.strictEqual(lr.arrive, ABACO.DIRS.over.arrive);
});
test('another route: name from the ends, no past-a-line arrival', () => {
  const lr = LV.forRoute(TEST, 'over', ABACO);
  assert.strictEqual(lr.name, 'Inlet to Boynton'); assert.strictEqual(lr.dest, 'Boynton');
  assert.strictEqual(lr.arrive, null); assert.deepStrictEqual(lr.finish, { lat: TEST.points[2].lat, lon: TEST.points[2].lon });
});
test('trip home is the route reversed, ticks kept (Review Focus 4)', () => {
  const lr = LV.forRoute(TEST, 'home', ABACO);
  assert.deepStrictEqual(lr.points.map(p => p.name), ['Boynton', 'Mid', 'Inlet']);
  assert.strictEqual(lr.points[1].stream, true);
  assert.deepStrictEqual(lr.finish, { lat: TEST.points[0].lat, lon: TEST.points[0].lon });
  assert.strictEqual(lr.name, 'Boynton to Inlet');
});
test('copy keeps at most 300 line points and round-trips', () => {
  const big = Object.assign({}, TEST, { track: Array.from({ length: 900 }, (_, i) => ({ lat: 26.77 - i * 0.0003, lon: -80.03 + Math.sin(i / 30) * 0.002 })) });
  const c = LV.copyOf(LV.forRoute(big, 'over', ABACO));
  assert.ok(c.line.length <= 300);
  assert.deepStrictEqual(LV.forRoute(LV.fromCopy(c), 'over', ABACO).points.map(p => p.name), ['Inlet', 'Mid', 'Boynton']);
});
test('cut near home drops points inside the circles', () => {
  const lr = LV.forRoute(TEST, 'over', ABACO);
  const cut = LV.cutNearHome(lr.points, lr.line, [{ lat: TEST.points[0].lat, lon: TEST.points[0].lon }], 0.5);
  assert.ok(!cut.points.some(p => p.name === 'Inlet'));
  assert.strictEqual(cut.points[0].name, 'Start');
  assert.ok(cut.line.every(p => RL.distNm([p.lat, p.lon], [TEST.points[0].lat, TEST.points[0].lon]) > 0.5));
});
test('a route all inside the circle gives null, never home (Review Focus 3)', () => {
  const lr = LV.forRoute(TEST, 'over', ABACO);
  assert.strictEqual(LV.cutNearHome(lr.points, lr.line, [{ lat: 26.6, lon: -80.0 }], 100), null);
});
```

and in `beta/test/trip.test.js`:

```js
test('circle-only arrival: inside the circle yes, past the longitude no', () => {
  const rules = { arrive: { lat: 26.5, lon: -80.05 }, arriveNm: 0.247 };
  assert.strictEqual(TM.inArrivalZone({ lat: 26.501, lon: -80.05 }, rules), true);
  assert.strictEqual(TM.inArrivalZone({ lat: 26.5, lon: -79.0 }, rules), false);
});
```

- [ ] **Step 2: Run** `node --test beta/test/routes.test.js beta/test/trip.test.js` — expected: FAIL (cannot find `live-route.js`; the circle test fails on the `-79.0` reading).

- [ ] **Step 3: Implement** `live-route.js` (same wrapper as `my-routes.js`, requires `./route-line.js` in Node) and the `inArrivalZone` branch. Point ids for non-Abaco routes: keep the route's `id` if it has one, else `'p' + (i + 1)`. `cutNearHome`: filter `line` and `points` by `distNm > radiusNm` from every centre; when the first or last remaining check point is not the first or last remaining line point, add "Start" / "Finish" at the line's remaining ends (stream from `RouteLine.inStreamBox`).

- [ ] **Step 4: Run** `node --test beta/test/routes.test.js beta/test/trip.test.js` — expected: all PASS.

- [ ] **Step 5: Commit** `git add beta/js/live-route.js beta/js/trip-math.js beta/test && git commit -m "beta: LiveRoute (any route for Live) and circle-only arrival"`

### Task 2: Finding a route (`routes.js`)

**Files:**
- Modify: `beta/js/routes.js:50-70`
- Test: `beta/test/routes.test.js` (loads `routes.js` with `node:vm` into a context holding stub `WP_OUT`, `TRACK_OUT`, `NOAA_TIDE_STATION`, `MyRoutes`, `RouteLine`, `LiveRoute`, `location`)

**Interfaces:**
- Consumes: `MyRoutes.get(id)`, `MyRoutes.lineOf(saved)` (step 1); `LiveRoute.fromCopy(copy)` (Task 1).
- Produces:
  - `findRoute(id, saved, tripCopy) -> route | null`: ready-made routes (ready or not, by id), then `MyRoutes.get(id)` as a route (`points` from its check points, `track` from its line), then `tripCopy` if `tripCopy.id === id`; else `null`.
  - `routeById(id, saved)`: as today, but also finds My routes; still falls back to Abaco (the Plan page's choice, not a running trip).
  - `TEST_ROUTE` (id `'test-boynton'`, `ready: false`, 3 points Palm Beach Inlet 26.7665 N 80.0335 W → offshore 26.6500 N 79.9900 W (stream false) → Boynton Inlet 26.5450 N 80.0430 W): `findRoute` returns it only when `location.search` has `testroute=1`.

- [ ] **Step 1: Write the failing tests:**

```js
test('findRoute: ready-made, then My routes, then the trip copy (Review Focus 2)', () => {
  const ctx = loadRoutes({ myRoutes: { r1: savedRoute('Bimini run') } });
  assert.strictEqual(ctx.findRoute('abaco', null, null).id, 'abaco');
  assert.strictEqual(ctx.findRoute('r1', null, null).name, 'Bimini run');
  assert.ok(ctx.findRoute('r1', null, null).track.length >= 2);
  const copy = { id: 'gone', name: 'Old', points: [/* 2 LivePoints */], line: [[26, -80], [26.5, -79.5]] };
  assert.strictEqual(ctx.findRoute('gone', null, copy).name, 'Old');
  assert.strictEqual(ctx.findRoute('gone', null, null), null);
});
test('the test route only with ?testroute=1', () => {
  assert.strictEqual(loadRoutes({}).findRoute('test-boynton', null, null), null);
  assert.strictEqual(loadRoutes({ search: '?testroute=1' }).findRoute('test-boynton', null, null).points.length, 3);
});
test('routeById still falls back to Abaco and now sees My routes', () => {
  const ctx = loadRoutes({ myRoutes: { r1: savedRoute('Bimini run') } });
  assert.strictEqual(ctx.routeById('nope', null).id, 'abaco');
  assert.strictEqual(ctx.routeById('r1', null).name, 'Bimini run');
});
```

(`loadRoutes(opts)` reads `beta/js/routes.js`, runs it in a `vm` context with the stubs above plus a fake `MyRoutes` whose `get` serves `opts.myRoutes`, and returns the context; `savedRoute(name)` builds a SavedRoute via the real `MyRoutes.save` on a fake store.)

- [ ] **Step 2: Run** `node --test beta/test/routes.test.js` — expected: FAIL (`findRoute is not defined`).

- [ ] **Step 3: Implement** in `routes.js`. `const` globals become reachable from `vm` only as context properties, so declare `findRoute` and `TEST_ROUTE` with `function` / `var`. A My routes route has `ready: true, mine: true, arriveYards: 500, tide: { noaa: null, note: 'not set' }, home: { from: null, points: [] }`, point ids `'p' + (i + 1)`.

- [ ] **Step 4: Run** `node --test beta/test/routes.test.js` — expected: all PASS; `node --test beta/test/trip.test.js` unchanged.

- [ ] **Step 5: Commit** `git commit -am "beta: findRoute (ready-made, My routes, trip copy) and the hidden test route"`

### Task 3: Live runs `LR`

**Files:**
- Modify: `beta/live.html` (load `routes.js`, `live-route.js` before `live.js`), `beta/js/live.js` (lines 19-39, 158, 180, 195, 222, 285-297, 333-347, 362-364, 411-416, 495-520, 580, 692-732, 771, 900, 963, 1072-1074, 1127-1131, 1156, 1185-1198), `beta/js/views.js:208`
- Test: `beta/test/screens.js`

**Interfaces:**
- Consumes: `findRoute`, `TEST_ROUTE` (Task 2); `LiveRoute.forRoute`, `copyOf`, `fromCopy`, `cutNearHome` (Task 1).
- Produces: the running trip (`cx:beta:trip`) gains `routeId: string` and `routeCopy: RouteCopy`; Live sets `window.RT = { id, abaco, wp }` from `LR` so `views.js` and `forecast.js` use the trip's points.

- [ ] **Step 1: Write the failing screen tests** in `beta/test/screens.js` (same style as the `?practice=1` scenarios at line 883):
  - "Live: hidden test route runs a practice trip to Boynton": open `live.html?practice=1&testroute=1` with setup `route: { id: 'test-boynton', dir: 'over' }`; expect the direction row to read "Palm Beach Inlet to Boynton Inlet", Start a practice run, expect the started route sent to the practice tracker to have 3 points ending "Boynton Inlet", and the trip in storage to have `routeId === 'test-boynton'` and `routeCopy.points.length === 3`.
  - "Live: test route arrives inside the circle, not past Abaco's line": feed positions near Boynton Inlet twice 5 s apart; expect the arrived screen.
  - "Live: Hide my home cuts check points near the start": with `circleYd: 1000` and Hide my home on, starting at the inlet; the sent points have no point named "Palm Beach Inlet" and the first is named "Start".
  - "Live: route deleted mid-trip keeps running": start on a My routes route, delete it from `cx:beta:routes`, reload; the trip still shows its name and no "no longer saved" message; with `routeCopy` also removed, the page shows "This trip's route is no longer saved".
  - "Live: Abaco unchanged": the existing scenarios pass untouched (no new assertions needed).

- [ ] **Step 2: Run** `node beta/test/screens.js` — expected: the four new scenarios FAIL; all existing scenarios PASS.

- [ ] **Step 3: Implement** in `live.js`:
  - Direction: `DIR` from the URL as today, else `setup.route.dir`; `pickDir` also saves `setup.route.dir`.
  - Route: running trip → `findRoute(trip.routeId || 'abaco', setup, trip.routeCopy)`; no trip → `findRoute(setup.route.id || 'abaco', setup, null)`; `null` → show "This trip's route is no longer saved" in the route card and keep Abaco off (Start disabled). `LR = LiveRoute.forRoute(route, DIR, { WP, TRACK, DEST, DIRS })`.
  - Replace Abaco globals: `RULES.points` from `LR.points`, `RULES.arrive` = `LR.arrive || LR.finish`, `RULES.arriveNm` = circle in nm, `RULES.name` = `LR.name`, `RULES.dest` = `LR.dest`; every `TRACK` → `LR.line`, `WP` → `LR.points`, `DEST` → `LR.dest`; direction buttons read `LiveRoute.forRoute(route, 'over'|'home', …).name`; the shared message says "Heading to " + `LR.dest` + "!" for non-Abaco (Abaco text unchanged).
  - Start: save `routeId` and `routeCopy = LiveRoute.copyOf(LR)` on the trip; with Hide my home on, send `cutNearHome(LR.points, LR.line, [startPoint, homePort()].filter(Boolean), circle() nm)`; when it returns `null`, do not start and say "This route is all inside your Hide my home circle."; with Hide my home on and no home port, show "Save a home port in Setup to hide where you keep the boat at both ends." under the Start button.
  - `window.RT = { id: LR.id, abaco: LR.abaco, wp: LR.points.map(p => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, ocean: !!p.stream })) }` before the first forecast; `views.js` line 208 reads `RT.wp` instead of `WP`.

- [ ] **Step 4: Run** `node beta/test/screens.js` and `node --test beta/test/*.test.js` — expected: all PASS.

- [ ] **Step 5: Commit** `git add -A beta && git commit -m "beta: Live runs any route (LR), trip keeps its route, Hide my home cut at Start"`

### Task 4: Trips, hand-over and the Family tab keep the route

**Files:**
- Modify: `beta/js/trip-events.js:160-183`, `beta/js/mytrips.js:18-29, 128-140`, `beta/js/familytab.js:55`
- Test: `beta/test/trip.test.js`

**Interfaces:**
- Consumes: `RouteCopy` (Task 1), `trip.routeId` / `trip.routeCopy` (Task 3).
- Produces:
  - Hand-over: `handoverHash(trip)` adds `r: trip.routeId` when set; `readHandover` returns `routeId` only when it is a ready-made id (`abaco`, `ftl-bimini`, `mia-bimini`, `test-boynton`), else `routeId: null` and `routeIdOwn: true`.
  - My Trips: `clean()` keeps `routeId` (≤30 chars) and `routeCopy`; `capture()` stores `route: t.routeId || 'abaco'` and `routeCopy: t.routeCopy || null` on the past trip.
  - Family tab: route text from `trip.routeCopy` ("[first] → [last]"), else today's `WP[0].name → DEST`.

- [ ] **Step 1: Write the failing tests:**

```js
test('hand-over carries a ready-made route id', () => {
  const h = TE.handoverHash(Object.assign(baseTrip(), { routeId: 'test-boynton' }));
  assert.strictEqual(TE.readHandover(h).routeId, 'test-boynton');
});
test('hand-over never trusts a My routes id (Review Focus 5)', () => {
  const r = TE.readHandover(TE.handoverHash(Object.assign(baseTrip(), { routeId: 'rk3x9' })));
  assert.strictEqual(r.routeId, null); assert.strictEqual(r.routeIdOwn, true);
});
test('an old trip with no routeId still reads as Abaco (Review Focus 1)', () => {
  assert.strictEqual(TE.readHandover(TE.handoverHash(baseTrip())).routeId, null);
});
test('past trip keeps its route id and copy', () => {
  // seed cx:beta:trip ended with routeId 'test-boynton' and a 3-point routeCopy, run MyTrips capture
  // expect the new past trip to have route 'test-boynton' and routeCopy.points.length 3
});
```

(`baseTrip()` is the trip object the existing hand-over tests in `trip.test.js` already build; the last test uses the fake `localStorage` the existing My Trips tests use.)

- [ ] **Step 2: Run** `node --test beta/test/trip.test.js` — expected: the four new tests FAIL.

- [ ] **Step 3: Implement** the three changes. Live, on a continued trip (`readHandover` result): `routeId` set → `findRoute(routeId)`; `routeIdOwn` → no route on this device yet, show the check points it gets from the tracker as straight lines (step 5 fills this in), and until then the Abaco-free card text "Route from the other device".

- [ ] **Step 4: Run** `node --test beta/test/*.test.js` and `node beta/test/screens.js` — expected: all PASS.

- [ ] **Step 5: Commit** `git commit -am "beta: trips, hand-over and Family tab keep the trip's route"`

### Task 5: Plan page draws the route's line; ship

**Files:**
- Modify: `beta/js/active-route.js:14-20`, `beta/js/mysetup.js:27`, `beta/index.html`, `beta/setup.html`, `beta/live.html`, `beta/mytrips.html`, `beta/family-tab.html` (`?v=` tags, new script), `beta/sw.js`, `beta/version.json`
- Test: `beta/test/screens.js`

**Interfaces:**
- Consumes: `findRoute` / `routeById` (Task 2), `live-route.js` (Task 1).

- [ ] **Step 1: Write the failing screen test** "Plan: a My routes route draws its own line": seed `cx:beta:routes` with a 50-point curved route and setup `route: { id: <its id>, dir: 'over' }`; open `index.html`; expect the map's route line to have about 50 points (not 2-3 straight stretches) and the tide card hidden ("Tide: not set for this route" shown).

- [ ] **Step 2: Run** `node beta/test/screens.js` — expected: the new scenario FAILS.

- [ ] **Step 3: Implement**: in `buildRoute()` for non-Abaco, `track` = the route's own `track` (reversed when `HOME`), `wp` = its points; `cum` and `totalNm` along `track` with check-point distances found by nearest index. `mysetup.js` reads `s.route.dir` when the URL has no `trip`. Where `plan.js` 242 hides the Palm Beach tide, add the line "Tide: not set for this route". Add `js/live-route.js` to `sw.js` `FILES` and to `live.html`, `index.html`, `setup.html`, `mytrips.html`; bump changed `?v=` tags; set `VERSION` and `version.json`.

- [ ] **Step 4: Run** `node --test beta/test/*.test.js`, `node beta/test/screens.js`, `bash .claude/pr-check/check.sh` — expected: all PASS, "All mechanical checks passed."

- [ ] **Step 5: Commit** `git add -A beta && git commit -m "beta: Plan page draws the route's own line; ship routes step 2"`, then `/pr-check`, push, and (with RJ's OK) open the pull request. First three lines: what changed (Live and Plan can run routes other than Abaco; you still only see Abaco), what to test (open `/crossing/beta/live.html?practice=1&testroute=1`, run a practice trip to Boynton, and a normal Abaco practice run), the Menu version.
