# Save a trip as a route — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a real trip, the captain can save the track as a route, with loops and slow spots kept if wanted, and use it again without a spot or dock leaving the phone unasked.

**Architecture:** Three pull requests, all in `beta/`. **Part A** (build 3) records a closer track on the phone and keeps a packed copy with the past trip. **Part B** (build 4) turns a past trip into a saved route, runs one-way routes, and asks before private parts are sent. **Part C** (build 5) runs round trips as Just tracking and draws loops and spots on the captain's own map. The maths lives in one new file with no screen code, so Node can test it.

**Tech Stack:** Plain ES5 browser scripts (IIFE modules with `module.exports` for tests), Leaflet, `node --test`, Playwright screens (`beta/test/screens.js`).

**Spec:** `docs/designs/real-trips-as-routes.md`, revision 3 (RJ's OK, Dec 28).

## Global Constraints

- Planning aid, never navigation. No wording that promises safety, no "best route".
- Work only in `beta/` plus root `privacy.html`. Never `index.html`, `next/`, `original/`, `tracker/`, `tracker-service/`.
- Each part is one pull request, opened only on RJ's OK. Part B starts after RJ has checked Part A on the water (battery and memory).
- Each part: bump `?v=` on changed files, `beta/sw.js` `VERSION` = `beta/version.json`, new files into `sw.js` `FILES`, run `/pr-check`, test at 390 px and iPad size and on a page that already ran and ended a trip.
- Practice runs never record a closer track and never get the question.
- Numbers, all in `TripRoute.N`: 10 s, 20 yd, 6,000 working points, 1,000 packed points, slow under 4 kt over 5 min for 15 min, burst 2 min, merge 0.25 nm, small loop 0.5 nm, round trip 1 nm, name within 1 nm, 500 yd at the ends, gap 7 min (a still boat may only be asked for a position every 5 min), sitting still 50 yd for 5 min. The last two are this plan's choices; the rest are from the spec.
- A saved route's `line` never holds a one-way route's loops. Loops go only in `loops`.
- Exact copy: "Save this run as a route?" · "Save as a route" · "Not now" · "Saved as a route" · "Keep loops and mark slow spots" · "Saved on this phone only." · "Leave them out" · "Include them" · "Your route, from your trip on [date]. Not checked by Crossing." · "This route starts and ends in the same place. Use it with Just tracking."

## Review Focus

1. **The app updates, or the page reloads, in the middle of a trip.** The closer track covers only part of the run; the shared track is used, not half a line. Test in Task 3.
2. **Storage fills up during a trip.** Recording stops quietly, family updates carry on, and the past trip still saves. Tests in Tasks 2 and 3.
3. **A day out where the boat crosses its own track at the inlet.** The route keeps the whole day. Test in Task 4.
4. **Hide my home off, no home port, "Leave them out" picked, then a destination change.** The dock is still cut. Test in Task 7.
5. **A past trip saved before this ships** (no type, no closer line). It can still be saved as a route, without spots. Test in Task 4.

## Files

| File | Job |
|---|---|
| Create `beta/js/trip-route.js` (`TripRoute`) | Maths only: stops, slow spots, gaps, loops, names, building the route, what is private |
| Create `beta/js/fine-track.js` (`FineTrack`) | The working copy on the phone: add, write, load, tidy |
| `beta/js/live.js`, `mytrips.js`, `mytrips-page.js` | Record; keep with the past trip; draw it; the question and the button |
| `beta/js/my-routes.js`, `routes.js`, `where-to-data.js`, `where-to.js`, `live-route.js`, `share.js` | Save, show, run and share these routes |
| Test: create `beta/test/trip-route.test.js`; extend `beta/test/screens.js` | |

---

# Part A: the closer track (build 3, first pull request)

### Task 1: The maths for a recorded track

**Files:** Create `beta/js/trip-route.js`, `beta/test/trip-route.test.js`

**Interfaces**
- A *fix* is `[t, u, lat, lon]`: time it was recorded, time the boat was still there (ms), place.
- Produces `TripRoute.N` (the numbers above).
- Produces `TripRoute.analyse(fixes, { home: {lat,lon,nm}|null }) -> { line: [[lat,lon]], spots: [{name,lat,lon,min}], gaps: [{from:[lat,lon], to:[lat,lon], min}] }`. `line` has bad fixes (over 70 kt) and sitting still removed, loops kept, at most 1,000 points.
- Produces `TripRoute.covers(fixes, trail) -> boolean`: the fixes start no later than 2 min after the first trail position and end no earlier than 6 min before the last.

- [ ] **Step 1: Failing tests** (build fixes with a small helper that runs a boat at a given speed):
  - `slow spot: 45 min at 2 kt` → one spot, `name === 'Slow spot, 45 min'`, within 0.1 nm of where the drift **began**.
  - `no spot for 14 min slow, or for an hour at 7 kt` → `spots.length === 0`.
  - `a 90 s burst at 12 kt inside a 40 min drift stays one spot`.
  - `two stops 0.2 nm apart become one, minutes added`.
  - `no spot within 500 yd of either end, or inside home.nm`.
  - `one fix with u 40 min later is a stop, not a gap`; `18 min with nothing recorded` → `gaps[0].min === 18`.
  - `sitting still drops out of the line`: an hour wandering inside 50 yd adds at most 2 points.
  - `covers`: true for a full track; false when the fixes start 20 min late; false for `[]`.
- [ ] **Step 2: Run** `node --test beta/test/trip-route.test.js` → FAIL (module not found).
- [ ] **Step 3: Implement.** Uses `RouteLine` (`distNm`, `thin`, `dedupe`), required the way `my-routes.js` does it. Speed at a moment = distance along the fixes over the 5 min centred on it, so a parked fix counts as 0 kt.
- [ ] **Step 4: Run** → PASS. Commit.

### Task 2: Recording it on the phone

**Files:** Create `beta/js/fine-track.js`; modify `beta/js/live.js` (`maybeRecord`, `endTrip`, `newBtn`, `finishHandover`, `visibilitychange`), `beta/live.html`; test in `trip-route.test.js`, `screens.js`

**Interfaces**
- Storage key `cx:beta:finetrack`: `{ s: trip.startedAt, f: [fix, ...] }`.
- Produces `FineTrack.add(startedAt, r:{lat,lon}, now, store?)`, `.flush(store?) -> boolean`, `.load(startedAt, store?) -> fixes` (`[]` if another trip's), `.clear(store?)`, `.tidy(trip|null, now, store?)`.
- Uses `trip.fineOff` (boolean, on the trip): recording was given up for this trip.

- [ ] **Step 1: Failing unit tests:**
  - `add: under 10 s is ignored; after 10 s and 20 yd adds a fix; after 10 s without 20 yd moves u of the last fix`.
  - `add writes at most once a minute; flush writes now`.
  - `6,001st fix: every other one of the older half goes, u carried onto the fix kept, no gap over 7 min appears`.
  - `flush returns false when the phone refuses the write, and never throws`.
  - `tidy clears when there is no trip, another trip, or this one ended over 10 min ago; keeps it while underway or ended 9 min ago`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `fine-track.js`. In `maybeRecord`, call `add` straight after the two existing `return` checks (gate and Hide my home) and before the once-a-minute check, skipping practice runs and `trip.fineOff`. If a write fails: `clear()`, `trip.fineOff = true`, save the trip, carry on. `flush` when the page is hidden and in `endTrip` before `showEnded`. `clear` in `newBtn` (after a final `MyTrips.capture()`) and in `finishHandover`.
- [ ] **Step 4: Screen tests** (phone and iPad):
  - `Closer track: recorded, never sent`: a real-type trip with the stubbed tracker, readings every 10 s for 3 min → more than 10 fixes stored, and no request body contains more positions than the once-a-minute ones.
  - `Closer track: nothing inside Hide my home` → no stored fix inside the circle.
  - `Closer track: storage full` (make `setItem` throw for this key) → `fineOff` true, positions still queued, no page error.
- [ ] **Step 5: Run** the unit tests and those screens → PASS. Commit.

### Task 3: Keeping it with the past trip

**Files:** Modify `beta/js/mytrips.js` (`capture`, `removePast`), `beta/js/mytrips-page.js` (`toggleMap`), `beta/mytrips.html`, `beta/live.html` (load `route-line`, `trip-route` and `fine-track` before `mytrips`), `privacy.html`

**Interfaces**
- A past trip gains `type: 'track'|'crossing'`, `fine: string|null` (packed with `RouteLine.encode`), `spots`, `gaps`. Older ones have none of these.
- Produces `MyTrips.lineOf(past) -> [[lat,lon]]`: `fine` unpacked, else `track`.
- Storage key `cx:beta:pastgone`: `{ id, endedAt }`, the last past trip deleted.

- [ ] **Step 1: Failing screen tests:**
  - `Past trip keeps type, closer line and spots`; `View track draws the closer line`.
  - `A trip half recorded (closer track starts 20 min late) uses the shared track`: `fine === null`, no spots.
  - `Past trip still saves when there is no room for the closer line`.
  - `Resumed trip: closer line covers both parts`.
  - `A deleted past trip stays deleted` with the ended trip still on Live, after reopening My Trips and Live.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** `capture()` uses `analyse` only if `covers(fixes, trail)`, with the home port and `circleYd` as `home`. If the save fails, clear the working copy and save again without the closer line. A trip already saved without `fine` gets it filled in if the working copy still covers it (a page without these scripts may have saved it first). End with `FineTrack.tidy`. `removePast` clears that trip's working copy and writes `pastgone`; `capture` skips that id unless the trip's `endedAt` is later. Without `TripRoute` loaded, `capture` behaves as today.
- [ ] **Step 4: Privacy page.** In "What is saved on your device during a trip", add: "In the beta test copy, a more detailed track of a real trip is also kept, on your device only. It follows Hide my home, is never sent, and a shortened copy, with the places the boat stayed slow, is kept with the past trip until you delete it."
- [ ] **Step 5: Run** all unit tests, these screens, then the full screen run once (split by `ONLY` and run side by side). Version bump, `/pr-check`. Commit.

**RJ's water check for Part A:** run a real trip of an hour or more on the iPhone and on the helm iPad, note battery at the start and end, then My Trips > View track. The line should follow the bends.

---

# Part B: save as a route (build 4, second pull request)

### Task 4: Building the route

**Files:** Modify `beta/js/trip-route.js`; test in `trip-route.test.js`

**Interfaces**
- Produces `TripRoute.isRoundTrip(line) -> boolean` (ends within 1 nm; also `[{lat,lon}]`).
- Produces `TripRoute.cutLoops(line, maxNm) -> line`.
- Produces `TripRoute.placeName(p:[lat,lon], places:[{name,lat,lon}]) -> string|null`: nearest within 1 nm, in the order given (ready-made first), skipping `/^(Mile \d+|Start|Finish|Route changed here.*|Slow spot.*)$/`.
- Produces `TripRoute.draft(past, { keep: boolean, places }) -> { name, line, loops: line|null, points, spots, gaps, roundTrip, fromShared: boolean } | null` (null with fewer than 2 positions). `keep` defaults to `past.type === 'track'`.

- [ ] **Step 1: Failing tests:**
  - `cutLoops: a figure crossing itself joins at the crossing`, and every point of the result lies on the original line (within 1 yd).
  - `cutLoops with maxNm 0.5 leaves a 3 nm loop`.
  - `one-way, keep on`: `line` has no crossing, `loops` has them, spots present. `keep off`: `loops === null`, `spots` empty.
  - `day out that crosses its own track at the inlet keeps its whole length, keep on or off` (within 5%).
  - `check points come from line only`: 3 to 10 points, none named "Slow spot".
  - `names`: one-way starts "Aug 14 Palm Beach", at most 30 characters; round trip is "Aug 14 day out"; no known place gives "Start" and "Finish"; an own route's point called "Mile 15" is never used.
  - `a past trip from before this ships` (only `track`) gives a draft with `fromShared` true, no spots, `keep` false.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** `cutLoops` body, because the tests leave the method open:

```
out = [line[0]]
for each next point b:
  repeat: a = last of out; find the LATEST stretch out[i]-out[i+1] (not touching a) that a-b crosses, at X
    if found and length(X, out[i+1] .. a, X) <= maxNm: cut out back to out[0..i], push X, repeat
    else stop
  push b
```

  One-way uses `Infinity`. Points: `RouteLine.pickCheckPoints(line, [])`, then rename the two ends.
- [ ] **Step 4: Run** → PASS; also check a 1,000-point line builds in under 200 ms. Commit.

### Task 5: Saving and showing it

**Files:** Modify `beta/js/my-routes.js` (`save`), `beta/js/routes.js` (`routeFromMyRoutes`), `beta/js/where-to-data.js` (`sourceText`, `checkText`), `beta/js/where-to.js` (`showPreview`, new `openTrip`), `beta/css/where-to.css`; `beta/mytrips.html` (load `gpx-import`, `where-to-data`, `route-draw`, `where-to` and its css); test in `routes.test.js`, `where-to.test.js`, `screens.js`

**Interfaces**
- `MyRoutes.save` also takes and keeps, only when `source === 'trip'`: `trip: {id, at}`, `spots` (max 20), `gaps`, `loops` (packed). `routeFromMyRoutes` passes them through, `loops` unpacked.
- Produces `MyRoutes.fromTrip(pastId, store?) -> saved|null`.
- Produces `WhereToSheet.openTrip(past, { onSaved(id) })`.

- [ ] **Step 1: Failing tests.** Unit: the fields survive save and load; `fromTrip` finds it, and is null after delete; `sourceText` gives the exact "Your route, from your trip on…" copy with no doubled "not checked" line. Screens: `Preview: switch redraws` (loops and spots on and off, stats unchanged for a one-way); `rename and remove a spot, rename start and finish, save` → stored as edited; `gap drawn dashed with its note`; `About once a minute note only without a closer line`; `50 routes: message shown, nothing lost`; `no Change points button`; planning-aid line present.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** After saving, show "Saved to My routes. Saved on this phone only." and Done. The preview map draws loops and spots as their own layers. The "outside your Hide my home circle" note shows when `past.hideStart` is true; have `capture()` keep `hideStart` from now on.
- [ ] **Step 4: Run** → PASS. Commit.

### Task 6: The question and the button

**Files:** Modify `beta/js/live.js` (`renderEnded`), `beta/live.html` (`#ended`), `beta/js/mytrips-page.js` (`renderPast`), `beta/mytrips.html`

- [ ] **Step 1: Failing screen tests:**
  - `Ended: asks after a crossing and after Just tracking; never after practice, or with under 2 positions`.
  - `Not now hides it for this trip, also after a reload` (kept as `trip.routeAsked = 'no'`).
  - `Resume sharing, then ending again, asks again` (cleared in `resumeBtn`).
  - `My Trips: button on each past trip; reads "Saved as a route" and is disabled once saved; back after the route is deleted`.
  - `Deleting a past trip whose route is saved says "The route you made from it stays."`
  - `A Just tracking past trip is headed "Just tracking", not a crossing's place names` (today it falls back to the Abaco names).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** with `WhereToSheet.openTrip`; the question sits above "Start a new trip". **Step 4: Run** → PASS. Commit.

### Task 7: Asking before anything private is sent

**Files:** Modify `beta/js/trip-route.js`, `beta/js/live.js` (Start, `hideFor`, `destRouteBtn`, `openDest` list), `beta/js/share.js`, `beta/js/where-to.js` (round-trip refusal), `beta/live.html`, `beta/share.html`, `privacy.html`

**Interfaces**
- Produces `TripRoute.privateParts(route, home:{lat,lon,nm}|null) -> { spots: number, start: boolean, finish: boolean, centres: [{lat,lon}], nm } | null`. Null unless `source === 'trip'` and something is private. With `home`: an end inside it counts and the centre is the home port. Without: both ends count, centres are the two ends, `nm` is 500 yd.
- Produces `TripRoute.askText(parts) -> string`, e.g. "This route has 2 fishing spots and starts at your dock."; with no home port "…starts or ends at a place that may be your dock."
- Produces `TripRoute.withSpots(points, spots, line) -> points`: spots placed in route order, 30 at most, check points never dropped.
- On the trip: `trip.leaveOut = { centres, nm } | null`.

- [ ] **Step 1: Failing unit tests** for the three functions, including: `not from a trip → null`; `25 spots + 10 points → 30, all 10 points kept`; `reversed route: start and finish swap in the text`.
- [ ] **Step 2: Failing screen tests** (read the real request bodies):
  - `Start, Leave them out (already picked)`: no spot name, no line or point within `nm` of the dock, no loops.
  - `Start, Include them`: spots present in order; loops still absent.
  - `Leave out, no home port, then change destination on the map` → the new body has nothing near the dock either; `the left-out dock is not in the Change destination list`.
  - `Hide my home on with a home port`: only spots are asked about. `On with no home port`: the dock is asked about too.
  - `Changing to such a route mid-trip asks first`.
  - `Share my setup asks; Leave them out makes a link with neither` (decode the link). `Back up says it can include your dock`.
  - `A normal route asks nothing`; `Cancel sends nothing and starts nothing`.
  - `A round trip (saved, loaded or drawn) can't start as a Crossing or be picked mid-trip`.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** One dialog on Live and Share, the same markup. The cut is the existing `LiveRoute.cutNearHome`, with the centres of Hide my home and `leaveOut` joined and the larger radius used; `hideFor()` returns the same union, so later changes follow. Rename the notice in `share.js` "Not included: … your home port position" to "Your home port setting isn't included, but your route's check points can include your dock." Until Part C, a round trip's Use button is replaced by "You can view this route. Running it comes in the next update."
- [ ] **Step 5: Privacy page:** saving a trip as a route, spots, the question, and that weather checks send check points and, with Radar on, a few rounded points along the line. Exact text goes in the pull request for RJ.
- [ ] **Step 6: Run** everything as in Task 3, Step 5. Commit.

**RJ's check for Part B:** end a short real trip, save it, look at the preview, then open Share my setup and see the question.

---

# Part C: run a saved day out (build 5, third pull request)

### Task 8: Round trips as Just tracking, and your own marks on the map

**Files:** Modify `beta/js/live.js` (`whereBtn`, `startTrack`, `ensureMap`, ready screen), `beta/js/where-to.js`, `beta/js/tripmap.js` (new method), `beta/live.html`, `privacy.html`

**Interfaces**
- Produces on the object `makeTripMap` returns: `.setOwn({ line: [[lat,lon]]|null, spots })`, its own dashed layer. It never becomes the map's `line`, so Radar's rain check never reads it.
- On the trip, this phone only: `trip.own = { name, line: packed, spots }`. Not in the Start body, the hand-over or any route change.

- [ ] **Step 1: Failing screen tests:**
  - `Picking a round trip on Live switches to Just tracking and says so`; the ready screen names it, with Remove.
  - `With no home port it says one is needed` (as Just tracking does today).
  - `Running it: line and spots on the captain's map; Start body has points [] and no line, spot or route name; the family page shows none of it`.
  - `Still there after a reload mid-trip`; `gone from the hand-over payload`.
  - `A one-way route saved with loops shows them on the captain's map; nothing extra sent`.
  - `Radar on: no Open-Meteo request holds a point from the loops`.
  - `Where to on Just tracking offers both a saved route and Back by`.
  - `Plan and Setup: a round trip says "Use it on Live, with Just tracking."`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement. Step 4: Run** everything as in Task 3, Step 5. Commit.

**RJ's check for Part C:** pick a saved day out on Live, start, and open the family link on another phone: only the boat and "back by" show.

---

## Spec coverage

| Design section | Task |
|---|---|
| The question, the button | 6 |
| The preview, names, switch, notes | 4, 5 |
| Using it later | 5, 7, 8 |
| The question before sending, files | 7 |
| Closer track, limits, resume, delete, hand-over | 2, 3 |
| Cleaning, slow spots, check points | 1, 4 |
| Privacy | 3, 7, 8 |

**One order change from the design:** loops and spots on the captain's *running* map come in Part C for every route, not partly in Part B, so the map layer is built once.

**Undo:** revert that part's pull request. Saved routes and past trips stay readable, because older code ignores the extra fields.
