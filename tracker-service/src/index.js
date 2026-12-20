// The Crossing tracker service: one Cloudflare Worker with one D1 database.
// See docs/designs/tracker-service.md for every request and rule.

import { newKey, hashKey, sameSecret, isKeyShape } from './keys.js';
import {
  validateStart, checkItem, applyItems, shapeRead, capAllows, cleanupCutoffs, utcDay,
  isCappedKind, MAX_ITEMS_PER_BATCH, MAX_READ_ITEMS,
  cleanCode, newCode, validCodeRequest, tryWindow, CODE_LIFE_MS, MAX_WRONG_CODES,
  checkRouteChange, MAX_ROUTE_CHANGES,
} from './rules.js';

const MAX_BODY_BYTES = 64 * 1024;
const MIN_INVITE_LENGTH = 12;

class Answer extends Error {
  constructor(status, error) {
    super(error);
    this.status = status;
    this.body = { error };
  }
}
const badRequest = () => new Answer(400, 'bad_request');
const notFound = () => new Answer(404, 'not_found');

// Adds up the database's own report of rows read and written.
function meter() {
  const m = { rowsRead: 0, rowsWritten: 0 };
  m.add = (results) => {
    for (const r of [].concat(results)) {
      m.rowsRead += r?.meta?.rows_read ?? 0;
      m.rowsWritten += r?.meta?.rows_written ?? 0;
    }
    return results;
  };
  return m;
}

function intSetting(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

async function readBody(request) {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > MAX_BODY_BYTES) throw badRequest();
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw badRequest();
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest();
    return body;
  } catch {
    throw badRequest();
  }
}

async function tripByKey(env, m, column, key) {
  if (!isKeyShape(key)) throw notFound();
  const res = m.add(await env.DB.prepare(`SELECT * FROM trips WHERE ${column} = ?`).bind(await hashKey(key)).all());
  const trip = res.results[0];
  if (!trip) throw notFound();
  return trip;
}

