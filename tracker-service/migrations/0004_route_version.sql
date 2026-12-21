-- Routes step 3 (Dec 20, 2026): a route's version, so a whole-route change
-- during a trip reaches followers, and the line is sent only when it changed.
-- route_v: 1 at Start, +1 per change. route_t: the device time of the newest
-- change (0 = the route from Start). route_changes: how many (5 at most).
-- route_req: the last change's request id (the same request twice changes
-- nothing). Only new columns with defaults, so the previously published
-- program keeps working with it.
ALTER TABLE trips ADD COLUMN route_v       INTEGER NOT NULL DEFAULT 1;
ALTER TABLE trips ADD COLUMN route_t       INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trips ADD COLUMN route_changes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trips ADD COLUMN route_req     TEXT;
