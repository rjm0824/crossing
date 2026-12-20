import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanText, validateStart, checkItem, applyItems, shapeRead, checkRouteChange,
  capAllows, cleanupCutoffs, utcDay, MINUTE, HOUR, DAY,
} from '../src/rules.js';

const NOW = Date.UTC(2026, 10, 25, 14, 0, 0);

function startBody(over = {}) {
  return {
    invite: 'not-checked-here',
    boat: "Goof n' Off",
    captain: 'RJ',
    route: {
      name: 'West Palm to Green Turtle',
      points: [
        { name: 'Lake Worth Inlet', lat: 26.77, lon: -80.03 },
        { name: 'Green Turtle', lat: 26.76, lon: -77.33 },
      ],
      dest: 'Green Turtle',
      cruiseKt: 26,
    },
    plannedArrival: NOW + 6 * HOUR,
    overdueAt: NOW + 8 * HOUR,
    ...over,
  };
}

function trip(over = {}) {
  return {
    id: 1, boat: "Goof n' Off", captain: 'RJ',
    route_json: JSON.stringify({ name: 'R', points: [], dest: 'Green Turtle' }),
    planned_arrival: NOW + 6 * HOUR, overdue_at: NOW + 8 * HOUR, overdue_set_t: 0,
    status: 'underway', state_t: 0, started_at: NOW - HOUR,
    ended_at: null, end_learned_at: null, last_json: null, last_t: 0,
    last_activity: NOW - HOUR, item_count: 0,
    ...over,
  };
}

const pos = (id, t, extra = {}) => ({ id, t, kind: 'pos', lat: 26.7, lon: -79.9, ...extra });
const ev = (id, t, kind, extra = {}) => ({ id, t, kind, ...extra });
const rowOf = (item, tr = trip()) => {
  const c = checkItem(item, tr, NOW);
  assert.ok(c.ok, `expected ${item.id} accepted, got ${c.refused}`);
  return c.row;
};

describe('cleanText', () => {
  test('keeps ordinary text', () => assert.equal(cleanText("Goof n' Off", 40), "Goof n' Off"));
  test('removes control and direction characters', () =>
    assert.equal(cleanText('Bo\u0007at‮⁦ X', 40), 'Boat X'));
  test('cuts to the limit in characters a person would count', () => {
    assert.equal(cleanText('🐟🐟🐟🐟', 3), '🐟🐟🐟');
    assert.equal(cleanText('a'.repeat(50), 40).length, 40);
  });
  test('empty after cleaning is null', () => {
    assert.equal(cleanText('\u0000 ‏', 40), null);
    assert.equal(cleanText(42, 40), null);
  });
});

describe('validateStart', () => {
  test('accepts a good body', () => {
    const v = validateStart(startBody(), NOW);
    assert.equal(v.ok, true);
    assert.equal(v.fields.boat, "Goof n' Off");
    assert.equal(JSON.parse(v.fields.route_json).cruiseKt, 26);
  });
  test('accepts a route without cruiseKt', () => {
    const b = startBody(); delete b.route.cruiseKt;
    assert.equal(validateStart(b, NOW).ok, true);
  });
  const bad = (name, body) => test(`refuses ${name}`, () =>
    assert.deepEqual(validateStart(body, NOW), { error: 'bad_request' }));
  bad('a body that is not an object', null);
  bad('an empty boat name', startBody({ boat: '\u0000' }));
  bad('a missing first name', startBody({ captain: undefined }));
  bad('an empty route name', startBody({ route: { ...startBody().route, name: ' ' } }));
  bad('an empty destination', startBody({ route: { ...startBody().route, dest: '' } }));
  bad('an empty point name', startBody({ route: { ...startBody().route,
    points: [{ name: '', lat: 1, lon: 1 }, { name: 'B', lat: 1, lon: 1 }] } }));
  bad('a route with 1 point', startBody({ route: { ...startBody().route,
    points: [{ name: 'A', lat: 1, lon: 1 }] } }));
  bad('a route with 31 points', startBody({ route: { ...startBody().route,
    points: Array.from({ length: 31 }, (_, i) => ({ name: 'P' + i, lat: 1, lon: 1 })) } }));
  bad('latitude out of range', startBody({ route: { ...startBody().route,
    points: [{ name: 'A', lat: 91, lon: 1 }, { name: 'B', lat: 1, lon: 1 }] } }));
  bad('longitude out of range', startBody({ route: { ...startBody().route,
    points: [{ name: 'A', lat: 1, lon: -181 }, { name: 'B', lat: 1, lon: 1 }] } }));
  bad('cruiseKt out of range', startBody({ route: { ...startBody().route, cruiseKt: 71 } }));
  bad('planned arrival in the past', startBody({ plannedArrival: NOW - 1 }));
  bad('overdue more than 14 days ahead', startBody({ overdueAt: NOW + 15 * DAY }));
  bad('overdue earlier than planned arrival', startBody({ overdueAt: NOW + 5 * HOUR }));
  bad('a time that is not a whole number', startBody({ plannedArrival: NOW + 1.5 }));
  test('a route with 30 points is fine', () => {
    const b = startBody({ route: { ...startBody().route,
      points: Array.from({ length: 30 }, (_, i) => ({ name: 'P' + i, lat: 1, lon: 1 })) } });
    assert.equal(validateStart(b, NOW).ok, true);
  });
});

