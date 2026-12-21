# Tracker Service (MVP Step 2)

*   **Author:** RJ (rjm0824)
*   **Status:** Draft (revision 3, after review rounds 1 and 2)
*   **Date:** 2026-11-19

--------------------------------------------------------------------------------

## Overview

The tracker service is a small program that runs on Cloudflare. It receives a
boat's positions during a trip and hands them to whoever opens that trip's
family link. It replaces "one Google Sheet per captain" with one shared service
that gives every trip its own private link.

This document covers the service only: what it stores, the requests it
answers, how it is published, and how RJ tests it before any app screen uses
it. The screens that call it (Start trip, the Live screen, the family page) are
the next design doc. The overall plan is `docs/designs/mvp.md`. RJ does the
Cloudflare clicks; a Claude Code session writes the code.

**Words used here:**

*   **Preview:** the copy of the app at `/next/` on GitHub Pages
    (`https://rjm0824.github.io/crossing/next/`), where new work lands first.
    It shows a PREVIEW banner.
*   **Live page:** the app at `https://rjm0824.github.io/crossing/`. It
    changes only through a "promote" pull request.
*   **Promote:** a pull request RJ approves that moves the preview to the live
    page, after the tracker has worked on a real trip.
*   **Trip key:** a long random secret that lets a device add to a trip, end it
    and delete it.
*   **Family key:** a long random secret that only lets someone read a trip.
    The family link is the family page's address with the family key after a
    `#`. The part after `#` stays in the browser; the page reads it and sends
    it to the service inside the request.
*   **Invite code:** a shared code RJ gives to friends. Needed to start a
    trip.
*   **Check-in:** the "All good" message a captain sends with one tap.
*   **Overdue time:** the time after which the family page says the boat is
    overdue.
*   **Item:** one thing a device sends: a position or an event.
*   **Worker:** Cloudflare's name for a small program it runs on request.
*   **D1:** Cloudflare's built-in database.

## The Problem

Today's tracker (`tracker/Code.gs`) is a Google Apps Script tied to one Google
Sheet. It has one key, one list of positions and one public reading address.
Every captain would need their own copy, set up by hand. It cannot give a link
per trip, cannot stop showing a trip after arrival, and cannot accept a batch
of positions saved while offshore with no signal.

The solution is one service with a database, where each trip is a separate
record with its own two secrets.

## Goals

*   A device with the invite code can start a trip and receives a trip key and
    a family key.
*   A device with the trip key can add positions and events one at a time or
    in batches, including ones recorded hours earlier.
*   Anyone with the family key can read the trip. A follower who already has
    part of the trail receives everything the service has received since,
    whenever it was recorded.
*   **Sharing stops only when the captain stops it or the boat arrives.** A
    boat that goes silent keeps its last position and overdue notice on the
    family page until the trip is deleted.
*   After a trip ends, the service returns no positions for it. For 2 hours it
    returns how and when it ended. After that it returns only "closed".
*   A trip is deleted within a day of 7 days after it ends. A trip that never
    ended is deleted within a day of 30 days after its last activity.
*   It runs on Cloudflare's free plan at friends scale (25 boats on the same
    day, each with 3 followers watching for 6 hours).
*   RJ can test it from a web page in the preview before any app screen exists.
*   Nothing in today's live page or Apps Script tracker changes.

## Non-Goals

*   **The screens.** Start trip, Live and the family page come next.
*   **The AI setup helper.** Added to this same service in a later step.
*   **Accounts or a list of captains.** The service knows only trips.
*   **Sending texts or alerts.** After the MVP.
*   **Working out arrival.** The device decides and tells the service.
*   **Finding a boat.** The service shows the last position a device sent. It
    is not a rescue tool and cannot call for help.
*   **A live copy.** Only the preview copy is created in this step.
*   **Pushing updates to open pages.** The family page asks every 30 seconds.
*   **The device's send queue.** It is built with the screens. This document
    only defines what the service answers so a queue can work.

## Open Questions

*   **Q1. Processing time. Closed Nov 20, 2026.** The free plan allows 10 ms
    of processing per request. Measured on the published preview copy on Nov
    20, 2026, including a 100-position batch: CPU time P50 2.37 ms, P99
    5.69 ms. That fits, so the batch cap stays at 100.

## Critical User Journeys (CUJs)

### CUJ 1: Start a trip

*   **Given**: A device holds the invite code.
*   **When**: It sends "start" with the boat name, captain's first name, route,
    planned arrival and overdue time.
*   **Then**: The service stores the trip and returns a trip key and a family
    key. A wrong invite code gets "invite not accepted" and nothing is stored.

### CUJ 2: Add positions as they happen

*   **Given**: A trip is underway.
*   **When**: The device sends one position with its time, place and speed.
*   **Then**: The service stores it and a follower's next read includes it.

### CUJ 3: Add a batch after a gap

*   **Given**: The device saved 40 positions and one check-in with no signal. A
    follower's page has been reading the whole time.
*   **When**: The device sends them in one request, and then sends the same
    request again because the first answer was lost.
*   **Then**: Each item is stored once. The follower's next read returns all 41
    items, although they were recorded before that follower's earlier reads.

### CUJ 4: A follower reads the trip

*   **Given**: A follower's page holds the family key.
*   **When**: It asks for the trip, then 30 seconds later asks for "everything
    after the last item I have".
*   **Then**: The first answer has the trail so far. The second has only what
    arrived since, usually nothing.

### CUJ 5: Overdue, and silent

*   **Given**: The overdue time has passed, the trip has not ended, and no
    position has arrived for 3 days.
*   **When**: A follower's page reads the trip.
*   **Then**: The answer is marked overdue and includes the last position and
    its time, however old. Nothing has hidden it.

### CUJ 6: The trip ends, reported late

*   **Given**: The boat arrived at 1:48 PM with no signal. The device queued
    "ended, arrived, 1:48 PM".
*   **When**: The device sends it at 4:10 PM.
*   **Then**: The trip is marked arrived at 1:48 PM. From 4:10 PM a read
    returns the status "arrived", the destination name and the end time, and no
    positions. From 6:10 PM it returns only "closed". (The page turns this into
    words such as "Arrived at Green Turtle at 1:48 PM" in the reader's own time
    zone.)

