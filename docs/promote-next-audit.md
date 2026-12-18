# Beta replaces next: what the old /next/ saved, and what happens to it

**Written Dec 18, 2026** for the "beta replaces next" pull request
(`docs/promote-plan.md`, step 1). Planning aid, not for navigation.

## In plain words

RJ's helm iPad and phone run `/next/`. On those devices `/next/` has saved
things in the browser: the last trip and its trail of positions, the boat, the
settings, the safety ticks, the crossing log, the day picked on the Plan page,
and so on. This pull request swaps the code in `/next/` for beta's code. The
question this page answers: **will the new code read everything the old code
saved, without losing or misreading any of it?**

Short answer: **yes.** Almost everything is read as it is, because beta's code
grew out of next's and kept the same names and shapes. Two small gaps are
filled by a tiny one-time step (`next/js/migrate.js`) that runs first on every
`/next/` page. Nothing is deleted.

How this was checked: every saved name in the old `next/` (from
`git show 375d878:next/js/...`, today's main) was listed with its shape, and
compared with what the new code reads under the same name after the renaming.
Then the new pages were opened (iPhone and iPad sizes) on a browser that holds
realistic old data, including an ended trip and a trip still under way
(`next/test/migrate-screens.js`, 20 checks), plus 9 unit checks
(`next/test/migrate.test.js`).

## What the old /next/ saved, name by name

"Same" means the new code reads it with the same name and the same shape.

| Name (on the device) | Saved by (old next/) | Old shape | What the new next/ expects | Action |
| --- | --- | --- | --- | --- |
| `cx:next:trip` | Live screen | `{ tripKey, familyKey, dir, startedAt, clockOffsetMs, plannedArrival, overdueAt, hideStart, startPoint, gateOpened, status, endedAt, endedHow, practice, overdueTest, lastRecordT, endRule, passedLast }` | Same, plus optional new fields (`type`, `hideTrail`, `boat`, `captain`, `leftAt`, `continued`, `pausedAt`). Every new field is optional: missing `type` means a crossing, missing `boat` falls back to the saved boat name on Live (the Family tab's ready-to-send text says "the boat"), missing `leftAt` uses `startedAt`. | None. Checked: an **underway** trip resumes on the first load (Live screen, not the Ready screen), sends the position left in the queue, and records new positions onto the old trail; an **ended** trip shows the Ended screen. |
| `cx:next:trail` | Live screen | `[ { lat, lon, t } ]`, up to 3,000 | Same | None. New: when a real trip has ended, My Trips copies a summary and track of it into `cx:next:pasttrips` (the Nov 30 trip home shows up in My Trips' past trips). |
| `cx:next:queue` | Live screen (send queue) | `[ { id, t, kind, lat, lon, sog } ]` | Same (`queue.js` unchanged except one line) | None. Checked: a position left in the old queue is sent. |
| `cx:next:log` | Live screen (sent list) | `[ { id, t, text, state, rt } ]` | Same | None |
| `cx:next:lastrx` | Live screen | number (ms) | Same | None |
| `cx:next:invite` | Live screen | the invite code, as a JSON string | Same | None (never shown or sent anywhere new) |
| `cx:next:homeport` | Live screen | `{ lat, lon }` | Same | None. The arrival circle size (`cx:next:circleYd`) is new; missing means 500 yards, the old fixed size. |
| `cx:next:boat` | My Boat | `{ name, make, length, engines, colour, marina, savedAt }` | The boat now lives inside the saved setup, `cx:next:setup.boat`. `setup.js` copies the old record in, but only when Setup or My Boat opens; the Plan page, Live and the family text read the setup directly. | **Migrate:** copy it into `cx:next:setup` (`{ v: 1, boat: {...}, savedAt }`) on the first page open, unless a setup already exists. The old record is kept. |
| `cx:next:setup` | (did not exist) | — | One setup record: boat, limits, route, followers, answers | Created from `cx:next:boat` (above). Route, limits and followers were never saved by the old next/, so the Plan page uses today's numbers (4 ft seas, 15 kt north wind in the Stream, the Abaco route) until RJ fills in Setup. |
| `cx:next:prefs` | Settings | `{ intervalMin, overdueMin, keepAwake, savedAt }` | Same, plus `wavePeriod` (missing means off) | None. Checked: the same choices show as picked. |
| `cx:next:safety` | Safety checklist | `{ ticks: { pfd: true, ... }, savedAt }` | Same code, same item ids | None. Checked: ticks kept. |
| `cx:next:crosslog` | Crossing log | `[ { t, what, text } ]`, up to 500 | Same code | None. Checked: notes kept. |
| `crossDay` (no prefix; the live page uses it too) | Plan page | a date, `YYYY-MM-DD` | Beta calls it `cx:beta:crossDay`; the rebuild changes it back to `crossDay` | **Renamed back** by the script, as the promote plan says. Checked: the saved day is still picked. |
| `crossDep` (no prefix) | Plan page | `{ day, ms, home, actual }` | Beta calls it `cx:beta:crossDep`; same shape | **Renamed back** to `crossDep`. |
| `goday-ticks` (no prefix) | Plan page go-day checklist | `{ "0": true, "3": true }`: by position in the list, one record for both directions | Beta calls it `cx:beta:goday-ticks`; ticks are now by item name (`{ weather: true, fuel: true }`), and the list changed | **Renamed back** to `goday-ticks`. The old numbered ticks are not carried over: they were from the Nov 29 crossing, can't be told apart by direction, and the list items changed. Nothing crashes and nothing is deleted; the checklist simply starts unticked. |
| `cx:next:startedHere` | (did not exist) | — | true when a trip was started on this device; when missing, the Ready screen adds "If a trip is already running on another device, open it there" | **Migrate:** set it when an old trip is saved on the device. |
| `cx:next:migrated` | (new) | — | — | The one-time step's done mark (1). |
| Session storage, IndexedDB, saved copy (Cache) | (old next/ used none) | — | New: `cx:next:pickGo`, `cx:next:setupDraft`, `cx:next:scroll:…` (this tab only), photo store `cx-next`, saved copy `cx-next-app-2026-12-18-n1` | None: nothing old to read. |

Names that are new in the rebuilt next/ (all start empty and fall back to the
old behaviour): `look`, `tipsSeen`, `mapSat`, `lastfc`, `mytrips`, `pasttrips`,
`floatplan`, `circleYd`, `tripType`, `prevTrip`, `outbox`, `lockNoteSeen`,
`setupOffered`, all under `cx:next:`.

## What RJ will notice that is different (not lost)

*   **Setup may not be offered,** because the device already has a boat or a
    trip saved (the new "first open" rule). Setup is in the Menu any time.
*   **Boat name:** the old next/ showed "Goof n' Off" even when nothing was
    saved. The new code shows the saved boat name, or "My boat" if My Boat was
    never saved. Fix: Menu > My Boat, type the name, Save.
*   **Followers' first names, limits and route** were never saved by the old
    next/, so they start empty: fill them in Setup.
*   **One-time tips** show once on each screen (new feature).
*   **The go-day checklist** starts unticked (see the table).

## A trip under way when the update lands

*   A page that is already open keeps running the old code: the old next/ has
    no self-update, so nothing reloads by itself. Positions keep going out.
*   The first time the Live page loads the new code (RJ reloads, or Safari
    reloads the tab), it reads the same `cx:next:trip`, shows the running trip,
    sends what was waiting in the queue and keeps adding positions (checked at
    iPhone and iPad sizes with a trip under way).
*   From then on the new self-update never reloads the Live screen during a
    trip; it shows one line, "A new version is ready. It loads after this trip."
*   Still, the simplest is to **merge when no trip is running.**

## The one-time step (`next/js/migrate.js`)

*   Loaded first on every `/next/` page except the family page (which must
    save nothing on followers' phones).
*   Versioned: `cx:next:migrated` holds the last step done (now 1). A later
    step can be added as version 2 without running step 1 again.
*   Runs again harmlessly: it never overwrites a value the new code has
    saved, never deletes or changes an old value, and marks itself done only
    after every write worked (if the device can't save, it tries again on the
    next open).
*   Lives in `tools/promote/next-only/js/` and is copied in by
    `tools/promote-beta-to-next.sh`, so a re-run after more beta pull requests
    keeps it.

## Could not be tested here

A real iPad or iPhone holding RJ's real saved data, real GPS and the real
tracker. The checks above use a browser on this computer with data in the
old next/'s shapes, a stand-in GPS position and a stand-in tracker.
