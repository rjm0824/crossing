# UX review build plan (Dec 17, 2026)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build RJ's Dec 16 UX review decisions in `beta/`, in five pull requests, so the captain and family screens show less at once without losing anything.

**Architecture:** Plain HTML, CSS and browser JavaScript in `beta/` (no build step), served by GitHub Pages. Logic that can be tested without a browser goes into small pure functions checked by `beta/test/trip.test.js` (runs in Node and in `beta/trip-test.html`); screens are checked with Playwright screenshots at 390 x 844 and 820 x 1180.

**Tech Stack:** Vanilla JS (ES5 style in Live and family files, ES2017 in Plan files, matching each file), Leaflet 1.9.4, a service worker (`beta/sw.js`), Node's built-in test runner, Playwright (local checks only).

**Spec:** `docs/designs/ux-review.md` ("RJ's decisions" are final). Layout picks (Dec 17, from the Superdesign canvas "Crossing app: Live and Plan layouts"): Live Start **A** (dark twin **D**), During a trip **A** plus the Trip tools sheet frame, Plan **A, quiet lists** (dark twin **D**). Reference pictures: `docs/mockups/ux-review/` 1 to 10.

## Global Constraints

- All work in `beta/`. `next/`, `original/`, the live `index.html` and `tracker/Code.gs` are not touched (guard: `.claude/hooks/protect-live.sh`, `FREEZE_NEXT=1`).
- Beta saves only under `cx:beta:` names.
- One pull request per batch, each branched from `main`; never stacked. RJ merges.
- Every PR: bump `VERSION` in `beta/sw.js`, give each changed js/css file a new `?v=` tag in every page that loads it, list any new file in `FILES`, run `/pr-check` (all PASS).
- The line "Planning aid, not for navigation. The captain decides." stays visible on `beta/index.html`, `beta/live.html` and `beta/family.html`.
- No "s-word" wording (the house rule in CLAUDE.md and `.claude/pr-check/check.sh`). No course-to-steer or turn-by-turn.
- App words say **"tracking link"**, never "family link" (comments and test names may keep the old words).
- Tap targets at least 44 px; text at least 14 px on dark screens (F16).
- Anything that collects new data updates `privacy.html` in the same PR (none expected: the only new saved item is `cx:beta:lockNoteSeen`, a date kept on the phone).
- Look: the app's own colours and the phone's own font (no downloaded fonts: beta must open with no signal). Superdesign's blue and Satoshi font are not used.
- Test at 390 x 844 and 820 x 1180, on a fresh page **and** on a page that has already run and ended a trip (`cx:beta:trip` with `status: 'ended'`, a saved setup, a saved queue).
- PR description: what changed, a 5-minute iPhone test naming the Menu version to check ("Saved for no signal: version …"), what could not be tested, how to undo.

## Review Focus

1. **A page that already ran a trip.** Opening Live with an ended trip in `cx:beta:trip` shows the **Trip ended** screen (`#ended`: Resume sharing, Start a new trip, Delete) in the new look, with no thumb bar or Trip tools; "Start a new trip" then shows the new Start screen. (Batch 2, Task 2.1 check.)
2. **First trip on a new phone.** With no saved invite code or captain name, Start must still ask for them before Start works, or the trip cannot begin. (Batch 2, Task 2.1 check.)
3. **The thumb bar must not cover content.** At 390 x 844 the last item of the trip screen (the Planning aid line) must scroll fully above the thumb bar and the tab bar. (Batch 2, Task 2.2 check.)
4. **A self-updating page during an overdue notice or an underway trip.** The reload must never happen while `#odAlert` is showing, and never on the Live screen while a trip is underway. (Batch 4, Task 4.3 test.)
5. **Today after the morning.** At 2 PM the Plan page must offer departures, not "No departure windows left"; at 6 PM it may say none are left. (Batch 3, Task 3.2 test.)

---

## Batch 1: words and first open (F1, F4, F6, F15, rename)

Branch `claude/ux-batch-1-words` from `main`. Small, low risk.

### Task 1.1: New sharing words and "tracking link" everywhere

**Review additions (Dec 17, binding):** also `beta/js/family.js:180` ("once it is in open water" / "away from the dock" becomes "The boat's position will appear here shortly.") and `beta/family-tab.html:22` ("Go to Start trip" links to `live.html`, label "Go to Live"); add both files to the word check. Direction words: "Trip over" / "Trip home" become **"Crossing over" / "Crossing home"** everywhere they are shown (`boot.js:130,131,148`, Live, My Trips) (RJ, F).

**Files:**
- Modify: `beta/family-tab.html` (heading "Family link" line 29, note line 37, "What followers see" line 43)
- Modify: `beta/js/familytab.js:49,51`
- Modify: `beta/index.html:95-96` (Start trip card note; the card itself is replaced in Batch 3)
- Modify: `beta/js/boot.js:79,86,135` (Get ready item and the trip-home note)
- Modify: `beta/live.html:43,170,173,175,178,257`, `beta/js/live.js:158`, `beta/js/onboard.js:188`
- Test: `beta/test/trip.test.js` (new check), plus a word scan in Step 1

**Interfaces:** none.

- [ ] **Step 1: Write the failing check.** Add to `trip.test.js` (Node only, skipped in the browser):

```js
check('Words: app pages never say "family link"', function () {
  if (!inNode) return;
  var fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..');
  var files = fs.readdirSync(dir).filter(function (f) { return /\.html$/.test(f) && !/test/.test(f); })
    .concat(fs.readdirSync(path.join(dir, 'js')).map(function (f) { return 'js/' + f; }));
  files.forEach(function (f) {
    var lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n')
      .filter(function (l) { return !/^\s*(\/\/|\*|<!--)/.test(l); });
    lines.forEach(function (l) { ok(!/family link/i.test(l), f + ' still says "family link": ' + l.trim().slice(0, 80)); });
  });
});
check('Words: no "nothing is shared until" promise left', function () {
  if (!inNode) return;
  var fs = require('fs'), path = require('path');
  ['index.html', 'family-tab.html', 'js/boot.js'].forEach(function (f) {
    ok(!/Nothing is shared until|once you are clear of the start/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')), f);
  });
});
```

