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
- Never the word "safe" (or "safely"). No course-to-steer or turn-by-turn.
- App words say **"tracking link"**, never "family link" (comments and test names may keep the old words).
- Tap targets at least 44 px; text at least 14 px on dark screens (F16).
- Anything that collects new data updates `privacy.html` in the same PR (none expected: the only new saved item is `cx:beta:lockNoteSeen`, a date kept on the phone).
- Look: the app's own colours and the phone's own font (no downloaded fonts: beta must open with no signal). Superdesign's blue and Satoshi font are not used.
- Test at 390 x 844 and 820 x 1180, on a fresh page **and** on a page that has already run and ended a trip (`cx:beta:trip` with `status: 'ended'`, a saved setup, a saved queue).
- PR description: what changed, a 5-minute iPhone test naming the Menu version to check ("Saved for no signal: version …"), what could not be tested, how to undo.

## Review Focus

1. **A page that already ran a trip.** Opening Live with an ended trip in `cx:beta:trip` must show the Start screen with the new layout and no leftover underway buttons; the trip screen must not reappear. (Batch 2, Task 2.1 check.)
2. **First trip on a new phone.** With no saved invite code or captain name, Start must still ask for them before Start works, or the trip cannot begin. (Batch 2, Task 2.1 check.)
3. **The thumb bar must not cover content.** At 390 x 844 the last item of the trip screen (the Planning aid line) must scroll fully above the thumb bar and the tab bar. (Batch 2, Task 2.2 check.)
4. **A self-updating page during an overdue notice or an underway trip.** The reload must never happen while `#odAlert` is showing, and never on the Live screen while a trip is underway. (Batch 4, Task 4.3 test.)
5. **Today after the morning.** At 2 PM the Plan page must offer departures, not "No departure windows left"; at 6 PM it may say none are left. (Batch 3, Task 3.2 test.)

---

## Batch 1: words and first open (F1, F4, F6, F15, rename)

Branch `claude/ux-batch-1-words` from `main`. Small, low risk.

### Task 1.1: New sharing words and "tracking link" everywhere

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
  3. Only when missing: the captain's first name field and the invite code box (first trip on this device; see Open questions 2).
  4. Big **Start trip**.
  5. A row button **"Adjust this trip"** with a ⌄ chevron and `adjustSummary` under it; tapping opens (`aria-expanded`) Left at, Planned arrival, Overdue time, Hide my home, Home port (with Use my location / Set home port), Arrival circle, Hide my trail (tracking only).
  6. Small link "Already tracking on another device? Pick it up" (opens the existing pick-up box).
  The Safari/Home Screen door note moves inside Adjust this trip as one line.
- [ ] **Step 4: Run** checks; Playwright at 390 x 844: Start trip is fully visible without scrolling on a fresh page and on an after-a-trip page; with no invite saved, the code box shows above Start.
- [ ] **Step 5: Commit** `"beta: shorter Start screen with Adjust this trip (F2)"`

### Task 2.2: During a trip: thumb bar and Trip tools sheet (F3)

**Files:**
- Modify: `beta/live.html:139-200` (`#live` section; new `#thumbBar`, `#toolsBtn`, `#toolsSheet` dialog), `beta/js/live.js` (button wiring moves; same handlers), `beta/css/app.css`
- Test: Playwright script `beta/test/screens.js` (new, local only; run by `/pr-check` step 2)

**Interfaces:** the existing handlers (`okBtn`, `arrBtn`, `.odAdd`, `destBtn`, `shareBtn`, `contBtn`, `copyBtn`, `stopBtn`) keep their ids so `live.js` logic is unchanged; only where they sit changes.