describe('checkItem', () => {
  const tr = trip();
  test('accepts a position with speed and battery', () => {
    const c = checkItem(pos('p1', NOW, { sog: 24.5, bat: 76 }), tr, NOW);
    assert.equal(c.ok, true);
    assert.equal(c.row.sog, 24.5);
    assert.equal(c.row.bat, 76);
  });
  test('accepts a check-in, a waypoint, overdue, ended and resumed', () => {
    for (const it of [ev('e1', NOW, 'checkin'), ev('e2', NOW, 'waypoint', { label: 'Memory Rock' }),
      ev('e3', NOW, 'overdue', { value: NOW + HOUR }), ev('e4', NOW, 'ended', { value: 'arrived' }),
      ev('e5', NOW, 'resumed')]) {
      assert.equal(checkItem(it, tr, NOW).ok, true, it.kind);
    }
  });
  test('ignores fields not listed for a kind', () => {
    const c = checkItem(ev('e1', NOW, 'checkin', { lat: 5, label: 'x' }), tr, NOW);
    assert.equal(c.row.lat, null);
    assert.equal(c.row.label, null);
  });
  const refused = (name, item, why, id = item && item.id) => test(`refuses ${name}`, () =>
    assert.deepEqual(checkItem(item, tr, NOW), { id: id ?? null, refused: why }));
  refused('an entry that is not an object', 'x', 'invalid', null);
  refused('an entry with no id', { t: NOW, kind: 'checkin' }, 'invalid', null);
  refused('an id with a space', ev('a b', NOW, 'checkin'), 'invalid', null);
  refused('an id over 40 characters', ev('a'.repeat(41), NOW, 'checkin'), 'invalid', null);
  refused('an unknown kind', ev('e1', NOW, 'party'), 'invalid');
  refused('a time that is not whole', ev('e1', NOW + 0.5, 'checkin'), 'invalid');
  refused('a position without latitude', { id: 'p1', t: NOW, kind: 'pos', lon: 1 }, 'invalid');
  refused('a position off the map', pos('p1', NOW, { lat: 95 }), 'invalid');
  refused('speed over 100', pos('p1', NOW, { sog: 101 }), 'invalid');
  refused('battery over 100', pos('p1', NOW, { bat: 101 }), 'invalid');
  refused('battery not whole', pos('p1', NOW, { bat: 50.5 }), 'invalid');
  refused('a waypoint without a label', ev('e1', NOW, 'waypoint'), 'invalid');
  refused('overdue before the trip started', ev('e1', NOW, 'overdue', { value: tr.started_at - 1 }), 'invalid');
  refused('overdue more than 14 days ahead', ev('e1', NOW, 'overdue', { value: NOW + 15 * DAY }), 'invalid');
  refused('ended with an unknown value', ev('e1', NOW, 'ended', { value: 'sank' }), 'invalid');
  refused('a time over 10 minutes ahead', ev('e1', NOW + 11 * MINUTE, 'checkin'), 'future');
  refused('a time over 10 minutes before the start', ev('e1', tr.started_at - 11 * MINUTE, 'checkin'), 'early');
  test('accepts times just inside the 10-minute limits', () => {
    assert.equal(checkItem(ev('e1', NOW + 9 * MINUTE, 'checkin'), tr, NOW).ok, true);
    assert.equal(checkItem(ev('e1', tr.started_at - 9 * MINUTE, 'checkin'), tr, NOW).ok, true);
  });
  test('a full trip refuses positions, check-ins and waypoints', () => {
    const full = trip({ item_count: 5000 });
    assert.equal(checkItem(pos('p1', NOW), full, NOW).refused, 'full');
    assert.equal(checkItem(ev('e1', NOW, 'checkin'), full, NOW).refused, 'full');
    assert.equal(checkItem(ev('e2', NOW, 'waypoint', { label: 'X' }), full, NOW).refused, 'full');
  });
  test('a full trip still accepts ended, resumed and overdue', () => {
    const full = trip({ item_count: 5000 });
    assert.equal(checkItem(ev('e1', NOW, 'ended', { value: 'arrived' }), full, NOW).ok, true);
    assert.equal(checkItem(ev('e2', NOW, 'resumed'), full, NOW).ok, true);
    assert.equal(checkItem(ev('e3', NOW, 'overdue', { value: NOW + HOUR }), full, NOW).ok, true);
  });
  test('a trip at 4,999 items still accepts a position', () =>
    assert.equal(checkItem(pos('p1', NOW), trip({ item_count: 4999 }), NOW).ok, true));
});

