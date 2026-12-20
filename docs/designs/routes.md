# Routes and destinations, made painless

*   **Author:** RJ (rjm0824)
*   **Status:** Draft (revision 3, RJ's answers to the open questions, Dec 20)
*   **Date:** 2026-12-20
*   **Inputs:** `docs/designs/routes-research.md` (research), the
    `docs/designs/mockups/where-to.html` mockup, and RJ's decisions from the
    Dec 20 brainstorm (filed in the Crossing App project doc).

Planning aid, not for navigation. The captain decides.

--------------------------------------------------------------------------------

## Overview

Today a captain sets a route in three different places, and each does
something different:

*   **Setup:** pick the one ready-made route (West Palm to Abaco) or "draw
    your own" by tapping up to 12 points.
*   **Live, "Where to":** only flips the direction (out or home).
*   **Trip tools, Change destination** (during a trip): pick a point already on
    the route, or drag a pin anywhere; a new pin gets a straight-line distance
    only.

There is no way to bring in a route the captain already has on their plotter.

This design gives the app **one "Where to" place** that works the same
everywhere, adds **"Load a route file"** (GPX from a plotter or another app),
and starts a **library of ready-made routes** stitched from legs RJ has checked
against a chart. It is built in `beta/` first, on the web, for RJ's own
testing. The App Store app comes before Nick or other captains get it; that
app has its own design (see "Later, in their own designs").

**Words used here:**

*   **Route line:** the line drawn on the map. It can have hundreds of points
    (a plotter track does). It is drawn and measured; the weather is checked
    only at the check points.
*   **Check point:** one of the few named points (usually 4 to 10) where the
    app checks the weather, tide and timing. In the code today these are the
    route's `points`; the line is its `track`. Each check point can be marked
    "in the Gulf Stream" (the existing no-north-wind rule).
*   **Leg:** one checked stretch between two places, like "Palm Beach Inlet to
    the sea buoy" or "Memory Rock to Great Sale Cay".
*   **Place:** a named spot a leg starts or ends at: an inlet, a sea buoy, a
    harbour, an anchorage.
*   **Checked:** RJ has compared the leg with a chart and signed it off with
    his name, the date and the chart he used. Only checked legs are offered.
*   **GPX:** the common route file every plotter maker and boating app can
    export. It holds routes (`rte`), tracks (`trk`) and loose waypoints
    (`wpt`).

## What RJ decided (Dec 20 brainstorm)

*   A route is a **planning picture**: weather along the way, fuel, timing, and
    the line the family sees. Captains navigate with their own plotter, and
    that will not change. We still build routes carefully enough that, far in
    the future, someone almost could follow one, so the app never makes a
    route up.
*   **Getting a route off a plotter, in order:** A) the iPhone Share button
    ("Open in Crossing", needs the App Store app); B) the boat's NMEA network
    through a Wi-Fi gateway; C) direct partnerships with Garmin
    (ActiveCaptain), Navico, Raymarine and Furuno, as soon as licences allow.
    On the web today, the first step is a "Load a route file" button.
*   **Main route sources:** routes Alfi computes from free NOAA charts, our
    captains' real trips (opt-in), and GPX files captains load. **Backups to
    explore:** guidebook licences (Explorer Charts, Waterway Guide) and Garmin.
*   **RJ alone checks the legs** at first.
*   **The map shows the line coloured by leg, a start and finish mark, and a
    dot only where the app checks the weather.** No other waypoint dots.
*   **Imported routes keep every point** of the line; the app picks the check
    points.