- [ ] **Step 2: Run** `node --test beta/test/trip.test.js`. Expected: the two new checks FAIL naming the files above.
- [ ] **Step 3: Change the words**, exactly:
  - Family tab heading: "Tracking link". Note: "Share again sends the same message as Send tracking link on the Live screen. …" (rest unchanged).
  - Family tab "What followers see", first item: "The boat on a map for the whole trip, dock to dock, unless you turn on Hide my home."
  - `familytab.js:49`: "No trip on this device right now. Start a trip on Live to get a tracking link." `:51`: "… Its tracking link has closed. Start a new trip on Live to get a new link."
  - Plan Start card note (`index.html:95` and `boot.js:135`): "Start the trip on the phone or iPad at the helm, then send the tracking link. Family follow the boat on their own page for the whole trip. Sharing stops when you're back home."
  - `boot.js:79,86` Get ready item: "Start trip & send the tracking link" / "Button below (on the phone or iPad at the helm), then Send tracking link."
  - Live: "Send tracking link", "Copy tracking link", aria-label "Tracking link", and "same tracking link" in the hand-over and pick-up lines; `onboard.js:188`: "The tracking link is a courtesy. …"
- [ ] **Step 4: Run** the checks. Expected: all PASS.
- [ ] **Step 5: Commit** `git commit -m "beta: tracking link wording, whole-trip sharing words (F1, F15)"`

### Task 1.2: Generic chartplotter and sources wording (F6)

**Files:**
- Modify: `beta/index.html:107,114` (Buoy link, GPX note), `beta/js/boot.js` (where it sets per-route notes), `beta/js/routes.js` (the Abaco preset)
- Test: `beta/test/trip.test.js`

**Interfaces:**
- Produces: `routeIsOwnTrack(route, setup) -> boolean` in `beta/js/routes.js` (add `if (typeof module !== 'undefined') module.exports = { routeIsOwnTrack };` at its end; routes.js has no export today) (true only for the Abaco preset when the saved setup's boat name matches the preset's owner flag `ownTrack: true`; exported for Node like the other route helpers).

- [ ] **Step 1: Failing check:** `routeIsOwnTrack` is false for a fresh setup and for a friend's shared setup (`prefilled: 'friend'`), true only for RJ's Abaco setup with `ownTrack: true`; and `index.html` no longer contains "GPSMAP 1242xsv" or "your own Aug 14 Garmin track".
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Implement.** Default GPX note: "GPX: save it, then send it to your chartplotter (Garmin, Simrad, Raymarine) with its app or a memory card. Check it against your charts before you run it." When `routeIsOwnTrack` is true, append " This route is your own Aug 14 track, simplified." The "Buoy: Fort Pierce" button reads "Nearest buoy" for everyone (same link).
- [ ] **Step 4: Run**, expect PASS.
- [ ] **Step 5: Commit** `"beta: generic chartplotter wording (F6)"`

### Task 1.3: Setup first on any captain page with no saved setup (F4)

**Files:**
- Create: `beta/js/first-open.js`
- Modify: `beta/js/boot.js:5-11` (move the rule out), `beta/index.html` and `beta/live.html` (load `first-open.js` first, before other scripts), `beta/sw.js` (`FILES`)
- Test: `beta/test/trip.test.js`

**Interfaces:**
- Produces: `FirstOpen.needsSetup({ path, hash, search, store, framed }) -> boolean` (pure; `store` is `{ get(key) }`), and on load it calls `location.replace('setup.html?first=1')` when true, after saving `cx:beta:setupOffered`.

- [ ] **Step 1: Failing checks:** `needsSetup` is true for `index.html` with no hash (the plain link) and with `#captain`, and for `live.html`; false when `cx:beta:setup` or `cx:beta:boat` exists, when `cx:beta:setupOffered` is set, for `?t=` saved trips, inside a panel frame (`framed: true`), and always false for `family.html`.
- [ ] **Step 2: Run**, expect FAIL (`first-open.js` missing).
- [ ] **Step 3: Implement** `first-open.js` (IIFE, exports for Node like `trip-events.js`). Remove the old block from `boot.js`. Setup's existing "Skip for now, show me the plan" stays.
- [ ] **Step 4: Run**, expect PASS. Then Playwright: a fresh page on `index.html` (no hash) lands on `setup.html?first=1`; after Skip, Plan opens; `family.html` never redirects.
- [ ] **Step 5: Commit** `"beta: offer Setup first on any captain page with no setup (F4)"`

### Task 1.4: Batch 1 pull request

- [ ] Bump `VERSION` in `beta/sw.js` to `2026-12-17-ux1`; new `?v=ux1` tags on changed js/css.
- [ ] Run `/pr-check`; screenshots at both sizes, fresh and after-a-trip.
- [ ] Draft the PR description (Menu shows "version 2026-12-17-ux1"). Open it only on RJ's OK.

---

## Batch 2: calmer Live (F2, F3, F12, F14)

Branch `claude/ux-batch-2-live` from `main`. Layout: Superdesign Start **A** and Trip **A** + sheet, in the app's own colours.

### Task 2.1: Start screen: type, where to, Start, "Adjust this trip" (F2)

**Review additions (Dec 17, binding):** (a) Just tracking needs a home port (`live.js:380`): when none is saved, Home port shows above Start like name and invite. (b) One line under Start says what it does: "Starts sharing your position. Send the tracking link once you're under way." (c) Summary wording: "Overdue at 6:01 AM · leaving now · no home port · Hide my home off"; the summary is not part of the button's accessible name; the closed panel is `hidden`; the open panel ends with a Done button. (d) The hand-over notes (`#handedNote`, `#contIn`) may show above Start: they only appear right after a hand-over. (e) The **Trip ended** screen (`#ended`) gets the new look: what happened, Resume sharing (when offered), Start a new trip, Delete. (f) Light and dark both say "Hide my home", never "Privacy".