describe('applyItems', () => {
  test('the newest position by device time becomes last, whatever the order', () => {
    const tr = trip();
    const rows = [rowOf(pos('a', NOW - 5 * MINUTE, { sog: 20 })), rowOf(pos('b', NOW - 20 * MINUTE))];
    const a = applyItems(tr, rows, NOW, 2);
    assert.equal(a.lastT, NOW - 5 * MINUTE);
    assert.deepEqual(JSON.parse(a.lastJson), { t: NOW - 5 * MINUTE, lat: 26.7, lon: -79.9, sog: 20 });
    assert.equal(a.next.item_count, 2);
    assert.equal(a.next.last_activity, NOW);
  });
  test('an older position does not replace a newer last position', () => {
    const tr = trip({ last_t: NOW - MINUTE, last_json: '{"t":1}' });
    const a = applyItems(tr, [rowOf(pos('a', NOW - 10 * MINUTE))], NOW, 1);
    assert.equal(a.lastT, 0);
    assert.equal(a.next.last_json, '{"t":1}');
  });
  test('a late "ended" sets the end time in the past and the window from now', () => {
    const ended = NOW - 2 * HOUR - 22 * MINUTE; // arrived 1:48, learned 4:10
    const tr = trip({ started_at: NOW - 8 * HOUR });
    const a = applyItems(tr, [rowOf(ev('e1', ended, 'ended', { value: 'arrived' }), tr)], NOW, 1);
    assert.equal(a.status, 'arrived');
    assert.equal(a.endedAt, ended);
    assert.equal(a.endLearnedAt, NOW);
    assert.equal(a.stateT, ended);
  });
  test('a second "ended" does not restart the 2-hour window', () => {
    const learned = NOW - HOUR;
    const tr = trip({ status: 'arrived', state_t: NOW - 70 * MINUTE, ended_at: NOW - 70 * MINUTE, end_learned_at: learned });
    const a = applyItems(tr, [rowOf(ev('e2', NOW - 30 * MINUTE, 'ended', { value: 'stopped' }), tr)], NOW, 1);
    assert.equal(a.endLearnedAt, learned);
    assert.equal(a.status, 'stopped');
  });
  test('"resumed" after "ended" reopens the trip', () => {
    const tr = trip({ status: 'arrived', state_t: NOW - 30 * MINUTE, ended_at: NOW - 30 * MINUTE, end_learned_at: NOW - 20 * MINUTE });
    const a = applyItems(tr, [rowOf(ev('r1', NOW - 10 * MINUTE, 'resumed'), tr)], NOW, 1);
    assert.equal(a.status, 'underway');
    assert.equal(a.endedAt, null);
    assert.equal(a.endLearnedAt, null);
  });
  test('"resumed" older than the "ended" changes nothing', () => {
    const tr = trip({ status: 'arrived', state_t: NOW - 10 * MINUTE, ended_at: NOW - 10 * MINUTE, end_learned_at: NOW - 5 * MINUTE });
    const a = applyItems(tr, [rowOf(ev('r1', NOW - 30 * MINUTE, 'resumed'), tr)], NOW, 1);
    assert.equal(a.stateT, 0);
    assert.equal(a.next.status, 'arrived');
  });
  test('an older "overdue" arriving after a newer one changes nothing', () => {
    const tr = trip({ overdue_set_t: NOW - 10 * MINUTE, overdue_at: NOW + 9 * HOUR });
    const a = applyItems(tr, [rowOf(ev('o1', NOW - 20 * MINUTE, 'overdue', { value: NOW + 3 * HOUR }), tr)], NOW, 1);
    assert.equal(a.overdueT, 0);
    assert.equal(a.next.overdue_at, NOW + 9 * HOUR);
  });
  test('a newer "overdue" changes the overdue time', () => {
    const tr = trip();
    const a = applyItems(tr, [rowOf(ev('o1', NOW, 'overdue', { value: NOW + 3 * HOUR }), tr)], NOW, 1);
    assert.equal(a.overdueT, NOW);
    assert.equal(a.overdueAt, NOW + 3 * HOUR);
  });
  test('an event with the same device time as the one applied changes nothing', () => {
    const tr = trip({ status: 'arrived', state_t: NOW - MINUTE, ended_at: NOW - MINUTE, end_learned_at: NOW });
    const a = applyItems(tr, [rowOf(ev('r1', NOW - MINUTE, 'resumed'), tr)], NOW, 1);
    assert.equal(a.stateT, 0);
  });
  test('events in one batch apply by device time, then batch order', () => {
    const tr = trip();
    // Arrives out of order: resumed (later) first, ended (earlier) second.
    const rows = [rowOf(ev('r1', NOW - 5 * MINUTE, 'resumed')), rowOf(ev('e1', NOW - 10 * MINUTE, 'ended', { value: 'arrived' }))];
    assert.equal(applyItems(tr, rows, NOW, 2).status, 'underway');
    // Same time: the first in the batch wins.
    const tie = [rowOf(ev('e1', NOW - 5 * MINUTE, 'ended', { value: 'arrived' })), rowOf(ev('e2', NOW - 5 * MINUTE, 'ended', { value: 'stopped' }))];
    assert.equal(applyItems(tr, tie, NOW, 2).status, 'arrived');
  });
  test('positions and check-ins on an ended trip do not change its status', () => {
    const tr = trip({ status: 'stopped', state_t: NOW - HOUR, ended_at: NOW - HOUR, end_learned_at: NOW - HOUR });
    const a = applyItems(tr, [rowOf(pos('p9', NOW), tr), rowOf(ev('c9', NOW, 'checkin'), tr)], NOW, 2);
    assert.equal(a.stateT, 0);
    assert.equal(a.next.status, 'stopped');
  });
  test('a repeated batch (nothing new stored) still repairs state', () => {
    const tr = trip();
    const a = applyItems(tr, [rowOf(ev('e1', NOW, 'ended', { value: 'arrived' }))], NOW, 0);
    assert.equal(a.addCount, 0);
    assert.equal(a.status, 'arrived');
  });
});