- [ ] **Step 1: Write `beta/test/screens.js`** (Playwright; serves the repo, routes Leaflet to a local copy, seeds an underway practice trip) with assertions: exactly two buttons in `#thumbBar` ("Stop sharing", "Copy tracking link"), equal width (±2 px); `#toolsBtn` text "Trip tools" and no list of its contents; the sheet holds, in order: Send "All good" to family, I've arrived, I'm fine, add 1 hour, Change destination, Send tracking link (text or email), Continue on another device; the Planning aid line can scroll fully above the bars.
- [ ] **Step 2: Run** `node beta/test/screens.js`, expect FAIL.
- [ ] **Step 3: Implement.** Order: lock line (Task 2.3), map, numbers, send status, **Trip tools ⌄**, the log card, Planning aid line. `#thumbBar` is fixed above the tab bar: Stop sharing (outlined red, opens the existing stop dialog) and Copy tracking link (solid). The sheet is a bottom dialog with a handle and Close; "All good" first and green. Overdue: the red `#odAlert` with its own "I'm fine, add 1 hour" stays at the top as today. Page bottom padding = thumb bar + tab bar + safe area.
- [ ] **Step 4: Run** screens.js, expect PASS at 390 x 844 and 820 x 1180.
- [ ] **Step 5: Commit** `"beta: thumb bar and Trip tools sheet during a trip (F3)"`

### Task 2.3: Screen-lock warning in full once per device (F12)

**Files:** Modify `beta/live.html:140`, `beta/js/live.js` (`showAwake`), `beta/js/prefs.js`. Test: `trip.test.js`.

**Interfaces:** Produces `TripEvents.lockNoteMode(seenAt) -> 'full' | 'line'` ('full' when `seenAt` is empty).

- [ ] **Step 1: Failing check:** 'full' for no value, 'line' after one showing. **Step 2:** run, FAIL. **Step 3:** save `cx:beta:lockNoteSeen` the first time the full box shows; after that one line: "Keep this page open in front while sharing." **Step 4:** PASS. **Step 5:** commit `"beta: screen-lock note in full once (F12)"`.

### Task 2.4: Shorter hand-over box (F14)

**Files:** Modify `beta/live.html:176-191`, `beta/js/live.js` (`getCode`, `showQr`, `finishHandover` wiring). Test: `screens.js`.

- [ ] **Step 1:** add to screens.js: with a code out, the box shows the 6-digit code, the QR, "Waiting for your other device", and two small links "Get a new code" and "Stop this device now"; the long step text is gone. **Step 2:** FAIL. **Step 3:** implement; the step-2 text becomes one fallback line under the links. **Step 4:** PASS. **Step 5:** commit `"beta: shorter hand-over box (F14)"`.

### Task 2.5: Batch 2 pull request

- [ ] `VERSION` `2026-12-17-ux2`, `?v=ux2` tags; `/pr-check`; screenshots: Start (fresh, after a trip, first trip with no invite), trip screen, sheet open, hand-over, overdue notice. Draft the PR; open on RJ's OK.

---

## Batch 3: shorter Plan (F5, F7)

Branch `claude/ux-batch-3-plan` from `main`. Layout: Plan **A, quiet lists**.

### Task 3.1: New Plan order with "How the call works" and "More detail" (F5)