### CUJ 7: Replace a forwarded family link

*   **Given**: The captain learns the family link was passed on.
*   **When**: The device asks for a new family key.
*   **Then**: The old family link gets "not found" from then on, the same
    answer as a link that never existed. The new one works.

### CUJ 8: Clean-up

*   **Given**: One trip ended 8 days ago. Another was started 31 days ago and
    never received a position or an end.
*   **When**: The daily clean-up runs.
*   **Then**: Both are deleted with all their items.

### CUJ 9: Daily cap reached

*   **Given**: 50 trips were started today (UTC).
*   **When**: Another start is attempted.
*   **Then**: The service answers "cap" and stores nothing. Trips already
    running are not affected.

## Technical Plan (Architecture)

### Shape

```text
 device (trip key)  ----- start, add, new link, delete ----->  +-----------+
                                                               |  Worker   |
 follower page (family key)  ----- read ------------------->   |  (one     |
                                                               |  program) |
 Cloudflare timer, once a day  ----- clean-up ------------->   +-----+-----+
                                                                     |
                                                               +-----v-----+
                                                               | D1        |
                                                               | database  |
                                                               +-----------+
```

One Worker, one database, one secret setting (the invite code). The program is
plain JavaScript with no added libraries and no build step.

### What Is Stored

| Table | One row per | Holds |
| --- | --- | --- |
| trips | Trip | Scrambled trip key; scrambled family key; boat name; captain's first name; route (name, named points with any Gulf Stream tick, destination name, and from routes step 3 the planned line and the route version, change time, change count and last change id); planned arrival; overdue time; status; when it started; when it ended, how, and when the service learned of it; the last position and its time; how many items it holds. |
| items | Position or event | A sequence number given by the service in the order items are received; the trip; the device's ID for the item; kind; the device's time; for a position: latitude, longitude, speed, battery level if given; for an event: a value and a short label; time received. |
| counters | Day (UTC) | How many trips were started that day. |

Not stored: phone numbers, follower names, boat details beyond the name,
internet addresses, or the keys themselves (only a one-way scrambled copy).
Request logging is left off so Cloudflare's logs do not keep internet
addresses either; Cloudflare still handles them in passing, as any web host
does.

Positions are kept for 7 days after a trip ends, although followers can no
longer see them, so that a captain who asks "what happened on that trip" within
the week can be answered, and so late items have a trip to land on.

### Keys

*   Each key is 128 random bits, made by the service, written as 32 letters and
    digits (hexadecimal).
*   Keys travel inside the request body, never in the web address.
*   The service finds a trip by scrambling the presented key (SHA-256) and
    looking up the result. A trip needs no separate ID.
*   The browser rule that only the app's address may call the service is set,
    but the keys and the invite code are the real protection.

### Requests and Answers

All five requests are HTTP POST with a JSON body sent as plain text. This form
does not make the browser send an extra "pre-check" request first, so every
action is one request. The exact call from a page is:

```js
fetch(address + '/v1/read', { method: 'POST',
  headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) })
```

Today's page adds `mode: 'no-cors'` to its sends, which hides the answer from
the page. That must not be copied here: every answer has to be read. The Worker
does not require any particular content type. A request from an address
outside the allowed list is still handled; it just gets no permission header,
so a browser on that address cannot read the answer.

Times are whole milliseconds since 1970 (the form JavaScript uses).

**1. Start: `POST /v1/start`**

```json
{ "invite": "…", "boat": "Goof n' Off", "captain": "RJ",
  "route": { "name": "West Palm to Green Turtle",
             "points": [ { "name": "Lake Worth Inlet", "lat": 26.77, "lon": -80.03 },
                         { "name": "Green Turtle", "lat": 26.76, "lon": -77.33 } ],
             "dest": "Green Turtle", "cruiseKt": 26 },
  "plannedArrival": 1795790400000, "overdueAt": 1795795200000 }
```

Answer: `{ "tripKey": "…", "familyKey": "…", "startedAt": 1795770000000 }`

**Routes step 3 (Dec 20, 2026; `docs/designs/routes.md`):** `route` may also
carry `line`, the planned line as 2 to 300 `[lat, lon]` pairs. The service
rounds each to 5 decimals and refuses a longer line (`bad_request`); it never
cuts one. A check point may carry `"stream": true` (the Gulf Stream tick); it
is kept only when true.