describe('shapeRead', () => {
  test('underway answer carries the trail, last and poll time', () => {
    const tr = trip({ last_json: '{"t":5,"lat":1,"lon":2}' });
    const items = [{ seq: 413, t: 5, kind: 'pos', lat: 1, lon: 2, sog: null, bat: null, value: null, label: null },
      { seq: 414, t: 6, kind: 'overdue', lat: null, lon: null, sog: null, bat: null, value: '123', label: null }];
    const r = shapeRead(tr, items, NOW, 30);
    assert.equal(r.status, 'underway');
    assert.equal(r.overdue, false);
    assert.deepEqual(r.items[0], { seq: 413, t: 5, kind: 'pos', lat: 1, lon: 2 });
    assert.deepEqual(r.items[1], { seq: 414, t: 6, kind: 'overdue', value: 123 });
    assert.deepEqual(r.last, { t: 5, lat: 1, lon: 2 });
    assert.equal(r.more, false);
    assert.equal(r.pollSeconds, 30);
    assert.equal(r.now, NOW);
  });
  test('last is null before any position', () => assert.equal(shapeRead(trip(), [], NOW, 30).last, null));
  test('more is true past 500 items, and only 500 are returned', () => {
    const items = Array.from({ length: 501 }, (_, i) => ({ seq: i + 1, t: 1, kind: 'checkin' }));
    const r = shapeRead(trip(), items, NOW, 30);
    assert.equal(r.items.length, 500);
    assert.equal(r.more, true);
  });
  test('a silent trip three days past its overdue time still returns last and overdue', () => {
    const tr = trip({ overdue_at: NOW - 3 * DAY, last_t: NOW - 3 * DAY - HOUR,
      last_json: JSON.stringify({ t: NOW - 3 * DAY - HOUR, lat: 26.71, lon: -78.95 }) });
    const r = shapeRead(tr, [], NOW, 30);
    assert.equal(r.overdue, true);
    assert.equal(r.last.lat, 26.71);
    assert.deepEqual(r.items, []);
  });
  test('within 2 hours of learning of the end: no positions; arrived adds the named points and start time', () => {
    const points = [{ name: 'Guana Cay', lat: 26.695, lon: -77.13 }, { name: 'Green Turtle', lat: 26.77, lon: -77.33 }];
    const tr = trip({ status: 'arrived', ended_at: NOW - 3 * HOUR, end_learned_at: NOW - 119 * MINUTE,
      started_at: NOW - 9 * HOUR, last_json: '{"t":1,"lat":1,"lon":1}',
      route_json: JSON.stringify({ name: 'R', points, dest: 'Green Turtle' }) });
    const r = shapeRead(tr, [], NOW, 30);
    assert.deepEqual(r, { status: 'arrived', boat: "Goof n' Off", captain: 'RJ', dest: 'Green Turtle',
      endedAt: NOW - 3 * HOUR, now: NOW, pollSeconds: 300, points, startedAt: NOW - 9 * HOUR });
    assert.equal(r.last, undefined, 'no last position');
    assert.equal(r.items, undefined, 'no items');
  });
  test('sharing stopped by hand: no positions, no route, no start time', () => {
    const tr = trip({ status: 'stopped', ended_at: NOW - HOUR, end_learned_at: NOW - HOUR,
      last_json: '{"t":1,"lat":1,"lon":1}',
      route_json: JSON.stringify({ name: 'R', points: [{ name: 'A', lat: 1, lon: 1 }], dest: 'Green Turtle' }) });
    assert.deepEqual(shapeRead(tr, [], NOW, 30), { status: 'stopped', boat: "Goof n' Off", captain: 'RJ',
      dest: 'Green Turtle', endedAt: NOW - HOUR, now: NOW, pollSeconds: 300 });
  });
  test('after 2 hours it is closed', () => {
    const tr = trip({ status: 'stopped', ended_at: NOW - 3 * HOUR, end_learned_at: NOW - 2 * HOUR });
    assert.deepEqual(shapeRead(tr, [], NOW, 30), { status: 'closed' });
  });
});