**Files:**
- Modify: `beta/live.html:40-135` (the `#ready` section), `beta/js/live.js` (`renderReady`, `showReady`, new `adjustSummary`), `beta/css/app.css`
- Test: `beta/test/trip.test.js`

**Interfaces:**
- Produces: `TripEvents.adjustSummary({ overdueMs, leftAtMs, homePort, hideHome }) -> string` in `beta/js/trip-events.js`, e.g. `"Overdue 6:01 AM · left now · home port not set · Hide my home off"`.

- [ ] **Step 1: Failing checks** for `adjustSummary`: the example above exactly; "left 9:15 AM" when Left at is set; "home port set" when one is saved; "Hide my home on".
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Implement.** Order in `#ready`, nothing else above Start:
  1. Trip type switch (Crossing / Just tracking).
  2. "Where to" (Crossing) or "Back by" (Just tracking) with the value and a **Change** link (Crossing: opens the existing destination picker; Just tracking: opens the options with Back by focused).
  3. Only when missing: the captain's first name field and the invite code box (first trip on this device; RJ, Dec 17).
  4. Big **Start trip**.
  5. A row button **"Adjust this trip"** with a ⌄ chevron and `adjustSummary` under it; tapping opens (`aria-expanded`) Left at, Planned arrival, Overdue time, Hide my home, Home port (with Use my location / Set home port), Arrival circle, Hide my trail (tracking only).
  6. Small link "Already tracking on another device? Pick it up" (opens the existing pick-up box).
  The Safari/Home Screen door note moves inside Adjust this trip as one line.
- [ ] **Step 4: Run** checks; Playwright at 390 x 844: Start trip is fully visible without scrolling on a fresh page and on an after-a-trip page; with no invite saved, the code box shows above Start.
- [ ] **Step 5: Commit** `"beta: shorter Start screen with Adjust this trip (F2)"`

### Task 2.2: During a trip: thumb bar and Trip tools sheet (F3)

**Review additions (Dec 17, binding):** (a) Stop sharing's dialog offers **"I've arrived"** first, then "Stop sharing", then "Keep sharing" (RJ, B), so ending at the dock tells the family "has arrived". (b) Above the map, one status line holds: sharing on, the overdue time (`#odLine`), "stops by itself at …" (`#stopsAt`) and the last action's result (sent / copied / added an hour); `#doorLive` and the GPS line go inside Trip tools. (c) Map height flexes so the numbers and Trip tools fit above the bars at 390 x 664 (Safari with toolbars) without scrolling; numbers in one compact 2 x 2 card. (d) When an overdue notice appears, an open sheet closes. (e) iPad (820 x 1180): thumb bar max 560 px wide, centred; sheet max 560 px. (f) Bar heights are measured in the check, not hard-coded; checks also at 320 x 568, landscape 844 x 390, and 200 % text. (g) "Copy tracking link" fits on one line at 390 px; a copy confirms in the status line.

**Files:**
- Modify: `beta/live.html:139-200` (`#live` section; new `#thumbBar`, `#toolsBtn`, `#toolsSheet` dialog), `beta/js/live.js` (button wiring moves; same handlers), `beta/css/app.css`
- Test: Playwright script `beta/test/screens.js` (new, local only; run by `/pr-check` step 2)

**Interfaces:** the existing handlers (`okBtn`, `arrBtn`, `.odAdd`, `destBtn`, `shareBtn`, `contBtn`, `copyBtn`, `stopBtn`) keep their ids so `live.js` logic is unchanged; only where they sit changes.

- [ ] **Step 1: Write `beta/test/screens.js`** (Playwright; serves the repo, routes Leaflet to a local copy, seeds an underway practice trip) with assertions: exactly two buttons in `#thumbBar` ("Stop sharing", "Copy tracking link"), equal width (±2 px); `#toolsBtn` text "Trip tools" and no list of its contents; the sheet holds, in order: Send "All good" to family, I've arrived, I'm fine, add 1 hour, Change destination, Send tracking link (text or email), Continue on another device; the Planning aid line can scroll fully above the bars.
- [ ] **Step 2: Run** `node beta/test/screens.js`, expect FAIL.
- [ ] **Step 3: Implement.** Order: lock line (Task 2.3), map, numbers, send status, **Trip tools ⌄**, the log card, Planning aid line. `#thumbBar` is fixed above the tab bar: Stop sharing (outlined red, opens the existing stop dialog) and Copy tracking link (solid). The sheet is a native `<dialog>` opened with `showModal()`, titled "Trip tools", with a 44 px Close, Escape closes it, focus returns to `#toolsBtn`; rows in the decided order, all the same weight (RJ, Dec 17: "All good" is not pushed; the family assume all is well unless there is an issue). An action closes the sheet and its result shows in the page's one status line. Overdue: the red `#odAlert` with its own "I'm fine, add 1 hour" stays at the top as today. Page bottom padding = thumb bar + tab bar + the bottom safe-area inset.
- [ ] **Step 4: Run** screens.js, expect PASS at 390 x 844 and 820 x 1180.
- [ ] **Step 5: Commit** `"beta: thumb bar and Trip tools sheet during a trip (F3)"`

### Task 2.3: Screen-lock warning in full once per device (F12)

**Review additions (Dec 17, binding):** `lockNoteMode(seenAt, awakeHeld) -> 'full' | 'line' | 'warn'`: 'warn' (the full "⚠ The screen may lock" text) whenever the stay-awake request is not held, on every trip; the "paused N min" note still shows. Only the calm reminder shrinks to one line after the first time.

**Files:** Modify `beta/live.html:140`, `beta/js/live.js` (`showAwake`), `beta/js/prefs.js`. Test: `trip.test.js`.

