# Save a trip as a route

*   **Status:** Approved by RJ, Dec 28 (revision 3; rewritten after review round 1, then corrected after a second simplicity check). Nothing here is built yet, except the three fixes in build 1.
*   **Date:** 2026-12-28
*   **Decisions by:** RJ, Dec 23 and 28, 2026. The full record is in `real-trips-as-routes_review_report.md`.
*   **Build plan:** `docs/superpowers/plans/2026-12-28-save-a-trip-as-a-route.md`.

Planning aid, not for navigation. The captain decides.

## What this is

After a real trip, the captain can turn the track the boat ran into a saved route, and use it again from the Where to sheet. RJ's reason, for fishing days too: "The benefit is not the beginning and end point, but the route itself is where they caught fish, etc."

**Goals**

*   Save a crossing as a clean line to follow again.
*   Save a day out with its loops and fishing spots.
*   Keep all of it on the phone, and ask before any private part is sent.

**Not in this design**

*   Sharing routes with other captains. Parked until the rest of the features are built and Crossing is a phone app.
*   A "Mark this spot" button on Live. It comes later, with its own design.
*   Recording while the phone is locked. That needs the phone app.

## Words used here

*   **Shared track:** the positions followers get, about one a minute. My Trips keeps up to 400 of them.
*   **Closer track:** a new, more detailed track that stays on the phone.
*   **Line:** the route's normal line. Live, Plan and followers use it, as for any route.
*   **Looped line:** a second line with the loops kept, only on a one-way route whose captain kept them. Only the captain's own map draws it.
*   **Check points:** a route's 2 to 30 named points, where the app checks weather.
*   **Spot:** a place the boat stayed slow. Kept in its own list, never as a check point.
*   **Round trip:** any route whose start and finish are within 1 nm of each other. The app works this out from the ends each time; it isn't a saved mark, so a copied or loaded route can't lose it.
*   **Dock end:** a start or finish inside the captain's home port circle. With no home port set, the app can't tell, so both ends count.

## What the captain sees

### 1. The question

When a real trip ends, the Trip ended screen asks **"Save this run as a route?"** with **Save as a route** and **Not now**. It asks after every real trip, fishing days included, and never after a practice run.

*   The same button is on each past trip in My Trips, so "Not now" isn't final. My Trips keeps the last 30 trips.
*   Once a trip is saved as a route, the button reads "Saved as a route", so it can't be saved twice by accident. Deleting that route brings the button back.
*   With fewer than two usable positions, there is no question and no button.

### 2. The preview

A map with the line, the check points and any spots, plus the distance and the time at cruise speed. The "Planning aid, not for navigation" line shows here too.

*   **Name:** starts as "[date] [Start] to [Finish]", for example "Aug 14 Palm Beach to Green Turtle". The date is first because names are cut at 30 characters. A round trip starts as "[date] day out".
*   **Start and finish names:** the nearest known place within 1 nm, otherwise "Start" and "Finish". Known places are the points of ready-made routes, then named points in the captain's own routes. The app's own automatic names ("Mile 15", "Route changed here", "Start", "Finish") are skipped. Both can be changed.
*   **One switch, "Keep loops and mark slow spots":** on for Just tracking, off for a Crossing. Flipping it redraws the map. Trips saved before this ships have no trip type, so it starts off.
*   **Spots:** each can be renamed or removed.
*   **Notes, only when true:**
    *   "Nothing was recorded for [18 min] here, so the line is straight." The stretch is drawn dashed.
    *   "Recorded about once a minute, so the line may cut corners."
    *   "Starts and ends outside your Hide my home circle."

**Save** adds it to My routes as **"Your route, from your trip on [date]. Not checked by Crossing."** At 50 saved routes, or with storage full, the existing messages show and nothing is lost.

### 3. Using it later

| The route | How it runs |
|---|---|
| **Goes somewhere** (ends more than 1 nm apart) | As a Crossing, like any saved route. If loops were kept, the looped line and spots also show on the captain's own map |
| **Round trip** | As Just tracking. The line, loops and spots show on the captain's own map only. Followers see the boat and "back by", with no planned line, miles left or arrival time |