describe('capAllows', () => {
  test('the 50th start is allowed', () => assert.equal(capAllows(50, 50), true));
  test('the 51st start is refused', () => assert.equal(capAllows(51, 50), false));
});

describe('cleanupCutoffs', () => {
  test('7 days, 30 days and the UTC date 7 days ago', () => {
    const c = cleanupCutoffs(NOW);
    assert.equal(c.endedBefore, NOW - 7 * DAY);
    assert.equal(c.idleBefore, NOW - 30 * DAY);
    assert.equal(c.countersBefore, '2026-11-18');
  });
  test('a trip ended 8 days ago is past the cut-off; 6 days ago is not', () => {
    const c = cleanupCutoffs(NOW);
    assert.ok(NOW - 8 * DAY < c.endedBefore);
    assert.ok(!(NOW - 6 * DAY < c.endedBefore));
  });
  test('utcDay uses UTC, not local time', () =>
    assert.equal(utcDay(Date.UTC(2026, 10, 19, 23, 30)), '2026-11-19'));
});

describe('R1 (Dec 7, 2026): trip type, Left at, new destination, replaced link', () => {
  const KEY = 'a'.repeat(32);
  test('a start with no type is a crossing; "track" is kept', () => {
    assert.equal(validateStart(startBody(), NOW).fields.trip_type, 'crossing');
    assert.equal(validateStart(startBody({ type: 'track' }), NOW).fields.trip_type, 'track');
  });
  test('refuses an unknown trip type', () =>
    assert.deepEqual(validateStart(startBody({ type: 'race' }), NOW), { error: 'bad_request' }));
  test('Just tracking may start with no route points; a crossing may not', () => {
    const none = { ...startBody().route, points: [] };
    assert.equal(validateStart(startBody({ type: 'track', route: none }), NOW).ok, true);
    assert.deepEqual(validateStart(startBody({ route: none }), NOW), { error: 'bad_request' });
  });
  test('Left at: earlier today is kept; more than 12 hours ago or in the future is refused', () => {
    assert.equal(validateStart(startBody({ leftAt: NOW - 2 * HOUR }), NOW).fields.left_at, NOW - 2 * HOUR);
    assert.equal(validateStart(startBody(), NOW).fields.left_at, null);
    assert.deepEqual(validateStart(startBody({ leftAt: NOW - 13 * HOUR }), NOW), { error: 'bad_request' });
    assert.deepEqual(validateStart(startBody({ leftAt: NOW + HOUR }), NOW), { error: 'bad_request' });
    assert.deepEqual(validateStart(startBody({ leftAt: NOW - 1.5 }), NOW), { error: 'bad_request' });
  });
  test('a new destination needs a name and a point', () => {
    const r = rowOf(ev('d1', NOW, 'dest', { lat: 26.78, lon: -80.05, label: 'Riviera Beach Marina' }));
    assert.equal(r.label, 'Riviera Beach Marina');
    assert.equal(r.lat, 26.78);
    assert.equal(checkItem(ev('d2', NOW, 'dest', { lat: 26.78, lon: -80.05 }), trip(), NOW).refused, 'invalid');
    assert.equal(checkItem(ev('d3', NOW, 'dest', { lat: 99, lon: -80, label: 'X' }), trip(), NOW).refused, 'invalid');
  });
  test('replaced needs a family key', () => {
    assert.equal(rowOf(ev('r1', NOW, 'replaced', { value: KEY })).value, KEY);
    assert.equal(checkItem(ev('r2', NOW, 'replaced', { value: 'not-a-key' }), trip(), NOW).refused, 'invalid');
  });
  test('the newest destination by device time wins, whatever the order', () => {
    const a = rowOf(ev('d1', NOW - 5, 'dest', { lat: 1, lon: 1, label: 'Old' }));
    const b = rowOf(ev('d2', NOW - 1, 'dest', { lat: 2, lon: 2, label: 'New' }));
    const out = applyItems(trip(), [b, a], NOW, 2);
    assert.equal(out.destT, NOW - 1);
    assert.deepEqual(JSON.parse(out.destJson), { name: 'New', lat: 2, lon: 2, t: NOW - 1 });
    const later = applyItems(trip({ dest_t: NOW }), [a], NOW, 1);
    assert.equal(later.destT, 0, 'older than what is applied changes nothing');
  });
  test('replaced is applied once, newest wins', () => {
    const out = applyItems(trip(), [rowOf(ev('r1', NOW - 2, 'replaced', { value: KEY }))], NOW, 1);
    assert.equal(out.replacedBy, KEY);
    assert.equal(out.replacedT, NOW - 2);
  });
  test('underway answer adds type, Left at and the new destination only when set', () => {
    const plain = shapeRead(trip(), [], NOW, 30);
    assert.equal(plain.type, undefined);
    assert.equal(plain.leftAt, undefined);
    assert.equal(plain.newDest, undefined);
    const r = shapeRead(trip({ trip_type: 'track', left_at: NOW - 2 * HOUR,
      dest_json: '{"name":"Riviera Beach Marina","lat":26.78,"lon":-80.05,"t":5}' }), [], NOW, 30);
    assert.equal(r.type, 'track');
    assert.equal(r.leftAt, NOW - 2 * HOUR);
    assert.deepEqual(r.newDest, { name: 'Riviera Beach Marina', lat: 26.78, lon: -80.05, t: 5 });
  });
  test('ended answers keep type, Left at, new destination; stopped adds replacedBy', () => {
    const base = { ended_at: NOW - HOUR, end_learned_at: NOW - HOUR, trip_type: 'track', left_at: NOW - 5 * HOUR,
      dest_json: '{"name":"Home","lat":1,"lon":2,"t":3}', replaced_by: KEY };
    const stopped = shapeRead(trip({ ...base, status: 'stopped' }), [], NOW, 30);
    assert.equal(stopped.type, 'track');
    assert.equal(stopped.leftAt, NOW - 5 * HOUR);
    assert.equal(stopped.newDest.name, 'Home');
    assert.equal(stopped.replacedBy, KEY);
    assert.equal(stopped.last, undefined, 'still no position');
    const arrived = shapeRead(trip({ ...base, status: 'arrived' }), [], NOW, 30);
    assert.equal(arrived.replacedBy, undefined, 'only a stopped trip says it was replaced');
  });
  test('a full trip refuses a new destination but still takes replaced', () => {
    const full = trip({ item_count: 5000 });
    assert.equal(checkItem(ev('d1', NOW, 'dest', { lat: 1, lon: 1, label: 'X' }), full, NOW).refused, 'full');
    assert.equal(checkItem(ev('r1', NOW, 'replaced', { value: KEY }), full, NOW).ok, true);
  });
});

