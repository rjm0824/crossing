# Review report: Real trips as routes, round 1

*   **Date:** 2026-12-23
*   **Target:** `docs/designs/real-trips-as-routes.md` (with RJ's Dec 23 answers)
*   **Method:** `/egm:egm-review`, one consolidated report. Six fresh reviewers:
    zoom-out, inventive catalyst, comprehension (saw only the draft), design
    critic, structural, style. All six finished.
*   **Second zoom-out (Stage 8):** run Dec 28 on the rewrite; see the end of
    this report. **Not run yet:** implementation
    readiness (Stage 9) needs a build plan, which comes next.
*   **Result:** the idea is sound and mostly reuses parts we have. The draft is
    **not ready for a build plan**: round trips, what leaves the phone, and the
    closer track need answers first.

## Intent check (the draft-only reader's own words)

**What this proposes.** After a real (not practice) trip ends, the app asks "Save this run as a route?" The same button also sits on each past trip in My Trips. Saving cleans the recorded track, picks check points, suggests end names and shows a preview. The captain can then store it in My routes, on the phone only. The clean-up depends on trip type. A "Crossing" trip loses its stops and short loops. A "Just tracking" trip keeps its loops and gets places marked where the boat stayed slow for about 15 minutes. One preview switch overrides this. To make the line accurate, the phone would also record a private point about every 10 seconds during a trip. Sharing routes with Crossing (Part 2) is parked.

**How the existing system works, per this document.** During a real trip, the app records and shares a position about once a minute while moving, and only while it is open on screen. When the trip ends, My Trips keeps a summary and a track of at most 400 points on the phone, which "View track" draws. It does not save the trip type. My routes holds up to 50 routes, each with up to 1,000 line points and 30 check points, and can already pick check points from a loaded `.gpx` file. With Hide my home on, no positions are recorded inside a circle round the start and the home port. Route-following logic assumes a route's two ends are different places.

## Counts

Raw counts per reviewer (many overlap). All are against the one target file.

| Reviewer | 🔴 Blocker | 🟡 Major | 🟢 Nit |
| --- | --- | --- | --- |
| Zoom-out | 2 | 6 | 5 |
| Inventive catalyst | 0 | 5 | 5 |
| Comprehension | 0 | 9 | 7 |
| Design critic | 2 | 8 | 7 |
| Structural | 2 | 6 | 6 |
| Style | 1 | 8 | 8 |

Merged below: **3 blockers, 9 majors**, plus nits. "Checked" means the code was
read again after the review; nothing was run.

## 🔴 Blockers

**T1. A round-trip route breaks Live's start and arrival rules.** (Draft: Questions, item 4, "The review must settle this".) With both ends at the same dock, "nearer the start than the finish" is decided by GPS wobble (`beta/js/trip-math.js:130`), and with no home port nearby and Hide my home off, two readings inside the finish circle end the trip as "arrived" seconds after leaving (`checkArrival`, `beta/js/live.js:772`; the 30-minute guard covers only `home` and `dest`). Distance left can jump between the way out and the way back (`alongLine`, `trip-math.js:40`). Checked. → **RJ decision D1.**

**T2. "It stays on the phone" stops being true once the route is used or shared.** (Draft: "Hide my home", "Privacy".) Starting a trip on it sends its check points and up to 300 points of line to followers; Share my setup sends its check points, dock end included (`myRouteOut`, `beta/js/share.js:100`). Leaving out fishing-spot points doesn't hide them if the line keeps its loops, and nothing can carry a "private" mark today (`cleanPoints`, `beta/js/my-routes.js:37`). Checked. → Correct the wording; keep spots in their own list; **RJ decision D2.**

**T3. The closer track isn't designed, and slow spots can't be found without times.** (Draft: "A closer track", "For the review to settle".) Past trips keep positions with no times (`summarize`, `beta/js/mytrips.js:122`), and recording "only while moving" makes a stop look the same as a closed app. Checked. → Proposed design:
- its own device-only key, with times; never the shared trail;
- held in memory, written about once a minute and when the page is hidden;
- a "stayed here from X to Y" record while stopped, so a gap is a real gap;
- at trip end: find slow spots, thin to 1,000 points with the shape-keeping `RouteLine.thin`, pack (about 6 KB), keep with the past trip, delete the working copy;
- if storage is full, the closer track is dropped first; it never blocks family updates;
- "slow" needs a number → **RJ decision D3.**

## 🟡 Majors

**T4. Two bugs in the app today affect the saved trip.** (Draft: "Where".) Checked in the code, not reproduced. → **RJ decision D4** (fix first).
- `endTrip` doesn't save to My Trips; a 30-second timer does. "Start a new trip" inside that window deletes the trip before it is saved (`newBtn`, `beta/js/live.js`).
- After "Resume sharing", the real ending is ignored because the trip is already saved (`capture`, `beta/js/mytrips.js:133`), so My Trips keeps the shorter one.

**T5. The Hide my home sentence is wider than what the app does.** (Draft: "What the app already has".) On a crossing the home port circle is held back only when the trip ends there. Fix: at save time, cut against the real circles and word the preview from what was cut. **Related gap in live sharing, separate from this feature:** `privacy.html` says positions aren't recorded near "where you start or of your home port", but if a crossing's ending rule isn't the home port (for example after Change destination to a place over 15 nm from home) and the boat goes home anyway, positions inside the home circle are recorded (`maybeRecord`, `beta/js/live.js:755`). Checked in the code, not reproduced.

**T6. Adding slow spots or names would remove the 15 nm weather points.** (Draft: step 3.) `pickCheckPoints` adds them only when there are no named points (`beta/js/route-line.js:171`), and matches end names within 0.25 nm, not 1 nm. Fix: pick points from the line alone, name the ends after, keep spots separate. Say that at most 8 are added.

**T7. The Where to preview needs real additions.** (Draft: step 5.) No way in from other pages, no rename or remove for points, no switch, always saves as "file". "Change points" would replace a trip route's line with straight legs: hide it for these routes.

**T8. The steps name two different tracks.** (Draft: step 1 against "A closer track".) Use the closer track if there is one, otherwise the one-a-minute track.

**T9. Names can be wrong.** (Draft: step 4.) After a route change the first point is called "Route changed here"; a trip picked up on a second device starts partway. Rule: nearest known name within 1 nm, else "Start" or "Finish"; skip the app's own automatic names.

**T10. The storage figures are wrong.** (Draft: "Storage".) 1.2 MB was the estimate for all app data, not a measured routes budget; what was measured was about 5.2 million characters free. It still fits.

**T11. "About one evening" is too low.** (Draft: "Build size".) Split into small pull requests: (1) the two fixes in T4; (2) the closer track, trip type and `privacy.html`; (3) save as a route; (4) running round trips.

**T12. The draft's layout hides decisions.** (Draft: Status line, "Questions for RJ".) Add goals and non-goals, alternatives, risks and limits, open questions and a short word list; move every rule out of the questions list and into the design.

## 🟢 Nits

Default names over 30 characters lose the date (put the date first); My Trips keeps only 30 trips, so "Not now" isn't for ever; say what shows at 50 routes; stop the same trip being saved twice; show the planning-aid line on the preview; a loop is removed only where the track crosses itself; "best route" and "one tap" wording; mixed units; `mytrips.html` must load the preview scripts and new files go in `beta/sw.js`.

## Decisions for RJ

*   **D1.** What happens when you use a route that starts and ends at the same dock?
    **Answered (RJ): run it as Just tracking.** The saved line and fishing spots
    show on the captain's own map only. Followers see the boat and "back by", as
    on any tracked trip; no miles left or arrival time along the loop. The
    Crossing start and arrival rules don't change.
*   **D2.** What do followers and friends get from a route made from your trip (fishing spots, loops, the dock end)?
    **Answered (RJ): ask each time.** Before a route made from a trip is sent
    (starting a Crossing on it, or Share my setup), the app asks whether to
    include the fishing spots and the dock end. It asks only when the route has
    either. Claude's detail, told to RJ: "Leave out" is the preset, so a quick
    tap never shares them; left out means the spots go, small loops are smoothed
    from the planned line, and points near the dock are cut from Share my setup.
    Hide my home still decides whether followers see the dock during a trip.
*   **D3.** What speed counts as "slow" for a fishing spot?
    **Answered (RJ): under 4 knots**, for about 15 minutes or more. On a drift the
    spot goes where the drift started (Claude's detail, told to RJ).
*   **D4.** Fix the two My Trips bugs and the Hide my home gap first, as their own small pull request?
    **Answered (RJ): yes, fix first**, as their own small pull request in beta.

## Traceability

| Item | Raised by |
| --- | --- |
| T1 | zoom-out B1, catalyst 1, comprehension 1, design B1, structural B2 |
| T2 | zoom-out M1, catalyst 2 and 3, comprehension 7, design B2, structural M4, style B1 |
| T3 | zoom-out B2, catalyst 4 and 5, comprehension 2, 3 and 5, design M1 and M2, structural B2, style M6 |
| T4 | zoom-out M3, catalyst nit 1, design M5 |
| T5 | zoom-out M2, catalyst 3, design M6, style M1 |
| T6 | zoom-out M5, catalyst 5, design M3, structural N2 |
| T7 | zoom-out M4, design M4 |
| T8 | comprehension 4, structural N1, style M4 |
| T9 | zoom-out N1, comprehension 10, design M7, style M7 |
| T10 | zoom-out N3, catalyst nit 2, design M1, structural M5, style M2 |
| T11 | zoom-out M6, catalyst nit 5, comprehension 8, structural M6, style M8 |
| T12 | comprehension 6 and 9, design M8, structural B1, M1, M2 and M3, style M3 and M5 |


## Second zoom-out on the rewrite (Dec 28)

One fresh reviewer: 2 blockers, 7 majors, 1 nit. The main claims were read again
in the code; nothing was run. All are answered in revision 3 of the design, which
has not been reviewed again.

| Finding | Answer in the design |
| --- | --- |
| Cutting every loop could erase a round trip | Round trips keep their loops; only one-way lines are fully cut |
| Hide my home doesn't cut the dock with no home port set | The dock question is asked in that case |
| The existing `line` field is what gets sent | It never holds a one-way route's loops; the looped line has its own field |
| A saved "round trip" mark can be lost, and there is no way in from Just tracking | Worked out from the ends every time; picking one switches to Just tracking |
| Back up, Save a copy, Plan's GPX and the float plan also carry the dock end | Listed; Back up wording corrected in build 4 |
| "Leave out" wasn't remembered for later changes | The answer lasts the whole trip |
| Radar also sends rounded points along the line | Privacy wording corrected |
| Hand-over leaves a closer track behind; a deleted past trip can come back | Both cleaned up in build 3 |
| Included spots change followers' miles left; two loop rules | Mismatch stated; one-way routes use one rule |
| Wrong reason given for cutting loops | Corrected |
