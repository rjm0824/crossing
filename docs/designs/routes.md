# Routes and destinations, made painless

*   **Author:** RJ (rjm0824)
*   **Status:** Draft (revision 5, after review rounds 1 and 2 and RJ's D1 to D6)
*   **Date:** 2026-12-20
*   **Inputs:** `docs/designs/routes-research.md` (research),
    `docs/designs/mockups/where-to.html` (mockup), RJ's Dec 20 brainstorm,
    and `docs/designs/routes_review_report.md` (review round 1).

Planning aid, not for navigation. The captain decides.

--------------------------------------------------------------------------------

## Overview

Today a captain sets a route in three places, and each does something
different:

*   **Setup:** pick the one ready-made route (West Palm to Abaco) or draw
    one by tapping up to 12 points.
*   **Live, "Where to":** only flips the direction (over or home).
*   **Trip tools, Change destination** (during a trip): pick a point already
    on the route, or drag a pin anywhere; a new pin gets a straight-line
    distance only.

There is no way to bring in a route the captain already has on their plotter,
and underneath, the Live screen only knows the Abaco route.

This design gives the app **one "Where to" sheet** that works the same
everywhere, adds **"Load a route file"** (GPX from a plotter or another app),
teaches **Live to run any route**, and sends the family **the same curvy line**
the captain sees. It is built in `beta/` first, on the web, for RJ's own
testing. The App Store app comes before Nick (RJ's first outside tester) or
other captains get it; that app has its own design.

### Words used here

*   **Route:** what a captain picks: a line plus its check points.
*   **Route line:** the line drawn on the map; up to 1,000 points. Drawn and
    measured; the weather is checked only at the check points. In code, the
    route's `track`.
*   **Check point:** one of the named points (2 to 30) where the app checks
    weather, tide and timing, and the dots on the map. In code, the route's
    `points`. Each can be ticked "in the Gulf Stream" (the existing warning
    about wind with north in it).
*   **Stretch:** the part of the line between two check points. The Plan map
    colours each stretch by its forecast.
*   **Ready-made route:** a route RJ has checked against a chart, shipped with
    the app (Abaco today; Bimini once checked).
*   **My routes:** routes the captain loaded from a file or drew.
*   **Checked:** RJ compared the route with a chart and stamped it with his
    name, the date and the chart used.
*   **Home port:** the captain's dock, saved on their phone only.
*   **Hide my home:** the existing Start option that waits until the boat is
    away from home before sharing positions.
*   **Tracker:** the trip service in `tracker-service/` (Cloudflare) that
    holds a trip's positions for the family link. Beta uses this service,
    not the older Apps Script tracker in `tracker/`.
*   **Family page / family link:** what followers open; no login.
*   **Share my setup / Back up my setup:** buttons that make a link holding
    the captain's settings (boat, limits, route) for a friend or for the
    captain's own new phone. The data rides inside the link; nothing is
    stored on a server, so links can't hold much.
*   **GPX:** the route file every plotter maker and boating app can export.
    It holds routes (`rte`), tracks (`trk`) and loose waypoints (`wpt`).
*   **People:** RJ (owner, merges every pull request), Joey (the lawyer who
    reviews wording before outside testers), Nick (first outside tester),
    Alfi (RJ's home-built assistant, which will compute candidate routes).
    "Open Loops" is RJ's to-do sheet.

## Decisions

From the Dec 20 brainstorm and RJ's answers to review round 1. This is the
only decisions list; the rest of the doc follows it.

1.  **A route is a planning picture:** weather along the way, fuel, timing,
    and the line the family sees. Captains navigate with their own plotter.
    The app never makes a route up.
2.  **Plotter routes in, in order:** A) the iPhone Share button ("Open in
    Crossing", App Store app); B) the boat's NMEA network through a Wi-Fi
    gateway; C) partnerships with Garmin (ActiveCaptain), Navico, Raymarine
    and Furuno when licences allow. On the web today: "Load a route file".
3.  **Route sources:** main: Alfi's NOAA-chart routes, captains' real trips
    (opt-in), files captains load. Backups: guidebook licences, Garmin.
4.  **RJ alone checks routes** at first.
5.  **Map look:** the line, a start and finish mark, and a dot only at check
    points.
6.  **Loaded routes keep their line** (up to 1,000 points); the app picks or
    keeps the check points.
7.  **No bulk Garmin auto-routes** (Garmin's terms, the Navionics licence).
8.  **Web first** for RJ's testing; **the App Store app before Nick.**
9.  **Unchecked routes never ship in the app** (D2). They wait in a review
    file in the repo; RJ checks them on a pull request's preview. A test
    fails if an unchecked route reaches the app's route data. The repo is
    public, so licensed guide routes are not committed until a licence
    allows it.
10. **50 saved routes of up to 1,000 points;** 30 points for a drawn route.
11. **The family map shows the same curvy line**, thinned to about 300
    points.
12. **The whole route can change mid-trip** (D1), and the family sees the
    new line on the same family link.
13. **Whole ready-made routes now; the leg-chaining library in the next
    phase** (D3). The two Bimini routes stay whole routes in `routes.js`.
14. **Share my setup and Back up my setup carry only the route in use, as
    its check points** (D4).
15. **The full Where to sheet now**, search included (D5).
16. **Hide my home** (D6): when it is ticked, the part of the line and any
    check points inside the home circles are cut before anything is sent
    (see "What the family sees" for exactly where). When it is not ticked,
    the family sees the whole line, including where it starts or ends at the
    dock; `privacy.html` says so.
17. **The Gulf Stream box** (below) is approved for now; the automatic
    version is in "Later".

## Goals

1.  One "Where to" sheet, opened from Live (before and during a trip), Setup
    and the Plan page. Same look, same choices, same words.
2.  A captain with a GPX file on their phone loads it in under a minute, sees
    it on the map, and can plan and run a trip with it.
3.  A ready-made or saved route is three taps away: open the sheet, tap the
    route, tap "Use this route". Recent routes are at the top.
4.  Every map draws routes the same way.
5.  Live runs any route, not just Abaco, and Abaco behaves exactly as today.
6.  Every saved setup and trip from before keeps working, including a
    captain's existing drawn route.
7.  Everything that leaves the phone is listed in one place ("What leaves the
    phone") and in `privacy.html`.

## Non-goals

*   **No automatic routing.** The app never draws a route between two places
    by itself.
*   No course to steer, bearings, turn-by-turn, wording that promises safety or depth
    claims.
*   No reading routes off the plotter's Wi-Fi or the NMEA network (needs a
    gateway and the App Store app).
*   No leg-chaining library (next phase), no Alfi route builder, no captains'
    trips as a route source, no maker integrations (each its own design).
*   No changes to `next/`, the live `index.html` or `original/`.

## The "Where to" sheet

One bottom sheet (`beta/js/where-to.js`, new), the same wherever it opens.
It follows the mockup, except that the mockup's "Being checked" routes are
gone (decision 9) and the Plan page is a fourth place it opens from.

### Where it opens

| From | Control | What "Use this route" does |
|---|---|---|
| Live, before a trip | The whole "Where to" row on the start card (`live.html`) | Sets the route for the next trip |
| Live, during a trip | Trip tools → "Change destination" | Changes the trip under way (below) |
| Setup | The route step (replaces "one ready route or draw your own", `onboard.js`) | Saves it as the setup's route |
| Plan page | The route bar under the heading (`#dirBar`, built by `boot.js` 123-125) | Plans with that route |

### What's in it, top to bottom

1.  **Search:** "Search a place or route". Matches route names, check-point
    names and other names RJ adds to ready-made routes (for example "GTC").
    Only searches what is on the phone.
2.  **From:** the home port, with "Change". A route counts as starting "near"
    From when its first check point is within 15 nm (the app's existing
    home-port distance, `trip-events.js` `HOME_PORT_NM`). "Going home" flips
    the route (see "Running any route").
3.  **Recent:** the last 5 routes used, newest first, each with its
    direction.
4.  **My routes:** loaded and drawn routes, each with where it came from
    ("Loaded Dec 20 from a GPX file", "Drawn on the map").
5.  **Ready-made routes:** checked routes starting near From, each stamped
    "Captain-checked: [how], [date]" (RJ, Dec 21).
6.  Two buttons: **Load a route file** and **Draw a new route** (today's
    drawing tool in `onboard.js`, with a 30-point limit).

If nothing matches a search: "No ready-made route to there yet. Load a route
file or draw one."

**Where the choice is saved:**

*   **Before a trip (Live, Setup, Plan):** the setup's existing route field
    (`cx:beta:setup`, `route`) becomes `{ id, dir }`, where `dir` is `"over"`
    or `"home"`. Live reads it (today Live only reads the direction from the
    page address, `?trip=home`, `settings.js` 20; that still works for Abaco
    links). The Plan page reads a planned trip's route first, then this
    (`mysetup.js` 27, unchanged order).
*   **Recent:** `cx:beta:recent`, up to 5 `{ id, dir, t }`, newest first.

### Preview

Tapping a route opens the map with its line, start and finish marks and
check-point dots; distance, time and fuel at the captain's cruise speed and
burn from Setup; where it came from; then **Use this route**, and for
ready-made routes **Make a copy to change** (ready-made routes are never
changed in place). For My routes: **Rename**, **Delete** and **Save a copy**
(writes a GPX file with the existing exporter, `map.js` 159-164, so a route
can be kept private outside the app). The planning-aid line stays on the preview.

### During a trip

Change destination opens the same sheet with two extra choices kept from
today: **a stop on this route** and **a spot on the map** (straight-line
distance, said in plain words). Picking a whole route (D1):

*   The route is checked as at Start, except the "nearer the start" check
    (which fails past halfway). Instead the app refuses a route whose line
    passes more than 2 nm from the boat: "This route doesn't pass near where
    you are now." It is cut near home if Hide my home is on, and sent to the
    tracker as a "route changed" message (see "Tracker changes").
*   Arrival and overdue times are worked out again as Change destination
    does today (`live.js` 1154-1163: distance left from the boat at its
    smoothed speed, cruise speed while stopped), measured along the new line
    from the point nearest the boat.
*   The family page draws the new line within one check (about 10 seconds)
    and shows "Route changed at 2:40 PM". The family link stays the same.
*   How the trip ends follows today's rule for the new end
    (`trip-events.js` `destRule`): the home port if it's within 15 nm,
    otherwise the arrival circle round the new end.

## Load a route file

The button opens the iPhone file picker (Files, iCloud Drive, Downloads, and
anything saved from Mail, Messages or AirDrop). iPhone ignores a "GPX only"
filter, so the app accepts any file and checks the contents.

### Reading the file

`beta/js/gpx-import.js` (new) runs on the phone, with no network. It reads
the text with its own small GPX reader (not the browser's XML parser), so
the same code runs in the Node tests (`beta/test/`).

1.  Refuse anything over 5 MB: "That file is too big to be a route."
2.  Refuse anything that isn't GPX: "This doesn't look like a route file.
    Plotters save routes as GPX."
3.  Pick what to use:

| The file holds | The app uses |
|---|---|
| One route (`rte`) | Its points as the line; their names as named points |
| One route plus waypoints (`wpt`) | The route as the line; waypoints within 0.25 nm of the line become named points (this is what our own GPX export writes) |
| Several routes or tracks | A short list to pick one (name, length, points) |
| Only a track (`trk`) | Its points as the line; no named points |
| Only waypoints | Joined in file order, with "We joined these waypoints in the order they were saved. Check the line." |

4.  Automatic names (like `GNO001`, `WPT012`, `RTE 3`, plain numbers) don't
    count as names. A start or finish with no name is called "Start" or
    "Finish" (the tracker refuses unnamed points, `rules.js` 73-74).
5.  Keep only real positions; drop repeated points.
6.  Thin the line to 1,000 points if longer (below).
7.  Pick the check points (below), show the preview, let the captain name it
    (default: the file's route name), and **Save to My routes**.

### Thinning a line

One shared function, `thinLine(points, maxCount)`, used everywhere a line is
cut down (1,000 to store, 300 to send and to keep with a trip). It uses the
standard Douglas-Peucker method, which keeps the shape: it starts with a
10-yard tolerance and multiplies it by 1.5 until the line fits `maxCount`. Averaging is
not used because it cuts corners. On a 170-mile route, 1,000 points is a
point every 300 yards on average.

### Picking the check points

In order, stopping at 30 (the tracker's limit, `rules.js` 69):

1.  The start and the finish, always.
2.  The captain's own named points (from a drawn route, or named points in
    the file), always kept, in order along the line. If there are more than
    28, evenly spaced ones are kept.
3.  If there are no named points between start and finish, the app adds
    evenly spaced ones: the count is the route length divided by 15 nm,
    rounded up, between 1 and 8 (so 2 to 10 check points in all). They are
    named by distance from the start: "Mile 45".

The captain can rename any check point (up to 30 characters, as today,
`onboard.js` 650 and 681) and tick or
untick "in the Gulf Stream". **The Gulf Stream box:** points between 80.1 W
and 79.3 W, south of 28 N, start ticked, because that is where the Stream
runs off South Florida.

The weather for all check points already comes in one request
(`forecast.js` 6-8), so more check points cost no extra requests.

## Running any route (Live and the Plan page)

Live today is built for Abaco: Abaco's arrival points (`live.js` 19-30;
the old longitude "gate" there is no longer used), Abaco's points and line (`live.js` 35-39, 158, 1197), the
Route weather view (`views.js` 148, 208) and the family tab
(`familytab.js` 37, 55). Abaco keeps all of this. Every other route uses
these rules:

| What | Abaco (unchanged) | Any other route |
|---|---|---|
| Trip name | "Crossing over / home ..." | "[Start] to [Finish]", from the first and last check points |
| Right direction to start | Nearer the start than the finish (`trip-math.js` `nearerStart`) | Same rule |
| When sharing starts | Today's rule, unchanged (`trip-math.js` `mayShare` 113-127): at once, or outside the captain's circle round the start if Hide my home is on | Same rule |
| Arrived | Within 500 yards of the arrival point, or past a set longitude, twice | Within the captain's arrival circle (250 / 500 / 1,000 yards) of the finish, twice; no "past a line". `trip-math.js` `inArrivalZone` (137-141, 159), `endPoint()` (`live.js` 1127-1131) and `live.js` 727 learn this |
| Ends at home port | Today's rule | Same rule (`trip-math.js` `endRule`) |
| Trip home | Abaco's own home points (Guana Cay, Whale Cay) | The route reversed: line and check points in reverse order, Gulf Stream ticks kept |
| Tide | NOAA Lake Worth Pier | "Tide: not set for this route" until a station picker is designed |
| Fuel | Setup's burn and speed | Same, from the route's length |
| Weather points | Abaco's points plus its extras | The check points |

**The Plan page** uses a route's own line (`active-route.js` 14-16 redraws
other routes as straight lines today) and keeps Abaco's extras
(`active-route.js` 10, `forecast.js` 5 and 21, `plan.js` 217-314).

**Finding a route by id** (`routeById`, `routes.js` 70) looks, in order, at
ready-made routes, My routes, then the trip's own copy. If none has it, the
page says "This trip's route is no longer saved" instead of silently using
Abaco as today.

**A trip keeps its route.** At Start, the running trip (`cx:beta:trip`)
stores the route's id and a copy (check points plus the line thinned to 300
points). Saved and past trips keep the same (`mytrips.js` `clean()` 21-29
and `capture()` 135-138 learn the new fields), so a deleted route never
breaks an old trip, and a past trip is never mis-filed as Abaco.

**Handing a trip to another device** (`trip-events.js` 160-183): the link
gains the route id (well under the tracker's 2,000-character limit,
`rules.js` 378). The other device trusts the id only for ready-made routes,
because My routes ids belong to one phone. Otherwise it reads the route, its
line and Gulf Stream ticks from the tracker (build step 5, once the tracker
holds them). That copy may be cut near home; the other device still ends the
trip at its own home port if one is saved, as today. Until step 5, a handed-
over own route shows its check points joined by straight lines.

## Tracker changes

One pull request to `tracker-service/`, tested on the preview tracker before
RJ approves it. `docs/designs/tracker-service.md` is updated in the same
pull request.

*   **Start** accepts an optional `line`: 2 to 300 `[lat, lon]` pairs, 5
    decimals, refused if longer. Check points keep their `stream` tick (today
    it is dropped, `rules.js` 75).
*   **Route version.** Trips gain three columns (migration
    `tracker-service/migrations/0004_route_version.sql`): `route_v` (1 at
    Start), `route_t` (the device time of the newest route) and
    `route_changes` (0 at Start).
*   **A "route changed" request** (D1): a new endpoint, `POST /v1/route`,
    with the trip key, a random request id, the device time `t`, the route
    (name, check points, line, destination, checked exactly as at Start),
    and the new `plannedArrival` and `overdueAt`. Like destination changes,
    the newest device time wins (`rules.js` 248); the same request id twice
    changes nothing. It replaces the stored route, adds 1 to `route_v`, sets
    the planned arrival and overdue time, and clears any earlier destination
    change (`dest_json`, read as `newDest`, `rules.js` 352). After 5 changes
    it answers `too_many`.
*   **The line is sent only when the follower needs it.** Followers check
    every 10 seconds (`index.js` 183) and each answer carries the route
    (`rules.js` 334); with a line every time, that would be about 3.6 MB an
    hour per follower. So every answer carries `routeV` and `routeT` and the
    route without its line; the family page sends `haveRoute` (the version
    it holds), and the answer includes `route.line` only when that differs.
    The arrived answer (`rules.js` 303-305) includes the line too.
*   The family page shows "Route changed at [time]" from `routeT` when
    `routeV` is above 1.
*   Trips without a line keep working and are drawn as today.

## What the family sees

*   The planned line, curvy, thinned to about 300 points, with the check-point
    dots, start and finish.
*   **With Hide my home ticked,** before anything is sent, the phone cuts
    the line and drops check points inside the captain's circle (250 / 500 /
    1,000 yards, `circle()`) round two centres, matching what the app already
    hides for positions:
    *   where the phone is when Start is tapped (the same start point
        `mayShare` uses, `trip-math.js` 122-126), and
    *   the home port, if one is saved (as `live.js` 707 does for the trip
        home).

    With no home port saved, a route ending at the dock isn't cut at that
    end; the Start screen says "Save a home port in Setup to hide where you
    keep the boat at both ends." If the cut leaves fewer than 2 check
    points, the first and last points of what's left become "Start" and
    "Finish". The trip-home destination is still sent as "Home", never its
    position (`live.js` 514-516). A test covers each case.
*   After a route change: the new line and "Route changed at [time]".
*   `family.js` (299, 325) and `familytab.js` draw the line when there is
    one, and straight lines between check points when there isn't.

## What leaves the phone

| What | Where it goes | When | New? |
|---|---|---|---|
| A loaded GPX file | Nowhere; stays on the phone | Never | — |
| Check points (names, positions, Gulf Stream ticks) | Tracker, to followers | Start, route change | Ticks new |
| Route line, about 300 points, cut near home if Hide my home is on | Tracker, to followers | Start, route change | **New** |
| Route id | Inside the "continue on another device" link | Hand-over | **New** |
| The route in use, as check points only, under the id `"mine"` | Inside Share / Back up links (never to a server) | When the captain makes a link | Was the drawn route |
| Recent routes, My routes | Nowhere; on the phone | Never | — |

`privacy.html` (the one at the repo root) gains: the planned route line is
shared with the trip's followers and deleted with the trip; with Hide my home
off, the line can show where the route starts or ends.

## On the map

The same look on Setup, Plan, Live, the preview and the family page:

*   **With a forecast** (Plan, Live's Route weather): each stretch keeps
    today's colour for its forecast against the captain's limits
    (`map.js` 130-155).
*   **Without a forecast** (the Where to sheet, the preview, the family
    page): the line in one colour, with Gulf Stream stretches in the
    mockup's Stream colour (added to `look.css`).
*   A start mark and a finish mark; a small dot at each check point, and
    nowhere else.

## My routes and saving

*   **Where:** one key, `cx:beta:routes`:
    `{ v: 1, routes: [ { id, name, source, file, createdAt, line, points } ] }`
    *   `id`: `"r"` plus the save time in base 36, like `"rm4k2x9"`.
    *   `source`: `"file"`, `"drawn"` or `"copy"` (a copy of a ready-made
        route); `file`: the file's name, if any.
    *   `line`: up to 1,000 points, stored as an encoded polyline (a
        standard compact text form of a line, 5 decimals, about 6 KB per
        1,000 points; past trips store `[lat, lon]` pairs at 4 decimals,
        `mytrips.js` 123).
    *   `points`: `[ { name, lat, lon, stream } ]`, 2 to 30.
    *   Everything else the app needs (arrival circle, trip home, tide) comes
        from the rules in "Running any route", so it isn't stored.
*   Up to 50 routes. A 51st: "You have 50 saved routes. Delete one to save
    this."
*   **Storage full:** if a save fails, "Your phone's storage for this app is
    full. Delete a saved route or a past trip, then try again." Every save
    that can fail says so (today some fail silently, `mytrips.js` 37,
    `setup.js` 53).
*   **Moving the old drawn route:** the first time a beta page opens after
    step 1, an existing `myRoute` (up to 12 named points) becomes the first
    entry in My routes with the id `"mine"`, every point kept as a check
    point, and `cx:beta:routes` gains `moved: true` so a deleted route never
    comes back. The old setting stays in place so an older beta still works
    if RJ rolls back. Every place that reads `myRoute` moves to My routes:
    `look.js` 42-46, `share.js` 62-205, `onboard.js` (the drawing tool,
    660-687), `setup.js` 24.
*   **The 12-point limit** rises to 30 in all three places at once:
    `routes.js` 53, `onboard.js` 660-664, `share.js` 63.
*   **Share my setup and Back up my setup** (D4) carry the route in use as its
    check points only (up to 30, with Gulf Stream ticks), in today's format:
    route id `"mine"` plus `myRoute` points (`share.js` 62-70, 101-105). A
    ready-made route is sent by its id, as today. The receiving phone saves
    a shared route as a new My routes entry with `source: "shared"`, draws
    straight lines between its check points and says "Shared as check
    points. Load the route file for the full line." Backed-up trips whose
    route was neither ready-made nor the route in use come back showing
    "This trip's route is no longer saved" (`share.js` 83 drops them today).

**Storage budget** (a web page gets about 5 MB, possibly half that if
Safari counts two bytes per character; step 1 measures it on RJ's iPhone):

| What | Up to | About |
|---|---|---|
| My routes (encoded lines) | 50 × 1,000 points | 0.4 MB |
| Route copies in saved and past trips (encoded) | 80 × 300 points | 0.2 MB |
| Past trips' tracks (existing) | 30 × 400 points | 0.4 MB |
| Setup, trip, queue, settings (existing) | | under 0.2 MB |
| **Total** | | **about 1.2 MB** |

`next/` shares the same space on RJ's helm iPad; it stores far less.

## Ready-made routes

*   Abaco stays as it is.
*   The two Bimini routes stay whole routes in `routes.js` (37-47) with
    `ready: false` until RJ checks them. Checking adds a stamp:
    `checked: { by: "RJ", date, chart, chartDate }`, and `ready: true`. The
    open Bimini questions in `docs/route-points.md` 38-45 (destination,
    arrival, tide station) are answered in the same pull request.
*   New candidate routes (from Alfi, or found online) wait in
    `docs/route-review/` (new) until RJ checks them; a test in `beta/test/`
    fails if any route in `routes.js` with `ready: true` lacks a `checked`
    stamp.
*   **Next phase:** the leg-chaining library (checked pieces joined end to
    end, like train lines), once Alfi's routes share pieces.

## Safety and wording

*   "Planning aid, not for navigation" on the sheet, the preview and every
    map.
*   No bearings, headings or course-to-steer anywhere.
*   Ready-made routes: "Captain-checked: [how], [date]" (RJ, Dec 21), which says where the route came from and promises nothing about it. Loaded and
    drawn routes: "Your route. Not checked by Crossing."
*   No wording that promises safety, and no "recommended" or "best route". The sheet says "Ready-made
    routes".
*   Joey reviews the wording before Nick gets the app.

## Alternatives considered

*   **Computer-made routes (auto-routing)** vs **checked routes only:**
    auto-routing needs depth data we can't license for the Bahamas and would
    invent routes. Rejected.
*   **Leg-chaining library now** vs **whole routes now:** chaining pays off
    with many routes; with two, whole routes are simpler. Chaining moves to
    the next phase (D3).
*   **Browser storage (5 MB)** vs **IndexedDB (hundreds of MB):** 50 routes
    fit in browser storage as encoded lines; IndexedDB adds work, and iPhone can clear either
    for a page that isn't on the Home Screen. The App Store app is the real
    answer ("Room to grow").
*   **Straight lines for the family** vs **sending the line:** RJ chose the
    curvy line (decision 11), sent once per visit to keep data small.
*   **Destination-only changes mid-trip** vs **whole-route changes:** RJ
    chose whole routes (D1); it needs one new tracker message.
*   **Averaging points** vs **Douglas-Peucker thinning:** averaging cuts
    corners, possibly across land; Douglas-Peucker keeps the shape.
*   **Share links with the full line** vs **check points only:** a link can't
    hold 1,000 points; check points only (D4).

## Build steps and files

Each step is its own pull request into `main`, in `beta/` only (the tracker
step in `tracker-service/`). RJ merges one at a time. Each: bump the `?v=`
tags, keep `sw.js` VERSION equal to `version.json`, add new files to the
offline list in `beta/sw.js` (24-28) and to each page that needs them, run `/pr-check`, test at 390 px and
iPad sizes, and on a page that already ran and ended a trip.

| Step | What | Files |
|---|---|---|
| 1 | Route model: GPX reader, `thinLine`, encoded lines, check-point picker, `cx:beta:routes` storage, moving the old drawn route, storage-full messages, and a one-off storage measurement on RJ's iPhone. No screen changes. | new `js/gpx-import.js`, `js/my-routes.js` (loaded by `index.html`, `setup.html`, `live.html`, `mytrips.html`); `js/routes.js`; tests in `test/routes.test.js` with sample files in `test/gpx/` |
| 2 | Live runs any route (the table above), the setup's `route: { id, dir }`, the trip keeps its route, `routeById` order, hand-over route id, Plan page uses the line, **check points cut near home when Hide my home is on** (Start already sends them, `live.js` 516). Only Abaco offered on screen, plus a hidden test route (opened with `?testroute=1`) to exercise the new paths. | `live.html` (loads `routes.js`, `my-routes.js`, `active-route.js` as needed), `js/live.js`, `js/trip-math.js`, `js/trip-events.js`, `js/views.js`, `js/familytab.js`, `js/active-route.js`, `js/mytrips.js`, `js/mysetup.js`; tests |
| 3 | Tracker: `line`, Gulf Stream ticks, route version, `POST /v1/route`, line only when the follower needs it, arrived answer. Preview tracker first. | `tracker-service/migrations/0004_route_version.sql`, `src/rules.js`, `src/index.js`, tests; `docs/designs/tracker-service.md` |
| 4 | The Where to sheet (full, with search), Load a route file, My routes, Recent, Save a copy, the map look, Setup and Plan open the sheet, Share and Back up carry check points, 30-point drawing. | new `js/where-to.js`; `live.html`, `index.html`, `setup.html`, `js/boot.js`, `js/onboard.js`, `js/plan.js`, `js/map.js`, `js/share.js`, `js/look.js`, `js/routes.js`, `js/setup.js`, `js/mytrips-page.js`, `css/look.css` |
| 5 | During a trip: whole-route change; beta sends the line (cut near home when Hide my home is on); the family page asks with `haveRoute`, draws the line and route changes; hand-over reads the route from the tracker. `privacy.html` updated. Needs step 3 live on the preview tracker. | `js/live.js`, `js/tracker-api.js`, `js/trip-events.js`, `js/family.js`, `js/familytab.js`, `privacy.html` |
| 6 | Bimini: RJ's chart check, `checked` stamps, `ready: true`, the open questions in `route-points.md`. | `js/routes.js`, `docs/route-points.md` |

**Sample files for tests:** written by hand in each maker's GPX style
(Garmin, Navionics, Aqua Map, our own export, a 3,000-point track, loose
waypoints, a non-GPX file), plus RJ's own export from ActiveCaptain or his
plotter's SD card once he sends one.

**RJ's 5-minute iPhone test** (step 4): email yourself a GPX from the
ActiveCaptain app or your plotter's SD card and save it to Files. Open beta,
tap Where to, Load a route file, pick it. Check the line and dots look
right, tap Use this route, and see the Plan page's weather along it.

**Not testable from here:** a real plotter's export, a real iPhone's file
picker and storage limits, and the App Store Share button.

## Later, in their own designs

*   **App Store app** (wrapper, TestFlight, background location, "Open in
    Crossing"): before Nick. Enrolling as Ember Creative Agency LLC.
*   **Leg-chaining library** (next phase).
*   **Gulf Stream ticks from the forecast's ocean current speed**, so they
    work anywhere, not just off Florida.
*   **Tide station picker** for routes other than Abaco.
*   **Captains' real trips** as a route source (opt-in, privacy, Joey).
*   **Alfi's NOAA routes and shared-route catalogue** (a brief once this
    design is approved; results land in `docs/route-review/`).
*   **NMEA gateway import** and **maker partnerships** (ActiveCaptain first).
*   **Guidebook licences** (Explorer Charts, Waterway Guide).

## Room to grow (storage)

*   **Measured (Dec 20, 2026, RJ's iPhone, beta storage check):** 5,241,856
    characters free for the app (about 5 million). The routes budget of
    about 1.2 MB fits with room to spare.
*   **The App Store app** stores routes as files with room for thousands.
    The main answer, already planned before Nick.
*   **On the web**, routes could move to IndexedDB (hundreds of MB), with the
    same iPhone clearing risk.
*   **With accounts** (the paid phase), routes can live on our server and
    sync between phone and iPad. Needs accounts, privacy and Joey.

*Drafted with EGM.*