// ---- Hand-over by short code (Dec 16, 2026) ----
import { cleanCode, newCode, validCodeRequest, tryWindow, CODE_LIFE_MS, MAX_WRONG_CODES } from '../src/rules.js';
describe('hand-over code', () => {
  test('a code is 6 digits; spaces are fine, anything else is not', () => {
    assert.equal(cleanCode('482913'), '482913');
    assert.equal(cleanCode('482 913'), '482913');
    assert.equal(cleanCode(' 012345 '), '012345');
    assert.equal(cleanCode('48291'), null);
    assert.equal(cleanCode('4829134'), null);
    assert.equal(cleanCode('48291a'), null);
    assert.equal(cleanCode(482913), null);
  });
  test('new codes are 6 digits and vary', () => {
    const seen = new Set();
    for (let i = 0; i < 200; i++) { const c = newCode(); assert.match(c, /^[0-9]{6}$/); seen.add(c); }
    assert.ok(seen.size > 190);
  });
  test('the payload must be text up to 2,000 characters', () => {
    assert.equal(validCodeRequest({ payload: '{"k":"x"}' }), true);
    assert.equal(validCodeRequest({ payload: '' }), false);
    assert.equal(validCodeRequest({ payload: 'x'.repeat(2001) }), false);
    assert.equal(validCodeRequest({ payload: { k: 1 } }), false);
    assert.equal(validCodeRequest(null), false);
  });
  test('good for 10 minutes; 10 wrong codes per 10-minute window', () => {
    assert.equal(CODE_LIFE_MS, 600000);
    assert.equal(MAX_WRONG_CODES, 10);
    assert.equal(tryWindow(NOW), tryWindow(NOW + 1));
    assert.notEqual(tryWindow(NOW), tryWindow(NOW + 600000));
  });
});

