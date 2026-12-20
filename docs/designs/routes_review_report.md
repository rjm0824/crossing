# Review report: Routes and destinations design doc, round 1

*   **Date:** 2026-12-20
*   **Target:** `docs/designs/routes.md` (revision 3, with RJ's Dec 20
    answers to the four open questions)
*   **Method:** Elephant-Goldfish review with all eight fresh reviewers from
    the installed plugin, run in parallel on Fable 5.2: comprehension,
    structural, style, design critic, codebase details, implementation
    readiness, zoom-out, inventive catalyst. Each read the doc cold, with
    `CLAUDE.md` and the code. A first attempt through the synthesizer agent
    could not dispatch reviewers (no Agent tool in that agent); its own single
    read is folded in as "extra read".
*   **Result:** Not ready to build from as written. The direction is sound
    and every code reference the reviewers checked is accurate, but the
    biggest step (Live running any route) has no rules, one privacy promise
    would break, and several data shapes are left to the builder.

| Reviewer | Blocker | Major | Minor / nit |
| --- | --- | --- | --- |
| Comprehension | 1 | 6 | 3 |
| Structural | 1 | 6 | 3 |
| Style | 0 | 5 | 5 |
| Design critic | 1 | 7 | 2 |
| Codebase details | 0 | 7 | 3 |
| Implementation readiness | 2 | 6 | 2 |
| Zoom-out | 0 | 3 | 7 |
| Inventive catalyst | 0 | 4 | 4 |

After merging duplicates: **4 blockers, 13 major items**, plus minor and
wording fixes. Items marked "verify" rest on a reviewer's memory of browser
behaviour and must be checked on a real iPhone.

## Plain-English summary for RJ

*   **The reviewers agree on the plan:** one "Where to" sheet, loading GPX
    files, checked routes only, the curvy family line.
*   **What's missing is detail the builder would otherwise guess:** how Live
    knows a trip has started and arrived on a route that isn't Abaco; how a
    loaded route runs "home"; the exact saved-route format; how the app picks
    weather points.
*   **One privacy problem:** a route loaded from a plotter often starts at the
    captain's dock. Sending its line to the family would show where the boat
    lives, which "Hide my home" promises never to do. Fix: cut the part of
    the line near home before sending.
*   **Six choices need RJ** (D1 to D6 at the end). Everything else is
    tightening the doc.

## Blockers

### B1. "Live runs any route" has no rules

*   **Raised by:** comprehension, implementation readiness, design critic,
    codebase details, zoom-out, extra read (6 of 9).
*   **Problem:** Live decides a trip has left and arrived with hand-set
    longitude lines per direction (`beta/js/live.js` 19-30, `trip-math.js`
    137-141), a "nearer the start" check (`live.js` 495) and Abaco's own
    trip-home points (`routes.js` 32). The doc says Live "has to learn" this
    without saying what replaces them. Tides, fuel numbers and the arrival
    circle are also unset for other routes (`routes.js` 65). Step 2's only
    test is "nothing looks different", which never runs the new paths.
*   **Fix:** a "what Live needs from any route" table: left (distance from
    the start), arrived (within `arriveYards` of the last check point, no
    longitude line), direction check, trip home (the line reversed, Gulf
    Stream ticks kept), tide (nearest station or none, said plainly), fuel
    (cruise speed and burn). Abaco keeps its own rules. Step 2 adds a hidden
    test route so the new paths are exercised.

### B2. The family line could show where the captain lives

*   **Raised by:** design critic, extra read.
*   **Problem:** today only Abaco's public points go to the tracker, and a
    trip home's destination is sent as "Home", never its position
    (`live.js` 514-516, `trip-events.js` 165-166). A loaded or drawn route
    usually starts or ends at the captain's dock; its line, start and check
    points would reveal it.
*   **Fix:** before sending, cut the line and drop check points inside the
    home circle whenever "Hide my home" is on or the trip ends at home. Add
    a test, and say so in `privacy.html`.

### B3. The saved-route format is incomplete

*   **Raised by:** implementation readiness, codebase details, zoom-out,
    inventive catalyst.
*   **Problem:** `{ id, name, source, createdAt, track, points }` leaves out
    fields the app needs today (`sub`, `arriveYards`, `tide`, `home`, per-point
    `stream`; `routes.js` 7-17). The storage key, id format, `source` values
    and point format aren't stated. `{lat, lon}` objects take about 40 KB per
    1,000 points, not 30. Saves fail silently when storage is full
    (`mytrips.js` 37, `setup.js` 53).
*   **Fix:** give the exact JSON with an example, key `cx:beta:routes`, points
    as rounded `[lat, lon]` pairs at 5 decimals (as past trips already do,
    `mytrips.js` 123), and plain messages for a 51st route and a full store.
    Add "Save a copy" (the existing GPX export, `map.js` 159-164) so a route
    lost to a cleared phone can come back.

### B4. No "Alternatives considered" or file-by-file plan

