# Routes step 6: the Bimini routes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fort Lauderdale → Bimini and Miami → Bimini become ready-made routes in beta, each with a "Captain-checked" line, once RJ has checked their points against a chart.

**Architecture:** The two routes already exist in `beta/js/routes.js` with `ready: false`, so nothing offers them. Step 6 adds a test that keeps any route from being made ready without a check stamp, adds a review folder for future candidate routes, then applies RJ's answers: points, destination, arrival distance and tides. Finally it sets `ready: true`. Only Task 3 needs RJ's answers; Tasks 1 and 2 can be built now.

**Tech Stack:** Plain ES5/ES2015 browser scripts in `beta/`, `node --test` unit tests, Playwright screen suite (`beta/test/screens.js`).

**Spec:** `docs/designs/routes.md` revision 5, "Ready-made routes" and Build steps row 6; `docs/route-points.md` (the draft Bimini points and the four questions).

## Global Constraints

- Planning aid, never navigation: no course-to-steer, no turn-by-turn, no wording that promises safety (pr-check checks it).
- Work only in `beta/` and `docs/`. Never `index.html`, `next/`, `original/`, `tracker/Code.gs`, `tracker-service/`.
- A route is offered only when `ready: true`, and `ready: true` needs a `checked` stamp: `{ by: 'captain', how: '<what RJ checked it against>', date: 'YYYY-MM-DD' }`. Under the route it reads "Captain-checked: [how], [date]" (RJ, Dec 21).
- No point, name or stamp is invented: every value in Task 3 comes from RJ's answers in `docs/route-points.md`.
- Every changed beta file: bump its `?v=` tag; `beta/sw.js` `VERSION` = `beta/version.json` = `2026-12-2x-r6` (the date it is built).
- No new data is collected or sent (the automatic start tide already covers any route), so `privacy.html` does not change. Check this again at the end.

## Questions for RJ (Task 3 waits for these; answer in `docs/route-points.md`)

Check each point on a chart: Garmin, Navionics, or a paper chart.

1. **Points.** Are the 5 points on each route where you'd want the forecast read? Move any that are off, and add a second Gulf Stream point if you want one. Today the lines between points are straight: does any straight stretch cross the reef or shallows off North Bimini? If one does, add a point to bend it. A route file from your Garmin (`.gpx`) could replace the straight lines.
2. **Destination:** Alice Town on North Bimini, or somewhere else, such as Bimini Sands on South Bimini?
3. **Arrival:** does the trip end within 500 yards of the destination point, like Abaco?
4. **Tides:**
   - **Start tide:** the app now picks the nearest NOAA station by itself. For Government Cut that's "Government Cut, Miami Harbor Entrance", which is right. For Port Everglades it's "Mayan Lake", which may be an inland lake. Use NOAA's "Port Everglades" station instead?
   - **Bimini end:** NOAA lists a "North Bimini" tide prediction station (TEC4617), about 0.5 nm from Alice Town. Use it for the Bimini end instead of the ocean model?
5. **Stamp wording:** what did you check them against, and when? For example, "checked on Navionics, Dec 2026". That becomes "Captain-checked: checked on Navionics, Dec 28, 2026".
6. **Trip home:** is the route home just the same points reversed? (Abaco has extra home points, Guana and Whale Cay.)

## Review Focus

1. **A route made ready without a stamp.** The guard test must fail for any `ready: true` route in `routes.js` missing `checked.how` or `checked.date`, including Abaco. Test in Task 1.
2. **A phone that saved "ftl-bimini" while it was a draft** (a hand-over link or a shared setup from step 2 to 4). Once ready, it must open on the route; before that, it stays on Abaco as today. Test in Task 3.
3. **Bimini in the Where to sheet:** search "Bimini", "FLL", "Miami" and "Alice Town" finds the right route; the line under each says Captain-checked. Test in Task 3.
4. **The Plan page for Bimini:** the start tide names the station RJ chose; the forecast reads the Bimini points, not Abaco's. Test in Task 3.
5. **A trip on Bimini** ends inside the arrival circle at the destination RJ chose, with no Abaco gate. Test in Task 3 (practice run with `?testroute`-style seeding).

---

### Task 1: The guard test (can be built now)

**Files:**
- Test: `beta/test/routes.test.js`

**Interfaces:**
- Consumes: `ROUTES` from `beta/js/routes.js` (loaded with the existing `loadRoutes` sandbox in `routes.test.js`).