**Interfaces:** Produces `TripEvents.lockNoteMode(seenAt) -> 'full' | 'line'` ('full' when `seenAt` is empty).

- [ ] **Step 1: Failing check:** 'full' for no value, 'line' after one showing. **Step 2:** run, FAIL. **Step 3:** save `cx:beta:lockNoteSeen` the first time the full box shows; after that one line: "Keep this page open in front while sharing." **Step 4:** PASS. **Step 5:** commit `"beta: screen-lock note in full once (F12)"`.

### Task 2.4: Shorter hand-over box (F14)

**Review additions (Dec 17, binding):** "Get a new code" and "Stop this device now" are full 44 px buttons with space between them, not small links side by side.

**Files:** Modify `beta/live.html:176-191`, `beta/js/live.js` (`getCode`, `showQr`, `finishHandover` wiring). Test: `screens.js`.

- [ ] **Step 1:** add to screens.js: with a code out, the box shows the 6-digit code, the QR, "Waiting for your other device", and two small links "Get a new code" and "Stop this device now"; the long step text is gone. **Step 2:** FAIL. **Step 3:** implement; the step-2 text becomes one fallback line under the links. **Step 4:** PASS. **Step 5:** commit `"beta: shorter hand-over box (F14)"`.

### Task 2.5: Batch 2 pull request

- [ ] `VERSION` `2026-12-17-ux2`, `?v=ux2` tags; `/pr-check`; screenshots: Start (fresh, after a trip, first trip with no invite), trip screen, sheet open, hand-over, overdue notice. Draft the PR; open on RJ's OK.

---

## Batch 3: shorter Plan (F5, F7)

Branch `claude/ux-batch-3-plan` from `main`. Layout: Plan **A, quiet lists**.

### Task 3.1: New Plan order with "How the call works" and "More detail" (F5)

**Review additions (Dec 17, binding):** (a) The `#stale` / saved-forecast banner, "Forecast failed" and "No data for this day" stay on top of the call, never folded away; empty sections hide; `planSummaries` returns plain fallbacks ("Forecast not loaded"). (b) When the models differ by more than 1 ft, one line under the call says so (`#models` data). (c) The tide chart gets a text line ("High 4:00 AM · Low 10:00 AM · …"). (d) "How the call works", "Show all" and day chips are at least 44 px tall.