*   **Raised by:** structural (the project's spec standard fails a doc
    without them; `mvp.md` and `tracker-service.md` both have them).
*   **Fix:** add both. Alternatives: legs library vs whole routes, browser
    storage vs IndexedDB, sending the line vs straight lines, thinning method.
    File plan: every file created or changed, tagged with its build step,
    including ones the doc never names (`live.html` loading `routes.js`,
    `family.js`, `familytab.js` 37 and 55, the offline file list in
    `beta/sw.js` 24-27, tracker tests, `docs/designs/tracker-service.md`).

## Major

1.  **Picking the check points isn't buildable** (all 8). 170 nm at 15 nm
    already gives 12 points against a cap of 10; "sharp turn" has no angle;
    no drop order. Auto points have no names, yet the tracker refuses a Start
    with an unnamed point (`rules.js` 73-74). Fix: start, finish, the file's
    or captain's own named points, then evenly spaced points to fill (spacing
    = length divided by the slots left); names like "Mile 45".
2.  **Drawn and migrated routes would lose their names** (comprehension,
    implementation readiness, codebase details). An existing drawn route has
    up to 12 named points; the "10 or fewer" rule would re-pick them. The
    tracker allows 30. Fix: captain-named points always stay as check points,
    up to 30.
3.  **Changing to a whole new route mid-trip** (5 reviewers). The tracker
    stores the route once, at Start (`index.js` 92), and a destination change
    carries one spot (`rules.js` 153-160), so the family would keep the old
    line. Needs RJ: D1.
4.  **The family line would be re-sent on every poll** (design critic,
    implementation readiness, inventive catalyst, codebase details).
    Followers check every 10 seconds and each answer carries the whole route
    (`rules.js` 334): about 3.6 MB an hour per follower. The arrived answer
    returns only the points (`rules.js` 304), so the line vanishes on arrival.
    Fix: send the line only on the first read; include it in the arrived
    answer. Specify the format (up to 300 `[lat, lon]` pairs, 5 decimals,
    refused over 300).
5.  **Unchecked routes aren't really hidden** (6 reviewers). There are no
    accounts, so the app can't know it's RJ; and anything in
    `beta/data/legs.js` is downloadable by anyone, including licensed guide
    routes. The mockup still shows a "Being checked" tag. Needs RJ: D2.
6.  **The legs library is more than two routes need** (zoom-out, structural,
    comprehension). The Bimini routes already exist whole in `routes.js`
    37-47 with `ready: false`. Needs RJ: D3.
7.  **Share my setup and Backup links** (zoom-out, design critic,
    implementation readiness, codebase details, style). They carry `myRoute`
    and accept only known route ids (`share.js` 34, 60-70, 83, 101-105); a
    1,000-point route won't fit in a link. Needs RJ: D4.
8.  **"The only new thing sent" isn't true** (style). The hand-over link
    gains a route id, and Share sends routes. Fix: list everything that
    leaves the phone in one place.
9.  **A trip's own copy of its route** (codebase details, implementation
    readiness). The running trip records no route id; past trips guess it,
    falling back to Abaco (`mytrips.js` 135-138), and `routeById` silently
    falls back to Abaco for any unknown id (`routes.js` 70). Fix: store the
    route id and a 300-point copy on the running trip at Start; lookup order
    library, My routes, the trip's copy; a visible "route missing" note
    instead of a silent Abaco.
10. **Storage sums leave things out** (6 reviewers). Per-trip copies (about
    80 × 10 KB), past-trip tracks and the live queue; `next/` on the same
    iPad shares the space. Verify on an iPhone whether Safari counts 5 MB in
    two-byte characters (which would halve the room). Fix: one budget table.
11. **GPX files with both a route and waypoints** (style, codebase details).
    The app's own export names every line point `GNO001...` and puts the real
    names in waypoints (`map.js` 160-162), so a round-trip test would lose
    every name. Fix: waypoints near the line become named check points;
    ignore automatic names.
12. **The Where to sheet may be more than v1 needs** (zoom-out). Search,
    other names and Recent serve a library of about three routes. Needs RJ:
    D5.
13. **Decisions live in three places and have drifted** (structural). Fix:
    one decisions section near the top; move the Gulf Stream auto-tick to
    "Later"; update the mockup or list where the doc differs from it.

## Minor and wording (to fix in the next revision)

*   Hand-over: say the second device draws the tracker's line once step 6
    lands, and carry the Gulf Stream ticks (the tracker drops them,
    `rules.js` 75); the link is capped at 2,000 characters (`rules.js` 378).
*   Thinning: name the fixed input (the point cap; the tolerance grows until
    it fits) and say "on average" for spacing.
*   Tests: the XML parser isn't in Node (`beta/test/trip.test.js` 7); say
    where `gpx-import.js` tests run and where sample files come from.
*   "Leg" has three meanings; call forecast pieces "stretches" and add a
    `kind` field to library legs.
*   Glossary: Alfi, Joey, Nick, Open Loops rows, home port, tracker (the
    service, not the old Apps Script), the Bank, start card, Share my setup.
