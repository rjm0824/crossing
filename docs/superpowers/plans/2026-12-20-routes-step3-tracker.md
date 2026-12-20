# Routes Step 3: Tracker Keeps the Route Line Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The tracker service stores a trip's route line and Gulf Stream ticks, accepts a whole-route change mid-trip, and sends the line to followers only when they don't already have it.

**Architecture:** All rules stay pure functions in `tracker-service/src/rules.js` (tested with `node --test`); `src/index.js` only reads and writes D1. One new migration adds four columns to `trips`, with defaults so the published program keeps working. Nothing in `beta/` changes in this step; step 5 makes the app use it.

**Tech Stack:** Cloudflare Worker + D1, plain ES modules, `node:test`.

**Spec:** `docs/designs/routes.md` (revision 5), section "Tracker changes"; request and rule style from `docs/designs/tracker-service.md`.

## Global Constraints

- One pull request to `tracker-service/` plus `docs/designs/tracker-service.md`. Tested on the **preview** tracker before RJ approves; RJ deploys (`wrangler` needs his Cloudflare login, never in this session).
- Old answers stay the same for old trips: no new field appears unless it says something (as `addTripExtras` does today).
- `line`: optional, 2 to 300 `[lat, lon]` pairs, each rounded to 5 decimals; more than 300 is refused (`bad_request`), never cut.
- Check points keep `stream: true` when sent (today `rules.js` 75 drops it); `false` is not stored.
- `POST /v1/route`: newest device time wins; the same request id twice changes nothing; after 5 changes per trip it answers `too_many`.
- Planning aid wording only; no secrets in code or tests.
- Migration `tracker-service/migrations/0004_route_version.sql`: `route_v` (1), `route_t` (0), `route_changes` (0), `route_req` (null).

## Review Focus

1. An old trip row (before 0004, no line, `route_v` 1) reads exactly as today: same keys, plus only `routeV: 1` and `routeT: 0`.
2. A late, older destination change (`dest` item with `t` before the route change) must not bring back a destination the route change cleared.
3. A follower polling every 10 s with `haveRoute` equal to the version never gets the line again (size stays as today).
4. A route change on an ended trip is refused (`not_underway`) and changes nothing.
5. A replayed route change (same request id, same or later network retry) after a newer change must not undo the newer one.

---

### Task 1: Start keeps the line and the Gulf Stream ticks

**Files:**
- Create: `tracker-service/migrations/0004_route_version.sql`
- Modify: `tracker-service/src/rules.js:50-90` (`validateStart`, split out `validateRoute`)
- Modify: `tracker-service/src/index.js:85-96` (INSERT sets `route_v` 1, `route_t` 0)
- Test: `tracker-service/test/rules.test.js`

**Interfaces:**
- Produces: `validateRoute(r, type) -> { ok: true, route } | { ok: false }` where `route = { name, points: [{ name, lat, lon, stream? }], dest, cruiseKt?, line? }`; `validateStart` uses it.

- [ ] **Step 1: Write the failing tests**

```js
test('start keeps a line of 2 to 300 points, rounded to 5 decimals', () => {
  const line = [[26.7712345, -80.0312345], [26.5, -79.9], [26.3, -79.8]];
  const v = validateStart(startBody({ route: { ...startBody().route, line } }), NOW);
  assert.deepEqual(JSON.parse(v.fields.route_json).line, [[26.77123, -80.03123], [26.5, -79.9], [26.3, -79.8]]);
});
test('start refuses a line over 300 points or with a bad pair', () => {
  const long = Array.from({ length: 301 }, (_, i) => [26 + i / 1000, -80]);
  assert.equal(validateStart(startBody({ route: { ...startBody().route, line: long } }), NOW).error, 'bad_request');
  assert.equal(validateStart(startBody({ route: { ...startBody().route, line: [[26, -80], [99, -80]] } }), NOW).error, 'bad_request');
  assert.equal(validateStart(startBody({ route: { ...startBody().route, line: [[26, -80]] } }), NOW).error, 'bad_request');
});
test('start keeps the Gulf Stream tick, only when true', () => {
  const pts = [{ name: 'A', lat: 26.7, lon: -80, stream: false }, { name: 'B', lat: 26.6, lon: -79.5, stream: true }];
  const r = JSON.parse(validateStart(startBody({ route: { ...startBody().route, points: pts } }), NOW).fields.route_json);
  assert.deepEqual(r.points, [{ name: 'A', lat: 26.7, lon: -80 }, { name: 'B', lat: 26.6, lon: -79.5, stream: true }]);
});
test('start with no line stores no line key (old trips unchanged)', () => {
  assert.equal('line' in JSON.parse(validateStart(startBody(), NOW).fields.route_json), false);
});
```

- [ ] **Step 2: Run** `cd tracker-service && npm test`. Expected: the four new tests FAIL.
- [ ] **Step 3: Implement** `validateRoute` and the migration (`ALTER TABLE trips ADD COLUMN route_v INTEGER NOT NULL DEFAULT 1; … route_t INTEGER NOT NULL DEFAULT 0; … route_changes INTEGER NOT NULL DEFAULT 0; … route_req TEXT;`, with the 0002-style header comment). The INSERT needs no change: the defaults are the Start values.
- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Commit** `tracker: Start keeps the route line and Gulf Stream ticks`

### Task 2: A whole-route change (`POST /v1/route`)

**Files:**
- Modify: `tracker-service/src/rules.js` (new `checkRouteChange`), `tracker-service/src/index.js` (new handler, route table at line ~252)
- Test: `tracker-service/test/rules.test.js`