**Files:**
- Modify: `beta/index.html` (sections reordered; `#models`, `#depFrom`, `#depHow`, the brief paragraph's long text and the tide note move into a `<details id="howCall">` "How the call works"; Inside water, Fuel and arrival, Get ready and Check the sources become rows in `#moreDetail` that open their existing content), `beta/js/plan.js`, `beta/js/boot.js`, `beta/css/app.css`
- Test: `screens.js` (Plan section)

**Interfaces:** Produces `planSummaries(o, my) -> { getReady, inside, fuel, sources }` (one-line strings) in `beta/js/plan.js`, e.g. fuel `"153 nm · 5 h 52 min · reserve 89–124 gal"`.

- [ ] **Step 1:** screens.js asserts the section order: call (with day chips), Departure times, Best day this week, Route map, Tides (open), Hour by hour, More detail (4 rows with summaries), the "Ready? Start the trip on Live" button; no `.note` paragraph is visible above Departure times except the warnings line.
- [ ] **Step 2:** FAIL. **Step 3:** implement. The Start card becomes one button "Ready? Start the trip on Live" (link to `live.html`, same `#liveBtn` id). Radar and Full screen stay under the map.
- [ ] **Step 4:** PASS at both sizes, fresh and after a trip. **Step 5:** commit `"beta: shorter Plan page (F5)"`.

### Task 3.2: 3 best times and 3 first points with "Show all"; afternoon departures today (F5, F7)

**Review additions (Dec 17, binding):** (a) The short list is the 3 best **plus** the captain's saved or "LEFT" time if it isn't among them, in clock order. (b) A departure whose arrival falls after sunset is tagged "arrives after dark", is never starred Best, and the call line says so (RJ, A); test: sunset 17.53, run 5.9 h, 16:30 departure is tagged and not best. (c) Departure cards become `<button aria-pressed>`.

**Files:** Modify `beta/js/plan.js:16-42` (`render` calls `TripMath.depHours`), `beta/js/plan.js:142` (`renderLegs`), `beta/js/trip-math.js`. Test: `trip.test.js`.

**Interfaces:** Produces `TripMath.depHours(isToday, nowHour, sunsetHour) -> number[]` in `beta/js/trip-math.js` (already loads in Node; add `trip-math.js` to `index.html` if not loaded there) (hours as decimals, Eastern time): 5.5 to 11 every half hour for other days; for today, every half hour from the next half hour after `now` up to **one hour before sunset** at the departure point (RJ, Dec 17), rounded down to the half hour, never earlier than 5.5.

- [ ] **Step 1: Failing checks:** tomorrow gives 12 hours 5.5…11; with sunset 17.53: today at 14:10 gives 14.5, 15, 15.5, 16, 16.5; today at 17:00 gives none; today at 04:00 gives 5.5…16.5; other days still 5.5…11.
- [ ] **Step 2:** FAIL. **Step 3:** implement; show the 3 best (lowest level, then lowest worst wave, then earliest) with "Show all N times"; hour by hour shows the first 3 rows with "Show all N points". The "No departure windows left" message stays for when `depHours` is empty.
- [ ] **Step 4:** PASS. **Step 5:** commit `"beta: 3 best times, Show all, afternoon departures today (F5, F7)"`.

### Task 3.3: Batch 3 pull request

- [ ] `VERSION` `2026-12-17-ux3`, `?v=ux3`; `/pr-check`; screenshots morning and afternoon (clock set with Playwright), fresh and after a trip; draft the PR.

---

## Batch 4: map and app frame (F8, F9, F10, F13)

Branch `claude/ux-batch-4-frame` from `main`.

### Task 4.1: Labelled map buttons, no + and − (F8, F13)

**Review additions (Dec 17, binding):** (a) Three buttons: "Satellite" (reads "Chart" while satellite is on; accessible name "Show satellite" / "Show chart", no `aria-pressed`), "Find boat" (Live and family) and **"Whole route"** (zooms out to the full trip; every map) (RJ, D). (b) Real `<button>`s, at least 44 px. (c) One-finger page scroll is not trapped by the map on the Plan page.

**Files:** Modify `beta/js/tripmap.js:46-82` (Live and family maps), `beta/js/map.js:4` (Plan map), `beta/css/app.css`. Test: `screens.js`.

**Interfaces:** `TripMap` keeps its API; the satellite control becomes a text button.

- [ ] **Step 1:** screens.js: each map has no `.leaflet-control-zoom`; top right has "Satellite" (reads "Chart" while satellite is on, `aria-pressed`) and, on Live and family maps, "Find boat" (centres on the latest position). Pinch zoom still enabled.
- [ ] **Step 2:** FAIL. **Step 3:** implement; `cx:beta:mapSat` keeps working on the captain's phone; the family page stays unremembered as today. **Step 4:** PASS. **Step 5:** commit `"beta: Satellite / Chart and Find boat buttons, pinch to zoom (F8, F13)"`.

### Task 4.2: Bottom bar never jumps (F9)

**Files:** Modify `beta/css/frame.css`, `beta/js/frame.js` (drop the `--vv-shift` workaround once the page scrolls inside `#scroller`). Test: `screens.js`.

- [ ] **Step 1:** screens.js: in framed pages, `document.scrollingElement.scrollHeight === innerHeight` (the page itself never scrolls) and the content area scrolls; the tab bar's top stays fixed while scrolling the content up and down.
- [ ] **Step 2:** FAIL. **Step 3:** implement (`body` fixed height `100dvh`, content in a scroll area with `-webkit-overflow-scrolling: touch`; full-screen map unaffected). **Step 4:** PASS. **Step 5:** commit `"beta: page scrolls inside its own area so the bar never moves (F9)"`.

### Task 4.3: Open pages update themselves (F10)

**Review additions (Dec 17, binding):** `mayReload` also waits while a dialog, sheet or expander is open, a control has focus, or the page was touched in the last 60 s; it reloads when the page is hidden or after 60 s idle, keeps scroll position, and only after the new version is saved for no signal. The family page never reloads while it shows a held (last known) position.

**Files:**
- Create: `beta/version.json` (`{"version": "<same as sw.js VERSION>"}`) and `beta/js/self-update.js`
- Modify: `beta/family.html`, `beta/index.html`, `beta/live.html` and the Menu pages (load `self-update.js`), `beta/sw.js` (`FILES`; never cache `version.json`), `.claude/pr-check/check.sh` (version.json must match sw.js VERSION)
- Test: `trip.test.js`

**Interfaces:** Produces `SelfUpdate.mayReload({ newer, overdueShowing, underway, typing, hidden }) -> boolean`: true only when a newer version is out and no overdue notice is showing, no trip is underway on this page, nobody is typing in a field. Checks `version.json` (no-store) every 5 minutes and when the page comes back to the front; reloads at the next quiet moment.

- [ ] **Step 1: Failing checks:** false with `overdueShowing`; false with `underway`; false while typing; true when newer and quiet.
- [ ] **Step 2:** FAIL. **Step 3:** implement. Underway Live screen: shows one line "A new version is ready. It loads after this trip." (RJ, Dec 17). **Step 4:** PASS. **Step 5:** commit `"beta: open pages pick up new versions by themselves (F10)"`.

### Task 4.4: Batch 4 pull request

- [ ] `VERSION` `2026-12-17-ux4` (and `version.json`), `?v=ux4`; `/pr-check`; touch-profile screenshots for the map buttons; note in the PR that the iPhone Safari jump (F9) can only be confirmed on RJ's phone. Draft the PR.

---

## Batch 5: one look (F11, F16)

Branch `claude/ux-batch-5-look` from `main`, after Batches 2 to 4 are merged (it restyles their screens).

### Task 5.1: One set of colours that follows the phone's light or dark setting (F11, F16)

**Review additions (Dec 17, binding):** (a) A Menu switch **Auto / Light / Dark** (Auto follows the phone), saved as `cx:beta:look` (RJ, E). (b) Greys from Plan D, not Start D (Start D's grey is 4.26:1); the trip-type switch's chosen side gets a solid fill. (c) The contrast check opens every expander, sheet and dialog and loads fixtures for Crossable, No-go, warnings, overdue and errors, and runs `axe-core` (npm, local only); tide SVG labels at least 14 px; 14 px floor in light too. (d) The QR code always sits on white. (e) Approve dark pictures of the trip screen, sheet and family page with RJ before building.

**Files:** Modify `beta/css/app.css` (one `:root` light palette and one `@media (prefers-color-scheme: dark)` palette, used by every page), `beta/css/frame.css`, `beta/css/onboard.css`, `beta/css/log.css`, the inline styles in `beta/index.html`, `beta/js/livemenu.js:32` (injected styles). Test: `screens.js` + a contrast check.

**Interfaces:** CSS custom properties `--bg --panel --ink --soft --line --accent --go --maybe --no` on `:root`, the same names in both palettes. Light values from Plan A and Start A; dark values from Plan D and Start D, in the app's teal (not Superdesign's blue).

- [ ] **Step 1:** screens.js renders Plan, Live (Start and trip), Family tab, Menu and the family page with `colorScheme: 'light'` and `'dark'`; asserts every text node has contrast at least 4.5:1 (3:1 for 18 px bold and up) against its background and no text under 14 px on dark.
- [ ] **Step 2:** FAIL (today's dark Plan grey on navy). **Step 3:** implement; family page gets the same palettes. **Step 4:** PASS. **Step 5:** commit `"beta: one look, follows the phone's light or dark setting (F11, F16)"`.

### Task 5.2: Batch 5 pull request

- [ ] `VERSION` `…-ux5`, `?v=ux5`; `/pr-check`; screenshots light and dark at both sizes; draft the PR.

---

## RJ's answers (Dec 17)

Reviewers' choices (Dec 17): A agreed (after-dark tag), B agreed ("I've arrived" in the Stop box), C: keep F3 as decided, "All good" not pushed, D agreed ("Whole route"), E agreed (Auto / Light / Dark), F agreed ("Crossing over" / "Crossing home"). Reviewer reports: design critique, accessibility, persona walkthrough, UI finish gate (summaries in the session record).


1. ~~F10 during a trip~~ **Decided (RJ, Dec 17): yes**, the Live screen waits until the trip ends ("A new version is ready. It loads after this trip."); every other page updates by itself.
2. ~~First trip on a new phone~~ **Decided (RJ, Dec 17): yes**, name and invite code show above Start only when missing.
3. ~~How late today~~ **Decided (RJ, Dec 17): until an hour before dark** (sunset minus one hour).
4. ~~Branches~~ **Decided (RJ, Dec 17): yes**, five branches `claude/ux-batch-1-words` … `claude/ux-batch-5-look`.

## Batches 6 to 9: the parked features (RJ, Dec 17: "Nothing is parked")

RJ's rule for these: keep building after Batch 5. Where a batch needs a design decision from RJ, list the question at the top of that batch's PR and build every part that doesn't depend on the answer, behind a sensible default that is easy to change. Same process as Batches 1 to 5: one PR per batch from `main`, a fresh builder and checker per task, a whole-batch review, `/pr-check`, the 3-line note at the top of the PR. Source notes: `docs/designs/live-family.md` ("Parked for their own design notes").

### Batch 6: first-time walkthrough
**Why:** a new captain (Nick) should know where things are without RJ beside him.
**Default design (built unless RJ says otherwise):** a few full-screen cards, not pop-up arrows over the screens (they work offline and with large text). Cards: 1) Plan: the GO / Crossable / No-go call and departure times; 2) Best day and More detail; 3) Live: Start trip and Adjust this trip; 4) During a trip: the thumb bar and Trip tools; 5) Family: the tracking link, and "planning aid, not for navigation". Shown once after Setup finishes or is skipped (saved as `cx:beta:tourSeen`), and again from Menu → "Show me around". Skip on every card. Plain words, 44 px buttons, the app's own look.
**RJ's answers (Dec 18):** (a) both, per the research (NN/g: up-front tutorials, cards or chained arrows, don't improve task success; one just-in-time tip on the real screen works better): **one pop-up arrow the first time on each screen** (Plan: the call; Live: Start trip; first trip: the bottom bar and Trip tools; Family tab: the tracking link), each with "Got it", never chained; the five cards only behind Menu → Show me around (not forced after Setup). (b) the five steps are right. (c) testers in order: RJ, then Haile, then RJ's brother, then Nick and friends.
**Test:** screens.js: tour shows once on a new phone, not again, Menu reopens it, Skip works, every card fits at 390 x 664 and 200 % text.

