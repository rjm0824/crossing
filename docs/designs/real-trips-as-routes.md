# Real trips as routes (draft for RJ)

Status: **draft, written overnight Dec 21, 2026 (Claude, midnight run).** Nothing is built. RJ answered every question on Dec 23. The fresh-reviewer review ran the same day (`real-trips-as-routes_review_report.md`): not ready for a build plan yet. Next: RJ's decisions D1 to D4 in that report, then a rewrite.

Planning aid, not for navigation. The captain decides.

## What this is

After a real trip, the captain can turn the track the boat actually ran into a route with one tap, then use it next time from the Where to sheet. This is the "our captains' real trips" source RJ called a must (Dec 20). A run you've made is the best route you have, and it costs nothing to collect.

There are two parts, and only the first is proposed for building now:

1. **Save my trip as a route (on this phone only).** Nothing new leaves the phone.
2. **Later: share a trip's route with Crossing (opt-in).** This would be a source of ready-made routes for other captains. It needs a privacy and legal review (Joey) and its own design.

## What the app already has

- **My Trips keeps finished trips.** When a real trip ends (not a practice run), My Trips saves a summary and a simplified track of the positions that were shared, on the phone only (`beta/js/mytrips.js`, `capture()`): up to 400 points, 4 decimals (about 10 m). The past trip's "View track" button draws it.
- **My routes stores routes** (`beta/js/my-routes.js`): up to 50 routes, each with a line of up to 1,000 points and up to 30 check points. It already makes check points from a loaded `.gpx` track (`RouteLine.pickCheckPoints`: named ends, then about every 15 nm, Gulf Stream ticks).
- **Hide my home:** a trip with Hide my home on never recorded positions inside the circle round the start and the home port. So the saved track already starts and ends outside that circle.

## Part 1: "Save as a route"

**Where (RJ, Dec 23: option B):** when a real trip ends, the Trip ended screen asks **"Save this run as a route?"** with **Save as a route** and **Not now**. It never asks after a practice run.

**Added by Claude, told to RJ Dec 23 (no objection so far):** the same **Save as a route** button also sits on each past trip in My Trips, next to "View track", so "Not now" isn't final and trips already saved can be used.

**What happens:**
1. The app takes the past trip's track. Bad fixes were already dropped when the trip was saved.
2. It cleans it up. The trip type sets how (RJ, Dec 23), and one switch in the preview, **"Keep loops and mark slow spots"**, overrides it:
   - **Crossing (switch off):** removes points closer than about 20 yards to the previous one (time stopped at the fuel dock), and any loop back on itself shorter than about 0.5 nm, for example circling while waiting for a bridge. No spots are marked.
   - **Just tracking (switch on):** keeps the loops, drops only points recorded while sitting still, and marks each place the boat stayed slow for about 15 minutes or more as a point ("Slow spot, 45 min") the captain can rename or remove.
   - Either way it thins the line to at most 1,000 points. The original track stays in My Trips.
3. It picks check points the same way as a loaded route file: the start and finish, then about every 15 nm, plus Gulf Stream ticks.
4. It names the ends:
   - the start gets the trip's start name if the trip used a route (for example "Palm Beach Inlet");
   - otherwise "Start" and "Finish";
   - **the nearest known point within 1 nm** (for example "Green Turtle Cay") if there is one: ready-made routes' points, then named points in the captain's own saved routes. It is a suggestion; the captain can change it in the preview (RJ, Dec 23).
5. It shows the same preview as Where to: the map, distance, time at cruise speed, and the check points. The captain names it; the default is "[Start] to [Finish], [date]".
6. **Save** adds it to My routes with `source: 'trip'`. Under it the sheet says **"Your route, from your trip on [date]. Not checked by Crossing."**

**A closer track, on this phone only (RJ, Dec 23: question 2b, option A).** While a real trip runs, the phone also saves a point about every 10 seconds while moving (about 140 yards apart at 25 knots). "Save as a route" uses it. It is never sent: family still get one position a minute.
- It follows Hide my home exactly as shared positions do: nothing is saved inside the circle when it's on.
- It only records while the app is open on screen, as today. The preview points out big gaps, where the line is straight only because nothing was recorded.
- Trips from before this ships have only the one-a-minute track; the preview says so.
- For the review to settle: where it is stored, its size limit, how long it is kept, and battery use on a real iPhone.