**Interfaces:**
- Consumes: `validateRoute` (Task 1).
- Produces: `checkRouteChange(body, trip, now) -> { ok: false, error } | { ok: true, same: true } | { ok: true, older: true } | { ok: true, next }`, where `next` holds `route_json, route_v, route_t, route_changes, route_req, planned_arrival, overdue_at, overdue_set_t, dest_json: null, dest_t`.
- Request body: `{ tripKey, id, t, route, plannedArrival, overdueAt }`. Answers: `{ status, routeV }` (200), `400 bad_request`, `400 too_many`, `409 not_underway`, `404 not_found`.

- [ ] **Step 1: Write the failing tests** (use the existing `trip()` helper, with `route_v: 1, route_t: 0, route_changes: 0, route_req: null`):
  - `'a route change replaces the route, bumps the version and clears a new destination'`: `next.route_v === 2`, `next.route_t === t`, `next.dest_json === null`, `next.dest_t >= t`, `next.planned_arrival`/`overdue_at` from the body.
  - `'the same request id twice changes nothing (Review Focus 5)'`: trip with `route_req: 'r1'`, body `id: 'r1'` → `{ ok: true, same: true }`.
  - `'an older route change loses to the newer one'`: trip `route_t: t`, body `t: t - 1` → `{ ok: true, older: true }`.
  - `'the sixth change answers too_many'`: `route_changes: 5` → `error: 'too_many'`.
  - `'an ended trip refuses a route change (Review Focus 4)'`: `status: 'arrived'` → `error: 'not_underway'`.
  - `'a bad route or bad times are refused as at Start'`: one point, `overdueAt < plannedArrival`, `t` more than `FUTURE_SLACK` ahead → `error: 'bad_request'`.
  - `'a late older destination does not come back after a route change (Review Focus 2)'`: `applyItems` on the `next` trip with a `dest` item `t - 60e3` leaves `dest_json` null.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL (`checkRouteChange` not exported).
- [ ] **Step 3: Implement** `checkRouteChange`: refuse a non-underway trip first; then `id` must match `ITEM_ID`, and `t` must be whole and no later than `now + FUTURE_SLACK`; then `same` when `id === trip.route_req`; then `older` when `t <= trip.route_t`; then `too_many` when `route_changes >= 5`; then validate the route and times with Start's rules. `overdue_set_t` becomes `max(trip.overdue_set_t, t)` and `dest_t` becomes `max(trip.dest_t, t)`. The handler does one `UPDATE trips SET … WHERE id = ? AND route_t < ?` (the newest wins even between two requests at once) and answers `{ status: 'underway', routeV }`.
- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Commit** `tracker: POST /v1/route replaces a running trip's route`

### Task 3: Followers get the line only when they need it

**Files:**
- Modify: `tracker-service/src/rules.js:289-358` (`shapeRead`, `addTripExtras`), `tracker-service/src/index.js:168-184` (`read` passes `body.haveRoute`)
- Test: `tracker-service/test/rules.test.js`

**Interfaces:**
- Produces: `shapeRead(trip, items, now, pollSeconds, haveRoute)`. An underway answer always has `routeV` and `routeT`, and `route` without `line` unless `haveRoute !== trip.route_v`. An arrived answer adds `line` next to `points` when the route has one. `haveRoute` that is not a whole number 1 or more counts as "has nothing".

- [ ] **Step 1: Write the failing tests:**
  - `'an old trip reads as before, plus routeV 1 and routeT 0 (Review Focus 1)'`: deep-equal the old answer's keys plus the two new ones.
  - `'a follower with the current version gets no line (Review Focus 3)'`: `haveRoute: 2`, `route_v: 2` → `!('line' in out.route)`.
  - `'a follower with an older version or none gets the line'`: `haveRoute: 1` and `undefined` → `out.route.line.length === 3`.
  - `'an arrived answer carries the line'`: `status: 'arrived'`, recent `end_learned_at` → `out.line.length === 3`.
  - `'a bad haveRoute is a 400 in read'`: in the `read` handler test style if there is one; otherwise `shapeRead` treats `'x'` as nothing.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** in `shapeRead` and `read` (validate `haveRoute` as `body.after` is validated: absent, or a whole number ≥ 1, else `bad_request`).
- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Commit** `tracker: followers get the route line only when it changed`

### Task 4: Design doc, local end-to-end check, ship

**Files:**
- Modify: `docs/designs/tracker-service.md` ("What Is Stored", "Requests and Answers" with a new `POST /v1/route` entry, "Rules"), `tracker-service/test/local-check.mjs` (a Start with a line, a route change, a read with and without `haveRoute`), `tracker-service/README.md` (migration 0004 in the deploy steps)

- [ ] **Step 1: Add the local checks** to `local-check.mjs` in its existing style.
- [ ] **Step 2: Run** `npm test`. Expected: all PASS. If `npx wrangler dev` can run here, also run `local-check.mjs`; otherwise say in the PR that only RJ's preview deploy runs it.
- [ ] **Step 3: Update the docs**, then commit `tracker: document route lines and route changes`.
- [ ] **Step 4:** run `/pr-check`; draft the PR description. Its first three lines: what changed (the tracker can hold a route's line and a whole-route change; the app doesn't use it until step 5); what to test (RJ applies migration 0004 and deploys to the **preview** tracker, then a beta practice run still works end to end); the Menu version (unchanged, no app change). Include the exact `wrangler d1 migrations apply` and `wrangler deploy` commands for preview, how to check it worked, and how to undo (redeploy the previous version; the new columns are harmless left in place). Open the PR only with RJ's OK.