// 1. Start
async function start(body, env, now, m) {
  const v = validateStart(body, now);
  if (!v.ok) throw badRequest();

  const code = env.INVITE_CODE;
  const codeSet = typeof code === 'string' && Array.from(code).length >= MIN_INVITE_LENGTH;
  if (!codeSet || typeof body.invite !== 'string' || !(await sameSecret(body.invite, code))) {
    throw new Answer(401, 'invite');
  }

  const counted = m.add(await env.DB.prepare(
    'INSERT INTO counters(day, n) VALUES(?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1 RETURNING n',
  ).bind(utcDay(now)).all());
  if (!capAllows(counted.results[0].n, intSetting(env.DAILY_TRIP_CAP, 50))) throw new Answer(429, 'cap');

  const tripKey = newKey();
  const familyKey = newKey();
  const f = v.fields;
  m.add(await env.DB.prepare(
    `INSERT INTO trips (trip_key_hash, family_key_hash, boat, captain, route_json,
       planned_arrival, overdue_at, started_at, last_activity, trip_type, left_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(await hashKey(tripKey), await hashKey(familyKey), f.boat, f.captain, f.route_json,
    f.planned_arrival, f.overdue_at, now, now, f.trip_type, f.left_at).run());

  return { tripKey, familyKey, startedAt: now };
}

// 2. Add
async function add(body, env, now, m) {
  const items = body.items;
  if (!Array.isArray(items) || items.length === 0) throw badRequest();
  if (items.length > MAX_ITEMS_PER_BATCH) throw new Answer(400, 'too_many');

  const trip = await tripByKey(env, m, 'trip_key_hash', body.tripKey);

  const results = new Array(items.length);
  const valid = []; // { index, row }
  const seen = new Set();
  let count = trip.item_count;
  items.forEach((raw, index) => {
    const c = checkItem(raw, { ...trip, item_count: count }, now);
    if (!c.ok) {
      results[index] = { id: c.id, r: 'refused', why: c.refused };
    } else if (seen.has(c.id)) {
      results[index] = { id: c.id, r: 'had' };
    } else {
      seen.add(c.id);
      valid.push({ index, row: c.row });
      if (isCappedKind(c.row.kind)) count++;
    }
  });

  if (valid.length === 0) return { status: trip.status, results };

  const insert = env.DB.prepare(
    `INSERT OR IGNORE INTO items (trip_id, item_id, kind, t, lat, lon, sog, bat, value, label, recv_t)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING seq`,
  );
  const inserted = m.add(await env.DB.batch(valid.map(({ row: r }) =>
    insert.bind(trip.id, r.item_id, r.kind, r.t, r.lat, r.lon, r.sog, r.bat, r.value, r.label, now))));

  let stored = 0;
  valid.forEach(({ index, row }, i) => {
    const isNew = inserted[i].results.length > 0;
    if (isNew) stored++;
    results[index] = { id: row.item_id, r: isNew ? 'stored' : 'had' };
  });

  const a = applyItems(trip, valid.map((x) => x.row), now, stored);
  const updated = m.add(await env.DB.prepare(
    `UPDATE trips SET
       item_count     = item_count + ?1,
       last_activity  = ?2,
       last_json      = CASE WHEN ?3 > last_t THEN ?4 ELSE last_json END,
       last_t         = MAX(last_t, ?3),
       overdue_at     = CASE WHEN ?5 > overdue_set_t THEN ?6 ELSE overdue_at END,
       overdue_set_t  = MAX(overdue_set_t, ?5),
       status         = CASE WHEN ?7 > state_t THEN ?8  ELSE status END,
       ended_at       = CASE WHEN ?7 > state_t THEN ?9  ELSE ended_at END,
       end_learned_at = CASE WHEN ?7 > state_t THEN ?10 ELSE end_learned_at END,
       state_t        = MAX(state_t, ?7),
       dest_json      = CASE WHEN ?12 > dest_t THEN ?13 ELSE dest_json END,
       dest_t         = MAX(dest_t, ?12),
       replaced_by    = CASE WHEN ?14 > replaced_t THEN ?15 ELSE replaced_by END,
       replaced_t     = MAX(replaced_t, ?14)
     WHERE id = ?11 RETURNING status`,
  ).bind(a.addCount, a.lastActivity, a.lastT, a.lastJson, a.overdueT, a.overdueAt,
    a.stateT, a.status, a.endedAt, a.endLearnedAt, trip.id,
    a.destT, a.destJson, a.replacedT, a.replacedBy).all());

  return { status: updated.results[0]?.status ?? a.next.status, results };
}

// 3. Read
async function read(body, env, now, m) {
  let after = 0;
  if (body.after !== undefined && body.after !== null) {
    if (!Number.isInteger(body.after) || body.after < 0) throw badRequest();
    after = body.after;
  }
  // routes step 3: the route version the follower already holds (absent = none).
  let haveRoute = null;
  if (body.haveRoute !== undefined && body.haveRoute !== null) {
    if (!Number.isInteger(body.haveRoute) || body.haveRoute < 1) throw badRequest();
    haveRoute = body.haveRoute;
  }
  const trip = await tripByKey(env, m, 'family_key_hash', body.familyKey);
  let items = [];
  if (trip.status === 'underway') {
    const res = m.add(await env.DB.prepare(
      `SELECT seq, t, kind, lat, lon, sog, bat, value, label FROM items
       WHERE trip_id = ? AND seq > ? ORDER BY seq LIMIT ?`,
    ).bind(trip.id, after, MAX_READ_ITEMS + 1).all());
    items = res.results;
  }
  return shapeRead(trip, items, now, intSetting(env.POLL_SECONDS, 10), haveRoute);
}

// 3b. Route change (routes step 3): a whole new route during a trip.
async function routeChange(body, env, now, m) {
  const trip = await tripByKey(env, m, 'trip_key_hash', body.tripKey);
  const c = checkRouteChange(body, trip, now);
  if (!c.ok) {
    if (c.error === 'not_underway') throw new Answer(409, 'not_underway');
    throw new Answer(400, c.error);
  }
  if (!c.next) return { status: trip.status, routeV: trip.route_v };
  const n = c.next;
  // Guarded: still underway, still older, still under the limit (two changes at once).
  const res = m.add(await env.DB.prepare(
    `UPDATE trips SET route_json = ?, route_v = route_v + 1, route_t = ?, route_changes = route_changes + 1,
       route_req = ?, planned_arrival = ?,
       overdue_at = CASE WHEN ? > overdue_set_t THEN ? ELSE overdue_at END, overdue_set_t = MAX(overdue_set_t, ?),
       dest_json = CASE WHEN ? > dest_t THEN NULL ELSE dest_json END, dest_t = MAX(dest_t, ?), last_activity = ?
     WHERE id = ? AND status = 'underway' AND route_t < ? AND route_changes < ?
     RETURNING route_v, status`,
  ).bind(n.route_json, n.route_t, n.route_req, n.planned_arrival,
    n.route_t, body.overdueAt, n.route_t, n.route_t, n.route_t, now,
    trip.id, n.route_t, MAX_ROUTE_CHANGES).all());
  const row = res.results[0];
  if (row) return { status: row.status, routeV: row.route_v };
  // Lost a race (review 3): say why, unless the winner was this same change.
  const cur = m.add(await env.DB.prepare('SELECT status, route_v, route_t, route_changes, route_req FROM trips WHERE id = ?')
    .bind(trip.id).all()).results[0];
  if (!cur || cur.route_req === body.id || cur.route_t >= n.route_t) return { status: cur ? cur.status : trip.status, routeV: cur ? cur.route_v : trip.route_v };
  if (cur.status !== 'underway') throw new Answer(409, 'not_underway');
  throw new Answer(400, 'too_many');
}

// 4. New family link
async function newLink(body, env, now, m) {
  if (!isKeyShape(body.tripKey)) throw notFound();
  const familyKey = newKey();
  const res = m.add(await env.DB.prepare('UPDATE trips SET family_key_hash = ? WHERE trip_key_hash = ?')
    .bind(await hashKey(familyKey), await hashKey(body.tripKey)).run());
  if (!res.meta.changes) throw notFound();
  return { familyKey };
}

// 5. Delete
async function del(body, env, now, m) {
  if (!isKeyShape(body.tripKey)) throw notFound();
  const h = await hashKey(body.tripKey);
  const res = m.add(await env.DB.batch([
    env.DB.prepare('DELETE FROM items WHERE trip_id IN (SELECT id FROM trips WHERE trip_key_hash = ?)').bind(h),
    env.DB.prepare('DELETE FROM trips WHERE trip_key_hash = ?').bind(h),
    env.DB.prepare('DELETE FROM handover_codes WHERE trip_id NOT IN (SELECT id FROM trips)'),
  ]));
  if (!res[1].meta.changes) throw notFound();
  return { deleted: true };
}

// 6. Hand-over code: the captain's first device asks for a 6-digit code that
// picks up this trip on their other device. One code per trip at a time.
async function handoverCode(body, env, now, m) {
  if (!validCodeRequest(body)) throw badRequest();
  const trip = await tripByKey(env, m, 'trip_key_hash', body.tripKey);
  if (trip.status !== 'underway') throw new Answer(409, 'ended');
  m.add(await env.DB.batch([
    env.DB.prepare('DELETE FROM handover_codes WHERE trip_id = ? OR expires_at < ?').bind(trip.id, now),
  ]));
  const expiresAt = now + CODE_LIFE_MS;
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const res = m.add(await env.DB.prepare(
      'INSERT OR IGNORE INTO handover_codes (code_hash, trip_id, payload, expires_at) VALUES (?, ?, ?, ?)',
    ).bind(await hashKey('code:' + code), trip.id, body.payload, expiresAt).run());
    if (res.meta.changes) return { code, expiresAt };
  }
  throw new Answer(503, 'busy');
}

// 7. Pick up: the other device trades the code for the hand-over details.
// Good once; 10 wrong codes from one network in 10 minutes and it waits.
async function pickup(body, env, now, m, request) {
  const who = await hashKey('who:' + (request.headers.get('CF-Connecting-IP') || 'unknown'));
  const win = tryWindow(now);
  const tries = m.add(await env.DB.prepare('SELECT n FROM code_tries WHERE who_hash = ? AND win = ?').bind(who, win).all());
  if ((tries.results[0]?.n ?? 0) >= MAX_WRONG_CODES) throw new Answer(429, 'slow');
  const code = cleanCode(body.code);
  const found = code && m.add(await env.DB.prepare(
    `DELETE FROM handover_codes WHERE code_hash = ? AND expires_at >= ?
     RETURNING payload, (SELECT status FROM trips WHERE trips.id = handover_codes.trip_id) AS status`,
  ).bind(await hashKey('code:' + code), now).all()).results[0];
  if (!found) {
    m.add(await env.DB.prepare(
      'INSERT INTO code_tries (who_hash, win, n) VALUES (?, ?, 1) ON CONFLICT(who_hash, win) DO UPDATE SET n = n + 1',
    ).bind(who, win).run());
    throw new Answer(404, 'code');
  }
  if (found.status !== 'underway') throw new Answer(409, 'ended');
  return { payload: found.payload };
}

const ROUTES = {
  '/v1/start': start,
  '/v1/add': add,
  '/v1/read': read,
  '/v1/route': routeChange,
  '/v1/new-link': newLink,
  '/v1/delete': del,
  '/v1/handover-code': handoverCode,
  '/v1/pickup': pickup,
};

// Daily clean-up.
export async function cleanup(env, now) {
  const c = cleanupCutoffs(now);
  const which = `(status <> 'underway' AND end_learned_at < ?1) OR (status = 'underway' AND last_activity < ?2)`;
  return env.DB.batch([
    env.DB.prepare(`DELETE FROM items WHERE trip_id IN (SELECT id FROM trips WHERE ${which})`)
      .bind(c.endedBefore, c.idleBefore),
    env.DB.prepare(`DELETE FROM trips WHERE ${which}`).bind(c.endedBefore, c.idleBefore),
    env.DB.prepare('DELETE FROM counters WHERE day < ?1').bind(c.countersBefore),
    env.DB.prepare('DELETE FROM handover_codes WHERE expires_at < ?1').bind(now),
    env.DB.prepare('DELETE FROM code_tries WHERE win < ?1').bind(tryWindow(now) - 1),
  ]);
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    const m = meter();
    let status = 200;
    let out;
    try {
      const handler = ROUTES[new URL(request.url).pathname];
      if (request.method !== 'POST' || !handler) throw notFound();
      const body = await readBody(request);
      out = await handler(body, env, Date.now(), m, request);
    } catch (e) {
      if (e instanceof Answer) {
        status = e.status;
        out = e.body;
      } else {
        status = 500;
        out = { error: 'server' };
      }
    }
    if (env.DEBUG_META === '1') out = { ...out, debug: { rowsRead: m.rowsRead, rowsWritten: m.rowsWritten } };
    return new Response(JSON.stringify(out), { status, headers });
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanup(env, Date.now()));
  },
};