**2b. Route change: `POST /v1/route`** (routes step 3, RJ's D1): a whole new
route during a trip, on the same family link.

```json
{ "tripKey": "…", "id": "rc1", "t": 1795775000000,
  "route": { "name": "…", "points": [ … ], "dest": "St Lucie Inlet", "line": [ … ] },
  "plannedArrival": 1795782000000, "overdueAt": 1795785600000 }
```

`route` is checked exactly as at Start; `id` like an item's id; `t` (the
device's time) no more than 10 minutes ahead and not before the trip started.
`plannedArrival` and `overdueAt` are checked as at Start but against `t`, the
time the captain made the change, so a phone that was out of signal can still
send it late. The newest `t` wins; the same `id` as the last stored change is
answered as stored, even after the trip ends. A change replaces the stored
route, adds 1 to the route version and sets the planned arrival. It sets the
overdue time and clears an earlier new destination only when those are older
than the change, so a newer one already stored is kept, and a late, older
destination can't come back. Answer: `{ "status": "underway", "routeV": 2 }`. Five changes per
trip at most, then `400 too_many`; after the trip ends, `409 not_underway`.

**2. Add: `POST /v1/add`**

```json
{ "tripKey": "…", "items": [
  { "id": "p1795770300000", "t": 1795770300000, "kind": "pos",
    "lat": 26.7712, "lon": -79.9841, "sog": 24.5, "bat": 76 },
  { "id": "e-7f3a", "t": 1795771000000, "kind": "checkin" },
  { "id": "e-7f3b", "t": 1795772000000, "kind": "waypoint", "label": "Memory Rock" },
  { "id": "e-7f3c", "t": 1795773000000, "kind": "overdue", "value": 1795798800000 },
  { "id": "e-7f3d", "t": 1795780000000, "kind": "ended", "value": "arrived" },
  { "id": "e-7f3e", "t": 1795780200000, "kind": "resumed" } ] }
```

*   `kind` is one of `pos`, `checkin`, `waypoint`, `overdue`, `ended`,
    `resumed`.
*   `sog` is speed in knots. `bat` is battery percent. Both are optional.
*   `ended` carries `"arrived"` or `"stopped"` in `value`.
*   `overdue` carries the new overdue time in `value`.

| Kind | Required besides `id`, `t`, `kind` | Optional |
| --- | --- | --- |
| `pos` | `lat`, `lon` | `sog`, `bat` |
| `checkin` | none | none |
| `waypoint` | `label` | none |
| `overdue` | `value`: a time between the trip's start and 14 days from now | none |
| `ended` | `value`: `"arrived"` or `"stopped"` | none |
| `resumed` | none | none |

Fields not listed for a kind are ignored. `t` and `bat` are whole numbers.

Answer: one result per item, in the same order, plus the trip's status.

```json
{ "status": "underway",
  "results": [ { "id": "p1795770300000", "r": "stored" },
               { "id": "e-7f3a", "r": "had" },
               { "id": "e-bad", "r": "refused", "why": "future" } ] }
```

*   `stored`: new and saved. `had`: the service already has it. `refused`:
    will never be accepted; the device drops it from its queue.
*   A batch holds 1 to 100 items. A longer one is refused whole with
    `too_many`, and the device halves its batch size and tries again. A missing
    or empty `items` list is a `bad_request`.
*   An entry that is not an object, or has no usable `id`, gets
    `{ "id": null, "r": "refused", "why": "invalid" }` at the same place in the
    list.
*   The same `id` twice in one batch: the first is handled, the second is
    `had`.

**3. Read: `POST /v1/read`**

```json
{ "familyKey": "…", "after": 412, "haveRoute": 1 }
```

`after` is the sequence number of the last item the page already has. Leave it
out for the first read. `haveRoute` (routes step 3) is the route version the
page already holds; leave it out when it holds none.

Answer while the trip has not ended:

```json
{ "status": "underway", "overdue": false,
  "boat": "Goof n' Off", "captain": "RJ",
  "route": { "name": "…", "points": [ … ], "dest": "Green Turtle" },
  "startedAt": 1795770000000, "plannedArrival": 1795790400000,
  "overdueAt": 1795795200000,
  "last": { "t": 1795777500000, "lat": 26.71, "lon": -78.95, "sog": 23, "bat": 71 },
  "items": [ { "seq": 413, "t": 1795777500000, "kind": "pos", "lat": 26.71, "lon": -78.95, "sog": 23, "bat": 71 } ],
  "more": false, "now": 1795777530000, "pollSeconds": 30 }
```

*   `last` is the newest position by the device's time, or `null` if none has
    arrived. It is always included, so an overdue page has it even when `items`
    is empty.
*   `items` holds up to 500 items after `after`, in sequence order, of every
    kind. Each has `seq`, `t` and `kind`, plus whichever of `lat`, `lon`,
    `sog`, `bat`, `label` and `value` it was stored with. An `overdue` item's
    `value` is returned as a number. The device's `id` is not returned. `more`
    is true when there are further items; the page reads again at once.
*   `pollSeconds` tells the page how long to wait before the next read.
*   **Routes step 3:** every underway answer also has `routeV` (1 at Start,
    +1 per route change) and `routeT` (the device time of the newest change, 0
    for the route from Start). `route.line` is included only when `haveRoute`
    differs from `routeV`, so a page polling every 10 seconds gets the line
    once, and again only after a change.

Answer for 2 hours after the service learned the trip ended:

```json
{ "status": "arrived", "boat": "Goof n' Off", "captain": "RJ",
  "dest": "Green Turtle", "endedAt": 1795780000000,
  "now": 1795788600000, "pollSeconds": 300 }
```

`status` is `"arrived"` or `"stopped"`. No positions. **Arrived only (RJ,
Nov 25, `live-family.md` D17):** the answer also carries `points` (the route's
named points, as sent at Start) and `startedAt`, so the family page can show
the map with the boat parked on the destination point and the crossing time,
even when it is opened after arrival. A trip stopped by hand gets neither. With routes step 3, an arrived answer
also carries `line` when the route has one.

Answer after that: `{ "status": "closed" }`. The page stops reading.

**4. New family link: `POST /v1/new-link`** with `{ "tripKey": "…" }`.
Answer: `{ "familyKey": "…" }`.

**5. Delete: `POST /v1/delete`** with `{ "tripKey": "…" }`.
Answer: `{ "deleted": true }`.

**Errors.** Every answer, including errors, carries the header that lets the
app's address read it.

| Situation | HTTP status | Body |
| --- | --- | --- |
| Wrong or missing invite code; invite code not set on the service | 401 | `{ "error": "invite" }` |
| Daily trip cap reached | 429 | `{ "error": "cap" }` |
| Unknown, replaced, deleted or badly formed trip key or family key | 404 | `{ "error": "not_found" }` |
| Body is not valid JSON, a required field is missing or out of range, or the body is over 64 KB | 400 | `{ "error": "bad_request" }` |
| More than 100 items | 400 | `{ "error": "too_many" }` |
| Unknown address or a method other than POST | 404 | `{ "error": "not_found" }` |
| Database failure | 500 | `{ "error": "server" }` |

When Cloudflare's own daily limit is reached, Cloudflare answers before the
Worker runs, with a page the app cannot read. The app sees a plain failed
request. So the screens must treat any failed request as "tracking
unavailable" and keep their queue.

### Rules

**Checking what arrives**

*   Text is cut to its limit after removing control characters and invisible
    direction-changing characters: boat name 40 characters, first name 30,
    route and point names 40, labels 60. A boat name, first name, route
    name, destination name or point name that is empty after cleaning is a
    `bad_request`. Length is counted in characters as a person would count
    them (code points).
*   A route has 2 to 30 points. Latitude is between -90 and 90, longitude
    between -180 and 180. `cruiseKt` is optional, 1 to 70; the family page
    uses it to decide when to say "Slow".
*   `plannedArrival` and `overdueAt` must be later than now and within 14
    days. `overdueAt` must not be earlier than `plannedArrival`.
*   An item `id` is 1 to 40 letters, digits, hyphens or underscores.
*   Speed is 0 to 100. Battery is 0 to 100.
*   An item is refused with `"future"` if its time is more than 10 minutes
    ahead of the service's clock, with `"early"` if it is more than 10
    minutes before the trip started, with `"full"` if it is a position,
    check-in or waypoint and the trip already holds 5,000 items, and with `"invalid"` if a field fails the checks above. Other
    items in the same batch are still handled.

**Storing**

*   An item whose `id` the trip already holds is answered `had` and not stored
    again.
*   Each stored item gets the next sequence number. Reads use only sequence
    numbers, so an item recorded hours ago and sent late is still delivered to
    every follower.
*   The trip's "last position" is replaced only by a position with a later
    device time.
*   A trip holds about 5,000 items (a day at one position a minute is
    1,440). Once the count is at 5,000, further positions, check-ins and
    waypoints are refused with `"full"`. `ended`, `resumed` and `overdue` are
    always accepted, so a full trip can still be ended.

**Status**

*   A trip's stored status is `underway`, `arrived` or `stopped`. There is no
    "stopped for no updates". Silence never ends a trip. The page works out "No
    update for X min" from `last.t` and `now`.
*   `overdue` is worked out at read time: status is `underway` and the overdue
    time has passed.
*   Events that change the trip (`overdue`, `ended`, `resumed`) are applied in
    the order of their device times, whatever order they arrive in. The trip
    remembers the device time of the latest one applied to each of two things:
    the overdue time, and ended-or-resumed. An event older than the one already
    applied is stored but changes nothing.
*   An event with the same device time as the one already applied changes
    nothing. Events in one batch are applied by device time, then by their
    order in the batch.
*   State events are applied from every valid item in a request, whether it
    was newly stored or already held. Because of the rule above this is
    harmless to repeat, and it means a retry repairs a trip whose earlier
    update was lost.
*   `ended` sets the status to its value and the end time to the event's time.
    The 2-hour window starts when the service first learns the trip has ended.
    A further `ended` while the trip is already ended does not restart it.
*   `resumed` with a later device time than the `ended` puts the trip back to
    `underway` and clears both the end time and the time the service learned of
    it. A later `ended` then starts a fresh 2-hour window. The service sets no
    time limit on resuming; the device's Resume button has its own.
*   Positions and check-ins for an ended trip are stored and do not change its
    status.

**Caps and clean-up**

*   At most 50 trips started per UTC day. Changing this, or `pollSeconds`, is
    a one-line pull request to the settings file, because the next publish
    would overwrite a value edited in the dashboard.
*   Start checks in this order: the body is valid; the invite code matches;
    the counter is raised and compared with the cap; the trip is stored. A
    wrong invite code therefore never uses up the cap. The count
    is raised and checked in one database step, so two starts at the same
    moment cannot both slip through.
*   The invite code must be at least 12 characters. A shorter one set on the
    service is treated as not set, and every start gets `invite`. The service compares
    scrambled copies of the code, which avoids leaking it through timing.
*   The daily clean-up (a Cloudflare timer at 08:00 UTC, about 3 or 4 AM
    Eastern) deletes: trips whose end the service learned more than 7 days
    ago; trips not ended whose last activity (start or latest item received)
    is more than 30 days old; counter rows more than 7 days old. Items are
    deleted with their trip.

### Free-Plan Headroom

Limits read from Cloudflare's documentation on Nov 19, 2026. They are per
account, so after promote the preview copy, the live copy and the AI helper
share them.

| Limit (free plan) | Allowed | 10 boats | 25 boats |
| --- | --- | --- | --- |
| Requests per day | 100,000 | About 25,000 | About 63,000 |
| Database rows read per day | 5,000,000 | About 200,000 | About 500,000 |
| Database rows written per day | 100,000 | About 15,000 | About 36,000 |
| Database calls per request | 50; a batched call counts as one | 3 at most | 3 at most |
| Values per database statement | 100 | 12 | 12 |
| Database size | 500 MB | Under 5 MB | Under 10 MB |
| Processing time per request | 10 ms | P50 2.37 ms, P99 5.69 ms (measured Nov 20, Q1) | Same per request |
| Daily timers per account | 5 | 1 | 1 |

Assumptions: each boat has 3 followers reading every 30 seconds for 6 hours
and sends a position every minute (the fastest setting; the default is every 5
minutes). A read touches the trip row and the new items. A stored position
writes about 4 rows (the item, its two index entries and the trip).

Beyond about 35 boats on one day the request limit is the first to go. The
service can then be told, by changing one setting, to answer `pollSeconds: 60`,
which halves the reads. Past that the next step is Cloudflare's paid plan ($5
per month, to confirm at the time). Nothing is charged without RJ choosing it;
on the free plan a reached limit means the service stops until midnight UTC (7
or 8 PM Eastern).