**Files:**
- Modify: `beta/index.html` (sections reordered; `#models`, `#depFrom`, `#depHow`, the brief paragraph's long text and the tide note move into a `<details id="howCall">` "How the call works"; Inside water, Fuel and arrival, Get ready and Check the sources become rows in `#moreDetail` that open their existing content), `beta/js/plan.js`, `beta/js/boot.js`, `beta/css/app.css`
- Test: `screens.js` (Plan section)

**Interfaces:** Produces `planSummaries(o, my) -> { getReady, inside, fuel, sources }` (one-line strings) in `beta/js/plan.js`, e.g. fuel `"153 nm · 5 h 52 min · reserve 89–124 gal"`.

- [ ] **Step 1:** screens.js asserts the section order: call (with day chips), Departure times, Best day this week, Route map, Tides (open), Hour by hour, More detail (4 rows with summaries), the "Ready? Start the trip on Live" button; no `.note` paragraph is visible above Departure times except the warnings line.
- [ ] **Step 2:** FAIL. **Step 3:** implement. The Start card becomes one button "Ready? Start the trip on Live" (link to `live.html`, same `#liveBtn` id). Radar and Full screen stay under the map.
- [ ] **Step 4:** PASS at both sizes, fresh and after a trip. **Step 5:** commit `"beta: shorter Plan page (F5)"`.

### Task 3.2: 3 best times and 3 first points with "Show all"; afternoon departures today (F5, F7)

**Files:** Modify `beta/js/plan.js:16-42` (`render` calls `TripMath.depHours`), `beta/js/plan.js:142` (`renderLegs`), `beta/js/trip-math.js`. Test: `trip.test.js`.

**Interfaces:** Produces `TripMath.depHours(isToday, nowHour) -> number[]` in `beta/js/trip-math.js` (already loads in Node; add `trip-math.js` to `index.html` if not loaded there) (hours as decimals, Eastern time): 5.5 to 11 every half hour for other days; for today, every half hour from the next half hour after `now` up to **16.0** (see Open questions 3), never earlier than 5.5.

- [ ] **Step 1: Failing checks:** tomorrow gives 12 hours 5.5…11; today at 14:10 gives 14.5, 15, 15.5, 16; today at 17:00 gives none; today at 04:00 gives 5.5…16.
- [ ] **Step 2:** FAIL. **Step 3:** implement; show the 3 best (lowest level, then lowest worst wave, then earliest) with "Show all N times"; hour by hour shows the first 3 rows with "Show all N points". The "No departure windows left" message stays for when `depHours` is empty.
- [ ] **Step 4:** PASS. **Step 5:** commit `"beta: 3 best times, Show all, afternoon departures today (F5, F7)"`.

### Task 3.3: Batch 3 pull request

- [ ] `VERSION` `2026-12-17-ux3`, `?v=ux3`; `/pr-check`; screenshots morning and afternoon (clock set with Playwright), fresh and after a trip; draft the PR.

---

## Batch 4: map and app frame (F8, F9, F10, F13)

Branch `claude/ux-batch-4-frame` from `main`.

### Task 4.1: Labelled map buttons, no + and − (F8, F13)

**Files:** Modify `beta/js/tripmap.js:46-82` (Live and family maps), `beta/js/map.js:4` (Plan map), `beta/css/app.css`. Test: `screens.js`.

**Interfaces:** `TripMap` keeps its API; the satellite control becomes a text button.

- [ ] **Step 1:** screens.js: each map has no `.leaflet-control-zoom`; top right has "Satellite" (reads "Chart" while satellite is on, `aria-pressed`) and, on Live and family maps, "Find boat" (centres on the latest position). Pinch zoom still enabled.
- [ ] **Step 2:** FAIL. **Step 3:** implement; `cx:beta:mapSat` keeps working on the captain's phone; the family page stays unremembered as today. **Step 4:** PASS. **Step 5:** commit `"beta: Satellite / Chart and Find boat buttons, pinch to zoom (F8, F13)"`.

### Task 4.2: Bottom bar never jumps (F9)

**Files:** Modify `beta/css/frame.css`, `beta/js/frame.js` (drop the `--vv-shift` workaround once the page scrolls inside `#scroller`). Test: `screens.js`.

- [ ] **Step 1:** screens.js: in framed pages, `document.scrollingElement.scrollHeight === innerHeight` (the page itself never scrolls) and the content area scrolls; the tab bar's top stays fixed while scrolling the content up and down.
- [ ] **Step 2:** FAIL. **Step 3:** implement (`body` fixed height `100dvh`, content in a scroll area with `-webkit-overflow-scrolling: touch`; full-screen map unaffected). **Step 4:** PASS. **Step 5:** commit `"beta: page scrolls inside its own area so the bar never moves (F9)"`.

### Task 4.3: Open pages update themselves (F10)

**Files:**
- Create: `beta/version.json` (`{"version": "<same as sw.js VERSION>"}`) and `beta/js/self-update.js`
- Modify: `beta/family.html`, `beta/index.html`, `beta/live.html` and the Menu pages (load `self-update.js`), `beta/sw.js` (`FILES`; never cache `version.json`), `.claude/pr-check/check.sh` (version.json must match sw.js VERSION)
- Test: `trip.test.js`

**Interfaces:** Produces `SelfUpdate.mayReload({ newer, overdueShowing, underway, typing, hidden }) -> boolean`: true only when a newer version is out and no overdue notice is showing, no trip is underway on this page, nobody is typing in a field. Checks `version.json` (no-store) every 5 minutes and when the page comes back to the front; reloads at the next quiet moment.

- [ ] **Step 1: Failing checks:** false with `overdueShowing`; false with `underway`; false while typing; true when newer and quiet.
- [ ] **Step 2:** FAIL. **Step 3:** implement. Underway Live screen: shows one line "A new version is ready. It loads after this trip." (see Open questions 1). **Step 4:** PASS. **Step 5:** commit `"beta: open pages pick up new versions by themselves (F10)"`.

### Task 4.4: Batch 4 pull request

- [ ] `VERSION` `2026-12-17-ux4` (and `version.json`), `?v=ux4`; `/pr-check`; touch-profile screenshots for the map buttons; note in the PR that the iPhone Safari jump (F9) can only be confirmed on RJ's phone. Draft the PR.

---

## Batch 5: one look (F11, F16)

Branch `claude/ux-batch-5-look` from `main`, after Batches 2 to 4 are merged (it restyles their screens).

### Task 5.1: One set of colours that follows the phone's light or dark setting (F11, F16)

**Files:** Modify `beta/css/app.css` (one `:root` light palette and one `@media (prefers-color-scheme: dark)` palette, used by every page), `beta/css/frame.css`, `beta/css/onboard.css`, `beta/css/log.css`, the inline styles in `beta/index.html`, `beta/js/livemenu.js:32` (injected styles). Test: `screens.js` + a contrast check.

**Interfaces:** CSS custom properties `--bg --panel --ink --soft --line --accent --go --maybe --no` on `:root`, the same names in both palettes. Light values from Plan A and Start A; dark values from Plan D and Start D, in the app's teal (not Superdesign's blue).

