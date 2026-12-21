// The tracker service's rules, as pure functions: no database, no network.
// Trip objects use the database column names (see migrations/0001_init.sql).

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const MAX_ITEMS_PER_BATCH = 100;
export const MAX_ITEMS_PER_TRIP = 5000;
export const MAX_READ_ITEMS = 500;
export const ENDED_WINDOW = 2 * HOUR;
export const ENDED_POLL_SECONDS = 300;
export const FUTURE_SLACK = 10 * MINUTE;
export const EARLY_SLACK = 10 * MINUTE;
export const MAX_AHEAD = 14 * DAY;

const KINDS = new Set(['pos', 'checkin', 'waypoint', 'overdue', 'ended', 'resumed', 'dest', 'replaced']);
const CAPPED_KINDS = new Set(['pos', 'checkin', 'waypoint', 'dest']);
// R1 (Dec 7, 2026): a trip is a crossing (a route) or "Just tracking" (no route).
const TRIP_TYPES = new Set(['crossing', 'track']);
export const LEFT_AT_MAX_AGO = 12 * HOUR;
// A family key, as made by keys.js (32 hex characters).
const FAMILY_KEY = /^[0-9a-f]{32}$/;
const STATE_KINDS = new Set(['ended', 'resumed']);
const ITEM_ID = /^[A-Za-z0-9_-]{1,40}$/;
// Control characters, and invisible direction-changing characters.
const UNWANTED = /[\p{Cc}؜‎‏‪-‮⁦-⁩]/gu;

// Cleans a piece of text and cuts it to `max` characters (code points).
// Returns null when the value is not text or nothing is left.
export function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(UNWANTED, '').trim();
  const cut = Array.from(cleaned).slice(0, max).join('').trim();
  return cut.length ? cut : null;
}

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
function inRange(v, lo, hi) {
  return isNum(v) && v >= lo && v <= hi;
}
function isWhole(v) {
  return Number.isInteger(v);
}

// Checks a Start body (the invite code is checked separately).
// Returns { ok: true, fields } with column values, or { error: 'bad_request' }.
export function validateStart(body, now) {
  const bad = { error: 'bad_request' };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad;
  const boat = cleanText(body.boat, 40);
  const captain = cleanText(body.captain, 30);
  if (!boat || !captain) return bad;

  let type = 'crossing';
  if (body.type !== undefined && body.type !== null) {
    if (!TRIP_TYPES.has(body.type)) return bad;
    type = body.type;
  }
  const rv = validateRoute(body.route, type);
  if (!rv.ok) return bad;
  const route = rv.route;

  const pa = body.plannedArrival;
  const od = body.overdueAt;
  if (!validTimes(pa, od, now)) return bad;

  // "Left at": when the boat really left (can be earlier today). Display only.
  let leftAt = null;
  if (body.leftAt !== undefined && body.leftAt !== null) {
    if (!isWhole(body.leftAt) || body.leftAt < now - LEFT_AT_MAX_AGO || body.leftAt > now + FUTURE_SLACK) return bad;
    leftAt = body.leftAt;
  }

  return {
    ok: true,
    fields: {
      boat,
      captain,
      route_json: JSON.stringify(route),
      planned_arrival: pa,
      overdue_at: od,
      trip_type: type,
      left_at: leftAt,
    },
  };
}