A round trip never uses the Crossing start and arrival rules. Those need two different ends: with one dock as both, the app could say "arrived" as the boat leaves.

*   Picking a round trip on Live switches it to Just tracking, says so, and the trip remembers which route to draw.
*   Picking one during a Crossing is refused: "This route starts and ends in the same place. Use it with Just tracking."
*   The same check covers loaded and drawn round trips, which have this problem today.
*   Just tracking needs a home port today, and that stays true here.

"Change points" is hidden for these routes, because it would replace the real line with straight legs. Rename and Delete stay.

### 4. The question before sending

Two things send part of a route to other people: running it as a Crossing (or changing to it mid-trip), and Share my setup. Before either one, if a route made from a trip has spots or a dock end, the app asks:

> **This route has 2 fishing spots and starts at your dock.**
> Leave them out · Include them

*   **Leave them out** is already picked. The question names only what the route has.
*   **Left out:** no spots are sent, and the line and points near a dock end are cut (the home port circle, or 500 yards with no home port). The new first point is called "Start".
*   **The answer lasts the whole trip.** A later route change uses the same cut, and a dock end that was left out isn't offered under Change destination.
*   **Included:** spots go as named points, in route order, up to the 30-point limit. Followers' miles left may read a little high, because their page adds up the distance through every point.
*   The looped line is never sent either way.
*   With Hide my home on **and** a home port set, the dock is already cut from a Crossing, so the question covers spots only.

**Files the captain makes** are theirs to share, so the app doesn't ask, but it says what is inside. Save a copy, the Plan page's GPX button and the float plan include the dock end. None of them includes spots or the looped line; a round trip's own line does show its loops. Back up my setup holds the route's check points, so its text changes to say that can include your dock.

This covers the *planned* route. During a trip followers still see where the boat goes, and Hide my home still decides whether that includes the dock. Zigzags that never cross themselves also stay in the line, so a planned line can still hint at where someone fished.

## How it works

### The closer track

*   **When:** real trips only, under exactly the same rule as shared positions. If Hide my home stops a position from being shared, it stops this too.
*   **What:** a point when 10 seconds have passed and the boat has moved at least 20 yards. If it hasn't moved, the last point's "stayed until" time is updated instead. So a stop reads as a stop, and a gap means nothing was recorded.
*   **Where:** its own saved item, `cx:beta:finetrack`, tied to the trip's id. It is held in memory and written about once a minute, and when the page is hidden. It never goes in the shared track or the send queue.
*   **Limit:** 6,000 points, about 16 hours of steady running. Past that, every other point in the older half is dropped, so slow stretches there can still be found.
*   **At trip end:** the app finds the stops and slow spots, thins the line to 1,000 points with `RouteLine.thin`, packs it, and keeps it with the past trip. Then it deletes the working copy. A resumed trip keeps adding to it, so the working copy is deleted only once Resume is no longer offered (10 minutes) or a new trip starts.
*   **If storage is full:** the closer track is dropped first. It must never block a family update or the past trip itself.
*   **Second device:** the closer track isn't handed over. The device that hands the trip on deletes its part; the one that ends the trip keeps what it recorded.
*   **Delete:** deleting a past trip also deletes the working copy, and the trip can't come back. Today a deleted trip can reappear until a new one starts, because Live still holds it. Build 3 fixes that.

A trip with no closer track (an older one, or one dropped for space) uses the shared track instead.

### Cleaning the line

1.  Drop bad fixes, as My Trips does today.
2.  Drop points recorded while sitting still.
3.  **One-way trip:** cut out every loop. That is the route's line. With the switch on, the version with loops is kept too, as the looped line.
4.  **Round trip:** the line keeps its loops if the switch is on. If it is off, only loops under 0.5 nm around are cut. Cutting every loop could erase the whole day, because a boat often crosses its own track near the dock.
5.  Thin to at most 1,000 points.

A loop is cut only where the track crosses itself, joining the line at that crossing. So the line still runs only where the boat ran, and check points stay in order.

### Slow spots

*   **Slow** means under 4 knots, averaged over 5 minutes, for 15 minutes or more. A burst of up to 2 minutes, such as repositioning, doesn't break it.
*   The spot goes **where the slow stretch began**, so a drift is marked where it started.
*   Spots within 0.25 nm of each other become one, with their times added.
*   None are marked inside the home port circle or within 500 yards of the start or finish.
*   They are named "Slow spot, 45 min".