- [ ] **Step 1:** screens.js renders Plan, Live (Start and trip), Family tab, Menu and the family page with `colorScheme: 'light'` and `'dark'`; asserts every text node has contrast at least 4.5:1 (3:1 for 18 px bold and up) against its background and no text under 14 px on dark.
- [ ] **Step 2:** FAIL (today's dark Plan grey on navy). **Step 3:** implement; family page gets the same palettes. **Step 4:** PASS. **Step 5:** commit `"beta: one look, follows the phone's light or dark setting (F11, F16)"`.

### Task 5.2: Batch 5 pull request

- [ ] `VERSION` `…-ux5`, `?v=ux5`; `/pr-check`; screenshots light and dark at both sizes; draft the PR.

---

## Open questions for RJ (answer before building the batch they affect)

1. **Batch 4, F10 during a trip.** Reloading the Live screen mid-trip restarts GPS and screen-awake. Proposal: during a trip the page shows "A new version is ready. It loads after this trip." and updates when the trip ends. Every other page reloads by itself as decided.
2. **Batch 2, first trip on a new phone.** The Start screen has to ask for the captain's first name and the invite code once. Proposal: they show above Start only when missing, then never again (the review said the name comes from Setup; Setup doesn't ask for the invite code).
3. **Batch 3, F7 how late today.** Proposal: today offers departures every half hour until 4:00 PM. The call still scores only seas and wind; arriving after dark is the captain's call.
4. **Branches.** This session may push only to `claude/trusting-heisenberg-8ppwmc`. One PR per batch from `main` needs five branches (`claude/ux-batch-1-words` … `-5-look`). OK to push those?

## Not in this plan

The parked features (first-time walkthrough, route coloured by leg, wave period option, swipe views) each get a short design note and RJ's OK after Batch 5.