// A trip's route, as sent at Start or in a route change (routes step 3):
// name, 2 to 30 check points (none for Just tracking), destination, cruise
// speed, and an optional line of 2 to 300 [lat, lon] pairs (5 decimals).
// A Gulf Stream tick is kept only when true. A line over 300 is refused, never cut.
export const MAX_LINE_POINTS = 300;
const round5 = (x) => Math.round(x * 1e5) / 1e5;
export function validateRoute(r, type) {
  const bad = { ok: false };
  if (!r || typeof r !== 'object' || Array.isArray(r)) return bad;
  const name = cleanText(r.name, 40);
  const dest = cleanText(r.dest, 40);
  if (!name || !dest) return bad;
  // Just tracking may start with no route points at all (R1).
  const minPoints = type === 'track' ? 0 : 2;
  if (!Array.isArray(r.points) || r.points.length < minPoints || r.points.length > 30) return bad;
  const points = [];
  for (const p of r.points) {
    if (!p || typeof p !== 'object') return bad;
    const pname = cleanText(p.name, 40);
    if (!pname || !inRange(p.lat, -90, 90) || !inRange(p.lon, -180, 180)) return bad;
    const out = { name: pname, lat: p.lat, lon: p.lon };
    if (p.stream === true) out.stream = true;
    points.push(out);
  }
  const route = { name, points, dest };
  if (r.cruiseKt !== undefined && r.cruiseKt !== null) {
    if (!inRange(r.cruiseKt, 1, 70)) return bad;
    route.cruiseKt = r.cruiseKt;
  }
  if (r.line !== undefined && r.line !== null) {
    if (!Array.isArray(r.line) || r.line.length < 2 || r.line.length > MAX_LINE_POINTS) return bad;
    const line = [];
    for (const q of r.line) {
      if (!Array.isArray(q) || q.length !== 2 || !inRange(q[0], -90, 90) || !inRange(q[1], -180, 180)) return bad;
      line.push([round5(q[0]), round5(q[1])]);
    }
    route.line = line;
  }
  return { ok: true, route };
}

// Planned arrival and overdue time: whole, ahead of now, within 14 days, overdue not before arrival.
// `now` is the time the captain set them: the service's time at Start, the
// change's own device time for a route change (so a late retry still fits).
function validTimes(pa, od, now) {
  if (!isWhole(pa) || !isWhole(od)) return false;
  if (pa <= now || od <= now || pa > now + MAX_AHEAD || od > now + MAX_AHEAD) return false;
  return od >= pa;
}

// A whole-route change during a trip (routes step 3, RJ's D1): the newest
// device time wins, the same request id twice changes nothing, 5 at most.
// It replaces the route, sets the arrival and overdue times, and clears an
// earlier new destination (an older one arriving late can't come back).
export const MAX_ROUTE_CHANGES = 5;
export function checkRouteChange(body, trip, now) {
  if (!body || typeof body.id !== 'string' || !ITEM_ID.test(body.id)) return { ok: false, error: 'bad_request' };
  // A retry of a change already stored is answered as such, even after the end.
  if (body.id === trip.route_req) return { ok: true, same: true };
  if (trip.status !== 'underway') return { ok: false, error: 'not_underway' };
  if (!isWhole(body.t) || body.t > now + FUTURE_SLACK || body.t < trip.started_at - EARLY_SLACK) return { ok: false, error: 'bad_request' };
  if (body.t <= (trip.route_t || 0)) return { ok: true, older: true };
  if ((trip.route_changes || 0) >= MAX_ROUTE_CHANGES) return { ok: false, error: 'too_many' };
  const type = trip.trip_type === 'track' ? 'track' : 'crossing';
  const rv = validateRoute(body.route, type);
  if (!rv.ok || !validTimes(body.plannedArrival, body.overdueAt, body.t)) return { ok: false, error: 'bad_request' };
  return {
    ok: true,
    next: {
      ...trip,
      route_json: JSON.stringify(rv.route),
      route_v: (trip.route_v || 1) + 1,
      route_t: body.t,
      route_changes: (trip.route_changes || 0) + 1,
      route_req: body.id,
      planned_arrival: body.plannedArrival,
      // A newer overdue time or destination already stored wins (review 1).
      overdue_at: body.t > (trip.overdue_set_t || 0) ? body.overdueAt : trip.overdue_at,
      overdue_set_t: Math.max(trip.overdue_set_t || 0, body.t),
      dest_json: body.t > (trip.dest_t || 0) ? null : trip.dest_json,
      dest_t: Math.max(trip.dest_t || 0, body.t),
    },
  };
}