### Preview and Live

Only the preview copy exists until promote. The test page asks for the
service's address, so nothing in the repo depends on it yet; the screens step
writes it into the preview pages. Merging a pull request that changes the
`tracker-service` folder publishes to the preview copy. At promote, a second
Worker and database are created for the live page from the same folder, with
their own invite code, and from then on they are updated only by a promote pull
request.

## Alternatives Considered

The choice of Cloudflare over Apps Script and Supabase is in `mvp.md`,
Alternatives A to C.

### Alternative A: Cloudflare KV (a Simple Key-and-Value Store) Instead of D1

*   **Pros**: Simpler to read and write one value.
*   **Cons**: The free plan allows 1,000 writes a day; ten boats sending a
    position a minute would pass that in under two hours.
*   **Reason for Rejection**: Recommendation: reject. The free write limit does
    not fit tracking.

### Alternative B: Durable Objects (One Small Live Program per Trip)

*   **Pros**: Could push updates to open pages at once.
*   **Cons**: More concepts to learn and test. Positions arrive at most once a
    minute, so pushing shows little that a 30-second read does not.
*   **Reason for Rejection**: Recommendation: reject for the MVP. Worth another
    look when in-app messages are built.

### Alternative C: Send Keys in a Request Header

*   **Pros**: The conventional place for a secret.
*   **Cons**: Makes the browser send an extra pre-check request before reads
    and writes. How long browsers remember the pre-check varies and could
    double the request count.