*   **No bulk Garmin auto-routes** (Garmin's terms and the Navionics licence).
*   **Web first** for RJ's testing; **the App Store app before Nick.**

## Goals

1.  One "Where to" sheet, opened from Setup, from the Live start card and from
    Trip tools during a trip. Same look, same choices, same words.
2.  A captain with a GPX file on their phone (emailed, AirDropped, saved from
    a plotter maker's app) loads it in under a minute, sees it on the map, and
    can use it for a plan and a trip.
3.  A ready-made route between two library places in two taps: type part of a
    name, tap the result.
4.  Recent destinations and saved routes ("My routes") at the top of the sheet,
    so a repeat trip is one tap.
5.  Every route on every map follows the same look: line coloured by leg,
    start and finish marks, check-point dots only.
6.  A loaded file stays on the device. The only new thing sent is the planned
    route line, thinned, for the family map (RJ, Dec 20).
7.  Every saved setup and trip from before keeps working, including a captain's
    existing "draw your own" route.

## Non-goals (this design)

*   **No automatic routing** of any kind. The app never draws a route between
    two places by itself, except by joining legs RJ has checked.
*   No course to steer, bearings, turn-by-turn, "safe" wording, or depth
    claims.
*   No reading a route straight off the plotter's Wi-Fi or the NMEA network
    (needs a gateway and the App Store app; later).
*   The family map's line is the only new thing sent (below). No sharing
    captains' trips to build routes (needs consent, `privacy.html`
    and Joey; its own design).
*   No Alfi NOAA route builder or GPX web catalogue (Alfi's side jobs; their
    output arrives here only as legs for RJ to check).
*   No ActiveCaptain or other maker integration yet (licences).
*   No changes to `next/`, the live `index.html` or `original/`.

## The "Where to" sheet

One bottom sheet (`beta/js/where-to.js`, new), the same wherever it opens. The
mockup is `docs/designs/mockups/where-to.html`.

**Where it opens:**

| From | Button | What "Use this route" does |
|---|---|---|
| Live, before a trip | The whole "Where to" row on the start card | Sets the route for the next trip |
| Setup | Replaces today's route step (one ready route or "draw your own") | Saves the route in the setup |
| Trip tools, during a trip | "Change destination" | Changes the destination for the trip under way (below) |
| Plan page | Wherever it names the route today | Plans with that route |

**What's in it, top to bottom:**

1.  **Search box:** "Search a place or route". Matches library place names and
    their other names (for example "GTC", "Green Turtle"), and the captain's
    own route names. It searches only what is in the app; nothing is sent
    anywhere.
2.  **From:** the home port, with "Change". Going home flips it: the
    direction choice on Live today becomes this row.
3.  **Recent:** the last 5 destinations used, newest first.
4.  **My routes:** routes the captain loaded or drew, with where each came
    from ("Loaded Dec 20, from a GPX file", "Drawn on the map").
5.  **Ready-made routes:** library routes that start near the From place.
6.  Two buttons: **Load a route file** and **Draw a new route** (today's
    tap-the-map tool in `onboard.js`, unchanged except its point limit; see
    below).

**Preview** (tapping any route): the map with the line coloured by leg, the
start and finish marks and the check-point dots; distance, time and fuel at the
captain's own cruising speed and burn; where it came from; then **Use this
route** and, for ready-made routes, **Make a copy to change**. Ready-made
routes are never changed in place. The "Planning aid, not for navigation" line
stays on the preview.

**During a trip** (Change destination), the sheet shows the same list, plus
today's two choices kept as they are: a stop already on the route, and "a spot
on the map". A spot on the map still gets a straight-line distance, and the
preview says so in plain words: "Straight-line distance, not a route." Changing
the destination changes the arrival and overdue times exactly as today
(`live.js` 1154-1168).

## Load a route file

**On the web (this design):** the button opens the iPhone file picker, which
reaches the Files app, iCloud Drive, Downloads and anything saved from Mail,
Messages or AirDrop. iPhone ignores a "GPX only" filter for unusual file
types, so the app accepts any file and checks the contents itself.

**Reading the file** (`beta/js/gpx-import.js`, new; runs in the browser, no
network):

1.  Read the file as text. Refuse anything over 5 MB with a plain message.
2.  Parse it as XML with the browser's own parser. Refuse anything that is not
    GPX ("This doesn't look like a route file. Plotters save routes as GPX.").
3.  Find what is in it:
    *   **One route (`rte`):** use it. Its named points become check-point
        candidates.
    *   **Several routes or tracks:** show a short list (name, length, number
        of points) to pick one.
    *   **Only a track (`trk`):** use its points as the line; no names, so the
        app picks check points (below).
    *   **Only loose waypoints (`wpt`):** join them in file order, and say
        so: "These were separate waypoints; we joined them in the order they
        were saved. Check the line."
4.  Keep only numbers that are real positions (latitude -90 to 90, longitude
    -180 to 180). Drop repeated points.
5.  Show the preview. The captain names it (default: the file's route name)
    and taps **Save to My routes**.

**How many points:** the line keeps every point up to 1,000. A longer line is
thinned with the standard Douglas-Peucker method, which drops points but keeps
the shape within about 20 yards; averaging is not used because it cuts
corners. On a 170-mile crossing that still means a point every 300 yards or
so, finer than the map can show. The limit is about storage: a web page
gets roughly 5 MB on the phone, shared with saved trips (up to 50) and past
trips. 1,000 points is about 30 KB, so 50 saved routes stay near 1.5 MB.
When the App Store app arrives, routes move to the app's own storage and both
limits can rise (see "Room to grow").

**Picking the check points** (what the weather, tide and timing use):

*   Always the start and the finish.
*   A route's own named points, if it has 10 or fewer.
*   Otherwise points along the line about every 15 nautical miles, plus any
    sharp turn, capped at 10, so the weather checks stay quick and the free
    weather service is not overloaded.
*   The captain can rename a check point and tick "in the Gulf Stream" on it,
    as in today's draw-your-own tool. Points between longitude 80.1 W and
    79.3 W, south of 28 N, start ticked, because that is where the Stream runs
    off South Florida; the captain can untick them.

**What the family sees (RJ, Dec 20):** the same curvy line the captain sees,
not straight lines between stops. When a trip starts, the app sends the
tracker the route line thinned to about 300 points (about 10 KB), along with
the check points it already sends. The family page draws that line. The
loaded file itself never leaves the phone. This is new data sent to the
tracker, so:

*   The tracker service accepts an optional `line` of up to 300 positions in
    the route it already stores (`tracker-service/src/rules.js` 57-101 today
    allows only up to 30 named points). Trips without a line keep working and
    are drawn as today.
*   `privacy.html` says the planned route line is shared with the trip's
    followers and deleted with the trip, in the same pull request.
*   The tracker change goes through its own pull request RJ approves, tested
    on the preview tracker first.

**The other ways in, later (not built here):**

*   **App Store app:** "Open in Crossing" in the iPhone Share sheet, from Mail,
    Files, Garmin ActiveCaptain, Navionics and others. It feeds the same
    `gpx-import.js`, so the work here carries over.
*   **NMEA gateway:** a test on RJ's GPSMAP 1242xsv comes first (Open Loops
    row 649), before buying anything.

## The library of checked legs

**The idea:** like a train map. RJ checks each leg once against a chart. A
route from A to B is the shortest chain of checked legs that joins them. That
is the only kind of "automatic" route the app ever offers, and every piece of
it was checked by a person.

**The data** (`beta/data/legs.js`, new; plain data, shipped with the page):

*   **Places:** id, name, other names, position, kind (inlet, sea buoy,
    harbour, anchorage, landmark), and whether a trip can start or end there.
*   **Legs:** from place, to place, the line (as many points as needed), which
    parts are in the Gulf Stream, the source (RJ's own track, a NOAA-chart
    route from Alfi, a licensed guide), and the check: who, when, which chart
    and chart date.
*   A leg goes both ways unless it is marked one-way.
*   **Status:** `checked` (offered to captains) or `being-checked` (stored,
    never offered). Only RJ can change a status, through a pull request.

**Finding a route:** the app searches checked legs only, for the shortest
chain by distance from the From place to the destination. The route's check
points are the places along the chain, topped up as for a loaded file. If no
chain exists, the sheet says "No ready-made route to there yet. Load a route
file or draw one." It never draws a line by itself.

**What goes in first:** the two Bimini routes, once RJ checks their points (Open Loops row 228; the points are listed in
`routes-research.md`). More legs come from Alfi's NOAA work and from guide
licences, each as `being-checked` until RJ signs it off.

**Today's `routes.js`** keeps working: Abaco stays as it is, and
`routeById` keeps answering for old saved ids (`abaco`, `mine`), so saved
setups and trips still open.

## What has to change underneath

A check of the code (Dec 20) found the app is more tied to the Abaco route than
the screens suggest. These are part of this design, not extras:

*   **Live only knows Abaco.** `live.html` doesn't load `routes.js`. Live
    builds its route, gates, arrival points and line from Abaco's fixed data
    (`live.js` lines 19-39, 158, 1197), and so do the Route weather view
    (`views.js` 148, 208) and Change destination's stops (`live.js` 1185).
    Live has to learn to run any route: how a trip starts and ends, what it
    sends the tracker (`live.js` 495-516, `trip-math.js` 137-152). This is the
    biggest piece of work here and comes first (build step 2).
*   **The Plan page redraws other routes as straight lines.**
    `active-route.js` lines 14-16 ignore a route's own line. It must use
    `track` when there is one.
*   **Abaco stays its own ready-made route.** Plan, forecast, tides and the
    float plan check for the `abaco` id (`active-route.js` 10, `forecast.js`
    5 and 21, `plan.js` 217-314) to add its extra weather points, tides and
    fuel numbers. Abaco keeps its id and those extras. The legs library is for
    new routes; Abaco is not rebuilt from legs in this design.
*   **The 12-point limit lives in three places:** `routes.js` 53,
    the draw tool (`onboard.js` 660-664) and Share my setup (`share.js` 63).
    All three change together.
*   **Code that reads the single `myRoute`:** `look.js` 42-46, `share.js`
    (62-205), `onboard.js` (40-683, where a drawn route saves as `'mine'`),
    `setup.js` 24. Each moves to My routes; `'mine'` keeps opening the first
    of My routes.
*   **Saved trips:** `mytrips.js` cleans saved trips field by field (21-29)
    and past trips store only a route id (138). Adding a route copy means
    changing that cleaner, and keeping copies small (below).
*   **Handing a trip to another device** (`trip-events.js` 160-183) carries
    only the direction, so the other device would open on Abaco. The link
    gains the route's id. For a library route that's enough. For the
    captain's own route, the other device uses the check points the tracker
    already holds (the family page reads the same ones), drawn as straight
    lines between them, and says so.

**Reuse:** `map.js` 130 (`legTrackIdx`) already matches check points to their
place on the line, and `map.js` 160-164 already writes GPX, which makes a good
round-trip test for the new reader.

## On the map

The same look on Setup, Plan, Live, Trip tools and the preview:

*   **Where there's a forecast** (Plan, Live's Route weather), the line keeps
    today's colours: each leg by how its forecast compares with the captain's
    limits (`map.js` 130-155). That matters more than the kind of water.
