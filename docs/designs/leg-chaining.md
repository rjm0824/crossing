# Leg chaining (short design note, draft for RJ)

Status: **draft, written overnight Dec 21, 2026 (Claude, midnight run).** It's a note to agree the idea before a full design. Nothing is built. The routes design (`docs/designs/routes.md`, decision D3) put this in the next phase.

Planning aid, not for navigation. The captain decides.

## The idea, in one picture

Today every ready-made route is one whole piece: Palm Beach → Green Turtle. Leg chaining cuts routes into **legs** between well-known **places**, like train lines between stations, and joins them as needed:

```
Palm Beach Inlet ── Memory Rock ── Great Sale ── Green Turtle Cay
                         │
                     West End
Port Everglades ── Bimini
Government Cut ───┘
```

Pick **From: Palm Beach**, **To: West End**, and the app joins Palm Beach → Memory Rock → West End. Pick **To: Green Turtle, stopping at West End**, and it joins Palm Beach → Memory Rock → West End → (back to the main line) → Green Turtle. Each leg is checked once by a captain, and every route built from it is checked too.

## Why it's worth it

- **Many trips from a few checks.** 10 checked legs can make dozens of trips; each whole route needs its own check.
- **"Add a stop" becomes easy.** That's your Spanish or West End question from Dec 21. A stop on the network is a real checked route, not just a direct line.
- **Alfi's chart routes fit naturally.** Alfi makes legs between places, you check legs, and the network grows.
- **The mid-trip route change (step 5) already handles it:** a chained route is just a route.

## How it would work

- **Places:** each has a name, position and search words, for example "West End" with ["Old Bahama Bay", "WE"]. Legs meet exactly at a place.
- **Legs:** each has its from and to place, its line, its check points and a "Captain-checked" stamp. A leg can be run either way unless it's marked one-way.
- **Joining:** the app finds the shortest chain of checked legs from the start to the finish (through any stops), and puts their lines and check points end to end.
  - The places in between become named check points.
  - Gulf Stream ticks come with each leg.
  - The stamp line on the joined route reads "Captain-checked legs. Oldest check: [date]."; tapping it lists each leg.
- **No chain found:** the app says "No checked route from Palm Beach to Spanish Cay yet." The captain can load a route file or draw one, as today. During a trip, the 10 nm direct leg from step 5 still applies. The app never invents a line.
- **Where to:** a **From / To / Add a stop** row (all three in the first version) at the top of the sheet, next to search. Whole routes stay as they are.
- **Storage:** legs are small, and sharing pieces saves space compared with whole routes.

## Where the first legs come from

1. **Abaco, cut at every turn-off** (the list is in question 1 below), from Palm Beach Inlet to Green Turtle. It's your own Aug 14 track, cut, not redrawn.
2. **The Bimini routes**, once your chart check (step 6) is done: Port Everglades → Bimini and Government Cut → Bimini.
3. **New legs** (West End, Spanish Cay, Great Harbour, the Berry Islands) from Alfi's chart work, captains' real trips, or your own Garmin routes. All wait in `docs/route-review/` until you check them.

## Questions for RJ (all answered Dec 23, 2026)

1. **Places on the Abaco run:** answered Dec 23: **cut wherever a boat could turn off to another island or harbour**, not only at Memory Rock and Great Sale. RJ named Spanish Cay, Manjack Cay, Green Turtle, Guana Cay, Treasure Cay and Marsh Harbour, plus other stops along Great Abaco and Grand Bahama.
   - **A cut** is a point on the checked line and needs no new check. **The turn-off** from that point to the island is a new leg, and it stays hidden until a captain has checked it.
   - Candidate list, in order from Palm Beach (Claude's, from general knowledge; RJ to correct, positions to be set from a chart): Memory Rock (West End), Mangrove Cay, Great Sale Cay (also Grand Cay and Walker's Cay), Carters Cays, Fox Town, Allans-Pensacola Cay, Spanish Cay (also Cooperstown), Powell Cay, Manjack Cay, Green Turtle Cay; then past Whale Cay: Treasure Cay, Guana Cay, Marsh Harbour, Man-O-War Cay, Hope Town.
   - Freeport and Lucaya are on the south side of Grand Bahama, off this line; they need their own route.
   - Everything past Green Turtle needs a real track first: the Aug 14 track stops there, and the app only draws straight lines through Whale Cay today.
2. **Stops:** answered Dec 23: **"Add a stop" is in the first version.**
   - The full design must settle how Live handles a stop: arriving at a stop must not end the trip; a planned stop (an hour or overnight) must not make the family page show the boat as overdue; the arrival and overdue times for the rest of the trip are worked out again on leaving; and what the family page says while stopped.
   - This makes the build bigger than the size below: it changes Live, the family page and possibly the tracker.
3. **Stamp line:** answered Dec 23: **one line, "Captain-checked legs. Oldest check: [date]."; tapping it lists each leg** with how and when it was checked.
4. **Order:** answered Dec 23 (RJ's job list for the day): **after "save a trip as a route"** (`docs/designs/real-trips-as-routes.md`), which feeds legs into this.

## Size

It's bigger than "save a trip as a route":
- a full design and review;
- a places and legs file;
- the joining logic with tests;
- the From / To row in the Where to sheet;
- splitting Abaco.

That's about two or three pull requests in beta, plus the work for stops on Live and the family page (question 2).