*   **Reason for Rejection**: Recommendation: reject. Keys in the body are
    equally hidden from address logs and cost no extra requests.

### Alternative D: Ask for "Items Since a Time"

*   **Pros**: No sequence numbers.
*   **Cons**: By device time, items sent late are never delivered. By received
    time, each read scans the whole trip, about 78% of the daily read limit on
    a 10-boat day.
*   **Reason for Rejection**: Recommendation: reject. Sequence numbers deliver
    late items and keep reads small.

### Alternative E: End a Silent Trip Automatically

*   **Pros**: Tidy. No trips left open.
*   **Cons**: Hides the last known position of a boat that may be missing,
    just when it matters.
*   **Reason for Rejection**: Rejected by RJ on Nov 19: sharing stays on until
    the captain turns it off, so a boat in trouble can still be seen.

--------------------------------------------------------------------------------

## Non-Functional Requirements

### Risks and Mitigations

| Risk | What happens | Mitigation | What remains |
| --- | --- | --- | --- |
| Someone floods the service's address with requests | The daily request limit is used up; tracking stops for everyone until midnight UTC | Devices keep their queue; RJ can see the request count in the Cloudflare dashboard | A determined person can do this. Accepted for friends scale; the paid plan removes the daily stop. |
| Invite code leaks | Strangers start trips; the daily cap fills and real captains are refused | 12-character minimum; 50-a-day cap; RJ changes the code in the dashboard | Friends not yet set up need the new invite link. |
| A trip key is misused | Up to 5,000 junk items on that one trip | Per-trip item cap; batch cap | That trip's trail is spoiled. Other trips are unaffected. |
| A trip key is lost (phone wiped) | The trip cannot be ended or deleted by hand | A second device may hold the key; the trip is deleted after 30 days | Followers see the last position and "overdue" until then. RJ can delete it in the dashboard. |
| Device clock is wrong | Times on the trail are wrong; far-future items are refused | 10-minute future limit; the service records its own receive time | A slow clock gives a trail that looks older than it is. |
| Cloudflare is down or the account is suspended | No tracking | The Start trip text still carries the float plan and overdue time | No live tracking during the outage. |
| The daily clean-up fails | Trips kept longer than promised | It runs again the next day; goals say "within a day of" | A longer failure would need RJ to look at the dashboard. |
| The database leaks | Positions, first names, boat names, routes for the kept period | Short retention; keys scrambled; no phone numbers or accounts | That data. |
| Database backups | Deleted trips can be restored from Cloudflare's 7-day point-in-time recovery | Stated in the privacy statement | "Deleted" means gone from the service at once and from backups within 7 more days. |

### Privacy

`privacy.html` is updated in the same pull request. Draft wording, for RJ to
approve in the pull request (the page's attorney review still applies):

*   Short version, replacing "your boat details stay on your phone": "Your boat
    details stay on your device, except the boat name, your first name and your
    route, which are stored with a trip while you share it and for up to 7 days
    after it ends."
*   Service providers, replacing the Google sentence: "Trip positions are
    stored by Google (the current version) or Cloudflare (the preview version
    being tested)."
*   What is stored for a preview trip: "boat name, your first name, the route,
    your planned arrival and overdue time, your positions at the precision your
    device reports, speed, battery level where your device provides it, and
    your check-ins."
*   How long, added after the existing sentence, which gains the opening words
    "In the current version,": "In the preview
    version a trip is deleted 7 days after it ends. A trip that is never ended
    is deleted 30 days after its last update. You can delete a trip yourself
    from the app at any time. Deleted trips remain in our provider's backups
    for up to 7 more days."
*   Deletion by email: "We have no accounts, so to delete a trip by email, send
    us its family link." (RJ scrambles the key from the link with a one-line
    command in the README and deletes the matching trip in the dashboard's
    database console.)
*   The date at the top.

Not added yet, because the screens that do them are not built: the start gate
(no position near the start) and what followers see after arrival. They are
added with the screens.

### Cost

$0. The account is created; no card was requested. The daily clean-up is the
only thing that runs on its own, once a day, at no cost.

### Rollout and Undo

*   No app screen calls the service until the next step. Only the test page
    does.
*   Undo: delete the Worker and the database in the Cloudflare dashboard, and
    revert the pull request.
*   Later database changes are written so the previously published program
    still works with them.

--------------------------------------------------------------------------------

### Additional Resources

*   `docs/designs/mvp.md`: the overall plan.
*   `docs/designs/tracker-service_review_report.md`: review round 1.
*   `tracker/Code.gs`: the tracker this replaces at promote.
*   `privacy.html`: the statement updated in this step.
*   Cloudflare documentation read on Nov 19, 2026: Workers limits; D1 limits
    and pricing; Workers Builds configuration; D1 local development (applying
    database changes in the publish command); protecting against timing
    attacks.

### Future Improvements

*   **AI setup helper** request, with its own daily cap.
*   **In-app messages** between captain and followers.
*   **Text messages** for overdue and arrival, with a timer.
*   **Accounts** that own trips (Phase 2).

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 0. `docs/designs/mvp.md` (Modify)

*   **Type / Scope**: The overall plan.
*   **Proposed Changes**: Already updated in the same commit as this revision
    so the two documents agree: no automatic ending of a silent trip; reads by
    sequence number; 30-day deletion for trips never ended; deletion by email
    uses the family link.

#### 1. `tracker-service/package.json` (Create)

*   **Type / Scope**: Settings for Node and Cloudflare's tool.
*   **Proposed Changes**: `"private": true`, `"type": "module"`, and one
    development dependency, `wrangler`, pinned to the exact current version at
    build time. `package-lock.json` is committed beside it. Scripts: `"test": "node --test test/rules.test.js
    test/keys.test.js"`.

#### 2. `tracker-service/wrangler.jsonc` (Create)

