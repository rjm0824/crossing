# Routes step 4: the "Where to" sheet, loading a route file, and the automatic start tide

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A captain picks, loads or draws a route in one place (the Where to sheet), opened from Live, Setup and the Plan page, and every route shows a start tide.

**Architecture:** Plain logic lives in a new testable file, `beta/js/where-to-data.js` (search, Recent, grouping, the words under each route, saving the choice). The sheet itself, `beta/js/where-to.js`, only draws and wires the buttons, using the step 1 modules (`MyRoutes`, `GpxImport`, `RouteLine`, `routes.js`). The start tide uses a bundled list of NOAA tide stations (`beta/js/tide-stations.js`, made once by a script) so it works at sea with no extra lookup.

**Tech Stack:** Plain browser JavaScript (ES5 style in new files, `if (typeof module !== 'undefined') module.exports = X`), Leaflet from cdnjs, Node's built-in test runner (`node --test beta/test/*.test.js`), the Playwright screen suite (`beta/test/screens.js`).

**Spec:** `docs/designs/routes.md` revision 5 (sections "The 'Where to' sheet", "Load a route file", "On the map", "My routes and saving", "Ready-made routes", "Safety and wording"), plus RJ's Dec 20 decisions: the automatic start tide is part of step 4; trip names keep real names; step 4 comes before step 5.

**Two pull requests.** Step 4 is too big to test in one 5 PM block, so it ships as:
- **4a (Tasks 1 to 5):** the sheet, Load a route file, My routes actions, and opening it from Live, Setup and Plan. Version `2026-12-2x-r3`.
- **4b (Tasks 6 to 8):** the map look, Share and Back up carrying check points, and the automatic start tide. Version `2026-12-2x-r4`.

## Global Constraints

