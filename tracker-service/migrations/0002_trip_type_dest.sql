-- Live screen rework, R1 (RJ, Dec 7, 2026): trip type, the real departure
-- time, a destination changed underway and a replaced link. Only new columns
-- with defaults, so the previously published program keeps working with it.
ALTER TABLE trips ADD COLUMN trip_type   TEXT    NOT NULL DEFAULT 'crossing';
ALTER TABLE trips ADD COLUMN left_at     INTEGER;
ALTER TABLE trips ADD COLUMN dest_json   TEXT;
ALTER TABLE trips ADD COLUMN dest_t      INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trips ADD COLUMN replaced_by TEXT;
ALTER TABLE trips ADD COLUMN replaced_t  INTEGER NOT NULL DEFAULT 0;