*   **Type / Scope**: Cloudflare settings file.
*   **Proposed Changes**: `name`: `crossing-tracker-preview`; `main`:
    `src/index.js`; `compatibility_date`: the build day; `workers_dev`: true;
    `observability`: disabled; `d1_databases`: one entry with `binding` `DB`,
    `database_name` `crossing-preview`, `database_id` from RJ, `migrations_dir`
    `migrations`; `vars`: `ALLOWED_ORIGINS` =
    `https://rjm0824.github.io`, `DAILY_TRIP_CAP` = `"50"`, `POLL_SECONDS` =
    `"30"`; `triggers.crons`: `["0 8 * * *"]`. The secret `INVITE_CODE` is not
    in this file.

#### 3. `tracker-service/migrations/0001_init.sql` (Create)

*   **Type / Scope**: Database set-up.
*   **Proposed Changes**:
    *   `trips`: `id` INTEGER PRIMARY KEY; `trip_key_hash` TEXT NOT NULL
        UNIQUE; `family_key_hash` TEXT NOT NULL UNIQUE; `boat` TEXT NOT NULL;
        `captain` TEXT NOT NULL; `route_json` TEXT NOT NULL; `planned_arrival`
        INTEGER NOT NULL; `overdue_at` INTEGER NOT NULL; `overdue_set_t`
        INTEGER NOT NULL DEFAULT 0; `status` TEXT NOT NULL DEFAULT
        `'underway'`; `state_t` INTEGER NOT NULL DEFAULT 0; `started_at`
        INTEGER NOT NULL; `ended_at` INTEGER; `end_learned_at` INTEGER;
        `last_json` TEXT; `last_t` INTEGER NOT NULL DEFAULT 0; `last_activity`
        INTEGER NOT NULL; `item_count` INTEGER NOT NULL DEFAULT 0.
    *   `items`: `seq` INTEGER PRIMARY KEY AUTOINCREMENT; `trip_id` INTEGER NOT
        NULL; `item_id` TEXT NOT NULL; `kind` TEXT NOT NULL; `t` INTEGER NOT
        NULL; `lat` REAL; `lon` REAL; `sog` REAL; `bat` INTEGER; `value` TEXT;
        `label` TEXT; `recv_t` INTEGER NOT NULL; UNIQUE (`trip_id`,
        `item_id`); INDEX on (`trip_id`, `seq`).
    *   `counters`: `day` TEXT PRIMARY KEY; `n` INTEGER NOT NULL.

#### 4. `tracker-service/src/keys.js` (Create)

*   **Type / Scope**: Key helpers, usable in the Worker and in Node.
*   **Proposed Changes**: `newKey()` returns 16 random bytes as 32 hex
    characters. `async hashKey(text)` returns the SHA-256 of the text as hex.
    `async sameSecret(a, b)` hashes both and compares the two hashes character
    by character without stopping early.

#### 5. `tracker-service/src/rules.js` (Create)

*   **Type / Scope**: Pure functions with no database or network use.
*   **Proposed Changes**:
    *   `cleanText(value, max)`: string or null.
    *   `validateStart(body, now)`: `{ ok, fields }` or `{ error }`.
    *   `checkItem(item, trip, now)`: `{ ok, row }` or `{ refused: why }`.
    *   `applyItems(trip, acceptedItems, now)`: the changed trip fields after
        applying state events in device-time order and updating the last
        position, last activity and item count.
    *   `shapeRead(trip, items, now, pollSeconds)`: the read answer for
        underway, recently ended, or closed.
    *   `capAllows(countAfterIncrement, cap)`: true or false.
    *   `cleanupCutoffs(now)`: `{ endedBefore, idleBefore, countersBefore }`.

#### 6. `tracker-service/src/index.js` (Create)

*   **Type / Scope**: The Worker.
*   **Proposed Changes**:
    *   `fetch` handler: answers the five POST addresses above; anything else
        is 404. Reads the body as text (refusing over 64 KB), parses JSON,
        calls the rules, runs the database statements, and returns JSON with
        `Access-Control-Allow-Origin` set to the caller's origin when it is in
        `ALLOWED_ORIGINS` (a comma-separated list).
    *   Start: as written under "Settled Details" below.
    *   Add: as written under "Settled Details" below.
    *   Read: look up the trip by family key hash; select items with `seq`
        greater than `after`, ordered by `seq`, limit 501 (the extra one sets
        `more`); shape the answer.
    *   New link: replace `family_key_hash`.
    *   Delete: in one batched call delete the trip's items, then the trip.
    *   `scheduled` handler: using `cleanupCutoffs`, delete items of the trips
        to remove, then the trips, then old counters, in one batched call.

#### 7. `tracker-service/test/rules.test.js` and `test/keys.test.js` (Create)

*   **Type / Scope**: Automated checks with Node's built-in test runner.
*   **Proposed Changes**: At least one accepted and one refused case for every
    bullet under "Checking what arrives" and "Status", and for `capAllows` and
    `cleanupCutoffs`. Named cases include: a late "ended" sets the end time in
    the past; a second "ended" does not restart the 2-hour window; "resumed"
    after "ended" reopens; an older "overdue" arriving after a newer one
    changes nothing; a silent trip three days past its overdue time still
    returns `last` and `overdue: true`; a read within 2 hours of learning of
    the end has no positions or route; after 2 hours it is `closed`. For keys:
    two new keys differ; the same text hashes the same; `sameSecret` is true
    only for equal text.

#### 8. `tracker-service/test/local-check.mjs` (Create)

*   **Type / Scope**: A script the build session runs against the service
    running locally. Not run by RJ.
*   **Proposed Changes**: Starts a trip, adds items, sends the same batch
    twice, sends a late batch and confirms a reader holding an older sequence
    number receives it, reads, ends, reads again, replaces the link and
    confirms the old key gets 404, starts trips until the cap answers, deletes,
    triggers the clean-up, and prints the rows-read count the database reports
    for an incremental read. Exits with an error if any check fails.

#### 9. `.gitignore` (Create, at the repo root)

*   **Type / Scope**: Tells Git which files never to add.
*   **Proposed Changes**: `node_modules/`, `.wrangler/`, `.dev.vars`. The
    local invite code used for testing lives in `.dev.vars` and must never be
    committed.

#### 10. `next/tracker-test.html` (Create)

