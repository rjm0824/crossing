# Routes step 5: during a trip — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Family see the same curvy route line the captain sees, the captain can switch to a whole different route mid-trip, and a second device picks up a My route from the tracker.

**Architecture:** All app work is in `beta/`. The tracker already accepts and returns the line and route changes (step 3, rjm0824/crossing#103): `/v1/start` takes `route.line`, `POST /v1/route` changes the route, `/v1/read` takes `haveRoute` and answers `route`, `routeV`, `routeT`. Step 5 is the app side only: Live sends the line and route changes, the family page and the second device read them. No tracker code changes.

**As built (Dec 21):** the route-change pieces (nearLine, fromBoat, directLeg, routeChange, DIRECT_NAME) live in `beta/js/live-route.js` as `LiveRoute.*`, not TripEvents; a waiting change is kept in `trip.routePending`, not the send queue.

**Tech Stack:** Plain ES5 browser scripts (IIFE modules with `module.exports` for tests), Leaflet maps, `node --test` unit tests, Playwright screen suite (`beta/test/screens.js`).

**Spec:** `docs/designs/routes.md` revision 5: "During a trip", "Hide my home", "Family page", "Second device", and Build steps row 5.

## Global Constraints

- Planning aid, never navigation: no course-to-steer, no turn-by-turn, no wording that promises safety (pr-check checks it).
- Work only in `beta/` plus root `privacy.html`. Never `index.html`, `next/`, `original/`, `tracker/Code.gs`, `tracker-service/`.
- Every changed beta file: bump its `?v=` tag; `beta/sw.js` `VERSION` = `beta/version.json` = `2026-12-21-r5`; new files go in sw.js `FILES`.
- Line sent at start or on a change: at most 300 `{lat, lon}` pairs, 5 decimals, thinned with `RouteLine.thin`, check points carry `stream: true` ticks.
- Hide my home on: line and check points are cut with `LiveRoute.cutNearHome` around the phone's position and the home port, radius `TripEvents.ydToNm(circle())`. Hide my home off: nothing is cut (RJ, D6).
- Point names (start and finish) are always sent as their real names, even when Hide my home cuts positions (RJ, Dec 20).
- Whole-route change starts at the boat (RJ, Dec 21): the new line is cut at its point nearest the boat and runs on to the new finish; the part behind the boat is dropped. Its start mark reads "Route changed here, [time]". The boat's real track so far stays drawn (green, solid), so family see track so far, then the new line.
- A spot on the map (no route) stays as today: a gold dot with its name, straight-line times, no line drawn (RJ, Dec 21).
- Direct leg (RJ approved, Dec 21, limit 10 nm): a spot off the current route follows the current route to its point nearest the spot, then one straight leg to it, only when that leg is under 10 nm. The leg gets its own dashed look and the label "Direct line, not a route". Over the limit: today's gold dot, no line.
- Built to grow: `routeChange` takes a route from any source (`source`: 'ready', 'mine', 'shared', later 'estimated'). A later estimated route (no existing route to the place) must plug in here without changing this code, drawn in its own look and labelled "Estimated route. Not for navigation." Not built in step 5.
- Whole-route change: refuse when the new route's line passes more than **2 nm** from the boat. Copy: "This route doesn't pass near where you are now."
- Route changes per trip: at most **5**; the tracker answers `too_many` after that. Copy (new, for RJ's OK): "You've changed the route 5 times on this trip. Start a new trip to change it again."
- Family line after a change: "Route changed at [time]" (RJ OK, Dec 20), shown when `routeV > 1`.
- Trips without a line (older trips, older tracker) draw exactly as today.
- Prerequisite: step 3 is deployed to the preview tracker (`crossing-tracker-preview`). RJ deploys it and confirms; this session cannot reach that host. Screen tests use the practice tracker fake.

## Review Focus

1. **Offline when changing the route.** The change must queue like `dest` does and send when signal comes back, with the newest change winning; a queued change must not be lost on reload. Test in Task 3.
2. **A route change on a page already running a trip that started before this version** (no `trip.routeCopy.line`). The change still works and the family page goes from points-only to the line. Test in Task 3 and Task 4.
3. **Hide my home with a new route that ends at home.** The new line is cut near home, the dest is still "Home", and the end rule is the home rule. Test in Task 3.
4. **Family page held for hours.** Sending `haveRoute` means the line is not re-sent every 10 s; when `routeV` goes up the new line replaces the old one and the map refits once. Test in Task 4.
5. **Second device with a My route when the tracker read fails** (no signal). It falls back to today's "Route from the other device" wording and tries again on the next read, never blocking pick-up. Test in Task 5.

---

### Task 1: Start sends the line

**Files:**
- Modify: `beta/js/live-route.js` (add `lineForSend`)
- Modify: `beta/js/live.js:535-560` (Start body)
- Test: `beta/test/routes.test.js`, `beta/test/screens.js`

**Interfaces:**
- Produces: `LiveRoute.lineForSend(line: [{lat,lon}], max = 300) -> [[lat, lon], ...]` (rounded to 5 decimals, thinned to ≤ max with `RouteLine.thin`, first and last kept).
- Produces: `LiveRoute.pointsForSend(points) -> [{name, lat, lon, stream?}]` (keeps `stream: true`, drops other fields).

- [ ] **Step 1: Write the failing tests** in `routes.test.js`:
  - `lineForSend thins a 1,000-point line to 300 and keeps the ends`: length ≤ 300, `[0]` and last equal the input ends rounded to 5 decimals.
  - `lineForSend rounds to 5 decimals`: `26.7654321` → `26.76543`.
  - `pointsForSend keeps stream ticks`: input `{name:'GS in', lat, lon, stream:true, extra:1}` → `{name, lat, lon, stream:true}` with no `extra`.
- [ ] **Step 2: Run** `node --test beta/test/routes.test.js` → FAIL (`lineForSend is not a function`).
- [ ] **Step 3: Implement both in `live-route.js`;** in `live.js` Start, build `sendLine = LiveRoute.lineForSend(hideStart ? cut.line : LR.line)` and send `route.line = sendLine` (omit when fewer than 2 pairs). `sendPoints` uses `pointsForSend`.
- [ ] **Step 4: Screen test** `Start: sends the route line` (practice fake records the body): `route.line.length` between 2 and 300, and with Hide my home on, no line point lies inside the circle round the start.
- [ ] **Step 5: Run** unit tests and `ONLY='Start: sends the route line'` screen test → PASS. Commit.

### Task 2: Tracker client and the practice fake learn `/v1/route`

**Files:**
- Modify: `beta/js/practice-tracker.js:15-30`
- Test: `beta/test/trip.test.js`

**Interfaces:**
- Produces: practice fake answers `/v1/route` with `{ ok:true, data:{ status:'changed', routeV: n } }` (n counts up from 2 per trip), `too_many` after 5, and `/v1/read` with `routeV` and `routeT` once changed. It keeps the last route so `/v1/read` returns it (line omitted when `haveRoute === routeV`).

- [ ] **Step 1: Failing tests** `practice tracker: route changes count up, sixth is too_many` and `practice tracker: read leaves out the line when haveRoute matches`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** in `practice-tracker.js` (kept in memory per tripKey, like the rest of the fake).
- [ ] **Step 4: Run** → PASS. Commit.

### Task 3: Change destination offers a whole route

**Files:**
- Modify: `beta/js/live.js:1195-1285` (Change destination), `beta/js/where-to.js` (a `'trip'` mode), `beta/js/trip-events.js` (queue item kind `'route'`)
- Modify: `beta/live.html` (the sheet button in the dest dialog)
- Test: `beta/test/trip.test.js`, `beta/test/screens.js`

**Interfaces:**
- Consumes: `WhereToSheet.open({ from: 'trip', onUse(routeChoice) })`, `LiveRoute.lineForSend`, `pointsForSend`, `cutNearHome`, `TripEvents.destRule`.
- Produces: `TripEvents.nearLine(boat:{lat,lon}, line:[{lat,lon}], maxNm=2) -> { ok: boolean, index: number }` (index of the nearest line point).
- Produces: `TripEvents.fromBoat(line:[{lat,lon}], points, index) -> { line, points }` (line from the nearest point on; check points behind the boat dropped; first point named "Route changed here").
- Produces: `TripEvents.routeChange(trip, route, boat, now, opts) -> { body, plannedArrival, overdueAt, endRule } | { error: 'far' }` (route is cut with `fromBoat` before anything else) where `body` is the `/v1/route` body `{tripKey, id, t, route:{name, points, line, dest, cruiseKt}, plannedArrival, overdueAt}`. `id` is a random 16-hex id per change so a resend is idempotent.
- Produces: `TripEvents.directLeg(line:[{lat,lon}], spot:{name,lat,lon}, maxNm=10) -> { line, legFrom: number, legNm } | null` (route line up to its point nearest the spot, then the spot; null when the leg is 10 nm or more). The spot change sends this as a route change with `source: 'direct'`, so family draw the leg dashed. The tracker keeps only name, lat, lon and stream on points, so the leg is marked by the check point where it starts, named "Direct line, not a route" (`TripEvents.DIRECT_NAME`); no tracker change.
- Produces: queue item `{ kind: 'route', id, body }`; newest `t` wins, so only the latest queued route item is kept.

- [ ] **Step 1: Failing tests** in `trip.test.js`:
  - `nearLine: 1.9 nm off is ok, 2.1 nm is not`.
  - `routeChange: arrival is measured along the new line from the nearest point` (straight test line of 30 nm, boat at 10 nm, cruise 20 kt → plannedArrival = now + 1 h, rounded up to the minute like `destEstimate`).
  - `routeChange: a route ending within 15 nm of the home port gets the home rule and dest 'Home'`.
  - `routeChange: Hide my home cuts the new line near home but keeps the real start and finish names`.
  - `fromBoat: the new line starts at the point nearest the boat and keeps the real finish name` (30-point line, boat beside point 12 → line[0] is point 12, last point name unchanged, no check point before 12).
  - `routeChange: route.source is kept, so a later 'estimated' source needs no change here`.
  - `routeChange: a trip from before this version (no routeCopy.line) still makes a body`.
  - `directLeg: 9.9 nm leg is drawn, 10.1 nm is null`.
  - `directLeg: follows the route to the nearest point, then one straight leg`.
  - `queue keeps only the newest route change`.
- [ ] **Step 2: Run** `node --test beta/test/trip.test.js` → FAIL.
- [ ] **Step 3: Implement** `nearLine` and `routeChange` in `trip-events.js`. In `live.js`, the dest dialog gets a "Pick another route" row that opens the Where to sheet in `'trip'` mode (no Setup writes, no Recent until sent). On pick: `routeChange(...)`; `'far'` shows the far copy; else update `trip.routeCopy` (points and line), `trip.plannedArrival`, `trip.overdueAt`, `trip.endRule`, save, enqueue `'route'` plus the existing `'overdue'` item, redraw Live's map and say "✓ Now on [name]". The sender treats `too_many` as final: show the 5-changes copy and drop the item; `not_underway` drops it silently.
- [ ] **Step 4: Screen tests**:
  - `Trip: change to a whole route` (practice trip on Abaco, pick a My route that passes near the boat → Live shows the new name, the fake got one `/v1/route`).
  - `Family: after a route change, the green track and the new line from the boat both show` (start mark reads "Route changed here").
  - `Trip: route too far away` → the far copy, nothing sent.
  - `Trip: route change offline` (fake fails, reload, fake works → one `/v1/route` with the latest route).
  - `Trip: sixth change` → the 5-changes copy.
- [ ] **Step 5: Run** unit and `ONLY='Trip: '` screen tests → PASS. Commit.

### Task 4: Family page draws the line and route changes

**Files:**
- Modify: `beta/js/family.js:25, 50-80, 125-130, 260, 299, 323-330`
- Modify: `beta/js/tripmap.js:212` (`makeTripMap` uses RouteDraw marks; adds `setRoute(points, line)`)
- Modify: `beta/family.html` (the "Route changed at" line, `?v=` tags, load `route-draw.js`)
- Test: `beta/test/screens.js`

**Interfaces:**
- Consumes: `/v1/read` answer fields `route.line`, `routeV`, `routeT`; `RouteDraw.add`.
- Produces: `makeTripMap(el, { points, line, center })` draws the line in the step 4 look (round start, square finish, dots at check points, Gulf Stream stretches) and returns `.setRoute(points, line)` that swaps the drawing and refits once.
- Produces: `family.js` keeps `seenRoute = { points, line, routeV, routeT, startedAt }` and sends `haveRoute: seenRoute.routeV` when it holds a line.

- [ ] **Step 1: Screen tests** (practice fake + seeded reads):
  - `Family: draws the curvy line` (the map has a polyline with > 50 vertices).
  - `Family: route changed` (fake bumps `routeV` to 2 → "Route changed at [time]" appears and the polyline changes).
  - `Family: haveRoute sent` (second read body has `haveRoute: 1`; the answer without `line` keeps the old line).
  - `Family: old trip with points only` (no `line` in the answer → drawn as today, no "Route changed" line).
  - `Family: arrived shows the line` (arrived answer with `line`).
- [ ] **Step 2: Run** `ONLY='Family: '` → FAIL.
- [ ] **Step 3: Implement.** `readNow` adds `haveRoute`; on an answer with `route.line`, replace `seenRoute`; when `routeV` is higher than held, call `map.setRoute`. "Route changed at" uses `t(routeT)` and the page's clock offset. The family tab on Live (`familytab.js`) needs no map change: `routeText()` already reads `trip.routeCopy`, which Task 3 updates.
- [ ] **Step 4: Run** → PASS, plus the existing family scenarios unchanged. Commit.

### Task 5: Second device reads the route from the tracker

**Files:**
- Modify: `beta/js/live.js:1290-1360` (pick-up), `beta/js/trip-events.js:160-185` only if a field is needed
- Test: `beta/test/screens.js`

**Interfaces:**
- Consumes: `readHandover(hash).routeIdOwn`; `/v1/read` with `familyKey` returns `route` (points, line, dest, name).
- Produces: after pick-up with `routeIdOwn`, `trip.routeCopy = LiveRoute.fromCopy(answer.route)` and the Where to row shows the route's real name instead of "Route from the other device".

- [ ] **Step 1: Screen tests** `Hand-over: My route arrives from the tracker` (name and line drawn on the second page) and `Hand-over: no signal keeps the old wording, then fills in` (first read fails, second works).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement:** after a successful pick-up, if `routeIdOwn`, read once with the trip's `familyKey`; on failure keep `ROUTE_OTHER` and retry on the once-a-minute multi-device read already in `live.js:1431`. The same read also picks up later route changes made on the other device (`routeV` higher than held → replace `routeCopy`).
- [ ] **Step 4: Run** → PASS. Commit.

### Task 6: Privacy, version, checks, review

**Files:**
- Modify: `privacy.html`, `beta/sw.js`, `beta/version.json`, `?v=` tags in every touched page

- [ ] **Step 1: privacy.html** gains, under what followers see: "The planned route line and its point names (for example the start and finish) are shared with the people following the trip and deleted with the trip. If Hide my home is off, the line can show where your route starts or ends." Keep the page's existing tone.
- [ ] **Step 2: Version** `2026-12-21-r5` in `version.json` and `sw.js`; `route-draw.js` is already in FILES; add any new file.
- [ ] **Step 3: Run** `node --test beta/test/*.test.js` (all pass), the full screen suite (phone, iPad, and a page that already ran and ended a trip; 0 FAIL), and `bash .claude/pr-check/check.sh` → "All mechanical checks passed."
- [ ] **Step 4: Fresh reviewer** on the whole branch (one reviewer, most capable model), fix findings, rerun the checks.
- [ ] **Step 5: Commit, push, draft the PR description** (3 opening lines, 5-minute iPhone test including "family page on a second phone shows the curvy line" and "change route mid-trip on a practice run", how to undo). Open the PR only with RJ's OK.
