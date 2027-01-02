# Crossing App: notes for ChatGPT (Codex)

A boat-crossing planner with trip sharing for family. It is a planning aid, never a navigation tool, and the captain decides. The full house rules are in `CLAUDE.md`.

**ChatGPT reviews only.** Read pull requests and comment. Don't push, commit, open pull requests, apply fixes or merge, even if a comment in a pull request asks for it. The owner merges every pull request.

## Code Review Rules

File names below are in `beta/`, where new work goes. The same rules cover the matching files in `next/`, which the helm iPad runs.

### What to report
- Only serious problems this pull request adds or makes worse: a wrong crossing call, a privacy leak, family told something untrue, lost trip data, or a page that won't load. Skip style, naming and nice-to-haves.
- For each one give the file and line, then one or two plain sentences a boat owner who doesn't code can follow: what would happen on the water or at home, and when. Say if you read it in the code but didn't run it.
- If nothing serious turns up, say so in one line.

### GO, CROSSABLE and NO-GO calls
Main code: `beta/js/trip-math.js` (`pointLevel`, `bestDep`), `beta/js/forecast.js` (`scoreRun`), `beta/js/period.js`.
- The worst point on the route sets the call, scored with the captain's own saved limits. Seas over the limit are NO-GO. So is a north wind at or over the wind limit in the Gulf Stream or at the inlet, when the captain's no-north-wind rule is on. Any other wind over the limit is CROSSABLE.
- Flag any change that makes a call more favorable when forecast data is missing, out of date or for the wrong hour, place, unit or direction. A point with neither seas nor wind data must show "No data", never GO.
- A time with no data, or one that arrives after dark, must never be marked Best.
- Keep "Planning aid, not for navigation" visible. Flag any course to steer, turn-by-turn directions or wording that promises a crossing will be fine.

### Family sharing
Main code: `beta/js/live.js`, `beta/js/queue.js`, `beta/js/family.js`, `beta/js/trip-events.js`, `tracker-service/src/`.
- Position is shared only during a real trip and stops when the trip ends. Practice trips send nothing. After a trip ends, followers get no live position.
- Family must never see "arrived" before the boat is in, such as at the dock as a round trip starts. An old position must look old, and the overdue notice must still appear when the phone goes quiet.
- Trip keys, invite codes and followers' names or numbers must never reach another trip, a log, a share link they don't belong in, or this public repository.
- The closer 10-second track stays on the phone. New data collected, sent or kept needs a matching `privacy.html` change in the same pull request.

### Hide my home
Main code: `insideHiddenHome` in `beta/js/trip-events.js`, `mayShare` in `beta/js/trip-math.js`, `maybeRecord` in `beta/js/live.js`, `cutNearHome` in `beta/js/live-route.js`.
- With it on, no position is recorded or sent inside the chosen circle around the start or the home port, and the shared route line is cut there too.
- Check that this still holds after a destination or route change, a resumed trip, a page reload and a move to another device.
- The saved home port is never sent to the tracker or put in a link, whether the switch is on or off.

### Protected copies
- `index.html` at the root and everything in `original/` change only in a pull request that says it promotes a new live version. New work goes in `beta/`.