*   **Type / Scope**: A plain test page in the preview for RJ, removed at
    promote. It has the PREVIEW banner, `<meta name="robots"
    content="noindex">`, and no link from the app.
*   **Proposed Changes**: Two boxes: the service's address and the invite code
    (both kept only while the page is open). One button, "Run all checks". It
    runs, in order: start a trip; add a made-up position off Palm Beach; add a
    check-in; send the same batch twice and expect `had`; read and expect the
    position; add a late-dated position and expect a second read to return it;
    change the overdue time to one minute ago and expect `overdue: true`; end
    the trip as arrived and expect no positions in the next read; replace the
    family link and expect the old key to get `not_found`; delete the trip.
    Each line shows a plain-words description and PASS or FAIL. All text from
    the service is shown with `textContent`.

#### 11. `privacy.html` (Modify)

*   **Type / Scope**: Privacy statement.
*   **Proposed Changes**: The wording in "Privacy" above.

#### 12. `tracker-service/README.md` (Create)

*   **Type / Scope**: Plain-words notes for RJ.
*   **Proposed Changes**: What the folder is; RJ's steps below; how to change
    the invite code; how to see the request count; how to delete one trip by
    hand; how to undo everything.

### Settled Details

These remove choices a builder would otherwise have to make.

**Field names.** The rules functions take and return a `trip` object whose
fields are the database column names.

**Start, in order.** Validate the body. Compare the invite code. Then run:

```sql
INSERT INTO counters(day, n) VALUES(?, 1)
ON CONFLICT(day) DO UPDATE SET n = n + 1 RETURNING n;
```

`day` is the UTC date as `YYYY-MM-DD`. If `n` is over the cap, answer `cap`.
Otherwise insert the trip. A trip insert that fails leaves the count raised;
that is accepted.

**Add, in three database calls.**

1.  Select the trip by `trip_key_hash`.
2.  One batched call with one statement per valid item: `INSERT OR IGNORE INTO
    items (…) VALUES (…)`. Each statement's result reports how many rows it
    changed: 1 means `stored`, 0 means `had`. (If the build finds that count is
    not reported per statement, use `INSERT OR IGNORE … RETURNING seq`, which
    returns a row only when stored.)
3.  One update of the trip row that cannot lose a concurrent change, because
    each part guards itself:

```sql
UPDATE trips SET
  item_count    = item_count + ?1,
  last_activity = ?2,
  last_json     = CASE WHEN ?3 > last_t THEN ?4 ELSE last_json END,
  last_t        = MAX(last_t, ?3),
  overdue_at    = CASE WHEN ?5 > overdue_set_t THEN ?6 ELSE overdue_at END,
  overdue_set_t = MAX(overdue_set_t, ?5),
  status         = CASE WHEN ?7 > state_t THEN ?8  ELSE status END,
  ended_at       = CASE WHEN ?7 > state_t THEN ?9  ELSE ended_at END,
  end_learned_at = CASE WHEN ?7 > state_t THEN ?10 ELSE end_learned_at END,
  state_t        = MAX(state_t, ?7)
WHERE id = ?11;
```

`?1` is the number of items newly stored. `?3` to `?10` come from
`applyItems`, which is given every valid item in the request and returns 0 for
a time when there is nothing of that sort to apply. For `ended`, `?10` is the
existing `end_learned_at` if the trip is already ended, otherwise now. For
`resumed`, `?9` and `?10` are null. `last_activity` is set on every Add that
reaches this step.

**Clean-up, one batched call.**

```sql
DELETE FROM items WHERE trip_id IN (SELECT id FROM trips
  WHERE (status <> 'underway' AND end_learned_at < ?1)
     OR (status =  'underway' AND last_activity  < ?2));
DELETE FROM trips
  WHERE (status <> 'underway' AND end_learned_at < ?1)
     OR (status =  'underway' AND last_activity  < ?2);
DELETE FROM counters WHERE day < ?3;
```

`?1` is now minus 7 days, `?2` is now minus 30 days, `?3` is the UTC date 7
days ago as `YYYY-MM-DD`.

**Running locally.** A `.dev.vars` file (never committed) sets `INVITE_CODE`,
`ALLOWED_ORIGINS` to `https://rjm0824.github.io,http://localhost:8788`,
`DAILY_TRIP_CAP` to `3` and `DEBUG_META` to `1`. With `DEBUG_META` on, every
answer also carries `"debug": { "rowsRead": n, "rowsWritten": n }` from the
database's own report; it is off in the published copy. `local-check.mjs` takes
the service address and invite code from the environment variables
`TRACKER_URL` and `INVITE_CODE`. To test clean-up it backdates rows with `npx
wrangler d1 execute DB --local --command "UPDATE trips SET …"` and then calls
the local timer address that `--test-scheduled` provides. The test page is
served locally with `python3 -m http.server 8788` from the repo root.

**Test times.** The test page and `local-check.mjs` base item times on the
`startedAt` the service returned, not on the device clock. The "late" position
is dated 5 minutes before `startedAt`, inside the allowed 10.

**Processing time.** Measured after publishing, from the Worker's processing
time figures in the Cloudflare dashboard, by running the local check's
100-item batch against the preview copy. If 100 does not fit in 10 ms, the cap
is lowered to 50 by pull request; devices already handle `too_many` by halving.
Result (Nov 20, 2026, Q1 closed): P50 2.37 ms, P99 5.69 ms including a
100-position batch, so the cap stays at 100.

**Versions.** Node 20 or later. `package-lock.json` is created by `npm
install` and is committed, so Cloudflare's publish uses the same tool
versions. The `wrangler` version and the compatibility date are recorded in
the pull request description.

**Test page tidy-up.** If a check fails part-way, the page still deletes its
test trip at the end.

### Build Phases

Each phase leaves the repo in a working state.

1.  `package.json`, `.gitignore`, `keys.js`, `rules.js` and their tests. Check:
    `npm test` passes.
2.  `wrangler.jsonc`, the database file, `index.js`, `local-check.mjs`. Check:
    the service runs locally (`npx wrangler d1 migrations apply DB --local`,
    then `npx wrangler dev --test-scheduled`) and `local-check.mjs` passes.
    The processing time for a 100-item batch is noted (Q1).