**Hide my home:** if the trip had it on, the line already starts and ends outside the circle. The route then starts a little way out, and the preview says: "Starts and ends outside your Hide my home circle, as the trip was shared." If it was off, the line goes all the way to the dock. That's fine, because it stays on the phone.

**Storage:** about 15 KB per route, so 50 routes is about 750 KB. That is inside the 1.2 MB routes budget measured on RJ's iPhone (Dec 20).

**Privacy:** nothing new is sent. The closer track is new data kept on the phone, so `privacy.html` says so in the same pull request, plus: "You can save a past trip's track as a route in My routes, on your device only." Share my setup already sends a route's check points only if you share it, as today.

### Options for the button

| Option | What it is | For | Against |
|---|---|---|---|
| A. A button on each past trip (Claude's recommendation) | "Save as a route" in My Trips | You choose; no surprise routes | One tap more |
| **B. Ask at the end of every trip (RJ's choice, Dec 23)** | "Save this run as a route?" on the Ended screen | You don't forget | Another question at the dock, every time, on every fishing trip |
| C. Save every trip automatically | Each real trip becomes a route | No taps | Fills My routes (50 max) with fishing runs |

**Decided: B** (RJ, Dec 23, 2026).

## Part 2 (later, own design): sharing real trips with Crossing

**Parked (RJ, Dec 23, 2026)** until the rest of the features are built and Crossing has moved to the phone app.

The idea: a captain opts in to send a finished crossing's cleaned route to Crossing, where it waits in `docs/route-review/` until RJ checks it. Then it can become a ready-made route stamped "Captain-checked: run on a real crossing, [date]", like Abaco.

This needs, before any design:
- **Joey (legal):** consent wording, who owns a shared route, and whether we can use it in a paid version;
- a clear opt-in that is off by default, with the start and end trimmed (always, whatever the Hide my home setting);
- a way to remove a shared route later;
- the tracker (or a separate inbox) to receive it, with an RJ-approved cost.

None of that is in Part 1.

## Questions for RJ (all answered Dec 23, 2026)

1. **Button:** answered Dec 23: **B, ask at the end of every trip.**
2. **Clean-up:** answered Dec 23: **tidy the track** (drop stops and short loops). The original stays in My Trips.
   - **2b. Added and answered Dec 23: a closer track, kept on the phone only.** The question was how closely the line follows the boat. Live records a position about once a minute while moving (`recordEveryMs`, `beta/js/trip-events.js`), about 800 yards apart at 25 knots, and My Trips then keeps at most 400 by dropping every nth one. In the Intracoastal the straight lines between points can cut a bend or land. Options: a closer track kept on the phone only; leave it and say so on the preview; or record and send more often for everyone.
3. **Names:** answered Dec 23: **suggest the nearest known name within 1 nm**, changeable in the preview.
4. **Just tracking trips and round trips:** answered Dec 23: **ask after every real trip, fishing days and round trips included.** RJ: "The benefit is not the beginning and end point, but the route itself is where they caught fish, etc."
   - So a route that starts and finishes in the same place must work: arrival, "nearer the start" and direction rules assume two different ends today. The review must settle this.
   - **4b. Fishing spots:** answered Dec 23: **mark slow spots automatically** (slow for about 15 minutes or more) as points the captain can rename or remove. A "Mark this spot" button on Live is a later feature with its own design. Proposed: spots are left out of what followers and Share my setup receive unless the captain includes them.
   - **4c. Answered Dec 23 (RJ's idea): the trip type sets the clean-up, with a switch to override it.**
     - *Just tracking* (a day out, no route in mind): keep the loops, mark slow spots, drop only the points recorded while sitting still.
     - *Crossing* (a trip on a route): tidy stops and short loops, mark no spots.
     - One switch in the preview, "Keep loops and mark slow spots", starts on or off by trip type and can be flipped for the exceptions.
     - `capture()` in `beta/js/mytrips.js` does not save the trip type today, so it must start to. For older past trips the switch starts off.
5. **Part 2:** answered Dec 23: **park all of it**, the question to Joey included, and pick it back up once the rest of the features are built and we have moved to the phone app.

## Build size (Part 1)

About one evening of building and one pull request in beta:
- a pure function `tripToRoute(pastTrip, options)` with unit tests;
- the button and preview, reusing the Where to preview;
- screen tests at phone and iPad sizes and on a page that already ran and ended a trip;
- `privacy.html`, the version bump and a fresh review.