describe('routes step 3: Start keeps the line and Gulf Stream ticks', () => {
  const withRoute = (extra) => startBody({ route: { ...startBody().route, ...extra } });
  test('start keeps a line of 2 to 300 points, rounded to 5 decimals', () => {
    const line = [[26.7712345, -80.0312345], [26.5, -79.9], [26.3, -79.8]];
    const v = validateStart(withRoute({ line }), NOW);
    assert.deepEqual(JSON.parse(v.fields.route_json).line, [[26.77123, -80.03123], [26.5, -79.9], [26.3, -79.8]]);
  });
  test('start refuses a line over 300 points or with a bad pair', () => {
    const long = Array.from({ length: 301 }, (_, i) => [26 + i / 1000, -80]);
    assert.equal(validateStart(withRoute({ line: long }), NOW).error, 'bad_request');
    assert.equal(validateStart(withRoute({ line: [[26, -80], [99, -80]] }), NOW).error, 'bad_request');
    assert.equal(validateStart(withRoute({ line: [[26, -80]] }), NOW).error, 'bad_request');
    assert.equal(validateStart(withRoute({ line: [[26, -80], [26.1]] }), NOW).error, 'bad_request');
    assert.equal(validateStart(withRoute({ line: 'x' }), NOW).error, 'bad_request');
  });
  test('300 points is allowed', () => {
    const ok300 = Array.from({ length: 300 }, (_, i) => [26 + i / 1000, -80]);
    assert.equal(JSON.parse(validateStart(withRoute({ line: ok300 }), NOW).fields.route_json).line.length, 300);
  });
  test('start keeps the Gulf Stream tick, only when true', () => {
    const points = [{ name: 'A', lat: 26.7, lon: -80, stream: false }, { name: 'B', lat: 26.6, lon: -79.5, stream: true }];
    const r = JSON.parse(validateStart(withRoute({ points }), NOW).fields.route_json);
    assert.deepEqual(r.points, [{ name: 'A', lat: 26.7, lon: -80 }, { name: 'B', lat: 26.6, lon: -79.5, stream: true }]);
  });
  test('start with no line stores no line key (old trips unchanged)', () => {
    assert.equal('line' in JSON.parse(validateStart(startBody(), NOW).fields.route_json), false);
  });
});

describe('routes step 3: a whole-route change (POST /v1/route)', () => {
  const T = NOW - 60 * 1000;
  const base = (over = {}) => trip({ route_v: 1, route_t: 0, route_changes: 0, route_req: null, dest_t: 0, dest_json: null, ...over });
  const change = (over = {}) => ({
    tripKey: 'k', id: 'rc1', t: T,
    route: { name: 'Jupiter to Stuart', dest: 'St Lucie Inlet', points: [
      { name: 'Jupiter Inlet', lat: 26.944, lon: -80.07 }, { name: 'St Lucie Inlet', lat: 27.166, lon: -80.15, stream: true }],
      line: [[26.944, -80.07], [27.05, -80.08], [27.166, -80.15]] },
    plannedArrival: NOW + 2 * HOUR, overdueAt: NOW + 3 * HOUR, ...over,
  });
  test('a route change replaces the route, bumps the version and clears a new destination', () => {
    const c = checkRouteChange(change(), base({ dest_t: T - 5000, dest_json: '{"name":"X"}', overdue_set_t: T - 9000 }), NOW);
    assert.equal(c.ok, true);
    const n = c.next;
    assert.equal(n.route_v, 2); assert.equal(n.route_t, T); assert.equal(n.route_changes, 1); assert.equal(n.route_req, 'rc1');
    assert.equal(JSON.parse(n.route_json).dest, 'St Lucie Inlet');
    assert.equal(JSON.parse(n.route_json).line.length, 3);
    assert.equal(n.dest_json, null); assert.ok(n.dest_t >= T);
    assert.equal(n.planned_arrival, NOW + 2 * HOUR); assert.equal(n.overdue_at, NOW + 3 * HOUR); assert.ok(n.overdue_set_t >= T);
  });
  test('the same request id twice changes nothing (Review Focus 5)', () => {
    assert.deepEqual(checkRouteChange(change(), base({ route_req: 'rc1', route_t: T + 5000, route_v: 3 }), NOW), { ok: true, same: true });
  });
  test('an older route change loses to the newer one', () => {
    assert.deepEqual(checkRouteChange(change({ id: 'rc2' }), base({ route_t: T, route_v: 2, route_req: 'rc1' }), NOW), { ok: true, older: true });
  });
  test('the sixth change answers too_many', () => {
    assert.equal(checkRouteChange(change(), base({ route_changes: 5 }), NOW).error, 'too_many');
  });
  test('an ended trip refuses a route change (Review Focus 4)', () => {
    assert.equal(checkRouteChange(change(), base({ status: 'arrived' }), NOW).error, 'not_underway');
  });
  test('a bad route, bad id or bad times are refused as at Start', () => {
    const one = change(); one.route = { ...one.route, points: [one.route.points[0]] };
    assert.equal(checkRouteChange(one, base(), NOW).error, 'bad_request');
    assert.equal(checkRouteChange(change({ overdueAt: NOW + HOUR }), base(), NOW).error, 'bad_request');
    assert.equal(checkRouteChange(change({ t: NOW + 11 * MINUTE }), base(), NOW).error, 'bad_request');
    assert.equal(checkRouteChange(change({ id: 'bad id!' }), base(), NOW).error, 'bad_request');
    assert.equal(checkRouteChange(change({ plannedArrival: T - 1 }), base(), NOW).error, 'bad_request');   // before the change was made
  });
  test('a late older destination does not come back after a route change (Review Focus 2)', () => {
    const n = checkRouteChange(change(), base(), NOW).next;
    const late = rowOf(ev('d1', T - 60e3, 'dest', { lat: 26.5, lon: -80, label: 'Old spot' }), n);
    const a = applyItems(n, [late], NOW, 1);
    assert.equal(a.destT, 0);
    assert.equal(a.next.dest_json, null);
  });
});

