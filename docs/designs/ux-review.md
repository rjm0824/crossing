# UX review of the captain and family screens (Dec 16, 2026)

RJ asked (Dec 16, 4:26 PM) to stop waiting on the Christmas date and do the
UX review now. This note is the review and the fix plan. Build starts on
RJ's OK; each batch is one pull request in `beta/`.

## How it was done

*   Screenshots of every beta screen at iPhone size (390 x 844) and iPad
    size (820 x 1180), with realistic made-up weather and a practice trip
    running against the tracker on Claude's side.
*   Scored by Claude against Nielsen's 10 usability heuristics and a
    cognitive-load checklist, following the critique instructions and
    rubric from Impeccable (pbakaus/impeccable, Apache 2.0), read from a
    copy in Claude's workspace. Single pass by one reviewer: Impeccable's
    method calls for two separate reviewers, and its automatic scan tool was
    not run (it downloads a program; auto mode blocked it). Anthropic's
    design-critique and accessibility-review skills were not run yet.
*   Personas: a first-time captain (Nick), a captain one-handed at the helm
    in sun and spray, and a worried follower on shore.

## Score

| # | Heuristic | Score | Main issue |
| --- | --- | --- | --- |
| 1 | System status | 3 | Good: sent/received line, watching line, practice tag |
| 2 | Real-world language | 3 | Plain words; some model jargon on Plan |
| 3 | Control and freedom | 3 | Undo-friendly, but Stop vs hand-over was confusing |
| 4 | Consistency | 2 | Two themes (dark Plan, light Live); stale wording |
| 5 | Error prevention | 3 | Good guards; Start has many settings to get wrong |
| 6 | Recognition over recall | 2 | Satellite icon, 8 equal buttons on Live |
| 7 | Efficiency | 2 | Long Ready form every trip |
| 8 | Minimal design | 1 | Plan is 5 screens of text; Live has 8 actions |
| 9 | Error recovery | 3 | Clear messages with next steps |
| 10 | Help | 3 | Inline help everywhere (sometimes too much) |
| | **Total** | **25/40** | **Acceptable**: solid base, too much on screen |

**One-line verdict:** the app does the right things and says them honestly,
but it shows everything at once. RJ's own rule applies: one page, not
overwhelming. Most fixes below are about hiding the right things.

## Findings (P1 = fix before Nick, P2 = next pass, P3 = polish)