*   **Where there's no forecast yet** (the Where to sheet and its preview),
    the line is coloured by leg kind: inlet and harbour runs, the Gulf Stream,
    the Bank (the mockup's colours, added to `look.css`).
*   A start mark and a finish mark.
*   A small dot at each check point, and nowhere else. Tapping a dot shows its
    name and, where there's a forecast, the weather there, as today.
*   On the preview, a loaded route with no leg kinds is drawn in one colour,
    with the Gulf Stream part coloured where the check points say so.

## My routes and saving

*   **My routes** replaces today's single `myRoute`. Up to 50 saved routes of
    up to 1,000 points each,
    each `{ id, name, source, createdAt, track, points }`, saved under
    `cx:beta:` as today. Never read from or written to `next/`'s storage.
*   An existing `myRoute` becomes the first entry the first time beta opens,
    and the old setting is left in place (so `next/` and older copies keep
    working).
*   **Draw a new route:** today's tool. Its 12-point limit rises to 30, because
    the line and the check points are now separate (the drawn points become
    the line; the check points are picked from them as for a file).
*   **Recent:** the last 5 destinations, kept on the phone only.
*   Delete and rename from the preview. Today a saved trip remembers only its
    route's id. From now on each new trip also keeps a small copy of its
    route (the check points and the line thinned to 300 points, about 10 KB),
    so deleting a route later doesn't break old trips.

## Safety and wording

*   "Planning aid, not for navigation" stays on the sheet, the preview and every
    map.
*   No bearings, headings or course-to-steer anywhere.
*   Library routes show "Checked by RJ against [chart], [date]". Loaded and
    drawn routes show "Your route. Not checked by Crossing."
*   No "safe", "recommended" or "best route" wording. The sheet says "Ready-made
    routes", not "suggested routes".
*   Joey reviews this wording with the rest before Nick gets the app.

## How it is built and tested

**Order** (each its own pull request into `main`, beta only, RJ merges one at
a time):

1.  **Route model and file reading:** `gpx-import.js`, the thinning, the
    check-point picker and My routes storage, with tests in
    `beta/test/` (sample files from Garmin, Navionics, Aqua Map, a track with
    3,000 points, loose waypoints, a non-GPX file). No screen changes yet.
2.  **Any route underneath:** Live, the Route weather view and the Plan page
    learn to run any route with its own line (the list in "What has to change
    underneath"), still offering only Abaco on screen. Abaco must behave
    exactly as today; this step's test is "nothing looks different".
3.  **The "Where to" sheet** on Live and Setup, with Load a route file, My
    routes, the hand-over link change and the new map look.
4.  **Change destination** and the Plan page move onto the same sheet.
5.  **The legs library** for new routes, starting with the Bimini routes once
    RJ checks them.
6.  **The family map's curvy line:** the tracker accepts the thinned line
    (its own pull request, preview tracker first), then beta sends it and the
    family page draws it, with the `privacy.html` update.

Each pull request: bump the `?v=` tags, keep `sw.js` VERSION equal to
`version.json`, run `/pr-check`, test at 390 px and iPad sizes, and test on a
page that already ran and ended a trip (old saved route and trips still open).

**RJ's 5-minute iPhone test** (for step 3): email yourself a GPX from the
Garmin ActiveCaptain app or your plotter's SD card, save it to Files, open
beta, tap Where to, Load a route file, pick it, check the line and dots look
right, Use this route, and see the Plan page's weather along it.

**Not testable from here:** a real plotter's export, a real iPhone's file
picker, and the App Store Share button.

## Later, in their own designs

*   **App Store app** (Capacitor wrapper, TestFlight, background location,
    "Open in Crossing"): before Nick. Enrol as Ember Creative Agency LLC.
*   **Captains' real trips** as a route source: opt-in, privacy and Joey.
*   **Alfi's NOAA routes and GPX catalogue:** a brief for Alfi once this design
    is approved; results arrive as `being-checked` legs.
*   **NMEA gateway import** and **maker partnerships** (ActiveCaptain first).
*   **Guidebook licences:** if Explorer Charts or Waterway Guide agree, their
    routes arrive as legs with their source and licence noted.

## Decided (RJ, Dec 20, answers to the open questions)

1.  **Unchecked routes are hidden** from captains. Only RJ sees them, on a
    short list to check.
2.  **50 saved routes of up to 1,000 points each**; 30 points for a drawn
    route.
3.  **The family map shows the same curvy line**, thinned to about 300
    points, with the tracker and `privacy.html` changes above.
4.  **The Gulf Stream box is approved for now.** Later: tick "in the Gulf
    Stream" automatically wherever the forecast's ocean current runs fast
    (the free marine forecast we already use reports current speed), so it
    works anywhere, not just off Florida.

## Room to grow (storage)

If captains later need more than 50 routes:

*   **The App Store app** stores routes as files in the app's own space, with
    room for thousands. This is the main answer and is already planned before
    Nick.
*   **On the web**, routes can move from the browser's small 5 MB store to its
    larger database store (IndexedDB), which allows hundreds of MB. iPhone
    Safari can clear a web page's data if it isn't added to the Home Screen and
    goes unused for weeks, so this is less safe than the app.
*   **With accounts** (the paid phase), routes can live on our server and sync
    between a captain's phone and iPad, with only the ones in use kept on the
    phone. This needs accounts, a privacy update and Joey.