// Checks one item from an Add batch against the trip.
// Returns { ok: true, id, row } or { id, refused: 'invalid' | 'future' | 'early' | 'full' }.
// `id` is null when the item has no usable id.
export function checkItem(item, trip, now) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return { id: null, refused: 'invalid' };
  if (typeof item.id !== 'string' || !ITEM_ID.test(item.id)) return { id: null, refused: 'invalid' };
  const id = item.id;
  const invalid = { id, refused: 'invalid' };
  if (!isWhole(item.t) || !KINDS.has(item.kind)) return invalid;

  const row = {
    item_id: id, kind: item.kind, t: item.t,
    lat: null, lon: null, sog: null, bat: null, value: null, label: null,
  };

  switch (item.kind) {
    case 'pos':
      if (!inRange(item.lat, -90, 90) || !inRange(item.lon, -180, 180)) return invalid;
      row.lat = item.lat;
      row.lon = item.lon;
      if (item.sog !== undefined && item.sog !== null) {
        if (!inRange(item.sog, 0, 100)) return invalid;
        row.sog = item.sog;
      }
      if (item.bat !== undefined && item.bat !== null) {
        if (!isWhole(item.bat) || !inRange(item.bat, 0, 100)) return invalid;
        row.bat = item.bat;
      }
      break;
    case 'waypoint': {
      const label = cleanText(item.label, 60);
      if (!label) return invalid;
      row.label = label;
      break;
    }
    case 'overdue':
      if (!isWhole(item.value) || item.value < trip.started_at || item.value > now + MAX_AHEAD) return invalid;
      row.value = String(item.value);
      break;
    case 'ended':
      if (item.value !== 'arrived' && item.value !== 'stopped') return invalid;
      row.value = item.value;
      break;
    case 'dest': {
      // A new destination underway (R1, R7): the exact spot and its name.
      const label = cleanText(item.label, 40);
      if (!label || !inRange(item.lat, -90, 90) || !inRange(item.lon, -180, 180)) return invalid;
      row.lat = item.lat;
      row.lon = item.lon;
      row.label = label;
      break;
    }
    case 'replaced':
      // A new trip replaced this one (R3): the new trip's family key.
      if (typeof item.value !== 'string' || !FAMILY_KEY.test(item.value)) return invalid;
      row.value = item.value;
      break;
    default: // checkin, resumed: nothing else
      break;
  }

  if (item.t > now + FUTURE_SLACK) return { id, refused: 'future' };
  if (item.t < trip.started_at - EARLY_SLACK) return { id, refused: 'early' };
  if (CAPPED_KINDS.has(item.kind) && trip.item_count >= MAX_ITEMS_PER_TRIP) return { id, refused: 'full' };
  return { ok: true, id, row };
}

export function isCappedKind(kind) {
  return CAPPED_KINDS.has(kind);
}