Trolling is usually faster than 4 knots, so it isn't marked, but its loops stay on the map. Bridge waits and fuel docks do get marked, and the captain can remove them. Spots need times, so an older trip can't have any; the switch then only keeps loops.

### Check points

Picked from the route's line alone: the start, the finish, and 1 to 8 "Mile N" points between them, about every 15 nm on shorter runs, with Gulf Stream ticks. The ends are named afterwards. Spots stay out of this list, because one named point would switch off the "Mile N" points and leave gaps in the weather check.

### What is saved

| Where | Added |
|---|---|
| Past trip | trip type, closer line (packed), spots, gaps, the id of the route made from it |
| Saved route | `source: 'trip'`, trip id and date, spots, gaps, and the looped line in its own field |

The route's existing `line` field is what the app sends today, so it never holds a one-way route's loops. Only the captain's map reads the new field, and draws it as its own layer.

**Size (estimates):** a closer line is about 6 KB, so 30 past trips add about 180 KB. The working copy can reach a few hundred KB on a very long day. RJ's iPhone measured about 5.2 million characters of space on Dec 20, for everything the app saves.

**Not backed up:** Back up my setup carries only the check points of the route in use. The lines and spots are lost if the phone's data for the app is cleared. The preview's Save message says "Saved on this phone only."

## Privacy

Nothing new is sent on its own. In the same pull requests, `privacy.html` says:

*   During a real trip, a closer track stays on your device and follows Hide my home. A shortened copy is kept with the past trip. Deleting the past trip deletes it.
*   You can save a trip as a route, with spots where the boat was slow, on your device only. Before any of those spots or your dock are sent, the app asks.
*   Weather checks send the route's check points to the weather service, as for any route. With Radar on, a few points along the line, rounded to about half a mile, go too. Spots and the looped line are not sent.

Deleting a past trip does not delete a route made from it, and the delete button says so.

## Other ways we looked at

| Choice | Instead of | Why |
|---|---|---|
| Ask after every trip (RJ) | A button only, or saving every trip | You don't forget, and you still choose |
| Closer track on the phone | Sending more often | Follows bends without more data or tracker load |
| Round trips as Just tracking (RJ) | Teaching Crossing to run loops | Leaves the rules real crossings depend on alone |
| Ask before sending (RJ) | Always private | You can share a spot when you want to |
| Spots in their own list | Spots as check points | Can't be sent by accident, and keeps the weather points |

## Risks and limits

*   **Screen off means no recording**, as today. Long gaps are drawn dashed.
*   **Battery and memory** haven't been measured on a real iPhone. RJ checks both on the water with build 3, before build 4 relies on it.
*   **It isn't a checked route.** Depth, tide and markers change. The label says so.
*   **The numbers are first guesses:** 10 seconds, 20 yards, 0.5 nm, 15 minutes. (Under 4 knots is RJ's.) They sit together in one place in the code, so they are easy to change after a real day.

## Building it

Each step is its own pull request in `beta/`, tested at 390 px and iPad size, and on a page that already ran and ended a trip.

1.  **Three fixes.** Whole trips in My Trips, and the Hide my home gap. Built: pull request 110 in this repo.
2.  **This design and the build plan.** Documents only.
3.  **Closer track.** Recording, trip type, spots found at trip end, `privacy.html`. The only visible change is a better line in "View track".
4.  **Save as a route.** The question, the button, the preview, running one-way routes, the ask before sending, and the corrected Back up wording. The ask ships here, not later, so no route with spots can be sent without it.
5.  **Run round trips.** The line and spots on the captain's map in Just tracking. Build 4 already refuses to run a round trip as a Crossing, so until this ships one can be saved and viewed only.

Leg chaining is build 6, with its own design.

## Open questions

None block the build plan. These are Claude's choices for RJ to change if they look wrong:

1.  A round trip means the ends are within 1 nm.
2.  A one-way route's loops are never sent to followers, even when spots are included.
3.  Slow stretches near the start, the finish and home aren't marked.