| ID | P | Where | What's wrong | Fix |
| --- | --- | --- | --- | --- |
| F1 | P1 | Family tab, Plan "Start trip" card | Still say nothing is shared until outside the inlet or past Green Turtle. Untrue since #64 | Rewrite: followers see the whole trip; mention Hide my home |
| F2 | P1 | Live, Ready | About 10 decisions before Start (type, Left at, overdue, Hide my home, home port, circle, two location buttons, name, invite) | Start card shows only trip type, where to, Start. The rest goes under "Trip options" with good defaults. Name comes from Setup once |
| F3 | P1 | Live, underway | 8 buttons of equal weight; Stop and hand-over got lost | Two big buttons (All good, I've arrived). A "Trip tools" list for add an hour, change destination, family link, continue on another device. Stop sharing stays last |
| F4 | P1 | First open | A plain beta link with no `#captain` shows RJ's Abaco plan to a new person | Any captain page with no saved setup offers Setup first |
| F5 | P1 | Plan | About 5 screens long; grey explanation paragraphs above every card | Lead with the GO call and best day. Explanations go behind a small "How this works". Inside water, fuel, sources and GPX fold into "More detail" |
| F6 | P2 | Plan | RJ-only text shown to everyone: "your own Aug 14 Garmin track", "GPSMAP 1242xsv", "Buoy: Fort Pierce" | Generic wording; personal bits only when the Abaco preset is RJ's |
| F7 | P2 | Plan, today | After the morning, today says "Past, no departure windows left". Fishing trips leave in the afternoon too | Offer the rest of today's hours, not only morning windows (a scoring change, small) |
| F8 | P2 | Map, all screens | Satellite button is an icon nobody reads (RJ asked) | Text button: "Satellite" / "Chart", showing which one is on |
| F9 | P2 | Bottom bar, iPhone Safari | Jumps and settles on quick scroll up then down (RJ, Dec 16) | Page scrolls inside its own area, bar never moves |
| F10 | P2 | Family page and beta | Old copy stays open after an update until a hard reload (RJ, Dec 16) | Page checks the version and reloads itself at a quiet moment (never while an overdue notice shows) |
| F11 | P2 | Two themes | Plan, Menu, My Trips, Boat are dark navy; Live and family are light | One look across the app (see question 1) |
| F12 | P2 | Live, underway | The amber "screen may lock" box takes the top of every trip | Show it in full once; after that a one-line reminder |
| F13 | P2 | Live map | Zoom, satellite and locate buttons stack down a small map | Smaller set: locate and satellite; pinch to zoom |
| F14 | P3 | Hand-over box | Long now that the pop-up exists | Code, QR, "Waiting for your other device". Step 2 only as a fallback line |
| F15 | P3 | Family tab | "Start a trip on the Plan screen" (Start is on Live) | Fix wording |
| F16 | P3 | Dark screens | Small grey text on navy is close to the contrast limit | Lighter grey, 14 px minimum |

## RJ's decisions (Dec 16, walkthrough with mock-ups)

**Batch 1, approved as proposed.**
*   F1 and F15: new wording. Family tab: "The boat on a map for the whole
    trip, dock to dock, unless you turn on Hide my home." Plan "Start trip"
    card: "Start the trip on the phone or iPad at the helm, then send the
    tracking link. Family follow the boat on their own page for the whole
    trip. Sharing stops when you're back home." Family tab: "Start a trip on
    Live to get a tracking link."
*   F4: any captain page with no saved setup offers Setup first (family
    pages unaffected).
*   F6: generic chartplotter wording for everyone ("send it to your
    chartplotter (Garmin, Simrad, Raymarine) with its app or a memory card;
    check it against your charts before you run it").

**Batch 2, approved with RJ's changes.**
*   F2 Start screen: trip type, "Where to" (or "Back by") with Change, a big
    Start trip, then one line **"Adjust this trip"** with the current
    settings under it (overdue, left at, home port, privacy) that opens the
    rest. "Already tracking on another device? Pick it up" as a small link.
    The UX review pass re-checks the wording.
*   F3 During a trip: a thumb bar above the tabs with two equal buttons,
    **Stop sharing** (outlined red, still asks first) and **Copy tracking
    link** (solid). Under the numbers, one button **Trip tools ⌄** (arrow
    only, no list of contents) that opens a sheet: Send "All good" to
    family, I've arrived, I'm fine add 1 hour, Change destination, Send
    tracking link (text or email), Continue on another device.
*   **"Family link" is renamed "tracking link" everywhere.**
*   F12: the screen-lock warning shows in full once per device, then one
    line. F14: the hand-over box is the code, the QR code and "Waiting for
    your other device", with "Get a new code" and "Stop this device now" as
    small links.
*   Mock-ups: `docs/mockups/ux-review/` (pictures 1 to 10).
**Batch 3, approved with RJ's changes.**
*   F5 Plan order: GO call and departures, best day, **route map, Tides
    (stays open, right under the map)**, then hour by hour. Explanations go
    behind "How the call works". Get ready, Inside water, Fuel and arrival
    and Check the sources fold into a "More detail" list with one-line
    summaries. The Start card becomes one "Ready? Start the trip on Live"
    button.
*   Departure times and hour by hour show the 3 best / first 3, with "Show
    all" under each.
*   F7: today also offers the rest of today's hours (afternoon runs), not
    only morning windows.

**Batch 4, approved as proposed.**
*   F8 and F13: the map's icon buttons become two labeled buttons top
    right, "Satellite" (reads "Chart" while satellite is on) and "Find
    boat". No + and -: pinch to zoom. Picture 10.
*   F9: the bottom bar never jumps (the page scrolls inside its own area).
*   F10: open pages update themselves to a new version, never while an
    overdue notice is showing.

**Batch 5, approved.**
*   F11: one look that follows the phone's light or dark setting.
*   F16: lighter grey text and 14 px minimum on dark screens.

*   Superdesign: RJ will sign up and check pricing; use it for Live and
    Plan layout variants in the build session.
*   One look: follow the phone's light or dark setting (F11).

## Build batches (approved Dec 16; build in a fresh Claude Code session)

1.  **Words and first open:** F1, F4, F6, F15. Small, low risk.
2.  **Live, calmer:** F2, F3, F12, F14. The biggest win for Nick.
3.  **Plan, shorter:** F5, F7.
4.  **Map and app shell:** F8, F9, F10, F13.
5.  **One look:** F11, F16 (after RJ picks the look).

Then the parked features, each with its own short note: first-time
walkthrough, route colored by leg, wave period option, swipe views.

## Not changing

Planning-aid wording, the GO / Crossable / No-go call, the family page's
calm, one-link design, the hand-over flow's logic, and anything in `next/`,
`original/` or the live page.