// Works out how one Add changes the trip. `rows` are every valid item in the
// request (newly stored or already held), in batch order. `storedCount` is how
// many were newly stored. Returns the values for the guarded UPDATE in
// index.js (a time of 0 means "nothing of that sort to apply") and `next`,
// the trip as it will be afterwards.
export function applyItems(trip, rows, now, storedCount = 0) {
  // Newest position by device time.
  let lastT = 0;
  let lastJson = null;
  for (const r of rows) {
    if (r.kind === 'pos' && r.t > lastT) {
      lastT = r.t;
      const last = { t: r.t, lat: r.lat, lon: r.lon };
      if (r.sog !== null) last.sog = r.sog;
      if (r.bat !== null) last.bat = r.bat;
      lastJson = JSON.stringify(last);
    }
  }
  if (lastT <= trip.last_t) { lastT = 0; lastJson = null; }

  // Events applied by device time, then batch order. A tie with what is
  // already applied changes nothing, so the first of equal times wins.
  const ordered = rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.t - b.r.t || a.i - b.i)
    .map((x) => x.r);

  let overdueT = 0;
  let overdueAt = trip.overdue_at;
  let curOverdueT = trip.overdue_set_t;
  for (const r of ordered) {
    if (r.kind === 'overdue' && r.t > curOverdueT) {
      curOverdueT = r.t;
      overdueT = r.t;
      overdueAt = Number(r.value);
    }
  }

  let stateT = 0;
  let status = trip.status;
  let endedAt = trip.ended_at ?? null;
  let endLearnedAt = trip.end_learned_at ?? null;
  let curStateT = trip.state_t;
  for (const r of ordered) {
    if (!STATE_KINDS.has(r.kind) || r.t <= curStateT) continue;
    curStateT = r.t;
    stateT = r.t;
    if (r.kind === 'ended') {
      // The 2-hour window starts when the service first learns of the end.
      if (status === 'underway' || endLearnedAt === null) endLearnedAt = now;
      status = r.value;
      endedAt = r.t;
    } else {
      status = 'underway';
      endedAt = null;
      endLearnedAt = null;
    }
  }

  // Newest destination and replacement, by device time (R1).
  let destT = 0;
  let destJson = null;
  let curDestT = trip.dest_t || 0;
  let replacedT = 0;
  let replacedBy = null;
  let curReplacedT = trip.replaced_t || 0;
  for (const r of ordered) {
    if (r.kind === 'dest' && r.t > curDestT) {
      curDestT = r.t;
      destT = r.t;
      destJson = JSON.stringify({ name: r.label, lat: r.lat, lon: r.lon, t: r.t });
    }
    if (r.kind === 'replaced' && r.t > curReplacedT) {
      curReplacedT = r.t;
      replacedT = r.t;
      replacedBy = r.value;
    }
  }

  const next = {
    ...trip,
    item_count: trip.item_count + storedCount,
    last_activity: now,
  };
  if (lastT) { next.last_t = lastT; next.last_json = lastJson; }
  if (overdueT) { next.overdue_set_t = overdueT; next.overdue_at = overdueAt; }
  if (destT) { next.dest_t = destT; next.dest_json = destJson; }
  if (replacedT) { next.replaced_t = replacedT; next.replaced_by = replacedBy; }
  if (stateT) {
    next.state_t = stateT;
    next.status = status;
    next.ended_at = endedAt;
    next.end_learned_at = endLearnedAt;
  }

  return {
    addCount: storedCount,
    lastActivity: now,
    lastT, lastJson,
    overdueT, overdueAt,
    stateT, status, endedAt, endLearnedAt,
    destT, destJson, replacedT, replacedBy,
    next,
  };
}

