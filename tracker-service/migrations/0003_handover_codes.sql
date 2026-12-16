-- Hand-over by short code (RJ, Dec 16, 2026). A 6-digit code, good once for
-- 10 minutes, picks up a running trip on the captain's other device. New
-- tables only, so the previously published program keeps working with it.
CREATE TABLE handover_codes (
  code_hash  TEXT    PRIMARY KEY,
  trip_id    INTEGER NOT NULL,
  payload    TEXT    NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX handover_codes_trip ON handover_codes (trip_id);

-- Wrong codes per network address per 10-minute window (address stored scrambled).
CREATE TABLE code_tries (
  who_hash TEXT    NOT NULL,
  win      INTEGER NOT NULL,
  n        INTEGER NOT NULL,
  PRIMARY KEY (who_hash, win)
);