3.  `tracker-test.html`, `privacy.html`, `README.md`. Check: the page loads at
    phone and iPad widths and passes against the local service.
4.  RJ's steps, then the test page against the published preview copy.

### RJ's Steps (Guided, One at a Time)

**Before the pull request is finished (about 5 minutes):**

1.  In the Cloudflare dashboard, create a D1 database named
    `crossing-preview`.
2.  Copy its Database ID to Claude. It is not a secret.

**When the pull request is merged (about 10 minutes):**

3.  In Workers and Pages, create an application by importing the GitHub
    repository `rjm0824/crossing`. Name it exactly `crossing-tracker-preview`.
    Root directory: `tracker-service`. Deploy command: `npx wrangler d1
    migrations apply DB --remote && npx wrangler deploy`. Build watch path:
    `tracker-service/*`.
4.  In the Worker's Settings, under Variables and Secrets, add a secret named
    `INVITE_CODE` with a code of at least 12 characters. Save it in the
    password manager.
5.  Copy the Worker's address (it ends in `workers.dev`).

**Then (about 5 minutes):**

6.  Open `https://rjm0824.github.io/crossing/next/tracker-test.html`, paste the
    address and the invite code, and tap "Run all checks".

**As done on Nov 19, 2026:** Cloudflare's setup form had no Root directory
box, so the folder change went into the deploy command instead: `cd
tracker-service && npm ci && npx wrangler d1 migrations apply DB --remote &&
npx wrangler deploy`, with Root directory left empty. The secret was added as
Production only, with "Secret" ticked. All 10 test-page checks passed on RJ's
iPhone against `https://crossing-tracker-preview.rj-2a3.workers.dev`.

**If step 3's publish fails on the database change:** open the database's
Console in the dashboard, paste the contents of `0001_init.sql`, run it, set
the deploy command to `npx wrangler deploy`, and retry. Claude walks RJ through
it.

### Verification Plan

*   **Compilation/Build**: None; plain JavaScript.
*   **Unit Tests**: `npm test` in `tracker-service/`.
*   **Static Analysis & Linting**: `node --check` on each file in `src/`.
*   **Test Coverage Requirement**: As listed under file 7.
*   **E2E/Integration**: `local-check.mjs` against the local service before the
    pull request. After merge, RJ's "Run all checks". Not testable before
    merge: the published copy itself; the Cloudflare timer on its real
    schedule (checked the next day in the dashboard); iPhone Safari against the
    published copy.

--------------------------------------------------------------------------------

*Drafted with EGM*

## R1 change (Dec 16, 2026): trip type, Left at, new destination, replaced link

From `live-family.md` revision 3, decision R1 (RJ, Dec 7). The freeze is
lifted for this one change only. Database: `migrations/0002_trip_type_dest.sql`
adds six columns with defaults, so the published program and every client
(`next/`, `beta/`) keep working unchanged.

*   **Start** takes optional `type` (`crossing`, the default, or `track`) and
    `leftAt` (whole ms, no earlier than 12 hours ago, not in the future;
    display only). A `track` trip may have 0 to 30 route points.
*   **New item kinds:** `dest` (`lat`, `lon`, `label` = place name, up to 40
    characters; counts toward the 5,000-item cap) and `replaced` (`value` =
    the new trip's family key, 32 hex characters; not capped). The newest of
    each by device time wins, as for `overdue`.
*   **Read** adds, only when set: `type: 'track'`, `leftAt`, `newDest`
    (`{ name, lat, lon, t }`). Ended answers (within the 2-hour window) carry
    the same three, and a stopped trip also carries `replacedBy`. Still no
    position after a trip ends. The old `dest` text field is unchanged.
*   **Publishing:** merging the pull request republishes the preview copy;
    the deploy command already applies new migrations first. Nothing for RJ
    to run by hand, unless the publish fails (README: paste the migration
    into the database console, then retry).

## R2 change (Dec 16, 2026): hand-over by 6-digit code

RJ's decision (Dec 16, 2:44 AM): moving a running trip to the captain's other
device uses a short code typed on that device, not a link. A link carries the
trip key and can leak through history, iCloud tabs, the clipboard or a text
thread; a code can't be forwarded by accident and dies in 10 minutes.
Merging this pull request lifts the crossing freeze on the tracker service for
this change only. Database: `migrations/0003_handover_codes.sql` adds two
new tables; nothing existing changes.

*   **`POST /v1/handover-code`** `{ tripKey, payload }`: the trip must be
    underway (else 409 `ended`). `payload` is the first device's hand-over
    details as text, up to 2,000 characters (trip and family keys, times,
    start point, names; never the home port). Answers `{ code, expiresAt }`:
    6 random digits, good once, for 10 minutes. One code per trip: a new one
    replaces the old.
*   **`POST /v1/pickup`** `{ code }` (spaces allowed): answers `{ payload }`
    and deletes the code. Unknown, used or expired: 404 `code`. Trip ended:
    409 `ended`. Ten wrong codes from one network address in a 10-minute
    window: 429 `slow` until the next window.
*   **Guessing:** 1,000,000 codes, few alive at once, 10 tries per address per
    10 minutes.
*   **What is stored:** the payload, which includes the trip key, sits in the
    database for at most 10 minutes (deleted on use, on a new code, at expiry
    by the next request or the daily clean-up). Wrong tries keep only a
    scrambled network address and a count for about 20 minutes.
*   **Client:** "Continue on another device" shows the code (step 1) and "Stop
    tracking on this device" (step 2). The other device taps "Pick up a trip
    from my other device" on Live and types it. The old `#cont=` link is now
    only used inside the app (to open the right direction's page).
*   **Cost:** $0. A handful of extra rows per hand-over on the free tier.

## Setting change (Dec 16, 2026): family pages check every 10 seconds

RJ, 3:40 AM: the family link felt slow. `POLL_SECONDS` goes from 30 to 10
(`wrangler.jsonc`; the code default too). The family page already refuses
anything under 10 seconds. Ended trips still say 300. Cost: one watcher for
an 8-hour trip is about 2,900 reads, well inside the free plan ($0). This
also applies to family pages opened from `next/` and the live page, because
they take the number from the tracker. No code change there.