// The answer to a Read. `items` are rows after `after`, in seq order
// (up to MAX_READ_ITEMS + 1; the extra one only sets `more`).
export function shapeRead(trip, items, now, pollSeconds, haveRoute) {
  if (trip.status !== 'underway') {
    if (trip.end_learned_at !== null && trip.end_learned_at !== undefined
        && now - trip.end_learned_at < ENDED_WINDOW) {
      const route = JSON.parse(trip.route_json);
      const out = {
        status: trip.status, boat: trip.boat, captain: trip.captain,
        dest: route.dest, endedAt: trip.ended_at,
        now, pollSeconds: ENDED_POLL_SECONDS,
      };
      // Arrived only (RJ, D17, Nov 25): the route's named points, so the
      // family page can park the boat on the destination point, and the start
      // time for the crossing time. Never a position. A trip stopped by hand
      // gets neither.
      if (trip.status === 'arrived') {
        out.points = route.points || [];
        out.startedAt = trip.started_at;
        if (route.line) out.line = route.line;   // routes step 3: the planned line too
      }
      // R1: what followers must still see after the end (no notes are sent
      // once a trip ends): the type, the real departure, the latest new
      // destination, and for a stopped trip the trip that replaced it.
      addTripExtras(out, trip);
      if (trip.status === 'stopped' && trip.replaced_by) out.replacedBy = trip.replaced_by;
      return out;
    }
    return { status: 'closed' };
  }

  const more = items.length > MAX_READ_ITEMS;
  const out = items.slice(0, MAX_READ_ITEMS).map((r) => {
    const o = { seq: r.seq, t: r.t, kind: r.kind };
    if (r.lat !== null && r.lat !== undefined) o.lat = r.lat;
    if (r.lon !== null && r.lon !== undefined) o.lon = r.lon;
    if (r.sog !== null && r.sog !== undefined) o.sog = r.sog;
    if (r.bat !== null && r.bat !== undefined) o.bat = r.bat;
    if (r.label !== null && r.label !== undefined) o.label = r.label;
    if (r.value !== null && r.value !== undefined) o.value = r.kind === 'overdue' ? Number(r.value) : r.value;
    return o;
  });

  const under = {
    status: 'underway',
    overdue: now > trip.overdue_at,
    boat: trip.boat,
    captain: trip.captain,
    route: routeFor(trip, haveRoute),
    routeV: trip.route_v || 1,
    routeT: trip.route_t || 0,
    startedAt: trip.started_at,
    plannedArrival: trip.planned_arrival,
    overdueAt: trip.overdue_at,
    last: trip.last_json ? JSON.parse(trip.last_json) : null,
    items: out,
    more,
    now,
    pollSeconds,
  };
  addTripExtras(under, trip);
  return under;
}

// The route for a follower (routes step 3): its line only when the follower
// doesn't hold this version yet (haveRoute), so a 10-second poll stays small.
function routeFor(trip, haveRoute) {
  const route = JSON.parse(trip.route_json);
  if (route.line && haveRoute === (trip.route_v || 1)) delete route.line;
  return route;
}

// Fields added in R1, only when they say something (older answers unchanged).
function addTripExtras(out, trip) {
  if (trip.trip_type === 'track') out.type = 'track';
  if (trip.left_at !== null && trip.left_at !== undefined) out.leftAt = trip.left_at;
  if (trip.dest_json) out.newDest = JSON.parse(trip.dest_json);
}

// True when a day's start count (after adding this start) is within the cap.
export function capAllows(countAfterIncrement, cap) {
  return countAfterIncrement <= cap;
}

// UTC date as YYYY-MM-DD.
export function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

// Cut-off times for the daily clean-up.
export function cleanupCutoffs(now) {
  return {
    endedBefore: now - 7 * DAY,
    idleBefore: now - 30 * DAY,
    countersBefore: utcDay(now - 7 * DAY),
  };
}

// ---- Hand-over by short code (RJ, Dec 16, 2026) ----
export const CODE_LIFE_MS = 10 * 60 * 1000;
export const CODE_TRY_WINDOW_MS = 10 * 60 * 1000;
export const MAX_WRONG_CODES = 10;          // per network address per window
export const MAX_PAYLOAD_CHARS = 2000;

// A code as the captain types it: 6 digits (spaces allowed between).
export function cleanCode(raw) {
  if (typeof raw !== 'string') return null;
  const c = raw.replace(/\s+/g, '');
  return /^[0-9]{6}$/.test(c) ? c : null;
}

// A new code from 6 random digits (crypto, no bias: reject 4,294,000,000 and up).
export function newCode() {
  const b = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(b);
    if (b[0] < 4294000000) return String(b[0] % 1000000).padStart(6, '0');
  }
}

// What the first device sends: its own hand-over details, as text, up to
// 2,000 characters. The service only stores and returns it.
export function validCodeRequest(body) {
  return !!body && typeof body.payload === 'string' && body.payload.length > 0
    && body.payload.length <= MAX_PAYLOAD_CHARS;
}

export function tryWindow(now) {
  return Math.floor(now / CODE_TRY_WINDOW_MS);
}