*   Name the Plan page control. Fix "(so `next/` keeps working)", which is the
    wrong reason. Tap counts in Goals 3 and 4. Promote bold labels to
    subheadings; narrow wide code ranges; add the EGM footer.
*   Between build steps 3 and 6, families see straight lines between check
    points that can cross land; say so.
*   `docs/route-points.md` 38-45 holds open Bimini questions (destination,
    arrival, tide station) the doc never mentions.

## Decisions needed from RJ

*   **D1. Changing route mid-trip.** (a) Mid-trip, only the destination can
    change (a stop on the route, a library place or a spot), as today; the
    family line stays the planned one. *Recommended: simple, no tracker
    change.* (b) A new tracker message that replaces the whole route.
*   **D2. Where unchecked routes live.** (a) Never in the app: they sit in a
    review file in the repo, and RJ checks them in a pull request's preview.
    A test fails if an unchecked route reaches the shipped file.
    *Recommended.* (b) In the app, hidden behind a setting only RJ knows
    (anyone could still download them).
*   **D3. Legs library now or later.** (a) Now: places, legs and chaining.
    (b) Later: for now the two Bimini routes stay whole routes in `routes.js`
    with a "checked by, date, chart" stamp; build the legs library when
    Alfi's routes start sharing legs. *Recommended: less to build, same result
    for captains today.*
*   **D4. Share my setup with many routes.** (a) The link carries only the
    route in use, as check points; the other device draws straight lines
    between them, or loads the file. *Recommended.* (b) Loaded routes aren't
    shared at all.
*   **D5. First version of the sheet.** (a) Full sheet as designed. (b) v1:
    the direction flip, Recent, My routes, Ready-made and the two buttons;
    search comes when the list outgrows one screen. *Recommended.*
*   **D6. Home privacy.** Cutting the line near home (B2) is required by the
    existing "Hide my home" promise, so this is a confirmation, not a choice.

## RJ's answers (Dec 20)

D1 whole route can change mid-trip, same family link. D2 unchecked routes
never ship in the app. D3 whole routes now, leg chaining next phase. D4 Share
and Back up carry check points only. D5 the full sheet now. D6 cut the line
near home only when Hide my home is ticked. All went into revision 4.

## Round 2 (revision 4)

*   **Method:** three fresh reviewers on Fable 5.2: design critic,
    implementation readiness, codebase details. Each checked whether round
    1 was resolved and looked for new problems.
*   **Result:** all three: not ready yet, but "missing detail, not
    direction". Round 1 B3, B4 and nearly all majors were resolved; B1 and B2
    only partly.

| Finding (round 2) | Raised by | Resolved in revision 5 by |
| --- | --- | --- |
| "Home circle" undefined; the app hides round the start point and the home port | all three | Two centres (start point, home port), the captain's circle, no-home-port message, fewer-than-2-points rule, tests |
| Check points could leak the dock between steps 4 and 5 | design | Check-point cut moved to step 2 |
| "Trip has left" row wrong: the longitude gate is dead code; 1 nm rule would hide the first mile | all three | Today's `mayShare` rule, unchanged, for every route |
| "Route changed" has no wire shape, no migration, stale planned arrival and `newDest` | design, readiness | `POST /v1/route`, migration 0004 (`route_v`, `route_t`, `route_changes`), newest device time wins, updates times, clears `newDest` |
| "Line sent once" not buildable | all three | `routeV` in every answer; the page sends `haveRoute`; line only when they differ |
| Hand-over ids are per-phone and depend on step 3 | design, readiness | Id trusted only for ready-made routes; tracker read in step 5; straight lines until then |
| Mid-trip "nearer the start" check fails past halfway | design | Skipped mid-trip; refuse routes more than 2 nm from the boat |
| Storage could be the whole 5 MB if Safari counts two bytes a character | design | Lines stored as encoded polylines (about a quarter the size); measure on RJ's iPhone in step 1 |
| Where the picked route and Recent are saved | readiness | `setup.route = { id, dir }`, `cx:beta:recent` |
| Migrated route id, deleted route coming back, Share ids | readiness, codebase | Id `"mine"`, `moved: true` marker, Share sends `"mine"` plus points, received as `source: "shared"` |
| Arrival for other routes still uses the longitude line | readiness | Circle only; `inArrivalZone`, `endPoint()`, `live.js` 727 named |
| Plan page control is `#dirBar` in `boot.js`, not the heading | codebase | Fixed; `boot.js` added to step 4 |
| Forecast already batched | codebase | Claim removed |
| Wrong details: 4 decimals in past trips, name cap 30, arrival method, script tags, `sw.js` lines | codebase, readiness | Corrected; scripts listed per page and step |
| Unnamed start or finish of a track; thinning step | readiness | "Start"/"Finish"; tolerance times 1.5 |

Revision 5 has not had a third full review. Its changes are all detail the
round 2 reviewers asked for; a fresh reader at the writing-plans stage will
catch anything left.

*Drafted with EGM.*