describe('routes step 3: followers get the line only when they need it', () => {
  const line = [[26.944, -80.07], [27.05, -80.08], [27.166, -80.15]];
  const withLine = (over = {}) => trip({ route_json: JSON.stringify({ name: 'R', points: [], dest: 'St Lucie Inlet', line }), ...over });
  test('an old trip reads as before, plus routeV 1 and routeT 0 (Review Focus 1)', () => {
    const r = shapeRead(trip(), [], NOW, 30);
    assert.equal(r.routeV, 1); assert.equal(r.routeT, 0);
    assert.deepEqual(r.route, { name: 'R', points: [], dest: 'Green Turtle' });
  });
  test('a follower with the current version gets no line (Review Focus 3)', () => {
    const r = shapeRead(withLine({ route_v: 2, route_t: NOW - 1000 }), [], NOW, 30, 2);
    assert.equal('line' in r.route, false);
    assert.equal(r.routeV, 2); assert.equal(r.routeT, NOW - 1000);
  });
  test('a follower with an older version or none gets the line', () => {
    assert.equal(shapeRead(withLine({ route_v: 2 }), [], NOW, 30, 1).route.line.length, 3);
    assert.equal(shapeRead(withLine(), [], NOW, 30).route.line.length, 3);
  });
  test('the stored route is not changed by leaving the line out', () => {
    const tr = withLine();
    shapeRead(tr, [], NOW, 30, 1);
    assert.equal(JSON.parse(tr.route_json).line.length, 3);
  });
  test('an arrived answer carries the line', () => {
    const tr = withLine({ status: 'arrived', ended_at: NOW - HOUR, end_learned_at: NOW - HOUR });
    assert.equal(shapeRead(tr, [], NOW, 30).line.length, 3);
  });
  test('an arrived answer with no line has no line key', () => {
    const tr = trip({ status: 'arrived', ended_at: NOW - HOUR, end_learned_at: NOW - HOUR });
    assert.equal('line' in shapeRead(tr, [], NOW, 30), false);
  });
});

describe('routes step 3 review fixes', () => {
  const T = NOW - 60 * 1000;
  const base = (over = {}) => trip({ route_v: 1, route_t: 0, route_changes: 0, route_req: null, dest_t: 0, dest_json: null, ...over });
  const change = (over = {}) => ({ tripKey: 'k', id: 'rc1', t: T,
    route: { name: 'J to S', dest: 'S', points: [{ name: 'J', lat: 26.9, lon: -80.07 }, { name: 'S', lat: 27.1, lon: -80.15 }] },
    plannedArrival: NOW + 2 * HOUR, overdueAt: NOW + 3 * HOUR, ...over });
  test('a late route change keeps a newer overdue time and destination (review 1)', () => {
    const n = checkRouteChange(change(), base({ overdue_set_t: T + 5000, overdue_at: NOW + 5 * HOUR, dest_t: T + 5000, dest_json: '{"name":"New"}' }), NOW).next;
    assert.equal(n.overdue_at, NOW + 5 * HOUR);
    assert.equal(n.dest_json, '{"name":"New"}');
    assert.equal(n.planned_arrival, NOW + 2 * HOUR);
  });
  test('a retry of a stored change after the trip ended is still "same" (review 2a)', () => {
    assert.deepEqual(checkRouteChange(change(), base({ status: 'arrived', route_req: 'rc1' }), NOW), { ok: true, same: true });
  });
  test('a change made before its times passed is accepted on a late retry (review 2b)', () => {
    const old = change({ t: NOW - 4 * HOUR, plannedArrival: NOW - 2 * HOUR, overdueAt: NOW - HOUR });
    assert.equal(checkRouteChange(old, base({ started_at: NOW - 6 * HOUR }), NOW).ok, true);
    assert.equal(checkRouteChange(change({ plannedArrival: T - 1 }), base(), NOW).error, 'bad_request');
  });
  test('a device time from before the trip is refused (review 4)', () => {
    assert.equal(checkRouteChange(change({ t: 1 }), base(), NOW).error, 'bad_request');
  });
});