- [ ] **Step 1: Write the test** `every ready route carries a check stamp`: for each route in `ROUTES` with `ready: true`, assert `checked.how` is a non-empty string and `checked.date` matches `/^\d{4}-\d{2}-\d{2}$/`. Also `draft routes are never offered`: `readyRoutes()` returns no route with `ready: false`.
- [ ] **Step 2: Run** `node --test beta/test/routes.test.js` → PASS today (Abaco is stamped, Bimini is not ready). Then set `ready: true` on `ftl-bimini` in a scratch copy only and check that the test FAILS, then undo it.
- [ ] **Step 3: Commit.**

### Task 2: A review folder for candidate routes (can be built now)

**Files:**
- Create: `docs/route-review/README.md`

- [ ] **Step 1: Write the README** in plain English:
  - Candidate routes (from Alfi's chart work, from captains, or from posts online) wait here as `.gpx` files with a short note: where each came from, its licence, and who checked it.
  - A route moves into `beta/js/routes.js` only after RJ checks it on a chart and gives the stamp wording.
  - The guard test (Task 1) blocks anything else.
  - Link to `docs/designs/routes.md` "Ready-made routes".
- [ ] **Step 2: Commit.**

### Task 3: Bimini becomes ready (waits for RJ's answers)

**Files:**
- Modify: `beta/js/routes.js` (the `ftl` and `mia` points, the two route entries)
- Modify: `docs/route-points.md` (answers recorded under "Questions for RJ")
- Modify: `beta/js/plan.js` only if RJ picks a fixed station instead of the automatic one (see `tide.noaa`)
- Test: `beta/test/routes.test.js`, `beta/test/where-to.test.js`, `beta/test/screens.js`

**Interfaces:**
- Produces: `ROUTES` entries `ftl-bimini` and `mia-bimini` with `ready: true`, `checked: { by: 'captain', how, date }`, points as RJ checked them, `arriveYards` as answered, `tide: { noaa: <station id or null>, note }`, `home` as answered, and `aka` search words: `['FLL', 'Fort Lauderdale', 'Port Everglades', 'Bimini', 'Alice Town']` and `['MIA', 'Miami', 'Government Cut', 'Bimini', 'Alice Town']`, plus the destination RJ names.

- [ ] **Step 1: Record RJ's answers** in `docs/route-points.md` (dated, "RJ, [date]") and update the points table.
- [ ] **Step 2: Failing tests**:
  - `Bimini routes are ready and stamped` (both found by `findRoute`, `checkText` gives "Captain-checked: [how], [long date]").
  - `search finds Bimini by FLL, Miami and Alice Town` (`WhereTo` search).
  - `a saved draft id now opens Bimini` (`routeChoice` with `{ id: 'ftl-bimini' }` → `findRoute` returns it).
- [ ] **Step 3: Run** → FAIL.
- [ ] **Step 4: Apply the answers** in `routes.js`: points, `track` (straight between checked points unless RJ gives a `.gpx`), `ready: true`, the stamp, `arriveYards`, `tide`, `home`, `aka`. If RJ wants the North Bimini station at the end, the Plan page shows it as the destination tide; otherwise it keeps the ocean model there.
- [ ] **Step 5: Screen tests:**
  - `Where to lists Fort Lauderdale → Bimini and Miami → Bimini under Ready-made, each with its Captain-checked line`
  - `Plan page on Miami → Bimini shows the Government Cut start tide and Bimini forecast points`
  - `a practice trip on Fort Lauderdale → Bimini ends inside the circle at [destination]`
- [ ] **Step 6: Run** unit tests, `ONLY='Bimini'` screen tests → PASS. Commit.

### Task 4: Version, checks, review

- [ ] **Step 1:** Bump `?v=` tags on changed files; `version.json` and `sw.js` `VERSION` to the new r6 version.
- [ ] **Step 2:** Run all unit tests, the full screen suite (phone, iPad, and a page that already ran and ended a trip), and `bash .claude/pr-check/check.sh` → "All mechanical checks passed."
- [ ] **Step 3:** One fresh reviewer on the whole branch; fix findings; rerun.
- [ ] **Step 4:** Draft the PR description (3 opening lines; 5-minute iPhone test: Where to → Bimini preview, Plan page tides, a practice run). Open it only with RJ's OK.
