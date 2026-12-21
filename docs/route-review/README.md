# Candidate routes, waiting for a captain's check

Routes that might become ready-made routes in the app wait here first. They can come from:

- Alfi's chart-made routes (built from free US charts);
- our captains' real trips;
- route files posted online, where the licence allows.

**What goes here:** one `.gpx` file per route, plus a short note beside it (`same-name.md`) that says:
- where it came from (who made it, and the link if it was found online);
- its licence (can we use it in the app, and for free and paid versions?);
- who checked it, against which chart, and when, or "not checked yet".

**How a route gets into the app:**
1. RJ checks it on a chart (Garmin, Navionics or paper) and says what to write in the stamp, for example "checked on Navionics".
2. It moves into `beta/js/routes.js` with `ready: true` and `checked: { by: 'captain', how, date }`, so the app shows "Captain-checked: [how], [date]" under it.
3. A test in `beta/test/routes.test.js` ("every ready route carries a check stamp") fails if any route is made ready without that stamp.

Until then, nothing here is offered in the app. Planning aid, not for navigation: the captain decides.

Design: `docs/designs/routes.md`, "Ready-made routes".