- All work in `beta/`. Never touch `index.html`, `original/`, `next/` or `tracker/Code.gs`.
- "Planning aid, not for navigation" is visible on the sheet, the preview and every map.
- No bearings, headings or course-to-steer. No wording that promises safety, no "recommended" or "best route" (pr-check flags that word in any added line, docs included).
- Ready-made routes say "Checked by RJ against [chart], [date]" (from the route's `checked` stamp). Loaded, drawn and shared routes say "Your route. Not checked by Crossing."
- Search only looks at what is on the phone. Nothing about routes is sent anywhere in step 4, so privacy.html is unchanged in 4a. 4b's tide station list is bundled; the phone asks NOAA for one station's tides as today, so privacy.html only gets "the tide station nearest your start" added to its NOAA line.
- My routes: up to 50 (`MyRoutes.MAX`), names up to 30 characters, 2 to 30 check points, line up to 1,000 points.
- Drawing limit rises from 12 to 30 points in `routes.js`, `onboard.js` and `share.js` together.
- "From" counts a route as near when its first check point is within 15 nm of the home port (`trip-events.js` `HOME_PORT_NM`).
- Recent: `cx:beta:recent`, up to 5 `{ id, dir, t }`, newest first, one entry per id and direction.
- Setup's route field is `{ id, dir }`, `dir` is `"over"` or `"home"`. `?trip=home` in the address still works for Abaco links.
- Every save that can fail says so, with the `MyRoutes` messages.
- Empty search text: "No ready-made route to there yet. Load a route file or draw one."
- Bump every `?v=` tag, keep `beta/sw.js` VERSION equal to `beta/version.json`, add new files to `beta/sw.js` FILES.
- Phone first (390 px), iPad checked, tap targets at least 44 px.

## Review Focus

1. **A route deleted while it is Setup's route or in Recent.** Live, Plan and the sheet fall back the way `findRoute` does today (Abaco before a trip) and Recent quietly drops the missing entry, never shows a blank row. Test in Task 1.
2. **A GPX file from a real plotter with odd content** (a route with 2,000 points, a file with 12 routes, a track only, Windows line endings, a name with `&amp;`). The pick list and preview still work and the saved route is thinned. Test in Task 3.
3. **The 51st save, or storage full, from Load a route file, Make a copy or Draw.** The captain sees the message and nothing already saved is lost. Test in Task 3.
4. **Opening the sheet during a trip.** Step 4 does not change routes mid-trip: Live's Where to row is not a button while a trip runs (Trip tools → Change destination is unchanged until step 5). Test in Task 4.
5. **A start with no NOAA station within 10 miles, and the model estimate missing too.** The start tide line says "Tide not available for [Start]" rather than showing a wrong place. Test in Task 8.

---

## PR 4a

### Task 1: Where to logic (`where-to-data.js`)

**Files:**
- Create: `beta/js/where-to-data.js`
- Modify: `beta/js/routes.js` (add `aka: ['GTC', 'Green Turtle']` to Abaco; export `allRoutes(saved)` for ready-made plus My routes)
- Test: `beta/test/where-to.test.js`

**Interfaces:**
- Consumes: `MyRoutes.list/get/lineOf` (my-routes.js), `findRoute(id, saved)`, `routeNm(r)`, `ROUTES` (routes.js), `RouteLine.distNm` (route-line.js), `TripEvents.HOME_PORT_NM`.
- Produces (`WhereTo` data object, used by Tasks 2 to 5):
  - `recentList(store) -> [{ id, dir, t, route }]`: drops ids that no longer resolve.
  - `addRecent(id, dir, now, store) -> void`: newest first, max 5, one per id+dir.
  - `search(query, routes) -> routes[]`: case-insensitive, matches `name`, any check-point `name`, any `aka`. Empty query returns all.
  - `nearFrom(route, homePort) -> bool`: first point within 15 nm; with no home port, true.
  - `sections({ query, homePort, store }) -> { recent:[], mine:[], ready:[], empty: bool }`: when `query` is set, `recent` is empty and `empty` is true if nothing matched.
  - `sourceText(saved) -> string`: `"Loaded Dec 20 from a GPX file"` / `"Loaded Dec 20 from [file]"` when `file` is set / `"Drawn on the map"` / `"A copy of [name]"` / `"Shared as check points"`.
  - `checkText(route) -> string`: ready-made with `checked` → `"Checked by RJ against [chart], [date]"`; else `"Your route. Not checked by Crossing."`.
  - `useRoute(id, dir, now, store) -> { ok, message? }`: writes `cx:beta:setup` `route = { id, dir }` (keeps every other setup field), then `addRecent`. If there is no setup yet, it creates `{ route }` only.

- [ ] **Step 1: Write the failing tests** in `beta/test/where-to.test.js` with a fake store (`{ getItem, setItem }` over a Map). Names and key assertions:
  - `addRecent keeps 5, newest first, one per id and direction`: six adds → length 5; re-adding `abaco/over` moves it to the front without duplicating; `abaco/home` is a separate entry.
  - `recentList drops a deleted route`: add a My routes id, `MyRoutes.remove` it, `recentList` excludes it.
  - `search matches names, check points and aka`: `"gtc"` finds Abaco; `"whale"` finds Abaco by check point; `"zzz"` finds nothing.
  - `nearFrom uses 15 nm`: a route starting 14 nm away → true; 16 nm → false; homePort null → true.
  - `sections with no match says empty`: `{ query: 'zzz' }` → `empty: true`.
  - `sourceText words`: each of the five cases, the date formatted `Dec 20` in America/New_York.
  - `checkText`: Abaco (with stamp) and a My routes entry.
  - `useRoute keeps the rest of the setup`: a setup with `boat` keeps `boat` and gains `route: { id, dir }`; Recent has the entry.
  - `a ready route without a checked stamp fails` (spec, "Ready-made routes"): every `ROUTES` entry with `ready: true` except `test-boynton` has `checked.by`, `checked.date`, `checked.chart`. Add the Abaco stamp to `routes.js` from `docs/route-points.md` (RJ's Aug 14, 2026 Garmin track; chart and date as recorded there; if not recorded, ask RJ before shipping and leave the test failing in the ledger).
- [ ] **Step 2: Run** `node --test beta/test/where-to.test.js`. Expected: FAIL, `Cannot find module '../js/where-to-data.js'`.
- [ ] **Step 3: Implement** `beta/js/where-to-data.js` and the `routes.js` additions. Store key `cx:beta:recent`; parse errors read as an empty list.
- [ ] **Step 4: Run** `node --test beta/test/*.test.js`. Expected: all pass.
- [ ] **Step 5: Commit** `Routes step 4: Where to logic (search, Recent, saving the choice)`.

### Task 2: The sheet and the preview (`where-to.js`, `look.css`)

**Files:**
- Create: `beta/js/where-to.js`
- Modify: `beta/css/look.css` (sheet, rows, preview, Stream colour `--stream`), `beta/js/map.js` (move the GPX writer into `gpxOf(route) -> string` so the preview can reuse it; `#gpxBtn` calls it)
- Test: `beta/test/screens.js` (new cases, below)

**Interfaces:**
- Consumes: Task 1's `WhereTo` data object, `MyRoutes.rename/remove/save`, `routeNm`, the setup's `boat.cruiseKt` and `boat.burnGph`.
- Produces: `WhereToSheet.open({ from: 'live'|'setup'|'plan', current: { id, dir }, onUse: function (id, dir) {} })`, and `WhereToSheet.close()`. `onUse` is called only after `WhereTo.useRoute` succeeded.

What it draws, following `docs/designs/mockups/where-to.html` minus "Being checked":
- Header "Where to?" with Cancel; search box "Search a place or route"; From line "From **[home port]** (home port)" (no Change button in 4a: the home port is changed in Setup; noted for later).
- Sections Recent, My routes, Ready-made routes (each row: name, "From [start] · [nm] nm", and its source or check text); then the two buttons **Load a route file** and **Draw a new route**. The planning-aid line at the bottom.
- Tapping a row opens the preview: a Leaflet map with the line (Task 6 gives it its final look; in 4a a single colour is fine), start and finish marks, a dot at each check point; distance, "about [h] h [m] at [kt] kt", fuel "about [n] gal" when cruise speed and burn are set; source or check text; a direction choice **[Start] to [Finish]** / **[Finish] to [Start] (reversed)**; **Use this route**.
- Preview extras: ready-made → **Make a copy to change** (saves `source: 'copy'`, then opens the drawing tool on the copy); My routes → **Rename** (30 characters), **Delete** (confirm box: "Delete [name]? Trips that used it keep their own copy."), **Save a copy** (downloads `gpxOf(route)` as `[name].gpx`).
- The sheet is a dialog (`role="dialog"`, `aria-modal`, focus moves in and returns to the opener on close, Escape closes).

- [ ] **Step 1: Write the failing screen tests** in `beta/test/screens.js` (390 px and iPad), on a test page `beta/test/where-to-page.html` that loads the sheet alone with a seeded store:
  - `Where to: sections show Recent, My routes, Ready-made in that order` (seed one Recent and one My route).
  - `Where to: search "gtc" leaves only Abaco; "zzz" shows the empty words`.
  - `Where to: preview shows distance, time, the check text and Use this route`.
  - `Where to: Use this route saves { id, dir } and calls onUse` (reversed choice gives `dir: 'home'`).
  - `Where to: Rename, Delete and Save a copy on a My route` (Delete removes the row; Save a copy triggers a download named `[name].gpx`).
  - `Where to: planning-aid line on sheet and preview`.
  - `Where to: Escape closes and focus returns`.
- [ ] **Step 2: Run** `ONLY='Where to:' LEAFLET_DIR=... node beta/test/screens.js`. Expected: FAIL (page missing).
- [ ] **Step 3: Implement** `where-to.js`, the CSS and `gpxOf`.
- [ ] **Step 4: Run** the same command. Expected: all `Where to:` cases PASS. Then `node --test beta/test/*.test.js` still passes.
- [ ] **Step 5: Commit** `Routes step 4: the Where to sheet and preview`.

### Task 3: Load a route file

**Files:**
- Modify: `beta/js/where-to.js`
- Test: `beta/test/where-to.test.js` (pure helper), `beta/test/screens.js`, fixtures in `beta/test/gpx/` (`many-routes.gpx` with 12 routes, `long-route.gpx` with 2,000 points, `track-only.gpx`, `crlf-amp.gpx` with Windows line endings and `&amp;` in a name). Plus RJ's real route: `rj-garmin-abaco.gpx`, the original Aug 14, 2026 Garmin file if RJ puts it in Drive or attaches it; until then a stand-in rebuilt from the 64 points kept in `settings.js` (`TRACK_OUT`), as a Garmin-style `<trk>`

**Interfaces:**
- Consumes: `GpxImport.read(text) -> { ok, choices | error, message }`, `GpxImport.toRoute(choice) -> { name, line, points, note }`, `MyRoutes.save({ name, source: 'file', file, line, points }) -> { ok, id | message }`.
- Produces: `WhereTo.choiceRows(choices) -> [{ name, nm, points }]` (in `where-to-data.js`, for the pick list).

Flow: **Load a route file** clicks a hidden `<input type="file">` with no `accept` filter. The file is read as text (`FileReader.readAsText`). Errors show `message` in the sheet. One choice goes straight to the preview; several show a pick list (name, "[nm] nm · [n] points"). The preview adds a name box (default: the choice's name) and **Save to My routes**; after saving, the preview shows **Use this route** as for any My route. A `note` (waypoints joined) shows above the map.

- [ ] **Step 1: Write the failing tests:**
  - Unit: `choiceRows lists name, nm and points` for `many-routes.gpx` (12 rows).
  - Unit: `RJ's Abaco file loads as one route from Palm Beach Inlet to Green Turtle`: start within 0.5 nm of the inlet, finish within 0.5 nm of Green Turtle, length within 5 nm of Abaco's.
  - Unit: `a 2,000-point route saves at 1,000 or fewer`, `track-only saves with Start and Finish`, `crlf-amp keeps the name "Bimini & back"`.
  - Screen: `Load a route file: one route goes to the preview and saves` (Playwright `setInputFiles`), `Load a route file: twelve routes show a pick list`, `Load a route file: not a GPX shows "This doesn't look like a route file."`, `Load a route file: the 51st save shows the limit message and keeps the 50` (seed 50).
- [ ] **Step 2: Run** the unit tests and `ONLY='Load a route file'` screens. Expected: FAIL.
- [ ] **Step 3: Implement** in `where-to.js` and `choiceRows` in `where-to-data.js`.
- [ ] **Step 4: Run** the same. Expected: PASS.
- [ ] **Step 5: Commit** `Routes step 4: Load a route file`.

### Task 4: Open it from Live and the Plan page

**Files:**
- Modify: `beta/live.html` (lines 63-77: the whole Where to row becomes one button `#whereBtn`; remove `#whereChange` and `#dirBox`), `beta/js/live.js` (lines 254-262 and 318-332: replace `pickDir` with `WhereToSheet.open({ from: 'live', current: { id: ROUTE_ID, dir: DIR }, onUse })`, where `onUse` goes to `linkWith(dir)`; keep the "Just tracking opens Back by" rule), `beta/index.html` and `beta/js/boot.js` (line 124: `#dirBar` becomes a button opening the sheet with `from: 'plan'`; `onUse` reloads with `?trip=home` when `dir` is home, plain otherwise; the ⇄ flip stays for Abaco only), `beta/js/live.js` `pickedRouteId` and `DIR` (read `SETUP0.route.dir` when the address has no `trip`).
- Test: `beta/test/screens.js`

- [ ] **Step 1: Write the failing screen tests:**
  - `Live: the Where to row opens the sheet; picking the test route and Use reloads on it` (`?testroute=1` seeds the test route as ready).
  - `Live: during a trip the Where to row is not a button` (Review Focus 4).
  - `Live: setup route { id: 'abaco', dir: 'home' } with no ?trip opens the crossing home`.
  - `Plan: the route bar opens the sheet; Use reloads the Plan page on that route`.
  - Update the existing Live tests that tapped `#whereChange`/`#dirOver`/`#dirHome` to use the sheet.
- [ ] **Step 2: Run** `ONLY='Live:'` and `ONLY='Plan:'`. Expected: the new cases FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full screen suite once (about 15 minutes). Expected: all pass except known timing flakes, which pass when run alone.
- [ ] **Step 5: Commit** `Routes step 4: Where to on Live and the Plan page`.

### Task 5: Setup's route step and the drawing tool

**Files:**
- Modify: `beta/js/onboard.js` (lines 396-419 `drawRoutes`: one Where to row showing the chosen route, opening the sheet with `from: 'setup'`, `onUse` sets `v.routeId` and `v.routeDir`; lines 626-687 drawing tool: limit 30, saves into My routes with `source: 'drawn'` and returns its id; "Make a copy to change" and "Draw a new route" open it), `beta/js/setup-form.js` line 111 (save `route: { id, dir }`), `beta/js/routes.js` line 53 and `beta/js/share.js` line 63 (12 → 30), `beta/js/look.js` lines 42-46 (read the start from `findRoute(setup.route.id)` instead of `myRoute`).
- Test: `beta/test/screens.js`, `beta/test/routes.test.js`

- [ ] **Step 1: Write the failing tests:**
  - Screen: `Setup: the route step shows one Where to row and opens the sheet`.
  - Screen: `Setup: Draw a new route allows 30 points and saves to My routes` (the 31st add is disabled with "30 points is the most").
  - Screen: `Setup: Make a copy to change opens the drawing tool on a copy; Abaco is unchanged`.
  - Unit: `share keeps up to 30 points` (31 in, 30 out).
  - Screen: `A page that already ran and ended a trip still opens Setup and Plan` (seed an ended trip).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test beta/test/*.test.js`, the full screen suite, then `bash .claude/pr-check/check.sh`. Expected: tests pass; "All mechanical checks passed."
- [ ] **Step 5: Bump** the version to `2026-12-2x-r3` (all `?v=`, `sw.js` VERSION, `version.json`; add `where-to-data.js` and `where-to.js` to `sw.js` FILES). Commit `Routes step 4a: Setup uses Where to; drawing allows 30 points`. Fresh review, fix, then PR 4a with RJ's OK.

---

## PR 4b (after 4a is merged)

### Task 6: The route's look on the map

**Files:**
- Create: `beta/js/route-draw.js`: `RouteDraw.add(map, route, { stream: true }) -> L.LayerGroup` draws the line in one colour, Gulf Stream stretches (between check points marked `stream`) in `--stream`, start and finish marks, a dot at each check point and nowhere else.
- Modify: `beta/js/where-to.js` (preview uses it), `beta/js/map.js` line 18 (Plan keeps its forecast colours, gains the start and finish marks), `beta/js/onboard.js` line 641 (drawing tool uses it), `beta/css/look.css`.
- Test: `beta/test/screens.js`: `Map: preview shows a start mark, a finish mark and one dot per check point`; `Map: Stream stretch uses the Stream colour`.

- [ ] Steps 1 to 5 as above (failing tests, run, implement, run, commit `Routes step 4: one look for routes on every map`).

### Task 7: Share and Back up carry the route's check points

**Files:**
- Modify: `beta/js/share.js` (lines 62-70, 83, 101-105, `current()`): the route in use goes as its check points (up to 30, with Stream ticks) in today's format (`route: { id: 'mine' }` plus `myRoute`); a ready-made route goes by id. On receiving, `myRoute` is saved with `MyRoutes.save({ source: 'shared', points, line: points as a straight line })` and becomes the setup's route; the screen says "Shared as check points. Load the route file for the full line." Backed-up trips with any route id are kept (not dropped at line 83); if the id doesn't resolve on this phone, the trip shows "This trip's route is no longer saved".
- Test: `beta/test/share.test.js` (or the existing share tests): `a My route travels as its check points`, `receiving saves a shared My route`, `a backed-up trip on an unknown route is kept`.

- [ ] Steps 1 to 5 as above (commit `Routes step 4: Share and Back up carry check points`).

### Task 8: The automatic start tide

**Files:**
- Create: `tools/make-tide-stations.mjs` (reads NOAA's station list, `https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions`, keeps stations between 20° and 32° N and 84° and 72° W, writes `beta/js/tide-stations.js`), `beta/js/tide-stations.js` (`TIDE_STATIONS = [[id, name, lat, lon], ...]` and `TideStations.nearest(lat, lon, maxNm) -> { id, name, nm } | null`).
- Modify: `beta/js/tides.js` (`noaaTides(day, station)`, defaulting to `NOAA_TIDE_STATION`; cache by day and station), `beta/js/plan.js` lines 242-249 (for routes other than Abaco: the start is the route's first point, or its last when going home; nearest station within 10 nm → its predictions, title "[STATION NAME] TIDE", line "[Station name] tide (NOAA station, [n] miles away)"; else the model estimate at the start, `FC.route[0]` (or the last point going home), title "[START] TIDE (MODEL)", line "[Start] (model estimate)"; neither → "Tide not available for [Start]"). Abaco is unchanged. `privacy.html`: the NOAA line says "the tide station nearest your start".
- Test: `beta/test/tides.test.js`: `nearest finds Lake Worth Pier for Palm Beach Inlet`, `nearest returns null 15 nm offshore with maxNm 10`, `the start tide words for station, model and neither` (pure function `startTideText(...)` in `tides.js`); screen `Plan: a non-Abaco route shows a start tide and names its source`.

**Network note:** this session's proxy blocks `api.tidesandcurrents.noaa.gov`. The script is run once: either RJ allows the host for this environment (an approval card), or the script is committed and I ask RJ to approve the host when Task 8 starts. The phone itself already reaches NOAA (the app uses it today).

- [ ] Steps 1 to 5 as above, then the version bump to `2026-12-2x-r4`, add `tide-stations.js` and `route-draw.js` to `sw.js` FILES, `/pr-check`, fresh review, and PR 4b with RJ's OK.

---

## Not in step 4 (step 5 and later)

- Changing the whole route during a trip, the family page's curvy line, the hand-over reading the route from the tracker, and privacy.html's "point names are shared" line: step 5.
- Changing the home port from the sheet ("From … Change"): later; Setup changes it today.
- The leg-chaining library and Alfi's routes: next phase.