### Batch 6b: Night look, and Dark as the standard (RJ, Dec 18)
**Why:** at the helm at night a white screen is hard on the eyes and on night vision; research: dim red on true black (rods barely react to red), and dimness matters most (Yachting Monthly, Practical Sailor, PassageMaker, Garmin/Orca night palettes).
**Design (RJ's decisions):** looks are **Auto · Dark · Night · Light** in Menu. **Dark is the standard** (a new phone starts on Auto). **Auto = Dark by day, Night from sunset to sunrise** where the boat is: sun times worked out on the phone (no network, nothing sent) from the boat's GPS on Live, else the route's start or the home port; checked every few minutes and on returning to the page. **Night:** true black background, dim red text and lines (no white or blue), status colours kept distinguishable by shape and words (GO / Crossable / No-go labels stay), maps dimmed with a red tint, QR shown on a dim panel only while the hand-over box is open (with a note to raise brightness if the other camera can't read it), thumb bar and dialogs in the same palette. Light stays for bright sun. The family page keeps following the follower's phone (they're on shore).
**Mock-up approved (RJ, Dec 18):** dim red on true black (night-mockup.png from the real dark screens); built version adds faint red card edges, a dark red-tinted map, and tones the brightest text down a notch.
**Test:** Node checks for the sun-time maths (known sunset/sunrise for West Palm and Green Turtle) and for Auto's choice at given times; screens.js: Auto picks Dark at noon and Night at 22:00, switching while a page is open, Night has no white or blue pixels in text/UI (sample check), every state readable in Night (contrast against black, red text at least 4.5:1); contrast.js covers Night.

### Batch 7: route coloured by leg
**Why:** see at a glance where the rough water is, like traffic on Google Maps.
**Default design:** on the Plan map, each leg between route points is coloured by the chosen departure's forecast at the time the boat passes it, against the captain's limits: green (within limits), amber (within a foot of a limit or wind over the limit: crossable, not comfortable), red (over a limit). The colours come from the same scoring as the GO call (one function, tested in Node). A small legend under the map in words ("Green: within your limits · Amber: crossable, not comfortable · Red: over your limits"); red legs also dashed so colour isn't the only signal. Changes when a different departure time is tapped.
**Questions for RJ:** (a) Plan map only (default), or the Live map too during a trip (forecast for the rest of the route)? (b) show it on the family page? (default: no; followers get the calm view).
**Test:** Node checks for the leg colours; screens.js: legend present, colours change with the departure, red legs dashed.

### Batch 7b: Setup as one page (RJ, Dec 18)
**Why (RJ's test of Setup, Dec 18):** (1) after an answer and Add, the page jumps to the very bottom and the next question has to be scrolled back to; (2) an answer with two values ("31 feet, 215 gallons") lands in one field (both under the tank) and the length never reaches the boat page; RJ: the questions are a pain — "just have that final page and have them go down and fill it out."
**Design (RJ agreed):** Welcome, then **one page** like today's final review page: Your boat (name, length, cruise speed, tank, fuel burn), Your limits (max seas, max wind, with sensible starting values), Your route (preset or tap points on the map), Who follows you (first names only). A short hint under each field; sensible defaults; only boat name and cruise speed needed to start; one Save; any problem shown next to its field (the same ranges as today). Keeps "Skip for now", the friend's-setup import (pre-filled, marked) and the backup restore. No jumping: the page never scrolls by itself except to the first field with a problem. Phone first, 44 px, 14 px, Light/Dark/Night.
**Test:** screens.js: fill and Save on a fresh phone, the values land in the right places (My Boat, limits, route, followers), errors show by their fields, Skip works, friend import pre-fills, no scroll jumps; contrast in all looks.

### Batch 8: wave period option
**Why:** short-period head seas with wind behind them were the worst of Nov 30; seas height alone missed it.
**Default design:** a switch in Settings, "Count wave period in the GO call", **off by default**; the GO / Crossable / No-go answer stays the one thing to read. When on, a leg with short-period seas lowers the call by one step (GO → Crossable, Crossable → No-go) and the call line says why ("short, steep seas at the Gulf Stream: 5 s period"). Wave period is already shown in hour by hour ("6s E"); it stays.
**Questions for RJ:** (a) the threshold: default "period under 6 s with seas 2 ft or more" — what feels right from Nov 30? (b) only head seas (waves coming against the boat), or any direction? (default: any direction to start). (c) should Setup ask about it, or Settings only (default)?
**Test:** Node checks for the rule at the threshold edges; screens.js: off by default, on changes the call and explains it.

### Batch 9: swipe between views
**Why:** at the helm, the weather for the rest of the route one swipe away from Live, without leaving the trip.
**Default design:** on the Live trip screen, the area below the map swipes left and right between two views with dots: **Live** (the numbers and Trip tools, middle, default) and **Route weather** (hour by hour for the rest of the route from the forecast, the next point first). The map does not swipe (wet thumbs on the map pan it, not the page). Buttons for each view next to the dots for anyone who can't swipe; arrow keys work. The thumb bar stays put.
**Questions for RJ:** (a) just those two views (default), or a third (e.g. the family view preview)? (b) only during a trip (default), or on the Plan page too?
**Test:** screens.js: swipe and the dot buttons both switch views; the map doesn't switch views; thumb bar unchanged; iPad shows both views side by side if they fit (default).

### Batch 10: upscale map look and radar check
**Why:** RJ's Nov 30 pick (the seas view) looked better than the plain map; and radar on Live "didn't seem to function well" (RJ).
**Default design:** (a) a darker chartplotter-style chart for the captain's maps (Plan and Live), with satellite up close as today; the family page keeps the calm light map; same "Satellite / Chart" button. (b) Radar on Live: find why it misbehaves (loading, timing, opacity, zoom levels) and fix it; one "Radar" text button beside the map buttons, off by default, with the time of the radar picture shown.
(c) **Radar time slider (RJ, Dec 17):** with radar on, a slim bar under the map with a **slider you drag back or ahead through time, no Play button** (RJ: like The Weather Channel), covering: the last ~2 hours in 10-minute steps, plus any short forecast frames the radar source offers (marked "forecast"); a label with the picture's time ("3:40 PM · 20 min ago"); the thumb is 44 px and easy to drag one-handed, with a tick for "now"; never covers the map buttons; keyboard and screen reader usable (the slider is a real range input with the time as its value text). Frames load lazily (nearest first), and nothing downloads while the page is hidden or on poor signal. **On every map, including the family page** (RJ, Dec 17: followers can check the weather ahead of the boat; nothing saved on their phone). Defaults follow The Weather Channel / AccuWeather / Windy pattern (researched Dec 17): opens on the latest real radar picture (the slider on "now"); drag back through the last ~2 hours or ahead into any short look-ahead the free source gives, marked "forecast". Long "future radar" in those apps is paid model data; a later option is a model-based "rain ahead" layer from the Open-Meteo forecast already used, labelled "forecast".
**Questions for RJ:** (radar slider: confirm the defaults below; add the model-based "rain ahead" layer?) (a) which tile style for the dark chart (I'll show 2 or 3 options as screenshots in the PR before switching); (b) radar on the family page too? (default: no). Map tile and radar licences need checking before selling (CLAUDE.md); this batch stays on the free tiers already used and notes any licence change.
**Test:** screens.js: map style follows the choice, Radar button toggles, the slider moves through frames and shows each time, starts on "now"; a real-phone check of radar on signal.

### Batch 11: "rain ahead" layer (RJ, Dec 17: yes)
**Why:** weather apps show hours of "future radar"; that is paid model data. A free version can be drawn from the Open-Meteo forecast the Plan page already loads.
**Default design:** the same time slider continues past "now" into the next 6 hours using the forecast's hourly rain along and around the route, drawn as soft shading, clearly labelled "Forecast, not radar". Same on every map, family page included. Built after Batch 10.
**Questions for RJ:** how far ahead (default 6 hours); shading style (shown as screenshots in the PR).
**Later, when the app is sold (RJ, Dec 17):** explore a paid radar / future-radar source for a longer, real "future radar" window (like The Weather Channel's 6 to 72 hours); this also settles the radar and map-tile licences CLAUDE.md flags before selling.

### Next session: routes and destinations, made painless (RJ, Dec 19)
**Why:** RJ couldn't find how to set a different destination. Today it's spread over three places: the route is set in Setup (one ready-made route, West Palm → Abaco, or "draw your own" by tapping points); Live's "Where to" only flips the direction (over / home); and Trip tools → Change destination works only during a trip. The Fort Lauderdale → Bimini and Miami → Bimini routes exist but stay hidden until RJ checks their waypoints against a chart.
**First (RJ): deep research, THEN the brainstorm** with the research in hand (in that order), in a fresh session. Research: how other boating apps take route input (e.g. Navionics, Savvy Navvy, Aqua Map, Garmin ActiveCaptain's public app behaviour, Orca, iNavX, Boating by Navionics, Windy's route planner), what's painless on a phone (search a place, tap the map, saved routes, import GPX, pick from recent trips), and what fits a planning aid (never navigation). Then Superpowers brainstorming using the findings, then a short design note for RJ before any build.
**Also research (RJ, Dec 19): pulling routes off your own GPS / chartplotter, easily, on a phone.** How do captains get a route from a Garmin, Simrad/B&G/Lowrance, Raymarine or Furuno plotter (or their phone apps) into a phone app today: GPX export to an SD card or USB, the maker's phone app and its share/export button, Wi-Fi sync, email or AirDrop of a .gpx file, iPhone Files app, a QR code? Which of those a captain can do in a minute without a computer. The app can only EXPORT a GPX file today (Plan → Check the sources → Download route); it has no GPX import yet. Find the smoothest way in (e.g. "Open in Crossing" from the iPhone share sheet, or a Files picker). Note: Garmin ActiveCaptain stays out of the app (CLAUDE.md); a GPX file the captain exports from their own plotter is fine.
**Starting ideas (not decided):** "Where to" on Live opens a route picker (saved routes, ready-made routes, "Draw a new route"); several saved routes ("My routes"); Plan follows the picked route; the Bimini waypoints listed for RJ to check so they can switch on.

### Later, when the app goes national: Coast Guard number by trip location (RJ, Dec 18)
**Why:** there is no single national Coast Guard phone number. The Coast Guard's guidance is VHF 16 on the water, 911 by phone, or the nearest Rescue Coordination Center (RCC). For the crossing, the family page's overdue steps use Coast Guard Sector Miami, (833) 642-7271, plus 911 (Batch 13).
**Design:** 911 always shows, everywhere. Next to it, the RCC for the trip's area, chosen from the boat's last known position (or the route before any position), not the home port. Use the ~10 regional RCCs (the official USCG "RCC Numbers" list), not the ~37 sectors, because they change less often. The numbers live in one small data file, each with its source and the date checked, re-checked yearly. Outside US waters (e.g. the Bahamas), use the US RCC that coordinates that area (Miami covers the Bahamas). The captain's Safety page keeps VHF 16 / DSC 70 / 22A.
**Questions for RJ (then):** confirm each number by a non-emergency call before launch; which countries beyond the US and Bahamas.

### Batch 12 (last): AI helper on every page (RJ, Dec 18: discuss before building; build at the end)
**Why:** setup by hand is a chore, and captains will have questions anywhere in the app. RJ (Dec 18): rather than a setup-only helper, one helper available on any page — answers questions about the app and the plan in front of you, and can fill in forms when asked (e.g. "31 ft Contender, twin 300s, 215 gal, cruise 30 kt, followers Haile and Mom" fills the Setup page for the captain to check). Long term: the on-board helper (HANDOFF: "AI setup helper", Open Loops row 236).
**Shape discussed so far (not decided):** a small "Ask" button on each captain page opens a short chat; the helper sees only what's on that page (e.g. today's call, departure times, limits, route — never the tracking keys) plus the app's own help text; it can fill fields but nothing saves without the captain's Save. Requests go from the phone to the tracker service, which calls Claude; the app never holds the key. Not on the family page at first (to discuss).
**Guardrails (hard rules):** a planning aid, never navigation: no course-to-steer, no turn-by-turn, never the s-word, never "you should go"; it explains the forecast and the captain's own limits and says the captain decides; on overdue or emergency questions it points to the Coast Guard / VHF 16, never advice; works only with signal, and the app works fully without it.
**Cost (estimate, to confirm in the design note):** a short question on a small fast model is around a cent or less; longer chats cost more. A hard monthly cap on the key (e.g. $5-10 to start) so it can't run away; RJ approves any spend before it's switched on; per-phone daily limit.
**Keys and privacy:** the API key lives only in the tracker service's settings (RJ adds it himself; never in chat, the repo or the page). What's sent: the question and the page's visible facts; no location trail or tracking keys. Needs a privacy.html update and a consent line; Joey's review may be wanted.
**Process (CLAUDE.md):** a short design doc in docs/designs/ and a fresh review before any code; RJ's OK on cost, privacy and the guardrails.
**Open questions to discuss with RJ first:** which model and the monthly cap; which pages first; typed or spoken; can followers use it on the family page; can it see the live trip (position, ETA) on Live; how it answers "can I go tomorrow?" while staying a planning aid; free for friends during testing.
**RJ's decision (Dec 18, after the second review of `ai-helper.md`): Option A.** Filling Setup from one typed line does not need AI: **Batch 14 "Describe your boat"** is a small reader that runs in the page (`beta/js/describe-boat.js`), with no key, no network, no cost, and it works with no signal. It copies only what the captain typed (numbers next to ft / kt / gal / gph; mph turned into knots and said so), fills only empty boxes, marks each "Check this", and saves nothing until Save my setup. "Estimate for me" (fuel burn) is easier to see, and the Setup welcome points to a friend's setup link. **The AI is kept for answering questions on any page**, with its own short design and review later (cost caps, emergency phrases and privacy as listed in the review report, `ai-helper_review_report.md`, Round 2).
**Fix regardless (from the same review; RJ does it himself, about 1 minute):** every merge to main currently republishes the tracker service, which the helm iPad, the family pages and beta all use, so a merge during a real trip could briefly interrupt tracking. In Cloudflare: Workers & Pages, the tracker, Settings, Build, **Build watch paths**: `tracker-service/*`. Then only tracker changes republish it. Undo: clear the box.
