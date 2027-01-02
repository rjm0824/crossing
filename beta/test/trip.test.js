// Checks for the trip maths (and, from step 2, the send-queue rules).
// Node:    node --test beta/test/trip.test.js
// Browser: beta/trip-test.html loads this file and lists PASS or FAIL.
(function () {
  'use strict';
  var inNode = typeof window === 'undefined' && typeof module !== 'undefined';
  var TM = inNode ? require('../js/trip-math.js') : window.TripMath;
  var QR = inNode ? require('../js/queue.js') : window.QueueRules;
  var CF = inNode ? require('../js/calendar.js') : window.CalendarFile;
  var TE = inNode ? require('../js/trip-events.js') : window.TripEvents;
  var FO = inNode ? require('../js/first-open.js') : window.FirstOpen;
  var SU = inNode ? require('../js/self-update.js') : window.SelfUpdate;
  var TO = inNode ? require('../js/tour.js') : window.Tour;
  var TI = inNode ? require('../js/tips.js') : window.Tips;
  var RW = inNode ? require('../js/route-weather.js') : window.RouteWeather;
  var SF = inNode ? require('../js/setup-form.js') : window.SetupForm;
  // plan.js is a Plan page script (globals); Node reads its guarded exports. The browser test page doesn't load it.
  var BS = inNode ? require('../js/boat-speed.js') : window.BoatSpeed;
  var PT = inNode ? require('../js/practice-tracker.js') : window.PracticeTracker;
  var RD = inNode ? (function () { try { return require('../js/radar.js'); } catch (e) { return null; } })() : (window.CXRadar || null);
  var RA = inNode ? (function () { try { return require('../js/rainahead.js'); } catch (e) { return null; } })() : (window.CXRain || null);
  // tripmap.js (Batch 12a): the boat marker's turn and flip rules (BoatMarker); the map itself needs Leaflet.
  var BM = inNode ? (function () { try { return require('../js/tripmap.js').BoatMarker; } catch (e) { return null; } })() : (window.BoatMarker || null);
  // Batch 12b: the boat-type table (boaticons.js) and the matcher on the saved type (setup.js).
  var BI = inNode ? (function () { try { return require('../js/boaticons.js'); } catch (e) { return null; } })()
    : (typeof BOAT_ICONS !== 'undefined' ? { BOAT_ICONS: BOAT_ICONS, GENERIC_ICON: GENERIC_ICON, BOAT_TYPES: BOAT_TYPES } : null);
  var CS = inNode ? (function () { try { return require('../js/setup.js'); } catch (e) { return null; } })() : (window.CXSetup || null);
  var DB12 = inNode ? require('../js/describe-boat.js') : window.DescribeBoat;
  var PL = inNode ? require('../js/plan.js') : (typeof planSummaries === 'function' ? { planSummaries: planSummaries } : null);

  var checks = [];
  function check(name, fn) { checks.push({ name: name, fn: fn }); }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }
  function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || 'values differ') + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b));
  }
  function near(a, b, tol, msg) {
    if (!(Math.abs(a - b) <= tol)) throw new Error((msg || 'not close') + ': got ' + a + ', want ' + b + ' ± ' + tol);
  }

  // ---- The routes, as in beta/js/settings.js ----
  var P = {
    guana: { name: 'Guana Cay', lat: 26.6950, lon: -77.1300 },
    whale: { name: 'Whale Cay Passage', lat: 26.7400, lon: -77.1900 },
    gtc: { name: 'Green Turtle Cay', lat: 26.7700, lon: -77.3300 },
    crab: { name: 'Crab Cay', lat: 26.9336, lon: -77.5967 },
    sale: { name: 'Bank (north of Great Sale)', lat: 27.0512, lon: -78.2122 },
    mangrove: { name: 'Bank (Mangrove Cay)', lat: 26.9726, lon: -78.6657 },
    memory: { name: 'Memory Rock (outside)', lat: 26.9134, lon: -79.0907 },
    stream: { name: 'Gulf Stream', lat: 26.8575, lon: -79.5633 },
    inlet: { name: 'Palm Beach Inlet', lat: 26.7722, lon: -80.0301 }
  };
  var HOME_POINTS = [P.guana, P.whale, P.gtc, P.crab, P.sale, P.mangrove, P.memory, P.stream, P.inlet];
  var OVER_POINTS = [P.inlet, P.stream, P.memory, P.mangrove, P.sale, P.crab, P.gtc];
  var HOME = {
    dir: 'home', points: HOME_POINTS, cruiseKt: 26,
    gate: { side: 'west', lon: -77.36 },
    arrive: { lat: 26.7722, lon: -80.0301, pastSide: 'west', pastLon: -80.035 }
  };
  var OVER = {
    dir: 'over', points: OVER_POINTS, cruiseKt: 26,
    gate: { side: 'east', lon: -80.02 },
    arrive: { lat: 26.7700, lon: -77.3300, pastSide: 'east', pastLon: -77.325 }
  };

  var YD_PER_NM = 2025.37;
  // A point the given number of yards due north of p.
  function north(p, yards) { return { lat: p.lat + yards / YD_PER_NM / 60, lon: p.lon }; }
  function reading(p, extra) {
    var r = { t: 0, lat: p.lat, lon: p.lon, speedKt: null, accM: 10 };
    for (var k in extra) r[k] = extra[k];
    return r;
  }
  function trip(startPoint, hideStart) {
    return { status: 'underway', hideStart: hideStart === true, startPoint: startPoint };
  }

  // ---- Distance left ----
  check('Distance left: the whole line at the start, 0 at the end', function () {
    var total = TM.lineLength(HOME_POINTS);
    ok(total > 150 && total < 200, 'trip home length looks wrong: ' + total);
    near(TM.leftNm(P.guana, HOME_POINTS), total, 0.01, 'at Guana');
    near(TM.leftNm(P.inlet, HOME_POINTS), 0, 0.01, 'at the inlet');
  });
  check('Distance left: a boat beside a long segment measures to the segment', function () {
    // 2 nm north of the middle of the Memory Rock to Gulf Stream leg.
    var mid = { lat: (P.memory.lat + P.stream.lat) / 2, lon: (P.memory.lon + P.stream.lon) / 2 };
    var boat = { lat: mid.lat + 2 / 60, lon: mid.lon };
    var a = TM.alongLine(boat, HOME_POINTS);
    var wantLeft = TM.distNm(mid, P.stream) + TM.distNm(P.stream, P.inlet);
    near(TM.leftNm(boat, HOME_POINTS), wantLeft, 0.3, 'left');
    ok(a.offNm > 1.5 && a.offNm < 2.1, 'off the line ' + a.offNm);
  });

  // ---- Start gate (RJ, Dec 16 2026: whole trip shown; "Hide my home" optional) ----
  check('Gate: with Hide my home off (the default), the whole trip is shown from the dock', function () {
    var off = trip(P.guana, false);
    eq(TM.mayShare(reading(P.guana), off, HOME), true, 'Guana');
    eq(TM.mayShare(reading(P.whale), off, HOME), true, 'Whale Cay');
    eq(TM.mayShare(reading(P.guana), { status: 'underway', startPoint: P.guana }, HOME), true, 'not set means off');
  });
  check('Gate: Hide my home on hides 500 yards round the start, nothing else (no Green Turtle line)', function () {
    var on = trip(P.guana, true);
    eq(TM.mayShare(reading(north(P.guana, 450)), on, HOME), false, '450 yards');
    eq(TM.mayShare(reading(north(P.guana, 550)), on, HOME), true, '550 yards');
    eq(TM.mayShare(reading(P.whale), on, HOME), true, 'Whale Cay, before Green Turtle');
  });
  check('Gate: Hide my home uses the arrival circle size', function () {
    var on = trip(P.guana, true), r1000 = 1000 * 0.9144 / 1852;
    eq(TM.mayShare(reading(north(P.guana, 800)), on, HOME, r1000), false, '800 yards, 1,000 yd circle');
    eq(TM.mayShare(reading(north(P.guana, 1100)), on, HOME, r1000), true, '1,100 yards');
  });
  check('Gate: a boat that comes back near its start is hidden again (Hide my home on)', function () {
    var t = trip(P.guana, true);
    eq(TM.mayShare(reading(P.whale), t, HOME), true, 'away');
    eq(TM.mayShare(reading(north(P.guana, 100)), t, HOME), false, 'back');
  });
  check('Gate: picked up on another device with no start point follows the first device', function () {
    eq(TM.mayShare(reading(P.whale), { status: 'underway', hideStart: true, startPoint: null, gateOpened: true }, HOME), true, 'opened');
    eq(TM.mayShare(reading(P.whale), { status: 'underway', hideStart: true, startPoint: null, gateOpened: false }, HOME), false, 'not yet');
  });
  check('Gate: nothing shared before the trip is underway, or from a poor reading', function () {
    var ended = { status: 'ended', hideStart: false, startPoint: P.guana };
    eq(TM.mayShare(reading({ lat: 26.80, lon: -77.40 }), ended, HOME), false, 'ended');
    eq(TM.mayShare(reading({ lat: 26.80, lon: -77.40 }, { accM: 500 }), trip(P.guana, false), HOME), false, 'poor reading');
  });

  // ---- Direction guard ----
  check('Direction guard: at Guana, nearer the start of the trip home and the end of the trip over', function () {
    eq(TM.nearerStart(P.guana, HOME_POINTS), true, 'trip home');
    eq(TM.nearerStart(P.guana, OVER_POINTS), false, 'trip over');
  });

  // ---- Arrival zone ----
  check('Arrival zone: 400 yards from the inlet point in, 600 yards out', function () {
    eq(TM.inArrivalZone(north(P.inlet, 400), HOME), true, '400 yards');
    eq(TM.inArrivalZone(north(P.inlet, 600), HOME), false, '600 yards');
  });
  check('circle-only arrival (routes step 2): inside the circle yes, past the longitude no', function () {
    var rules = { arrive: { lat: 26.5, lon: -80.05 }, arriveNm: 0.247 };
    eq(TM.inArrivalZone({ lat: 26.501, lon: -80.05 }, rules), true, 'inside');
    eq(TM.inArrivalZone({ lat: 26.5, lon: -79.0 }, rules), false, 'far east');
    eq(TM.inArrivalZone({ lat: 26.5, lon: -81.0 }, rules), false, 'far west');
    var wide = { arrive: { lat: 26.5, lon: -80.05 }, arriveNm: 1000 * 0.9144 / 1852 };
    eq(TM.inArrivalZone({ lat: 26.5 + 800 * 0.9144 / 111120, lon: -80.05 }, wide), true, '800 yards inside a 1,000-yard circle');
  });
  check('Arrival zone: west of 80.035°W counts as arrived', function () {
    eq(TM.inArrivalZone({ lat: 26.80, lon: -80.04 }, HOME), true);
  });
  check('Arrival zone, trip over: within 500 yards of Green Turtle, or east of 77.325°W', function () {
    eq(TM.inArrivalZone(north(P.gtc, 400), OVER), true, '400 yards');
    eq(TM.inArrivalZone({ lat: 26.70, lon: -77.30 }, OVER), true, 'past it');
    eq(TM.inArrivalZone({ lat: 26.85, lon: -77.45 }, OVER), false, 'not yet');
  });

  // ---- Accuracy ----
  check('Accuracy: 150 m good, 500 m not, missing not', function () {
    eq(TM.isGood(reading(P.gtc, { accM: 150 })), true, '150 m');
    eq(TM.isGood(reading(P.gtc, { accM: 500 })), false, '500 m');
    eq(TM.isGood(reading(P.gtc, { accM: null })), false, 'missing');
  });

  // ---- Speed and motion ----
  var NOW = Date.UTC(2026, 10, 29, 15, 0, 0);
  check('Speed: steady 24 kt gives 24', function () {
    var rs = [];
    for (var i = 0; i < 10; i++) rs.push({ t: NOW - i * 60e3, lat: 26.9, lon: -79, speedKt: 24, accM: 10 });
    near(TM.avgSpeed(rs, NOW), 24, 0.001);
    eq(TM.motion(24, 26), 'underway');
  });
  check('Speed: zeros give stopped', function () {
    var rs = [{ t: NOW - 60e3, lat: 26.9, lon: -79, speedKt: 0, accM: 10 }, { t: NOW, lat: 26.9, lon: -79, speedKt: 0, accM: 10 }];
    eq(TM.avgSpeed(rs, NOW), 0);
    eq(TM.motion(0, 26), 'stopped');
  });
  check('Speed: no readings give null and motion unknown', function () {
    eq(TM.avgSpeed([], NOW), null);
    eq(TM.motion(null, 26), 'unknown');
  });
  check('Speed: worked out from distance when the device gives none', function () {
    // 2 nm north in 5 minutes is 24 kt.
    var a = { t: NOW - 5 * 60e3, lat: 26.9, lon: -79, speedKt: null, accM: 10 };
    var b = { t: NOW, lat: 26.9 + 2 / 60, lon: -79, speedKt: null, accM: 10 };
    near(TM.avgSpeed([a, b], NOW), 24, 0.1);
  });
  check('Speed: readings older than 10 minutes are left out', function () {
    var rs = [{ t: NOW - 15 * 60e3, lat: 26.9, lon: -79, speedKt: 5, accM: 10 }, { t: NOW, lat: 26.9, lon: -79, speedKt: 25, accM: 10 }];
    near(TM.avgSpeed(rs, NOW), 25, 0.001);
  });
  check('Motion: under 40% of cruise is slow', function () {
    eq(TM.motion(10, 26), 'slow');
    eq(TM.motion(11, 26), 'underway');
  });
  check('Arrival estimate: distance over speed; none when stopped or no speed', function () {
    eq(TM.etaMs(NOW, 24, 24), NOW + 3600e3);
    eq(TM.etaMs(NOW, 24, 2), null, 'stopped');
    eq(TM.etaMs(NOW, 24, null), null, 'no speed');
  });

  // ---- Position read aloud ----
  check('Position read aloud: degrees and decimal minutes', function () {
    eq(TM.fmtLatLon(26.8123, -79.4567), "26° 48.74' N, 079° 27.40' W");
    eq(TM.fmtLatLon(26.0833, -80.0), "26° 05.00' N, 080° 00.00' W");
    eq(TM.fmtLatLon(26.99999, -79.99999), "27° 00.00' N, 080° 00.00' W", 'rounds up to whole degrees');
  });

  // ---- Family page states (made-up Read answers) ----
  var START = NOW - 3 * 3600e3;
  function underway(extra) {
    var r = {
      status: 'underway', overdue: false, boat: "Goof n' Off", captain: 'RJ',
      route: { name: 'Trip home', points: HOME_POINTS, dest: 'Palm Beach Inlet', cruiseKt: 26 },
      startedAt: START, plannedArrival: NOW + 3600e3, overdueAt: NOW + 2 * 3600e3,
      last: null, items: [], more: false, now: NOW, pollSeconds: 30
    };
    for (var k in extra) r[k] = extra[k];
    return r;
  }
  var atStream = { t: NOW - 2 * 60e3, lat: P.stream.lat, lon: P.stream.lon, sog: 24 };

  check('Family: bad link (no key, or not found)', function () {
    eq(TM.familyState(null, NOW).state, 'badlink', 'nothing');
    eq(TM.familyState({ error: 'nokey' }, NOW).state, 'badlink', 'no key');
    eq(TM.familyState({ error: 'not_found' }, NOW).state, 'badlink', 'not found');
  });
  check('Family: unavailable before any read worked', function () {
    var s = TM.familyState({ error: 'network' }, NOW);
    eq(s.state, 'unavailable');
    eq(s.unavailable, true);
  });
  check('Family: started, no position yet', function () {
    var s = TM.familyState(underway({ startedAt: NOW - 30 * 60e3 }), NOW);
    eq(s.state, 'started');
    eq(s.noPosLate, false);
  });
  check('Family: started, no position after 60 minutes', function () {
    var s = TM.familyState(underway({ startedAt: NOW - 64 * 60e3 }), NOW);
    eq(s.state, 'started');
    eq(s.noPosLate, true);
    eq(Math.round(s.sinceStartMs / 60e3), 64);
  });
  check('Family: underway, with distance left, estimate and age', function () {
    var s = TM.familyState(underway({ last: atStream }), NOW);
    eq(s.state, 'underway');
    near(s.leftNm, TM.distNm(P.stream, P.inlet), 0.05, 'left');
    eq(s.ageMs, 2 * 60e3);
    eq(s.sogKt, 24);
    eq(s.motion, 'underway');
    eq(s.etaMs, TM.etaMs(atStream.t, s.leftNm, 24));
    eq(s.etaPast, false);
    eq(s.overdue, false);
  });
  check('Family: slow and stopped', function () {
    var slow = TM.familyState(underway({ last: { t: NOW, lat: P.stream.lat, lon: P.stream.lon, sog: 8 } }), NOW);
    eq(slow.motion, 'slow');
    var stopped = TM.familyState(underway({ last: { t: NOW, lat: P.stream.lat, lon: P.stream.lon, sog: 1 } }), NOW);
    eq(stopped.motion, 'stopped');
    eq(stopped.etaMs, null, 'estimate on hold');
  });
  check('Family: quiet when the last position is over 20 minutes old', function () {
    var s = TM.familyState(underway({ last: { t: NOW - 43 * 60e3, lat: P.stream.lat, lon: P.stream.lon, sog: 24 } }), NOW);
    eq(s.state, 'quiet');
    eq(Math.round(s.ageMs / 60e3), 43);
  });
  check('Family: an estimate already in the past', function () {
    // Last heard 3 hours ago, 30-odd nm out at 24 kt.
    var s = TM.familyState(underway({ last: { t: NOW - 3 * 3600e3, lat: P.stream.lat, lon: P.stream.lon, sog: 24 } }), NOW);
    eq(s.etaPast, true);
    eq(s.state, 'quiet');
  });
  check('Family: overdue when the service says so', function () {
    var s = TM.familyState(underway({ last: atStream, overdue: true }), NOW);
    eq(s.overdue, true);
  });
  check('Family: overdue worked out by the page from the overdue time', function () {
    var r = underway({ last: atStream, overdue: false, overdueAt: NOW - 60e3 });
    eq(TM.familyState(r, NOW).overdue, true);
  });
  check('Family: overdue worked out with no successful read', function () {
    // The page holds an older answer; the latest read failed.
    var r = underway({ last: atStream, overdue: false, overdueAt: NOW - 60e3, error: 'network' });
    var s = TM.familyState(r, NOW);
    eq(s.overdue, true, 'overdue');
    eq(s.unavailable, true, 'unavailable');
    eq(s.state, 'underway', 'still shows the held position');
  });
  check('Family: overdue with no position', function () {
    var s = TM.familyState(underway({ overdueAt: NOW - 60e3 }), NOW);
    eq(s.state, 'started');
    eq(s.overdue, true);
  });
  check('Family: near the destination', function () {
    var p = north(P.inlet, 3 * YD_PER_NM);
    var s = TM.familyState(underway({ last: { t: NOW, lat: p.lat, lon: p.lon, sog: 20 }, overdue: true }), NOW);
    eq(s.nearDest, true);
    var far = TM.familyState(underway({ last: atStream }), NOW);
    eq(far.nearDest, false);
  });
  check('Family: arrived, stopped and closed', function () {
    var base = { boat: "Goof n' Off", captain: 'RJ', dest: 'Palm Beach Inlet', endedAt: NOW - 60e3, now: NOW, pollSeconds: 60 };
    var a = {}, b = {}, k;
    for (k in base) { a[k] = base[k]; b[k] = base[k]; }
    a.status = 'arrived'; b.status = 'stopped';
    eq(TM.familyState(a, NOW).state, 'arrived');
    eq(TM.familyState(b, NOW).state, 'stopped');
    eq(TM.familyState({ status: 'closed' }, NOW).state, 'closed');
    eq(TM.familyState(a, NOW).overdue, false, 'no overdue after arrival');
  });

  // ---- Home port (D15) ----
  // A home port about 3 nm past the inlet point (inside, to the west).
  var HP = { lat: 26.7722, lon: -80.0301 - 3 / 60 / Math.cos(26.77 * Math.PI / 180) };
  check('Home port: none set, the ending is unchanged', function () {
    eq(TM.endRule(HOME, null).kind, 'route');
    eq(TM.inEndZone(north(P.inlet, 400), HOME, TM.endRule(HOME, null)), true, 'inlet still ends it');
  });
  check('Home port: 3 nm past the last point is used', function () {
    var rule = TM.endRule(HOME, HP);
    eq(rule.kind, 'home');
    near(TM.distNm(HP, P.inlet), 3, 0.05, 'test setup');
  });
  check('Home port: the trip does not end at the last point, nor past it', function () {
    var rule = TM.endRule(HOME, HP);
    eq(TM.inEndZone(north(P.inlet, 400), HOME, rule), false, 'at the inlet');
    eq(TM.inEndZone({ lat: 26.7722, lon: -80.04 }, HOME, rule), false, 'past the inlet line');
  });
  check('Home port: ends 400 yards from the home port, not 600', function () {
    var rule = TM.endRule(HOME, HP);
    eq(TM.inEndZone(north(HP, 400), HOME, rule), true, '400 yards');
    eq(TM.inEndZone(north(HP, 600), HOME, rule), false, '600 yards');
  });
  check('Home port: more than 15 nm from the route end is not used', function () {
    eq(TM.endRule(HOME, { lat: 26.7722, lon: -80.4 }).kind, 'route');
  });
  check('Family: heading in, past the route end with a home port', function () {
    var s = TM.familyState(underway({ last: { t: NOW - 2 * 60e3, lat: 26.78, lon: -80.06, sog: 8 }, passedLast: true }), NOW);
    eq(s.state, 'heading-in');
    var q = TM.familyState(underway({ last: { t: NOW - 30 * 60e3, lat: 26.78, lon: -80.06, sog: 8 }, passedLast: true }), NOW);
    eq(q.state, 'quiet', 'quiet still wins after 20 minutes');
  });

  // ---- Send queue ----
  function pos(t) { return { id: QR.posId(t), t: t, kind: 'pos', lat: 26.9, lon: -79, sog: 24 }; }
  function ev(id, t, kind) { return { id: id, t: t, kind: kind || 'checkin' }; }
  function ids(list) { return list.map(function (it) { return it.id; }).join(','); }

  check('Queue: item IDs are "p" + time for positions and "e-" + 8 letters for events', function () {
    eq(QR.posId(1700000000123.4), 'p1700000000123');
    ok(/^e-[a-z0-9]{8}$/.test(QR.eventId()), 'event id');
    ok(QR.eventId() !== QR.eventId(), 'event ids differ');
  });
  check('Queue: events go before positions, then the oldest positions first', function () {
    var q = [pos(300), pos(100), ev('e-b', 400), pos(200), ev('e-a', 50, 'overdue')];
    eq(ids(QR.nextBatch(q, 100)), 'e-a,e-b,p100,p200,p300');
  });
  check('Queue: a batch holds at most 100 items, and at least 1', function () {
    var q = [];
    for (var i = 0; i < 150; i++) q.push(pos(1000 + i));
    eq(QR.nextBatch(q, 100).length, 100, 'default');
    eq(QR.nextBatch(q, 500).length, 100, 'never more than 100');
    eq(QR.nextBatch(q, 0).length, 100, 'no size means 100');
    eq(QR.nextBatch(q, 25).length, 25, 'a smaller size');
    eq(QR.nextBatch(q, 25)[0].id, 'p1000', 'oldest first');
  });
  check('Queue: an event the tracker would not accept goes last', function () {
    var q = [ev('e-bad', 10), pos(100), ev('e-ok', 20)];
    eq(ids(QR.nextBatch(q, 100, ['e-bad'])), 'e-ok,p100,e-bad');
  });
  check('Queue: "stored" and "had" remove the item', function () {
    var q = [pos(100), pos(200), ev('e-a', 150)];
    var out = QR.applyResults(q, [{ id: 'p100', r: 'stored' }, { id: 'e-a', r: 'had' }]);
    eq(ids(out.queue), 'p200');
    eq(out.received.join(','), 'p100,e-a');
    eq(out.notAccepted, 0);
  });
  check('Queue: refused as "future" is kept to try again', function () {
    var out = QR.applyResults([pos(100), ev('e-a', 150)],
      [{ id: 'p100', r: 'refused', why: 'future' }, { id: 'e-a', r: 'refused', why: 'future' }]);
    eq(ids(out.queue), 'p100,e-a');
    eq(out.notAccepted, 0);
    eq(out.eventErrors.length, 0, 'not reported as an error');
  });
  check('Queue: a refused position is removed and counted', function () {
    var out = QR.applyResults([pos(100), pos(200)], [{ id: 'p100', r: 'refused', why: 'invalid' }, { id: 'p200', r: 'stored' }]);
    eq(out.queue.length, 0);
    eq(out.notAccepted, 1);
  });
  check('Queue: a refused event is kept and reported', function () {
    var out = QR.applyResults([ev('e-a', 150)], [{ id: 'e-a', r: 'refused', why: 'early' }]);
    eq(ids(out.queue), 'e-a');
    eq(ids(out.eventErrors), 'e-a');
  });
  check('Queue: items added while a request was out are kept', function () {
    // The queue is read again before applying the answer; p300 arrived meanwhile.
    var out = QR.applyResults([pos(100), pos(300)], [{ id: 'p100', r: 'stored' }]);
    eq(ids(out.queue), 'p300');
  });
  check('Queue: a failed request removes nothing', function () {
    var q = [pos(100), ev('e-a', 150)];
    ['network', 'server', 'not_found'].forEach(function (err) {
      var out = QR.applyFailure(q, q, err);
      eq(ids(out.queue), 'p100,e-a', err);
      eq(out.notAccepted, 0, err);
    });
    eq(QR.applyFailure(q, q, 'not_found').notFound, true, 'not_found is reported');
  });
  check('Queue: "too_many" or "bad_request" halves the batch', function () {
    var q = [];
    for (var i = 0; i < 40; i++) q.push(pos(1000 + i));
    var out = QR.applyFailure(q, q, 'too_many');
    eq(out.nextSize, 20);
    eq(out.queue.length, 40, 'nothing removed');
    eq(QR.applyFailure(q, q.slice(0, 3), 'bad_request').nextSize, 1);
  });
  check('Queue: a single position refused on its own is removed; a single event is kept', function () {
    var q = [pos(100), ev('e-a', 150)];
    var a = QR.applyFailure(q, [q[0]], 'bad_request');
    eq(ids(a.queue), 'e-a');
    eq(a.notAccepted, 1);
    var b = QR.applyFailure(q, [q[1]], 'bad_request');
    eq(ids(b.queue), 'p100,e-a');
    eq(ids(b.eventErrors), 'e-a');
  });
  check('Queue: the 3,001st position drops the oldest and keeps events', function () {
    var q = [ev('e-old', 1)];
    for (var i = 0; i < 3000; i++) q.push(pos(1000 + i));
    q = QR.add(q, pos(99999));
    var positions = q.filter(function (it) { return it.kind === 'pos'; });
    eq(positions.length, 3000);
    ok(!q.some(function (it) { return it.id === 'p1000'; }), 'oldest dropped');
    ok(q.some(function (it) { return it.id === 'p99999'; }), 'newest kept');
    ok(q.some(function (it) { return it.id === 'e-old'; }), 'event kept');
  });
  check('Queue: adding an item already queued changes nothing', function () {
    var q = QR.add([pos(100)], pos(100));
    eq(q.length, 1);
  });

  // ---- Reminder calendar file (Remind me) ----
  var LINK = 'https://rjm0824.github.io/crossing/beta/family.html#k=' + 'f'.repeat(43);
  var OD = Date.UTC(2026, 10, 29, 19, 10, 0);          // 2:10 PM Eastern
  var ics = CF.calendarFile({ captain: 'RJ', overdueAt: OD, startedAt: OD - 6 * 3600e3 }, LINK, OD - 3600e3);
  var unfolded = ics.replace(/\r\n /g, '');
  check('Reminder: starts at the overdue time and lasts 15 minutes', function () {
    ok(unfolded.indexOf('\r\nDTSTART:20261129T191000Z\r\n') !== -1, 'start');
    ok(unfolded.indexOf('\r\nDTEND:20261129T192500Z\r\n') !== -1, 'end');
  });
  check('Reminder: has an alert at the start', function () {
    ok(/BEGIN:VALARM\r\nACTION:DISPLAY\r\n[^]*TRIGGER:-PT0M\r\nEND:VALARM/.test(unfolded));
  });
  check('Reminder: title, notes and the family link', function () {
    ok(unfolded.indexOf("SUMMARY:Check on RJ's trip\r\n") !== -1, 'title');
    ok(unfolded.indexOf('DESCRIPTION:Open the link to see where the boat is. The overdue time may have changed.\\n' + LINK) !== -1, 'notes');
    ok(unfolded.indexOf('URL:' + LINK + '\r\n') !== -1, 'link');
  });
  check('Reminder: long lines are folded to 75 characters', function () {
    ics.split('\r\n').forEach(function (l) { ok(l.length <= 75, 'line too long: ' + l.length); });
    ok(ics.indexOf('\r\n ') !== -1, 'nothing folded');
  });
  check('Reminder: commas and semicolons are escaped', function () {
    eq(CF.esc('Hi, there; ok'), 'Hi\\, there\\; ok');
  });
  check('Reminder: the file opens and closes properly', function () {
    ok(ics.indexOf('BEGIN:VCALENDAR\r\n') === 0 && /END:VEVENT\r\nEND:VCALENDAR\r\n$/.test(ics));
  });

  // ---- Trip events (Live rework piece 1) ----
  var wp = function (t, label) { return { kind: 'waypoint', t: t, label: label }; };
  check('Pause: no notes means not paused', function () {
    eq(TE.pauseState([]).paused, false);
    eq(TE.pauseState([wp(5, 'Passed Green Turtle Cay')]).paused, false);
  });
  check('Pause: the newest note wins, by its own time, not arrival order', function () {
    var s1 = TE.pauseState([wp(100, '#paused')]);
    ok(s1.paused && s1.at === 100, 'paused at 100');
    eq(TE.pauseState([wp(100, '#paused'), wp(200, '#back')]).paused, false, 'back after pause');
    eq(TE.pauseState([wp(200, '#back'), wp(100, '#paused')]).paused, false, 'late pause note arriving after back');
    eq(TE.pauseState([wp(100, '#back'), wp(200, '#paused')]).paused, true, 'paused again');
  });
  check('Pause: other kinds and odd labels are ignored', function () {
    eq(TE.pauseState([{ kind: 'checkin', t: 300, label: '#paused' }]).paused, false);
    eq(TE.pauseState([wp(300, '#pausedX')]).paused, false);
  });
  check('Machine labels start with # and are never shown', function () {
    ok(TE.isMachine('#paused') && TE.isMachine('#back'));
    ok(!TE.isMachine('Passed Green Turtle Cay') && !TE.isMachine(null));
  });
  var H = 3600e3, ODT = 1000 * H;
  check('Overdue (R2): not overdue shows nothing', function () {
    eq(TE.overdueShown(false, { paused: true, at: 1 }, ODT, ODT + 5), 'none');
  });
  check('Overdue (R2): overdue and sharing shows the notice', function () {
    eq(TE.overdueShown(true, { paused: false }, ODT, ODT + 5), 'overdue');
  });
  check('Overdue (R2): paused holds it back for one hour, then shows it', function () {
    eq(TE.overdueShown(true, { paused: true, at: ODT - H }, ODT, ODT + 59 * 60e3), 'held');
    eq(TE.overdueShown(true, { paused: true, at: ODT - H }, ODT, ODT + H), 'overdue');
  });
  check("I've arrived: within 1 nm is an arrival, further is stopped", function () {
    eq(TE.arriveCheck(0.3).how, 'arrived');
    eq(TE.arriveCheck(1).how, 'arrived');
    var far = TE.arriveCheck(3.2);
    ok(far.how === 'stopped' && far.far, 'far away');
    eq(TE.arriveCheck(null).how, 'arrived', 'no GPS: trust the captain');
  });

  // ---- Just tracking (piece 6) ----
  check('Just tracking: shares from about 500 yards off the home port', function () {
    eq(TE.trackMayShare(0.1, true), false, 'at the dock');
    eq(TE.trackMayShare(0.3, true), true, 'past 500 yards');
    eq(TE.trackMayShare(0.1, false), true, 'Hide my start off');
    eq(TE.trackMayShare(null, true), false, 'no distance');
  });
  check('Just tracking: Hide my trail is read from its machine note', function () {
    ok(TE.hidesTrail([wp(5, '#hidetrail')]));
    ok(!TE.hidesTrail([wp(5, '#paused')]));
    ok(TE.isMachine(TE.HIDE_TRAIL), 'never shown as text');
  });
  check('Just tracking: Back by defaults to a half hour about 4 hours out', function () {
    var at = Date.UTC(2026, 11, 19, 11, 10, 0);           // 6:10 AM Eastern
    eq(TE.backByDefault(at), Date.UTC(2026, 11, 19, 15, 30, 0));
    eq(TE.backByDefault(at, 0.5), Date.UTC(2026, 11, 19, 12, 0, 0));
  });

  // ---- Change destination (piece 6b) ----
  var HOMEP = { lat: 26.7700, lon: -80.0500 };
  check('Change destination: ends at the home port when it is within 15 nm', function () {
    var r = TE.destRule({ lat: 26.785, lon: -80.052 }, HOMEP, TM.distNm);
    eq(r.kind, 'home');
    var far = TE.destRule({ lat: 26.70, lon: -78.98 }, HOMEP, TM.distNm);
    ok(far.kind === 'dest' && far.lat === 26.70, 'far away ends at the new place');
    eq(TE.destRule({ lat: 26.7, lon: -79 }, null, TM.distNm).kind, 'dest', 'no home port');
  });
  check('Change destination: a pick inside the home-port circle is refused', function () {
    ok(TE.destRefused({ lat: 26.7705, lon: -80.0502 }, HOMEP, TM.distNm));
    ok(!TE.destRefused({ lat: 26.80, lon: -80.05 }, HOMEP, TM.distNm));
    ok(!TE.destRefused({ lat: 26.7705, lon: -80.0502 }, null, TM.distNm));
  });
  check('Change destination: the newest change wins, the tracker or an item', function () {
    var it = { kind: 'dest', t: 50, lat: 1, lon: 2, label: 'B' };
    eq(TE.latestDest({ newDest: { name: 'A', lat: 3, lon: 4, t: 40 } }, [it]).name, 'B');
    eq(TE.latestDest({ newDest: { name: 'A', lat: 3, lon: 4, t: 60 } }, [it]).name, 'A');
    eq(TE.latestDest({}, []), null);
  });
  check('End zone: a changed destination ends within 500 yards of it', function () {
    var rule = { kind: 'dest', lat: 26.70, lon: -78.98 };
    ok(TM.inEndZone({ lat: 26.701, lon: -78.98 }, {}, rule));
    ok(!TM.inEndZone({ lat: 26.72, lon: -78.98 }, {}, rule));
  });

  // ---- Left at (piece 5) ----
  check('Left at: now is sent as nothing; steps go back 15 minutes at a time', function () {
    var at = Date.UTC(2026, 11, 19, 15, 7, 0);
    eq(TE.leftAtFor(at, 0), null);
    eq(TE.leftAtFor(at, -1), Date.UTC(2026, 11, 19, 14, 45, 0));
    eq(TE.leftAtFor(at, -2), Date.UTC(2026, 11, 19, 14, 30, 0));
  });
  check('Left at: never more than 12 hours ago', function () {
    var at = Date.UTC(2026, 11, 19, 15, 7, 0);
    var min = TE.minLeftSteps(at);
    ok(TE.leftAtFor(at, min) >= at - 12 * 3600e3, 'oldest allowed');
    eq(TE.leftAtFor(at, min - 1), null);
  });

  // ---- Arrival always lands (piece 4) ----
  check('Circle: 250, 500 or 1,000 yards; anything else is 500', function () {
    eq(TE.circleYd(250), 250); eq(TE.circleYd(1000), 1000); eq(TE.circleYd(7), 500); eq(TE.circleYd(undefined), 500);
    near(TE.ydToNm(500), 0.247, 0.001);
  });
  check('Circle: the end zone uses the chosen size', function () {
    var rule = { kind: 'home', lat: 26.77, lon: -80.05, r: TE.ydToNm(1000) };
    ok(TM.inEndZone({ lat: 26.777, lon: -80.05 }, {}, rule), '840 yd is inside 1,000');
    ok(!TM.inEndZone({ lat: 26.777, lon: -80.05 }, {}, { kind: 'home', lat: 26.77, lon: -80.05 }), 'but outside 500');
  });
  check('Late arrival: slow, sharp enough and a trip over 30 minutes old', function () {
    var r = TE.ydToNm(500), H = 3600e3;
    ok(TE.arrivalReadingOk({ accM: 20, speedKt: 2 }, r, H));
    ok(TE.arrivalReadingOk({ accM: 20, speedKt: null }, r, H), 'no speed reading');
    ok(!TE.arrivalReadingOk({ accM: 20, speedKt: 12 }, r, H), 'passing at speed');
    ok(!TE.arrivalReadingOk({ accM: 300, speedKt: 2 }, r, H), 'too rough');
    ok(!TE.arrivalReadingOk({ accM: 20, speedKt: 2 }, r, 10 * 60e3), 'just left');
  });
  check('Resume: for 10 minutes after an arrival only', function () {
    var tr = { status: 'ended', endedHow: 'arrived', endedAt: 1000 };
    ok(TE.canResume(tr, 1000 + 9 * 60e3));
    ok(!TE.canResume(tr, 1000 + 11 * 60e3));
    ok(!TE.canResume({ status: 'ended', endedHow: 'stopped', endedAt: 1000 }, 1001));
  });

  // ---- Continue on another device, replaced link (piece 2) ----
  var K1 = 'a'.repeat(32), K2 = 'b'.repeat(32);
  check('Continue: the link carries the trip and its start point, never the home port', function () {
    var tr = { tripKey: K1, familyKey: K2, dir: 'home', startedAt: 10, plannedArrival: 20, overdueAt: 30, type: 'track', hideStart: true,
      gateOpened: true, leftAt: 5, boat: 'Reel Deal', captain: 'Nick', startPoint: { lat: 1, lon: 2 }, endRule: { kind: 'home', lat: 3, lon: 4 } };
    var h = TE.handoverHash(tr);
    ok(h.indexOf('#cont=') === 0, 'after #');
    ok(decodeURIComponent(h).indexOf('[3,4]') === -1 && h.indexOf('lat') === -1, 'no home port in the link');
    var back = TE.readHandover(h);
    eq(back.practice, false, 'a real trip stays real');
    eq(TE.readHandover(TE.handoverHash(Object.assign({}, tr, { practice: true }))).practice, true, 'practice stays practice');
    eq(back.tripKey, K1); eq(back.familyKey, K2); eq(back.type, 'track'); eq(back.leftAt, 5); eq(back.captain, 'Nick'); eq(back.gateOpened, true);
    eq(back.startPoint.lat, 1, 'start point carried'); eq(back.startPoint.lon, 2);
    eq(TE.readHandover(TE.handoverHash(Object.assign({}, tr, { startPoint: null }))).startPoint, null, 'none yet');
  });
  check('Continue (routes step 2): the link carries a ready-made route id', function () {
    var tr = { tripKey: K1, familyKey: K2, dir: 'over', startedAt: 10, plannedArrival: 20, overdueAt: 30, type: 'crossing', routeId: 'test-boynton' };
    eq(TE.readHandover(TE.handoverHash(tr)).routeId, 'test-boynton');
  });
  check('Continue (routes step 2): a My routes id is never trusted on another device', function () {
    var tr = { tripKey: K1, familyKey: K2, dir: 'over', startedAt: 10, plannedArrival: 20, overdueAt: 30, type: 'crossing', routeId: 'rk3x9ab' };
    var back = TE.readHandover(TE.handoverHash(tr));
    eq(back.routeId, null); eq(back.routeIdOwn, true);
  });
  check('Continue (routes step 2): an old trip with no route id reads as no id (Abaco)', function () {
    var tr = { tripKey: K1, familyKey: K2, dir: 'over', startedAt: 10, plannedArrival: 20, overdueAt: 30, type: 'crossing' };
    var back = TE.readHandover(TE.handoverHash(tr));
    eq(back.routeId, null); eq(back.routeIdOwn, false);
  });
  check('Continue: a broken or foreign link is ignored', function () {
    eq(TE.readHandover('#cont=nonsense'), null);
    eq(TE.readHandover('#k=' + K1), null);
    eq(TE.readHandover('#cont=' + encodeURIComponent(JSON.stringify({ k: 'x', f: K2, s: 1, p: 2, o: 3 }))), null);
  });
  check('Replaced: from the ended answer or the newest item', function () {
    eq(TE.replacedBy({ replacedBy: K2 }, []), K2);
    eq(TE.replacedBy({}, [{ kind: 'replaced', t: 1, value: K1 }, { kind: 'replaced', t: 2, value: K2 }]), K2);
    eq(TE.replacedBy({ replacedBy: 'bad' }, []), null);
  });


  // ---- Radar time slider (Batch 10; RJ, Dec 17) ----
  // RainViewer's public list of radar pictures: radar.past (about 2 hours, 10-minute steps) and,
  // when it offers any, radar.nowcast (a short look ahead, shown as "forecast").
  function rvList(nPast, nCast, last) {
    var past = [], cast = [];
    for (var i = nPast - 1; i >= 0; i--) past.push({ time: last - i * 600, path: '/v2/radar/' + (last - i * 600) });
    for (var j = 1; j <= nCast; j++) cast.push({ time: last + j * 600, path: '/v2/radar/nowcast_' + j });
    return { version: '2.0', generated: last + 30, host: 'https://tilecache.rainviewer.com', radar: { past: past, nowcast: cast } };
  }
  var T0 = Date.UTC(2026, 11, 18, 20, 50) / 1000;   // 3:50 PM in West Palm (EST)
  function needRD() { ok(RD, 'beta/js/radar.js (CXRadar) is missing'); }
  check('Radar: frames are the last ~2 hours of pictures, then the forecast ones; it opens on the latest real picture', function () {
    needRD();
    var f = RD.frames(rvList(16, 3, T0));
    eq(f.list.length, 13 + 3, '13 past (2 hours in 10-minute steps) + 3 forecast');
    eq(f.list[0].time, T0 - 7200, 'oldest is 2 hours back');
    eq(f.nowIdx, 12, 'opens on the latest past picture');
    ok(!f.list[12].forecast && f.list[13].forecast, 'nowcast frames are marked forecast');
    eq(f.tile(f.list[12]), 'https://tilecache.rainviewer.com/v2/radar/' + T0 + '/256/{z}/{x}/{y}/2/1_1.png');
  });
  check('Radar: no nowcast offered (or a broken list) still works; nothing at all gives no frames', function () {
    needRD();
    var f = RD.frames(rvList(13, 0, T0));
    eq(f.list.length, 13); eq(f.nowIdx, 12);
    var j = rvList(13, 0, T0); delete j.radar.nowcast;
    eq(RD.frames(j).list.length, 13);
    eq(RD.frames({}).list.length, 0); eq(RD.frames(null).list.length, 0);
    eq(RD.frames({ host: 'h', radar: { past: [{ time: 'x' }, null] } }).list.length, 0, 'bad entries dropped');
  });
  check('Radar label: Eastern time, then how long ago, "latest" on the newest picture, "forecast" ahead', function () {
    needRD();
    var now = (T0 + 8 * 60) * 1000;                // 3:58 PM
    eq(RD.label({ time: T0 - 1200 }, now, false), '3:30 PM \u00b7 28 min ago');
    eq(RD.label({ time: T0 }, now, true), '3:50 PM \u00b7 latest, 8 min ago');
    eq(RD.label({ time: T0 - 6600 }, now, false), '2:00 PM \u00b7 1 hr 58 min ago');
    eq(RD.label({ time: T0 - 3600 }, (T0 + 0) * 1000, false), '2:50 PM \u00b7 1 hr ago');
    eq(RD.label({ time: T0 }, (T0 + 20) * 1000, true), '3:50 PM \u00b7 latest, just now');
    eq(RD.label({ time: T0 + 1200, forecast: true }, now, false), '4:10 PM \u00b7 forecast');
  });
  check('Radar label on the tracking page: the follower\'s own time with its zone name, like the rest of that page', function () {
    needRD();
    var now = (T0 + 8 * 60) * 1000;
    eq(RD.label({ time: T0 - 1200 }, now, false, 'America/Chicago'), '2:30 PM CST \u00b7 28 min ago');
    eq(RD.label({ time: T0 + 1200, forecast: true }, now, false, 'UTC'), '9:10 PM UTC \u00b7 forecast');
  });
  check('Radar loading order: the picture shown first, then its nearest neighbours, never more than asked', function () {
    needRD();
    eq(RD.order(12, 16, 3).join(), '12,11,13');
    eq(RD.order(0, 16, 3).join(), '0,1,2');
    eq(RD.order(15, 16, 2).join(), '15,14');
  });
  check('Radar keeps at most a few picture layers: the ones farthest from the shown picture go first', function () {
    needRD();
    eq(RD.drop([3, 4, 9, 12, 11], 12, 3).sort().join(), '3,4');
    eq(RD.drop([12, 11], 12, 3).length, 0);
  });
  check('Radar downloads nothing while the page is hidden, offline, or on Data Saver / 2G signal', function () {
    needRD();
    ok(RD.mayLoad({ hidden: false, onLine: true, conn: { effectiveType: '4g' } }).ok, 'normal signal');
    ok(RD.mayLoad({ hidden: false, onLine: true }).ok, 'no connection info (iPhone Safari)');
    eq(RD.mayLoad({ hidden: true, onLine: true }).why, 'hidden');
    eq(RD.mayLoad({ hidden: false, onLine: false }).why, 'offline');
    eq(RD.mayLoad({ hidden: false, onLine: true, conn: { saveData: true } }).why, 'weak');
    eq(RD.mayLoad({ hidden: false, onLine: true, conn: { effectiveType: '2g' } }).why, 'weak');
    eq(RD.mayLoad({ hidden: false, onLine: true, conn: { effectiveType: 'slow-2g' } }).why, 'weak');
  });
  check('Radar after a refresh: on the latest picture it moves to the new latest; on an older one it stays on that time', function () {
    needRD();
    var a = RD.frames(rvList(13, 0, T0)), b = RD.frames(rvList(13, 2, T0 + 600));
    eq(RD.keep(a, 12, b), b.nowIdx, 'was on the latest');
    eq(b.list[RD.keep(a, 5, b)].time, a.list[5].time, 'was on an older picture');
    eq(RD.keep(a, 0, b), b.nowIdx, 'that picture has dropped off: back to the latest');
  });

  // ---- Rain ahead (Batch 11; RJ, Dec 17-18) ----
  // After the radar pictures, the same slider goes on hour by hour for the next few hours with
  // Open-Meteo's forecast rain along and around the route, drawn as soft shading: "Forecast, not radar".
  function needRA() { ok(RA, 'beta/js/rainahead.js (CXRain) is missing'); }
  var LINE = [{ lat: 26.7722, lon: -80.0301 }, { lat: 26.8575, lon: -79.5633 }, { lat: 26.9134, lon: -79.0907 }, { lat: 26.9726, lon: -78.6657 }, { lat: 27.0512, lon: -78.2122 }, { lat: 26.77, lon: -77.33 }];
  check('Rain ahead: 6 hours ahead by default, a constant that is easy to change', function () {
    needRA();
    eq(RA.HOURS, 6);
    ok(RA.STYLES.length === 2 && RA.STYLES.indexOf(RA.STYLE) >= 0, 'two shading styles, one picked: ' + RA.STYLES + ' / ' + RA.STYLE);
  });
  check('Rain ahead points: a handful along the route and a few each side of it, rounded', function () {
    needRA();
    var p = RA.points(LINE, false);
    ok(p.length >= 5 && p.length <= 15, p.length + ' points');
    eq(p[0].lat, 26.77, 'rounded to 2 decimals (about half a mile)'); eq(p[0].lon, -80.03);
    var on = RA.points(LINE, true);
    ok(on.length < p.length && on.length >= 4, 'with the route points already known (Plan): only the side points are asked for: ' + on.length);
    ok(on.every(function (q) { return LINE.every(function (w) { return TM.distNm(q, w) > 10; }); }), 'side points are off the route');
    eq(RA.points([], false).length, 0, 'no route: nothing to ask');
    eq(RA.points([{ lat: 26.5, lon: -80 }], false).length, 1, 'one point: just that point');
  });
  check('Rain ahead request: one Open-Meteo call, rain and rain chance only, the next few hours, nothing else', function () {
    needRA();
    var u = new URL(RA.url([{ lat: 26.77, lon: -80.03 }, { lat: 26.9, lon: -79.5 }]));
    eq(u.origin + u.pathname, 'https://api.open-meteo.com/v1/forecast');
    eq(u.searchParams.get('latitude'), '26.77,26.9'); eq(u.searchParams.get('longitude'), '-80.03,-79.5');
    eq(u.searchParams.get('hourly'), 'precipitation,precipitation_probability');
    eq(u.searchParams.get('timeformat'), 'unixtime');
    // Enough for HOURS steps that may start up to two hours after the current hour, plus one (each
    // step's rain is read at its end: Open-Meteo's hourly rain is for the hour before).
    eq(+u.searchParams.get('forecast_hours'), RA.HOURS + 3, 'forecast_hours');
    eq(RA.url([]), null);
  });
  var H0 = Date.UTC(2026, 11, 18, 21) / 1000;     // 4:00 PM EST
  function omOne(mm, pp) { return { hourly: { time: [H0, H0 + 3600, H0 + 7200], precipitation: mm, precipitation_probability: pp } }; }
  check('Rain ahead: the answer read per point and hour (the hour t to t+1 h reads Open-Meteo\'s value at t+1 h); a point with no value is left out', function () {
    needRA();
    var g = RA.parse([omOne([0, 1.2, null], [10, 70, null]), omOne([0, 0, 0], [0, 5, 0])], [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }]);
    eq(g.length, 2);
    var v = RA.valuesAt(g, H0);
    eq(v.length, 2); eq(v[0].mm, 1.2, '4-5 PM is Open-Meteo\'s 5 PM value (rain in the hour before)'); eq(v[0].pp, 70); eq(v[1].lat, 3);
    eq(RA.valuesAt(g, H0 + 3600).length, 1, 'a null hour is left out');
    eq(RA.valuesAt(g, H0 + 7200).length, 0, 'the last value time ends the data: nothing for the hour after it');
    eq(RA.valuesAt(g, H0 + 99 * 3600).length, 0);
    eq(RA.parse(omOne([1], [2]), [{ lat: 1, lon: 2 }]).length, 1, 'one point: Open-Meteo answers an object, not a list');
    eq(RA.parse(null, [{ lat: 1, lon: 2 }]).length, 0);
  });
  check('Rain ahead shading strength: none for dry or unlikely hours, more for more rain', function () {
    needRA();
    eq(RA.level(0, 80), 0, 'no rain amount');
    eq(RA.level(null, 10), 0, 'only a low chance');
    eq(RA.level(null, null), 0);
    ok(RA.level(0.3, 60) > 0, 'light rain shows');
    ok(RA.level(4, 90) > RA.level(0.5, 90), 'heavier is stronger');
    ok(RA.level(1, 90) > RA.level(1, 30), 'likelier is stronger');
    ok(RA.level(30, 100) <= 1, 'never over 1');
    ok(RA.level(null, 80) > 0, 'a high chance with no amount (an older saved forecast) still shows');
    eq(RA.level(2, 25), 0, 'under a 30% chance: nothing, even with an amount');
    eq(RA.level(0.5, 29), 0);
    ok(RA.level(0.5, 30) > 0, '30% and over shows');
  });
  check('Rain ahead hours: whole hours after the last radar picture, up to 6 hours from now, only hours with data', function () {
    needRA();
    var now = H0 + 10 * 60, lastRadar = H0 + 30 * 60;   // now 4:10 PM, radar forecast up to 4:30 PM
    var hrs = RA.hours(lastRadar, now, 6, function () { return true; });
    eq(hrs[0], H0 + 3600, 'first: 5:00 PM'); eq(hrs[hrs.length - 1], H0 + 6 * 3600, 'last: 10:00 PM (6 hours after 4:10 PM, on the hour)');
    eq(hrs.length, 6);
    eq(RA.hours(lastRadar, now, 6, function (t) { return t <= H0 + 2 * 3600; }).length, 2, 'only the hours that have data');
    eq(RA.hours(H0, H0, 6, function () { return true; })[0], H0 + 3600, 'on the hour: the next hour');
    // Radar's own look-ahead runs past the next hour (now 4:50 PM, radar to 5:20 PM): start at 6 PM,
    // never on an hour the radar already covers, and still exactly 6 steps.
    hrs = RA.hours(H0 + 80 * 60, H0 + 50 * 60, 6, function () { return true; });
    eq(hrs[0], H0 + 2 * 3600, 'first: 6:00 PM'); eq(hrs.length, 6);
    // No radar look-ahead (latest picture 4:40 PM, now 4:50): the next whole hour after now.
    eq(RA.hours(H0 + 40 * 60, H0 + 50 * 60, 6, function () { return true; })[0], H0 + 3600);
  });
  check('Rain ahead frames go after the radar ones; the label and the slider value text say "forecast, not radar"', function () {
    needRD(); needRA();
    var f = RD.frames(rvList(13, 3, T0));
    var m = RD.addModel(f, [T0 + 4200, T0 + 7800]);
    eq(m.list.length, 18); eq(m.nowIdx, 12);
    ok(m.list[16].model && m.list[16].forecast && !m.list[15].model, 'model frames are marked');
    eq(RD.addModel(f, []).list.length, 16, 'no forecast hours: the radar list as it was');
    var now = (T0 + 8 * 60) * 1000;
    eq(RD.label(m.list[16], now, false), '5\u20136 PM \u00b7 forecast, not radar', 'a step is the hour from 5 to 6 PM');
    eq(RD.valueText(m.list[16], now, false), '5 to 6 PM, forecast, not radar');
    eq(RD.valueText(m.list[16], now, false, 'UTC'), '10 to 11 PM UTC, forecast, not radar');
    eq(RD.label({ time: Date.UTC(2026, 11, 18, 16) / 1000, model: true, forecast: true }, now, false), '11 AM\u201312 PM \u00b7 forecast, not radar', 'across noon');
    eq(RD.valueText(f.list[12], now, true), RD.label(f.list[12], now, true), 'radar pictures: the value text is the label');
    ok(!/radar/i.test(RD.label(m.list[16], now, false).replace('not radar', '')), 'a forecast hour never claims radar');
  });
  check('Rain ahead cache: used for an hour for the same points, then asked again', function () {
    needRA();
    var c = { at: 1000, url: 'u1', grid: [] };
    ok(RA.fresh(c, 'u1', 1000 + 59 * 60e3), 'under an hour');
    ok(!RA.fresh(c, 'u1', 1000 + 61 * 60e3), 'over an hour');
    ok(!RA.fresh(c, 'u2', 2000), 'other points');
    ok(!RA.fresh(null, 'u1', 2000));
  });

  // ---- Sending more often (RJ, Dec 16) ----
  check('Positions: every minute while moving, every 5 minutes when stopped', function () {
    eq(TE.recordEveryMs(24), 60e3);
    eq(TE.recordEveryMs(2), 60e3);
    eq(TE.recordEveryMs(1.5), 300e3, 'drifting on a spot');
    eq(TE.recordEveryMs(null), 300e3, 'no speed yet');
  });

  check('Words: app pages never say "family link"', function () {
    if (!inNode) return;
    var fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..');
    var files = fs.readdirSync(dir).filter(function (f) { return /\.html$/.test(f) && !/test/.test(f); })
      .concat(fs.readdirSync(path.join(dir, 'js')).map(function (f) { return 'js/' + f; }));
    files.forEach(function (f) {
      var lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n')
        .filter(function (l) { return !/^\s*(\/\/|\*|<!--)/.test(l); });
      lines.forEach(function (l) {
        ok(!/family link/i.test(l), f + ' still says "family link": ' + l.trim().slice(0, 80));
        ok(!/Trip (over|home)\b/.test(l), f + ' still shows "Trip over/home": ' + l.trim().slice(0, 80));
      });
    });
  });
  check('Words: no "nothing is shared until" promise left', function () {
    if (!inNode) return;
    var fs = require('fs'), path = require('path');
    ['index.html', 'family-tab.html', 'js/boot.js'].forEach(function (f) {
      ok(!/Nothing is shared until|once you are clear of the start/.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')), f);
    });
  });
  check('Words: family page and tab drop the open-water wording', function () {
    if (!inNode) return;
    var fs = require('fs'), path = require('path');
    ok(!/in open water|away from the dock/.test(fs.readFileSync(path.join(__dirname, '..', 'js/family.js'), 'utf8')), 'family.js');
    ok(!/Go to Start trip/.test(fs.readFileSync(path.join(__dirname, '..', 'family-tab.html'), 'utf8')), 'family-tab.html');
  });

  check('Words: generic chartplotter and sources wording (F6)', function () {
    if (!inNode) return;
    var fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..');
    var files = ['index.html'].concat(fs.readdirSync(path.join(dir, 'js')).filter(function (f) { return /\.js$/.test(f); }).map(function (f) { return 'js/' + f; }));
    var banned = ['GPSMAP 1242xsv', 'your own Aug 14', 'BlueChart', 'ActiveCaptain', 'Buoy: Fort Pierce'];
    files.forEach(function (f) {
      fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach(function (line) {
        if (/^\s*(\/\/|\/\*|\*|<!--)/.test(line)) return;
        banned.forEach(function (b) { ok(line.indexOf(b) < 0, f + ' says "' + b + '"'); });
      });
    });
    ok(fs.readFileSync(path.join(dir, 'index.html'), 'utf8').indexOf('your chartplotter (Garmin, Simrad, Raymarine)') >= 0, 'generic note in index.html');
  });

  // ---- Setup first on any captain page with no saved setup (F4) ----
  function fstore(o) { return { get: function (k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null; } }; }
  function fo(over, keys) {
    var a = { path: '/beta/index.html', hash: '', search: '', store: fstore(keys || {}), framed: false };
    for (var k in over) a[k] = over[k];
    return FO.needsSetup(a);
  }
  check('first open: plain Plan link, #captain and Live with no setup offer Setup', function () {
    eq(fo({}), true, 'index.html plain');
    eq(fo({ path: '/beta/' }), true, 'folder path');
    eq(fo({ hash: '#captain' }), true, '#captain');
    eq(fo({ path: '/beta/live.html' }), true, 'live.html');
  });
  check('first open: not when setup, boat, offered-before or a trip is saved', function () {
    eq(fo({}, { 'cx:beta:setup': '{}' }), false, 'setup');
    eq(fo({}, { 'cx:beta:boat': 'x' }), false, 'boat');
    eq(fo({}, { 'cx:beta:setupOffered': '1' }), false, 'offered');
    eq(fo({ path: '/beta/live.html' }, { 'cx:beta:trip': '{}' }), false, 'live trip');
  });
  check('first open: not for saved trips, frames, hand-over, pick-up, practice or the family page', function () {
    eq(fo({ search: '?t=abc' }), false, 'saved trip');
    eq(fo({ framed: true }), false, 'frame');
    eq(fo({ path: '/beta/live.html', hash: '#cont=x' }), false, 'hand-over');
    eq(fo({ path: '/beta/live.html', hash: '#pick=123456' }), false, 'pick-up');
    eq(fo({ path: '/beta/live.html', search: '?practice=1' }), false, 'practice');
    eq(fo({ path: '/beta/family.html' }), false, 'family');
    eq(fo({ path: '/beta/setup.html' }), false, 'other page');
  });

  check('first open: Setup link remembers Live, so Skip can return there', function () {
    eq(FO.setupUrl('/beta/live.html'), 'setup.html?first=1&from=live', 'live');
    eq(FO.setupUrl('/beta/index.html'), 'setup.html?first=1', 'plan');
    eq(FO.setupUrl('/beta/'), 'setup.html?first=1', 'folder');
  });

  // ---- Start screen: the "Adjust this trip" summary (F2, Dec 17) ----
  function at(h, m) { return new Date(2026, 11, 17, h, m).getTime(); }   // this device's own time zone
  check('Adjust summary: the default wording', function () {
    eq(TE.adjustSummary({ overdueMs: at(6, 1), leftAtMs: null, homePort: null, hideHome: false }),
      'Overdue at 6:01 AM · leaving now · no home port · Hide my home off');
  });
  check('Adjust summary: Left at set, home port saved, Hide my home on', function () {
    eq(TE.adjustSummary({ overdueMs: at(18, 30), leftAtMs: at(9, 15), homePort: { lat: 26.7, lon: -80 }, hideHome: true }),
      'Overdue at 6:30 PM · left 9:15 AM · home port set · Hide my home on');
  });
  check('Adjust summary: each part on its own', function () {
    var s = TE.adjustSummary({ overdueMs: at(6, 1), leftAtMs: at(9, 15), homePort: null, hideHome: false });
    ok(s.indexOf('left 9:15 AM') >= 0, s);
    ok(TE.adjustSummary({ overdueMs: at(6, 1), homePort: { lat: 1, lon: 2 } }).indexOf('home port set') >= 0, 'home port set');
    ok(TE.adjustSummary({ overdueMs: at(6, 1), hideHome: true }).indexOf('Hide my home on') >= 0, 'hide on');
    ok(!/Privacy/.test(TE.adjustSummary({ overdueMs: at(6, 1) })), 'never says Privacy');
  });

  // ---- Screen-lock note (F12) ----
  check('lockNoteMode: full the first time and for the whole trip it was first shown on', function () {
    eq(TE.lockNoteMode('', true, 'k1'), 'full');
    eq(TE.lockNoteMode(null, true, 'k1'), 'full');
    eq(TE.lockNoteMode({ at: 1765900000000, trip: 'k1' }, true, 'k1'), 'full', 'same trip after a re-render');
  });
  check('lockNoteMode: a line on later trips; old plain-string values count as another trip', function () {
    eq(TE.lockNoteMode({ at: 1765900000000, trip: 'k1' }, true, 'k2'), 'line');
    eq(TE.lockNoteMode('1765900000000', true, 'k1'), 'line');
  });
  check('Tips: the Live bar tip says where the buttons are without "here" or "just above" (Batch 15)', function () {
    var t = TI.LIST.filter(function (x) { return x.id === 'live-bar'; })[0].text;
    ok(!/\bhere\b/.test(t) && !/just above/.test(t) && /bottom/.test(t) && /Trip tools/.test(t), t);
  });
  // Batch 15: the full note shows for the first minute of the trip, then one line.
  check('lockNoteMode: one line once the full note has shown for a minute on this trip', function () {
    var at = 1765900000000;
    eq(TE.lockNoteMode({ at: at, trip: 'k1' }, true, 'k1', at + 30e3), 'full', 'half a minute in');
    eq(TE.lockNoteMode({ at: at, trip: 'k1' }, true, 'k1', at + 61e3), 'line', 'after a minute');
    eq(TE.lockNoteMode({ at: at, trip: 'k1' }, false, 'k1', at + 61e3), 'warn', 'the warning never folds');
  });
  // Batch 15: Settings › Overdue time and Keep screen on reach Live.
  check('livePrefs: the saved overdue time and keep-awake, else 80 min and on', function () {
    eq(JSON.stringify(TE.livePrefs(null)), '{"overdueMin":80,"keepAwake":true}');
    eq(JSON.stringify(TE.livePrefs('not json')), '{"overdueMin":80,"keepAwake":true}');
    eq(JSON.stringify(TE.livePrefs('{"overdueMin":120,"keepAwake":false,"intervalMin":30}')), '{"overdueMin":120,"keepAwake":false}');
    eq(JSON.stringify(TE.livePrefs('{"overdueMin":45,"keepAwake":"no"}')), '{"overdueMin":80,"keepAwake":true}', 'only values on the list');
    [30, 60, 80, 120].forEach(function (m) { eq(TE.livePrefs(JSON.stringify({ overdueMin: m })).overdueMin, m); });
  });
  check('overdueAfter: planned arrival plus the chosen overdue time and any 30-minute steps, never before the arrival', function () {
    var p = 1765900000000, MIN = 60e3;
    eq(TE.overdueAfter(p, 80, 0), p + 80 * MIN);
    eq(TE.overdueAfter(p, 120, 0), p + 120 * MIN, 'two hours');
    eq(TE.overdueAfter(p, 30, 1), p + 60 * MIN, '30 min plus one step');
    eq(TE.overdueAfter(p, 30, -2), p, 'never before the planned arrival');
    eq(TE.overdueAfter(p, undefined, 0), p + 80 * MIN, 'no setting: 80 min');
  });
  check('lockNoteMode: warns whenever the stay-awake request is not held, even when seen', function () {
    eq(TE.lockNoteMode('', false, 'k1'), 'warn');
    eq(TE.lockNoteMode({ at: 1, trip: 'k1' }, false, 'k1'), 'warn');
    eq(TE.lockNoteMode({ at: 1, trip: 'k1' }, false, 'k2'), 'warn');
  });


  // ---- Open pages pick up new versions by themselves (F10) ----
  function mr(over) {
    var a = { newer: true, overdueShowing: false, underway: false, typing: false, hidden: false,
      dialogOpen: false, recentTouch: false, heldPosition: false, saving: false };
    for (var k in over) a[k] = over[k];
    return SU.mayReload(a);
  }
  check('self-update: reloads when a newer version is out and the page is quiet', function () {
    eq(mr({}), true, 'idle for 60 s');
    eq(mr({ hidden: true }), true, 'page in the background');
  });
  check('self-update: never without a newer version, or before it is saved for no signal', function () {
    eq(mr({ newer: false }), false, 'same version');
    eq(mr({ newer: false, hidden: true }), false, 'same version, hidden');
    eq(mr({ saving: true }), false, 'still saving the new copy');
  });
  check('self-update: never while the overdue notice shows or a trip is underway on this page', function () {
    eq(mr({ overdueShowing: true }), false, 'overdue');
    eq(mr({ overdueShowing: true, hidden: true }), false, 'overdue, hidden');
    eq(mr({ underway: true }), false, 'underway');
    eq(mr({ underway: true, hidden: true }), false, 'underway, hidden');
  });
  check('self-update: never while typing, a dialog or sheet is open, or a held position shows', function () {
    eq(mr({ typing: true }), false, 'typing');
    eq(mr({ typing: true, hidden: true }), false, 'typing, hidden');
    eq(mr({ dialogOpen: true }), false, 'dialog');
    eq(mr({ heldPosition: true }), false, 'held position');
    eq(mr({ heldPosition: true, hidden: true }), false, 'held position, hidden');
  });
  check('self-update: a touch in the last 60 s waits, unless the page went to the background', function () {
    eq(mr({ recentTouch: true }), false, 'touched just now');
    eq(mr({ recentTouch: true, hidden: true }), true, 'touched, then left the page');
  });
  check('self-update: never while something typed is not saved yet, even in the background (fix wave 2)', function () {
    eq(mr({ edited: true }), false, 'typed, not saved');
    eq(mr({ edited: true, hidden: true }), false, 'typed, not saved, hidden');
    eq(mr({ edited: false, hidden: true }), true, 'saved, hidden');
  });
  check('self-update: typed fields count as typing to keep; tick boxes and sliders do not', function () {
    if (!SU.editField) throw new Error('no SelfUpdate.editField');
    eq(SU.editField({ tagName: 'INPUT', type: 'text' }), true, 'text');
    eq(SU.editField({ tagName: 'INPUT', type: 'number' }), true, 'number');
    eq(SU.editField({ tagName: 'TEXTAREA' }), true, 'textarea');
    eq(SU.editField({ tagName: 'SELECT' }), true, 'select');
    eq(SU.editField({ tagName: 'DIV', isContentEditable: true }), true, 'contenteditable');
    eq(SU.editField({ tagName: 'INPUT', type: 'checkbox' }), false, 'checkbox');
    eq(SU.editField({ tagName: 'INPUT', type: 'range' }), false, 'range');
    eq(SU.editField({ tagName: 'BUTTON' }), false, 'button');
  });
  check('self-update: Save, Add, Use, Done, Start and Cancel buttons count as saving the typing', function () {
    if (!SU.SAVE_WORDS) throw new Error('no SelfUpdate.SAVE_WORDS');
    ['Save', 'Save trip', 'Add', 'Add point here', 'Use my route', 'Done', 'Start sharing', 'Cancel'].forEach(function (t) { eq(SU.SAVE_WORDS.test(t), true, t); });
    ['Satellite', 'Whole route', 'Addresses', 'Delete'].forEach(function (t) { eq(SU.SAVE_WORDS.test(t), false, t); });
  });
  check('self-update: the page version is the saved copy\'s when a service worker serves the page (fix wave 8)', function () {
    if (!SU.pageVersion) throw new Error('no SelfUpdate.pageVersion');
    eq(SU.pageVersion('v-old', 'v-new'), 'v-old', 'worker first');
    eq(SU.pageVersion(null, 'v-new'), 'v-new', 'no worker: the network');
    eq(SU.pageVersion(null, null), null, 'nothing known');
  });
  check('self-update: during a trip on Live it never asks the phone to download the new copy (fix wave 9)', function () {
    if (!SU.mayAskWorker) throw new Error('no SelfUpdate.mayAskWorker');
    eq(SU.mayAskWorker({ underway: true, installing: false, waiting: false, sinceAskedMs: 1e9 }), false, 'underway');
    eq(SU.mayAskWorker({ underway: false, installing: false, waiting: false, sinceAskedMs: 1e9 }), true, 'after the trip');
    eq(SU.mayAskWorker({ underway: false, installing: true, waiting: false, sinceAskedMs: 1e9 }), false, 'already installing');
    eq(SU.mayAskWorker({ underway: false, installing: false, waiting: false, sinceAskedMs: 5e3 }), false, 'asked 5 s ago');
  });
  check('self-update: version.json matches VERSION in sw.js; sw.js never saves version.json', function () {
    if (!inNode) return;
    var fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..');
    var sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    var v = /^var VERSION = '([^']+)'/m.exec(sw)[1];
    eq(JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')).version, v, 'version.json');
    var m = /^var BYPASS = (\/.*\/);$/m.exec(sw);
    ok(m, 'BYPASS rule');
    var re = eval(m[1]);
    ok(re.test('/crossing/beta/version.json'), 'version.json is not left to the network');
    ok(sw.indexOf("'js/self-update.js'") >= 0, 'js/self-update.js not in FILES');
  });

  // ---- Plan page: More detail one-line summaries (F5, Dec 17) ----
  // A boat that burns 30 to 36 gal an hour at 26 kt, with a 300 gal tank.
  var PMY = { cruiseKt: 26, tankGal: 300, fuel: function (d) { var h = d / 26; return { lo: Math.round(30 * h), hi: Math.round(36 * h) }; } };
  var PX = { nm: 153, ready: { done: 0, total: 11 }, inside: { wind: 5.2, dir: 'E', whale: 'ok' } };
  check('planSummaries: the four More detail lines for a calm run', function () {
    if (!PL) return;
    var s = PL.planSummaries({ level: 0, worstWave: 1.0 }, PMY, PX);
    eq(s.getReady, '0 of 11 done');
    eq(s.inside, '5 kt E \u00b7 chop under 1 ft \u00b7 Whale Cay looks passable');
    eq(s.fuel, '153 nm \u00b7 5 h 53 min \u00b7 reserve 88\u2013123 gal');
    eq(s.sources, 'NWS, NHC, Windy, buoys \u00b7 route file (GPX)');
  });
  check('planSummaries: fuel adds the seas allowance and says when it is more than the tank', function () {
    if (!PL) return;
    eq(PL.planSummaries({ level: 1, worstWave: 3.2 }, PMY, PX).fuel, '153 nm \u00b7 5 h 53 min \u00b7 reserve 67\u2013105 gal', '+10% for 3 to 4 ft');
    var small = { cruiseKt: 26, tankGal: 150, fuel: PMY.fuel };
    eq(PL.planSummaries({ level: 0, worstWave: 1.0 }, small, PX).fuel, '153 nm \u00b7 5 h 53 min \u00b7 more than your tank');
  });
  check('planSummaries: plain fallbacks with no forecast', function () {
    if (!PL) return;
    var s = PL.planSummaries(null, PMY, { nm: 153, ready: null, inside: null });
    eq(s.inside, 'Forecast not loaded');
    eq(s.fuel, '153 nm \u00b7 5 h 53 min \u00b7 reserve 88\u2013123 gal', 'fuel before any allowance');
    eq(s.getReady, '');
    eq(PL.planSummaries(null, PMY, { nm: 153, inside: { wind: null } }).inside, 'Forecast not loaded');
    eq(PL.planSummaries({ level: 0, worstWave: 1 }, PMY, { nm: 153, inside: { wind: 18, dir: 'NE', whale: 'rage' } }).inside,
      '18 kt NE \u00b7 chop 2\u20133 ft \u00b7 Whale Cay: possible rage');
    eq(PL.planSummaries({ level: 0, worstWave: 1 }, PMY, { nm: 153, inside: { wind: 8, dir: 'E', whale: 'none' } }).inside, '8 kt E \u00b7 chop under 1 ft \u00b7 Whale Cay: no data');
    eq(PL.planSummaries(null, PMY, { nm: 153, inside: { wind: null, whale: 'rage' } }).inside, 'No wind data \u00b7 Whale Cay: possible rage', 'a known rage shows without the wind');
    eq(PL.planSummaries(null, PMY, { nm: 153, inside: { wind: null, whale: 'none' } }).inside, 'Forecast not loaded');
    eq(PL.planSummaries(null, PMY, null).fuel, 'Forecast not loaded');
  });
  // ---- Whale Cay (RJ, Jan 2, 2027): a missing forecast never reads as passable ----
  check('whaleCall: passable only with the seas and the swell known; a known rage stays a rage; 0.0 ft is real', function () {
    if (!PL) return;
    function w(wave, swell, sdir, state, missing, what) { var c = PL.whaleCall({ wave: wave, swell: swell, sdir: sdir }); eq(c.state, state, what); eq(c.missing, missing, what + ', missing'); }
    w(3, 2, 45, 'ok', '', 'small seas and swell');
    w(0, 0, 45, 'ok', '', 'flat calm');
    w(3, 2, null, 'ok', '', 'swell under 4 ft: its direction does not matter');
    w(3, 6, 250, 'ok', '', 'a big swell from the southwest, as before');
    w(3, null, null, 'none', 'swell forecast', 'swell missing');
    w(3, undefined, undefined, 'none', 'swell forecast', 'swell not in the answer at all');
    w(3, 4, null, 'none', 'swell direction', '4 ft swell, direction missing');
    w(null, 2, 45, 'none', 'seas forecast', 'seas missing');
    w(null, null, null, 'none', 'seas and swell', 'nothing');
    w(3, 4, 45, 'rage', '', '4 ft northeast swell');
    w(5, null, null, 'rage', '', '5 ft seas, swell missing');
    w(null, 8, 45, 'rage', '', '8 ft northeast swell, seas missing');
  });
  // What the page shows: the two Whale Cay lines under Inside water, and the folded line. Node only.
  if (inNode) check('Inside water: the Whale Cay lines and the folded line say No data when the swell is missing', function () {
    var vm = require('vm'), fs = require('fs'), path = require('path'), els = {};
    var ctx = vm.createContext({ location: { search: '', hash: '' }, URLSearchParams: URLSearchParams, Intl: Intl, Date: Date, Math: Math, JSON: JSON, console: console, esc: String,
      localStorage: { getItem: function () { return null; }, setItem: function () {} },
      document: { getElementById: function (id) { return els[id] || (els[id] = { innerHTML: '', textContent: '' }); }, addEventListener: function () {} } });
    ['settings.js', 'helpers.js', 'trip-math.js', 'period.js', 'forecast.js', 'plan.js'].forEach(function (f) {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
    });
    ctx.RT = { abaco: true, wp: [], cum: [], totalNm: 153 }; ctx.MY = PMY;
    var t = new Date(Date.UTC(2027, 0, 4, 18, 0)), key = vm.runInContext('hourKey', ctx)(t);
    function page(wave, swell, sdir) {
      function pt() {
        var p = { m: { hourly: { wave_height: [wave], swell_wave_height: [swell], swell_wave_direction: [sdir] } }, w: { hourly: { wind_speed_10m: [8], wind_direction_10m: [90] } }, mi: {}, wi: {} };
        p.mi[key] = 0; p.wi[key] = 0; return p;
      }
      ctx.__i = pt(); ctx.__w = pt(); vm.runInContext('FC = { route: [], inside: __i, whale: __w }', ctx);
      var o = { level: 0, worstWave: 1, rows: [{ t: t, v: {} }] };
      vm.runInContext('renderInside', ctx)(o); vm.runInContext('renderSummaries', ctx)(o);
      return { full: els.inside.innerHTML, line: els.sumInside.textContent };
    }
    var r = page(3, null, null);
    ok(/3\.0 ft \u00b7 swell \u2013</.test(r.full), 'the missing swell shows as a dash: ' + r.full);
    ok(/No data: swell forecast missing/.test(r.full) && !/passable/.test(r.full) && !/color:var\(--go\)/.test(r.full), 'swell missing: ' + r.full);
    eq(r.line, '8 kt E \u00b7 chop under 1 ft \u00b7 Whale Cay: no data');
    r = page(3, 1, 90); ok(/swell 1\.0 ft E</.test(r.full) && /color:var\(--go\)">Looks passable/.test(r.full), 'full forecast: ' + r.full);
    eq(r.line, '8 kt E \u00b7 chop under 1 ft \u00b7 Whale Cay looks passable');
    r = page(3, 5, 45); ok(/color:var\(--no\)">Possible rage/.test(r.full), 'rage: ' + r.full);
    eq(r.line, '8 kt E \u00b7 chop under 1 ft \u00b7 Whale Cay: possible rage');
  });
  // Crossing home passes Whale Cay near the start: its lines use that hour, not the arrival at Palm Beach. Node only.
  if (inNode) check('Inside water: crossing home uses the hour you pass Whale Cay, crossing over the arrival at Green Turtle', function () {
    var vm = require('vm'), fs = require('fs'), path = require('path');
    // badHour: true for the Eastern hours when the 8 ft northeast swell and the 20 kt wind are there; calm the rest of the day.
    function plan(search, badHour) {
      var els = {}, ctx = vm.createContext({ location: { search: search, hash: '' }, URLSearchParams: URLSearchParams, Intl: Intl, Date: Date, Math: Math, JSON: JSON, console: console, esc: String,
        localStorage: { getItem: function () { return null; }, setItem: function () {} },
        document: { getElementById: function (id) { return els[id] || (els[id] = { innerHTML: '', textContent: '' }); }, addEventListener: function () {} } });
      ['settings.js', 'helpers.js', 'trip-math.js', 'period.js', 'forecast.js', 'plan.js'].forEach(function (f) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
      });
      ctx.MY = PMY; ctx.__bad = badHour;
      vm.runInContext('var RT = { abaco: true, wp: WP, cum: cum, totalNm: TOTAL_NM };' +
        'function __pt(storm) { var p = { m: { hourly: { wave_height: [], swell_wave_height: [], swell_wave_direction: [] } }, w: { hourly: { wind_speed_10m: [], wind_direction_10m: [] } }, mi: {}, wi: {} };' +
        ' for (var h = 0; h < 24; h++) { var k = hourKey(etTime("2027-01-04", h)), b = storm && __bad(h); p.mi[k] = p.wi[k] = h;' +
        '  p.m.hourly.wave_height[h] = 2; p.m.hourly.swell_wave_height[h] = b ? 8 : 1; p.m.hourly.swell_wave_direction[h] = 45; p.w.hourly.wind_speed_10m[h] = b ? 20 : 8; p.w.hourly.wind_direction_10m[h] = 90; } return p; }' +
        'FC = { route: WP.map(function () { return __pt(false); }), inside: __pt(true), whale: __pt(true) }; DAY = "2027-01-04";' +
        'var __o = scoreRun(etTime(DAY, 7)); renderInside(__o); renderSummaries(__o);', ctx);
      return { full: els.inside.innerHTML, line: els.sumInside.textContent, rows: vm.runInContext('__o.rows.map(function (r) { return { id: r.wp.id, h: +etParts(r.t).hour }; })', ctx) };
    }
    var morning = function (h) { return h < 10; }, afternoon = function (h) { return h >= 11; };
    var r = plan('?trip=home', morning), last = r.rows[r.rows.length - 1];
    eq(r.rows[1].id + ' ' + r.rows[1].h, 'whale 7', 'Whale Cay is passed soon after 7 AM'); ok(last.id === 'inlet' && last.h >= 12, 'Palm Beach after noon: ' + last.h);
    ok(/Possible rage/.test(r.full) && /Wind inside at 7:/.test(r.full) && /20 kt/.test(r.full), 'home, rage in the morning only: ' + r.full);
    eq(r.line, '20 kt E \u00b7 chop 3+ ft, sloppy \u00b7 Whale Cay: possible rage');
    r = plan('?trip=home', afternoon);
    ok(/Looks passable/.test(r.full), 'home, rage only after you have passed it: ' + r.full);
    eq(r.line, '8 kt E \u00b7 chop under 1 ft \u00b7 Whale Cay looks passable');
    r = plan('', afternoon); last = r.rows[r.rows.length - 1];
    ok(last.id === 'gtc' && last.h >= 12 && /Possible rage/.test(r.full), 'over, rage at the arrival hour, as before: ' + r.full);
    r = plan('', morning); ok(/Looks passable/.test(r.full), 'over, rage gone by the arrival, as before: ' + r.full);
  });

  // ---- Plan page: departure times (F5, F7, Dec 17) ----
  var MORNING = [5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11];
  check('depHours: other days give the 12 morning times 5:30 to 11:00', function () {
    eq(JSON.stringify(TM.depHours(false, 14 + 10 / 60, 17.53)), JSON.stringify(MORNING), 'tomorrow');
    eq(JSON.stringify(TM.depHours(false, 3, null)), JSON.stringify(MORNING), 'no sunset');
  });
  check('depHours: today runs from the next half hour to one hour before sunset', function () {
    eq(JSON.stringify(TM.depHours(true, 14 + 10 / 60, 17.53)), JSON.stringify([14.5, 15, 15.5, 16, 16.5]), '14:10');
    eq(JSON.stringify(TM.depHours(true, 17, 17.53)), '[]', '17:00');
    var early = TM.depHours(true, 4, 17.53);
    eq(early[0], 5.5, '04:00 starts at 5:30');
    eq(early[early.length - 1], 16.5, '04:00 ends at 4:30 PM');
    eq(early.length, 23, '04:00 every half hour');
    eq(JSON.stringify(TM.depHours(true, 14, 17.53)), JSON.stringify([14.5, 15, 15.5, 16, 16.5]), 'on the hour: the next half hour');
  });
  check('afterDark: a 4:30 PM departure on a 5.9 h run arrives after a 5:32 PM sunset', function () {
    eq(TM.afterDark(16.5 + 5.9, 17.53), true, '16:30');
    eq(TM.afterDark(11 + 5.9, 17.53), false, '11:00');
    eq(TM.afterDark(16.5 + 5.9, null), false, 'no sunset known');
  });
  // Options as the page builds them: dep (a time), level (0 go, 1 crossable, 2 no-go, -1 no data), worstWave, dark.
  function dopt(h, level, wave, dark, extra) { return { dep: h * 3600e3, level: level, worstWave: wave, dark: !!dark, extra: !!extra }; }
  function hrsOf(l) { return l.map(function (o) { return o.dep / 3600e3; }).join(','); }
  check('bestDep: lowest level, then lowest worst wave, then earliest; never after dark', function () {
    var o = [dopt(14.5, 0, 1.8, true), dopt(15, 0, 1.2, true), dopt(16.5, 0, 1.0, true), dopt(11, 0, 2.0), dopt(10, 0, 2.0), dopt(9, 1, 0.5)];
    eq(TM.bestDep(o).dep, 10 * 3600e3, 'earliest of the two 2.0 ft go times');
    var dark = [dopt(14.5, 0, 1.8, true), dopt(15, 0, 1.2, true), dopt(16.5, 0, 1.0, true)];
    eq(TM.bestDep(dark), null, 'all after dark: no Best');
    eq(TM.bestDep(dark, true).dep, 16.5 * 3600e3, 'allowDark picks the one to show');
    eq(TM.bestDep([dopt(6, -1, 0), dopt(7, 0, 3, false, true)]), null, 'no data and the captain\'s extra time never Best');
  });
  check('firstBest: the onboarding verdict uses the Plan rule and never names an after-dark time', function () {
    var rows = function (arrH) { return [{ t: new Date(arrH * 3600e3) }]; };
    var SUN = 17.5 * 3600e3;
    // 6:00 and 11:00 go times arrive 6 h later; a 12:00 time arrives after the 17:30 sunset.
    var scores = { 6: [0, 2.5, 6], 10: [0, 2.0, 16], 12: [0, 0.5, 18.5] };
    var score = function (h) { var s = scores[h] || [1, 3, h + 6]; return { dep: h * 3600e3, level: s[0], worstWave: s[1], rows: rows(s[2]) }; };
    var b = TM.firstBest([6, 10, 12], score, SUN);
    eq(b.dep, 10 * 3600e3, 'the calmer 12:00 arrives after dark, so 10:00 wins over 6:00 on seas');
    eq(TM.firstBest([12], score, SUN), null, 'every time after dark: no best named');
    eq(TM.firstBest([6], function () { return { dep: 0, level: -1, worstWave: 0, rows: rows(1) }; }, SUN), null, 'no data: none');
    eq(TM.firstBest([10], score, null).dep, 10 * 3600e3, 'no sunset known: not dark');
  });
  check('shortDeps: the 3 best in clock order, plus the saved time when not among them', function () {
    var o = MORNING.map(function (h, i) { return dopt(h, i < 6 ? 1 : 0, 1 + (i % 4) * 0.3); });
    // go times: 8.5 (1.6) 9 (1.9) 9.5 (1.0) 10 (1.3) 10.5 (1.6) 11 (1.9)
    eq(hrsOf(TM.shortDeps(o, null)), '8.5,9.5,10', 'three best (8:30 and 10:30 tie at 1.6 ft: the earlier wins)');
    eq(hrsOf(TM.shortDeps(o, 6 * 3600e3)), '6,8.5,9.5,10', 'plus the saved 6:00');
    eq(hrsOf(TM.shortDeps(o, 10 * 3600e3)), '8.5,9.5,10', 'saved already among them');
    var left = [dopt(7.25, 0, 1.0, false, true)].concat(o);
    eq(hrsOf(TM.shortDeps(left, 7.25 * 3600e3)), '7.25,8.5,9.5,10', 'the LEFT time');
    eq(hrsOf(TM.shortDeps([dopt(15, 0, 1, true), dopt(15.5, 0, 1, true)], null)), '15,15.5', 'fewer than 3');
  });
  check('shortDeps: after-dark times only fill in behind the daylight ones', function () {
    var o = [dopt(14.5, 0, 1.0, true), dopt(15, 0, 1.0, true), dopt(10, 1, 2.5), dopt(10.5, 1, 2.6)];
    eq(hrsOf(TM.shortDeps(o, null)), '10,10.5,14.5');
  });

  // ---- Show me around (Batch 6) ----
  check('Tour: Done and Skip go back to Menu', function () {
    eq(TO.DONE, 'menu.html');
  });
  check('Tour.leaveBy: back when it came from Menu (no Menu → Menu history), else replace with Menu', function () {
    var o = 'https://rjm0824.github.io';
    eq(TO.leaveBy(o + '/crossing/beta/menu.html', o), 'back');
    eq(TO.leaveBy(o + '/crossing/beta/menu.html?panel=1', o), 'back');
    eq(TO.leaveBy('', o), 'replace', 'opened straight from a link');
    eq(TO.leaveBy(o + '/crossing/beta/live.html', o), 'replace');
    eq(TO.leaveBy('https://example.com/menu.html', o), 'replace', 'another site');
    eq(TO.leaveBy('not a url', o), 'replace');
  });
  check('Tour card 3 says "when you left", as the Start tip and the panel label (Left at) do', function () {
    ok(/when you left/.test(TO.CARDS[2].text.join(' ')), 'card 3: ' + TO.CARDS[2].text.join(' '));
    ok(/when you left/.test(TI.LIST[1].text), 'Start tip: ' + TI.LIST[1].text);
  });
  var BANNED = new RegExp('\\bsa' + 'fe(ly)?\\b', 'i');   // the house rule's banned word, spelt so pr-check's scan passes
  check('Tour.CARDS: 5 cards, short title, 2-3 sentences, the last holds the Planning aid line; no banned wording', function () {
    eq(TO.CARDS.length, 5, 'five cards');
    TO.CARDS.forEach(function (c, i) {
      ok(c.title && c.title.length <= 40, 'card ' + (i + 1) + ' title');
      var n = c.text.join(' ').split(/[.!?](?:\s|$)/).filter(function (x) { return x.trim(); }).length;
      ok(n >= 2 && n <= 4, 'card ' + (i + 1) + ' has ' + n + ' sentences');
      ok(!BANNED.test(c.title + ' ' + c.text.join(' ')), 'card ' + (i + 1) + ' uses the banned word');
      ok(!/family link/i.test(c.text.join(' ')), 'card ' + (i + 1) + ' says "family link"');
    });
    ok(/you decide/i.test(TO.CARDS[0].text.join(' ')), 'card 1: you decide');
    eq(TO.CARDS[4].aid, 'Planning aid, not for navigation. The captain decides.', 'card 5 aid line');
    var t2 = TO.CARDS[1].text.join(' '), t5 = TO.CARDS[4].text.join(' ');
    ['Get ready', 'Inside water', 'Fuel and arrival', 'Check the sources', 'best day to leave'].forEach(function (w) { ok(t2.indexOf(w) >= 0, 'card 2 names "' + w + '"'); });
    ok(!/calmest/i.test(t2), 'card 2 still says calmest');
    var t3 = TO.CARDS[2].text.join(' ');
    ok(/invite code/.test(t3) && /person who invited you/.test(t3) && /practice trip/.test(t3), 'card 3 names the invite code and the practice trip');
    eq(t5, 'Nobody gets the link by itself: you send it after you start. Once your trip has started, send your tracking link with Trip tools \u203a Send tracking link, or from the Family tab (Share again). The people who follow you need no app.', 'card 5 text');
  });

  // ---- One-at-a-time tips (Batch 6) ----
  check('Tips: four tips, one per place, ids unique, saved as one cx:beta: key', function () {
    eq(TI.KEY, 'cx:beta:tipsSeen');
    eq(TI.LIST.map(function (t) { return t.place; }).join(','), 'plan,live-ready,live-trip,family');
    var ids = TI.LIST.map(function (t) { return t.id; });
    eq(ids.filter(function (x, i) { return ids.indexOf(x) === i; }).length, 4, 'unique ids');
  });
  check('Tips: texts are short and plain, name the real buttons, no banned wording', function () {
    var by = {}; TI.LIST.forEach(function (t) { by[t.place] = t.text; });
    eq(by.plan, 'This is the call for the selected day and time. It\'s a planning aid: you decide.');
    eq(by['live-ready'], 'Start sharing here. Adjust this trip below changes overdue time, when you left and your home port.');
    eq(by['live-trip'], 'Stop sharing and Copy tracking link always stay in the bar at the bottom. Trip tools, above that bar, has the rest.');   // Batch 15: no "here" or "just above"
    eq(by.family, 'Tap Share again to send the tracking link to the people who follow you. They need no app.');
    eq(TI.LIST[3].target, '#famShare', 'the Family tip points at Share again');
    eq(TI.LIST[3].practice.target, '#famLinkHead', 'in a practice trip, at the practice message (Batch 15)');
    ok(TI.LIST[3].practice.text.length <= 120 && !/Tap Share again/.test(TI.LIST[3].practice.text), TI.LIST[3].practice.text);
    TI.LIST.forEach(function (t) {
      ok(t.text.length <= 120, t.id + ' is ' + t.text.length + ' characters');
      ok(!BANNED.test(t.text), t.id + ' uses the banned word');
      ok(!/family link/i.test(t.text), t.id + ' says "family link"');
    });
  });
  check('Tips.parseSeen: a list of ids; anything else reads as none seen', function () {
    eq(TI.parseSeen(null).length, 0);
    eq(TI.parseSeen('not json').length, 0);
    eq(TI.parseSeen('{"a":1}').length, 0);
    eq(TI.parseSeen('["plan-call",3,"family-link"]').join(','), 'plan-call,family-link');
  });
  check('Tips.addSeen: adds once, keeps the old ones', function () {
    eq(TI.addSeen(['plan-call'], 'family-link').join(','), 'plan-call,family-link');
    eq(TI.addSeen(['plan-call'], 'plan-call').join(','), 'plan-call');
  });
  check('Tips.nextFor: the place\'s tip on a fresh phone; none once seen', function () {
    eq(TI.nextFor('plan', [], {}).id, 'plan-call');
    eq(TI.nextFor('live-ready', [], {}).id, 'live-start');
    eq(TI.nextFor('live-trip', [], {}).id, 'live-bar');
    eq(TI.nextFor('family', [], { underway: true }).id, 'family-link');
    eq(TI.nextFor('plan', ['plan-call'], {}), null);
    eq(TI.nextFor('nowhere', [], {}), null);
  });
  check('Tips.nextFor: never two in one visit (the next waits for a later visit)', function () {
    eq(TI.nextFor('live-trip', ['live-start'], { shownThisVisit: true }), null);
    eq(TI.nextFor('live-trip', ['live-start'], { shownThisVisit: false }).id, 'live-bar');
  });
  check('Tips.nextFor: in a panel over Live only the Family tip; none on the tracking page, or while something is open', function () {
    eq(TI.nextFor('plan', [], { inPanel: true }), null);
    eq(TI.nextFor('family', [], { inPanel: true, underway: true }).id, 'family-link', 'Family panel during a trip');
    eq(TI.nextFor('family', [], { trackingPage: true, underway: true }), null);
    eq(TI.nextFor('live-ready', [], { busy: true }), null);
    eq(TI.nextFor('family', [], { underway: true, busy: true }), null);
  });
  check('Tips.nextFor: the Family tip only while a trip is underway (not after it ends, not with no trip)', function () {
    eq(TI.nextFor('family', [], {}), null);
    eq(TI.nextFor('family', [], { underway: false }), null);
    eq(TI.nextFor('family', [], { underway: true }).id, 'family-link');
  });
  check('Tips.nextFor: no tip at all while an overdue notice shows', function () {
    eq(TI.nextFor('live-trip', [], { overdue: true }), null);
    eq(TI.nextFor('family', [], { overdue: true, underway: true, inPanel: true }), null);
    eq(TI.nextFor('live-trip', [], { overdue: false }).id, 'live-bar');
  });
  check('Tips.place: which place a page is', function () {
    eq(TI.place({ tab: 'plan', hash: '#captain' }), 'plan');
    eq(TI.place({ tab: 'plan', hash: '' }), null, 'the plain Plan link is not captain mode');
    eq(TI.place({ tab: 'live', screen: 'ready' }), 'live-ready');
    eq(TI.place({ tab: 'live', screen: 'live' }), 'live-trip');
    eq(TI.place({ tab: 'live', screen: 'ended' }), null);
    eq(TI.place({ tab: 'family' }), 'family');
    eq(TI.place({ tab: 'menu' }), null);
  });

  // ---- Sun times and the Night look (Batch 6b) ----
  // Reference times from the PyEphem library (the sun's centre 50' below the horizon: NOAA's
  // sunrise and sunset, the top edge on the horizon with the air bending the light), worked out once.
  var SUN = inNode ? require('../js/sun.js') : window.Sun;
  var LK = inNode ? require('../js/look.js') : window.CXLookRules;
  var WPB = { lat: 26.7, lon: -80.05 }, GTC = { lat: 26.77, lon: -77.33 };
  function utc(s) { return Date.parse(s); }
  function nearMin(got, want, msg) { near(Math.round((got - utc(want)) / 6e3) / 10, 0, 3, msg + ' (minutes off)'); }
  check('Sun.times: West Palm Beach and Green Turtle Cay, December and June, within 3 minutes', function () {
    var cases = [
      [WPB, '2026-12-18T17:00:00Z', '2026-12-18T12:02:54Z', '2026-12-18T22:30:51Z'],
      [WPB, '2026-06-21T17:00:00Z', '2026-06-21T10:27:27Z', '2026-06-22T00:16:39Z'],
      [GTC, '2026-12-18T17:00:00Z', '2026-12-18T11:52:10Z', '2026-12-18T22:19:48Z'],
      [GTC, '2026-06-21T17:00:00Z', '2026-06-21T10:16:25Z', '2026-06-22T00:05:56Z']
    ];
    cases.forEach(function (c) {
      var t = SUN.times(utc(c[1]), c[0].lat, c[0].lon);
      nearMin(t.rise, c[2], 'sunrise ' + c[1] + ' ' + c[0].lon);
      nearMin(t.set, c[3], 'sunset ' + c[1] + ' ' + c[0].lon);
    });
  });
  check('Sun.times: the day makes sense (sunset after solar noon, December days shorter than June, about 10.5 and 13.8 hours)', function () {
    var d = SUN.times(utc('2026-12-18T17:00:00Z'), WPB.lat, WPB.lon), j = SUN.times(utc('2026-06-21T17:00:00Z'), WPB.lat, WPB.lon);
    ok(d.rise < d.noon && d.noon < d.set, 'rise, noon, set in order');
    near((d.set - d.rise) / 3600e3, 10.5, 0.2, 'December day length');
    near((j.set - j.rise) / 3600e3, 13.85, 0.2, 'June day length');
  });
  check('Sun.times: the far north never breaks (midnight sun and polar night)', function () {
    var s = SUN.times(utc('2026-06-21T12:00:00Z'), 78, 15), w = SUN.times(utc('2026-12-21T12:00:00Z'), 78, 15);
    eq(s.rise, null); eq(s.always, 'day');
    eq(w.set, null); eq(w.always, 'night');
    eq(SUN.isDark(utc('2026-06-21T00:00:00Z'), 78, 15), false, 'midnight sun');
    eq(SUN.isDark(utc('2026-12-21T12:00:00Z'), 78, 15), true, 'polar night at noon');
  });
  check('Sun.isDark: West Palm at noon is day; at 10 PM and 5 AM Eastern it is dark; 5 minutes either side of sunset', function () {
    eq(SUN.isDark(utc('2026-12-18T17:00:00Z'), WPB.lat, WPB.lon), false, 'noon');
    eq(SUN.isDark(utc('2026-12-19T03:00:00Z'), WPB.lat, WPB.lon), true, '10 PM');
    eq(SUN.isDark(utc('2026-12-18T10:00:00Z'), WPB.lat, WPB.lon), true, '5 AM');
    var set = SUN.times(utc('2026-12-18T17:00:00Z'), WPB.lat, WPB.lon).set;
    eq(SUN.isDark(set - 5 * 60e3, WPB.lat, WPB.lon), false, 'just before sunset');
    eq(SUN.isDark(set + 5 * 60e3, WPB.lat, WPB.lon), true, 'just after sunset');
  });
  check('Look.pick: Auto is Dark by day and Night after sunset; Dark, Night and Light stay as chosen', function () {
    var noon = utc('2026-12-18T17:00:00Z'), ten = utc('2026-12-19T03:00:00Z');
    eq(LK.pick('auto', noon, WPB), 'dark');
    eq(LK.pick('auto', ten, WPB), 'night');
    eq(LK.pick('auto', ten, null), 'night', 'no place: West Palm Beach');
    eq(LK.pick(null, ten, WPB), 'night', 'nothing saved is Auto');
    eq(LK.pick('dark', ten, WPB), 'dark');
    eq(LK.pick('night', noon, WPB), 'night');
    eq(LK.pick('light', ten, WPB), 'light');
    eq(LK.pick('nonsense', noon, WPB), 'dark');
    // 22:00 Eastern at Green Turtle: dark; at 12:00 there: day.
    eq(LK.pick('auto', utc('2026-06-21T16:00:00Z'), GTC), 'dark');
    eq(LK.pick('auto', utc('2026-06-22T02:00:00Z'), GTC), 'night');
  });
  check('Look.place: the boat on Live during a trip, else the route start, else the home port, else West Palm Beach', function () {
    function from(o) { return function (k) { return o[k] === undefined ? null : o[k]; }; }
    var trip = { status: 'underway', startPoint: { lat: 26.77, lon: -80.03 } };
    var trail = [{ lat: 26.8, lon: -79.9, t: 1 }, { lat: 26.9, lon: -79.1, t: 2 }];
    var mine = { route: { id: 'mine' }, myRoute: { points: [{ lat: 25.76, lon: -80.13 }, { lat: 25.72, lon: -79.3 }] } };
    var hp = { lat: 26.5, lon: -80.06 };
    var p = LK.place(from({ trip: trip, trail: trail, setup: mine, homeport: hp }));
    ok(p.from === 'boat' && p.lat === 26.9 && p.lon === -79.1, 'last fix: ' + JSON.stringify(p));
    p = LK.place(from({ trip: trip, setup: mine, homeport: hp }));
    ok(p.from === 'boat' && p.lat === 26.77, 'trip start point with no trail yet: ' + JSON.stringify(p));
    p = LK.place(from({ trip: { status: 'ended' }, trail: trail, setup: mine, homeport: hp }));
    ok(p.from === 'route' && p.lat === 25.76 && p.lon === -80.13, 'ended trip: own route start: ' + JSON.stringify(p));
    p = LK.place(from({ setup: { route: { id: 'abaco' } }, homeport: hp }));
    ok(p.from === 'route' && p.lat === 26.7722 && p.lon === -80.0301, 'Abaco route: Palm Beach Inlet: ' + JSON.stringify(p));
    p = LK.place(from({ setup: { done: true }, homeport: hp }));
    ok(p.from === 'home' && p.lat === 26.5, 'home port: ' + JSON.stringify(p));
    p = LK.place(from({ trail: 'not a list', setup: 'junk', homeport: { lat: 'x' } }));
    ok(p.from === 'default' && Math.abs(p.lat - 26.7) < 0.1 && Math.abs(p.lon + 80.05) < 0.1, 'West Palm Beach: ' + JSON.stringify(p));
  });
  check('Look.place: before a trip, the chosen direction\'s start (Crossing home starts at Green Turtle Cay)', function () {
    function from(o) { return function (k) { return o[k] === undefined ? null : o[k]; }; }
    var hp = { lat: 26.5, lon: -80.06 };
    var mine = { route: { id: 'mine' }, myRoute: { points: [{ lat: 25.76, lon: -80.13 }, { lat: 25.72, lon: -79.3 }] } };
    var p = LK.place(from({ setup: { route: { id: 'abaco' } }, homeport: hp }), 'home');
    ok(p.from === 'route' && p.lat === 26.77 && p.lon === -77.33, 'Abaco, crossing home: Green Turtle Cay: ' + JSON.stringify(p));
    p = LK.place(from({ setup: { route: { id: 'abaco' } }, homeport: hp }), 'over');
    ok(p.from === 'route' && p.lat === 26.7722, 'Abaco, crossing over: Palm Beach Inlet: ' + JSON.stringify(p));
    p = LK.place(from({ setup: mine, homeport: hp }), 'home');
    ok(p.from === 'route' && p.lat === 25.72 && p.lon === -79.3, 'own route home: its far end: ' + JSON.stringify(p));
    p = LK.place(from({ setup: { done: true }, homeport: hp }), 'home');
    ok(p.from === 'route' && p.lat === 26.77 && p.lon === -77.33, 'no route chosen, crossing home: Green Turtle Cay: ' + JSON.stringify(p));
    var trail = [{ lat: 26.9, lon: -79.1, t: 2 }];
    p = LK.place(from({ trip: { status: 'underway' }, trail: trail, setup: { route: { id: 'abaco' } } }), 'home');
    ok(p.from === 'boat' && p.lat === 26.9, 'during a trip the boat still wins: ' + JSON.stringify(p));
    // Green Turtle's sunset is about 11 minutes before Palm Beach's: at 5:25 PM Eastern (Dec 18) the
    // crossing-home plan is already Night while the crossing-over plan is still Dark.
    var t = utc('2026-12-18T22:25:00Z');
    eq(LK.pick('auto', t, LK.place(from({ setup: { route: { id: 'abaco' } } }), 'home')), 'night', 'home at 5:25 PM');
    eq(LK.pick('auto', t, LK.place(from({ setup: { route: { id: 'abaco' } } }), 'over')), 'dark', 'over at 5:25 PM');
  });
  check('Look.saved: old choices keep working; anything else is Auto', function () {
    eq(LK.norm('light'), 'light'); eq(LK.norm('dark'), 'dark'); eq(LK.norm('night'), 'night');
    eq(LK.norm('auto'), 'auto'); eq(LK.norm(null), 'auto'); eq(LK.norm('blue'), 'auto');
  });

  // ---- Route weather on Live (Batch 9): the rest of the route from the boat ----
  var OVER_POINTS = HOME_POINTS.slice(2).reverse();   // Palm Beach Inlet ... Green Turtle Cay
  check('RouteWeather.ahead: from a boat between the Gulf Stream and Memory Rock, the points still ahead, in order, the next first', function () {
    var boat = { lat: 26.885, lon: -79.33 };
    var a = RW.ahead(boat, OVER_POINTS);
    eq(a.map(function (p) { return p.name; }).join(' | '),
      'Memory Rock (outside) | Bank (Mangrove Cay) | Bank (north of Great Sale) | Crab Cay | Green Turtle Cay');
    eq(a[0].i, 2, 'index into the route');
    for (var i = 1; i < a.length; i++) ok(a[i].nm > a[i - 1].nm, 'distances grow: ' + a[i - 1].nm + ' then ' + a[i].nm);
    near(a[a.length - 1].nm, TM.leftNm(boat, OVER_POINTS), 0.01, 'the last point is "left to go" away');
    near(a[0].nm, TM.leftNm(boat, OVER_POINTS) - TM.lineLength(OVER_POINTS.slice(2)), 0.01, 'next point');
  });
  check('RouteWeather.ahead: no position yet means the whole route from the start; past the end means none', function () {
    var a = RW.ahead(null, OVER_POINTS);
    eq(a.length, OVER_POINTS.length); eq(a[0].nm, 0); eq(a[0].name, 'Palm Beach Inlet');
    eq(RW.ahead({ lat: 26.77, lon: -77.30 }, OVER_POINTS).length, 0, 'beyond Green Turtle Cay');
    eq(RW.ahead({ lat: 26.9, lon: -79.3 }, []).length, 0, 'no route');
    // A point the boat is right on (within 0.1 nm) counts as passed.
    eq(RW.ahead({ lat: 26.8575, lon: -79.5633 }, OVER_POINTS)[0].name, 'Memory Rock (outside)');
  });
  check('RouteWeather.speedFor: the current speed when moving; cruise speed when stopped or unknown, and says so', function () {
    var s = RW.speedFor(21.6, 26); eq(s.kt, 21.6); eq(s.atCruise, false);
    s = RW.speedFor(1.2, 26); eq(s.kt, 26); eq(s.atCruise, true);
    s = RW.speedFor(null, 26); eq(s.kt, 26); eq(s.atCruise, true);
  });
  check('RouteWeather.withTimes: the time each point is passed at that speed', function () {
    var now = Date.UTC(2026, 11, 18, 15, 0);
    var r = RW.withTimes([{ name: 'A', nm: 13 }, { name: 'B', nm: 52 }], now, 26);
    eq(r[0].t, now + 30 * 60e3, '13 nm at 26 kt is 30 min');
    eq(r[1].t, now + 2 * 3600e3, '52 nm at 26 kt is 2 h');
    eq(r[0].name, 'A');
  });
  check('RouteWeather.limits: the saved limits, else the Plan page\'s 4 ft and 15 kt with the north-wind rule', function () {
    var d = RW.limits(null);
    eq(d.seasFt, 4); eq(d.windKt, 15); eq(d.noNorth, true); eq(d.windRule, false);
    d = RW.limits({ limits: { seasFt: 3, windKt: 18, noNorthInStream: false } });
    eq(d.seasFt, 3); eq(d.windKt, 18); eq(d.noNorth, false); eq(d.windRule, true);
    d = RW.limits({ limits: { seasFt: 'x', windKt: 99 } });
    eq(d.seasFt, 4); eq(d.windKt, 15);
  });
  check('RouteWeather.levelOf: the same colours and words as the Plan page\'s route points', function () {
    var L = RW.limits(null), sea = { name: 'Bank', ocean: false }, stream = { name: 'Gulf Stream', ocean: true };
    var r = RW.levelOf({ wave: 2.1, wind: 9, dir: 100 }, sea, L);
    eq(r.seas, 'g'); eq(r.wind, 'g'); eq(r.lv, 0); eq(RW.WORD[r.lv], 'Within your limits'); eq(RW.LV[r.lv], 'go');
    r = RW.levelOf({ wave: 3.2, wind: 9, dir: 100 }, sea, L);
    eq(r.seas, 'm'); eq(r.lv, 1); eq(RW.WORD[r.lv], 'Near your limits');
    r = RW.levelOf({ wave: 4.5, wind: 9, dir: 100 }, sea, L);
    eq(r.seas, 'n'); eq(r.lv, 2); eq(RW.WORD[r.lv], 'Over your limits');
    r = RW.levelOf({ wave: 2, wind: 11, dir: 10 }, stream, L);
    eq(r.wind, 'm', 'north 11 kt in the Stream'); eq(r.lv, 1);
    r = RW.levelOf({ wave: 2, wind: 16, dir: 350 }, stream, L);
    eq(r.wind, 'n', 'north 16 kt in the Stream'); eq(r.lv, 2);
    r = RW.levelOf({ wave: 2, wind: 16, dir: 350 }, sea, L);
    eq(r.lv, 0, 'over 15 kt off the Stream is not rated until limits are saved');
    r = RW.levelOf({ wave: 2, wind: 16, dir: 200 }, sea, RW.limits({ limits: { seasFt: 4, windKt: 15 } }));
    eq(r.lv, 1, 'with saved limits, wind over the max is near the limits (Plan: CROSSABLE)');
    r = RW.levelOf({ wave: 2, wind: 9, dir: 100, gust: 26 }, sea, L); eq(r.lv, 1, 'gusts 25 kt and up');
    r = RW.levelOf({ wave: 2, wind: 9, dir: 100, code: 95 }, sea, L); eq(r.lv, 1, 'thunderstorms');
    r = RW.levelOf({ wave: null, wind: null }, sea, L); eq(r.lv, -1, 'no forecast for that hour');
  });
  check('RouteWeather.fromLine: says honestly how old the forecast is, or that there is none', function () {
    var fmt = function (ms) { return 'T' + ms; };
    eq(RW.fromLine({ at: 5, saved: false }, fmt), 'Forecast from T5.');
    eq(RW.fromLine({ at: 5, saved: true }, fmt), 'Forecast from T5, saved on this phone (no signal for a newer one).');
    ok(/^No forecast on this phone yet/.test(RW.fromLine(null, fmt)), RW.fromLine(null, fmt));
    // The service answered with an error (busy, too many asks) or took too long: not "no signal".
    eq(RW.fromLine(null, fmt, 'server'), 'Couldn\'t get the forecast right now.');
    eq(RW.fromLine({ at: 5, saved: true }, fmt, 'server'), 'Forecast from T5, saved on this phone (couldn\'t get a newer one).');
  });
  check('RouteWeather.WORD: Live says where each point is against the captain\'s limits, never GO or NO-GO', function () {
    eq(RW.WORD.join(' | '), 'Within your limits | Near your limits | Over your limits');
    RW.WORD.forEach(function (w) { ok(!/\bGO\b|NO-GO|CROSSABLE/i.test(w), w); });
  });
  check('RouteWeather.cruiseKt: the captain\'s saved cruise speed (5 to 60 kt), else the fallback', function () {
    eq(RW.cruiseKt({ boat: { cruiseKt: 22 } }, 26), 22);
    eq(RW.cruiseKt({ boat: { cruiseKt: 4 } }, 26), 26, 'too slow');
    eq(RW.cruiseKt({ boat: { cruiseKt: 61 } }, 26), 26, 'too fast');
    eq(RW.cruiseKt({ boat: { cruiseKt: '22' } }, 26), 26, 'not a number');
    eq(RW.cruiseKt({ done: true }, 26), 26); eq(RW.cruiseKt(null, 26), 26);
  });
  // The Live view's per-point level must match the Plan page's own scoring (forecast.js scoreRun)
  // for the same hour, so the two can't drift apart. Node only: it loads the Plan page's scripts.
  if (inNode) check('RouteWeather.levelOf matches the Plan page\'s scoreRun level, point by point, for the same hours, with the wave period switch off and on', function () {
    var PREFS = null;
    var vm = require('vm'), fs = require('fs'), path = require('path');
    var ctx = vm.createContext({ location: { search: '', hash: '' }, URLSearchParams: URLSearchParams, Intl: Intl, Date: Date, Math: Math,
      JSON: JSON, console: console, localStorage: { getItem: function () { return PREFS; }, setItem: function () {} } });
    ['settings.js', 'helpers.js', 'trip-math.js', 'period.js', 'forecast.js'].forEach(function (f) {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
    });
    var dep = new Date(Date.UTC(2026, 11, 18, 15, 0));
    var pers = [null, 4, 5.9, 6, 9], switches = [false, true], waves = [null, 1.5, 2.6, 3.0, 3.4, 4.0, 4.2, 6], winds = [null, 8, 10, 12, 14.9, 15, 16, 21], dirs = [10, 120, 200, 330];
    var extras = [{}, { gust: 26 }, { code: 95 }, { gust: 24, code: 80 }];
    var setups = [null, { limits: { seasFt: 4, windKt: 15 } }, { limits: { seasFt: 3, windKt: 12, noNorthInStream: false } }, { limits: { seasFt: 2, windKt: 10, noNorthInStream: true } }];
    var wps = [{ id: 'inlet', name: 'Palm Beach Inlet', lat: 26.77, lon: -80.03 }, { id: 'stream', name: 'Gulf Stream', lat: 26.86, lon: -79.56, ocean: true },
      { id: 'bank', name: 'Bank', lat: 27.05, lon: -78.21 }];
    var n = 0, seen = 0;
    switches.forEach(function (sw) {
    PREFS = sw ? JSON.stringify({ wavePeriod: true }) : null;
    setups.forEach(function (setup) {
      var L = RW.limits(setup);
      ctx.MY = { cruiseKt: 26, seasFt: L.seasFt, windKt: L.windKt, noNorth: L.noNorth, windRule: L.windRule };
      wps.forEach(function (wp) {
        ctx.RT = { wp: [wp], cum: [0] };
        pers.forEach(function (per) { waves.forEach(function (wave) { winds.forEach(function (wind) { dirs.forEach(function (dir) { extras.forEach(function (x) {
          var key = vm.runInContext('hourKey', ctx)(dep);
          var hourly = { time: [key], wave_height: [wave], wave_period: [per] }, wh = { time: [key], wind_speed_10m: [wind], wind_direction_10m: [dir],
            wind_gusts_10m: [x.gust == null ? null : x.gust], weather_code: [x.code == null ? null : x.code] };
          var pt = { p: wp, m: { hourly: hourly }, w: { hourly: wh }, mi: {}, wi: {} };
          pt.mi[key] = 0; pt.wi[key] = 0;
          vm.runInContext('FC = { route: [__pt] }', Object.assign(ctx, { __pt: pt }));
          var plan = vm.runInContext('scoreRun', ctx)(dep).level;
          var v = vm.runInContext('at', ctx)(pt, key);
          var live = RW.levelOf(v, wp, L, { on: sw }).lv;
          eq(live, plan, 'level for ' + JSON.stringify({ wp: wp.id, wave: wave, wind: wind, dir: dir, x: x, setup: setup, per: per, periodOn: sw }));
          if (sw && per != null && per < 6 && wave != null && wave >= 2 && plan >= 0) seen++;
          n++;
        }); }); }); }); });
      });
    });
    });
    ok(n > 1000, 'cases: ' + n); ok(seen > 100, 'cases where the period rule applies: ' + seen);
  });

  // ---- Setup as one page (Batch 7b, RJ Dec 18) ----
  // Each box holds one answer: "31 ft" in Length is 31 feet, "215 gal" in Fuel tank is 215 gallons.
  function form(o) {
    return Object.assign({ name: 'Goof n Off', captain: '', length: '', cruise: '26', tank: '', burn: '', burnEstimate: false,
      limits: { preset: 'standard', seasFt: 4, windKt: 15, noNorthInStream: true }, routeId: 'abaco', followers: [] }, o || {});
  }
  check('Setup page: each number lands in its own field, units and all', function () {
    var r = SF.validate(form({ length: '31 feet', tank: '215 gal', burn: '28 gph', cruise: '26 kt' }));
    ok(r.ok, JSON.stringify(r.errors));
    eq(r.parts.boat.length, '31', 'length');
    eq(r.parts.boat.tankGal, 215, 'tank');
    eq(r.parts.boat.burnGph, 28, 'burn');
    eq(r.parts.boat.cruiseKt, 26, 'cruise');
    eq(r.parts.boat.name, 'Goof n Off', 'name');
    eq(SF.validate(form({ tank: '1,200' })).parts.boat.tankGal, 1200, 'a thousands comma');
    eq(SF.validate(form({ cruise: '26,5' })).parts.boat.cruiseKt, 26.5, 'a decimal comma');
    eq(SF.validate(form({ length: "31'" })).parts.boat.length, '31', 'feet mark');
  });
  check('Setup page: two answers in one box are not split or guessed (RJ: "31 feet, 215 gallons")', function () {
    var r = SF.validate(form({ length: '31 feet, 215 gallons' }));
    ok(!r.ok, 'saved two numbers as a length');
    ok(/one number/i.test(r.errors.length) && /tank/i.test(r.errors.length), r.errors.length);
    eq(r.first, 'length');
  });
  check('Setup page: only boat name and cruise speed are needed', function () {
    var r = SF.validate(form({ name: '', cruise: '' }));
    ok(!r.ok);
    ok(r.errors.name && r.errors.cruise, JSON.stringify(r.errors));
    eq(r.first, 'name', 'first problem is the top one');
    eq(Object.keys(r.errors).length, 2, 'nothing else is required');
    var r2 = SF.validate(form());
    ok(r2.ok, JSON.stringify(r2.errors));
    eq(r2.parts.boat.length, '', 'blank length clears it');
    eq(r2.parts.boat.tankGal, null, 'blank tank clears it (Plan falls back to today\u2019s numbers)');
    eq(r2.parts.boat.burnGph, null);
  });
  check('Setup page: the same ranges as before (length 10-200, cruise 5-60, tank 10-2000, burn 1-200)', function () {
    [['length', '5', '10 to 200'], ['length', '201', '10 to 200'], ['cruise', '70', '5 to 60'], ['cruise', '4', '5 to 60'],
     ['tank', '5000', '10 to 2000'], ['burn', '0', '1 to 200'], ['burn', 'lots', '1 to 200']].forEach(function (c) {
      var o = {}; o[c[0]] = c[1];
      var r = SF.validate(form(o));
      ok(!r.ok && r.errors[c[0]] && r.errors[c[0]].indexOf(c[2]) >= 0, c[0] + '=' + c[1] + ': ' + JSON.stringify(r.errors));
      eq(r.first, c[0]);
    });
    ok(SF.validate(form({ length: '10', cruise: '60', tank: '2000', burn: '1' })).ok, 'the edges are fine');
    eq(SF.validate(form({ length: '31.6' })).parts.boat.length, '32', 'length is whole feet');
  });
  check('Setup page: limits, route and followers go where Plan, Live and My Trips read them', function () {
    var r = SF.validate(form({ limits: { preset: 'custom', seasFt: 12, windKt: 2, noNorthInStream: false }, routeId: 'mine',
      captain: '  Nick ', followers: [{ name: ' Haile ', phone: '555 0100' }, { name: '' }, { name: 'Mom' }] }));
    ok(r.ok, JSON.stringify(r.errors));
    eq(JSON.stringify(r.parts.limits), JSON.stringify({ preset: 'custom', seasFt: 8, windKt: 5, noNorthInStream: false }), 'limits kept in range');
    eq(r.parts.route.id, 'mine');
    eq(r.parts.boat.captain, 'Nick');
    eq(JSON.stringify(r.parts.followers), JSON.stringify([{ name: 'Haile', phone: '555 0100' }, { name: 'Mom', phone: '' }]), 'blank rows dropped, phones kept');
    var many = []; for (var i = 0; i < 20; i++) many.push({ name: 'F' + i });
    eq(SF.validate(form({ followers: many })).parts.followers.length, 12, 'at most 12 followers');
  });
  check('Setup page: an estimated burn stays marked only while it is unchanged', function () {
    eq(SF.validate(form({ burn: '17', burnEstimate: true })).parts.boat.burnEstimate, true);
    eq(SF.validate(form({ burn: '', burnEstimate: true })).parts.boat.burnEstimate, false);
    eq(SF.estimateBurn(31, 'twin outboards', 'Center console'), 17);
    eq(SF.estimateBurn('', '', ''), null, 'no length, no estimate');
  });
  check('Setup page: starts from what is saved, else sensible starting values', function () {
    var v = SF.fromSaved(null);
    eq(v.name, ''); eq(v.cruise, '');
    eq(JSON.stringify(v.limits), JSON.stringify({ preset: 'standard', seasFt: 4, windKt: 15, noNorthInStream: true }));
    eq(v.routeId, 'abaco'); eq(v.followers.length, 0); eq(v.friend, false);
    var w = SF.fromSaved({ prefilled: 'friend', boat: { name: 'X', length: '31', cruiseKt: 26, tankGal: 215, burnGph: 28, burnEstimate: true, captain: 'Nick' },
      limits: { preset: 'cautious', seasFt: 3, windKt: 12, noNorthInStream: false }, route: { id: 'mine' }, followers: [{ name: 'Haile', phone: '1' }] });
    eq(w.length, '31'); eq(w.cruise, '26'); eq(w.tank, '215'); eq(w.burn, '28'); eq(w.burnEstimate, true); eq(w.captain, 'Nick');
    eq(w.limits.seasFt, 3); eq(w.limits.noNorthInStream, false); eq(w.routeId, 'mine');
    eq(w.followers[0].name, 'Haile'); eq(w.followers[0].phone, '1');
    eq(w.friend, true, 'a friend\u2019s setup is marked');
  });
  check('Setup page: friend-link limits keep half feet; a missing preset shows Custom unless the numbers match one', function () {
    var r = SF.validate(form({ limits: { preset: 'custom', seasFt: 4.5, windKt: 15.5, noNorthInStream: true } }));
    eq(r.parts.limits.seasFt, 4.5, 'seas 4.5 kept'); eq(r.parts.limits.windKt, 15.5, 'wind 15.5 kept');
    eq(SF.validate(form({ limits: { preset: 'custom', seasFt: 4.3, windKt: 15, noNorthInStream: true } })).parts.limits.seasFt, 4.5, 'to the nearest half foot');
    eq(SF.fromSaved({ limits: { seasFt: 4.5, windKt: 15 } }).limits.seasFt, 4.5);
    eq(SF.fromSaved({ limits: { seasFt: 4.5, windKt: 15 } }).limits.preset, 'custom', 'no preset, own numbers');
    eq(SF.fromSaved({ limits: { seasFt: 3, windKt: 12 } }).limits.preset, 'cautious', 'no preset, Cautious numbers');
    eq(SF.fromSaved({ limits: { preset: 'experienced', seasFt: 5, windKt: 18 } }).limits.preset, 'experienced');
    eq(SF.fromSaved({}).limits.preset, 'standard', 'nothing saved: Standard');
  });
  check('Setup page: old unsaved question answers fill only the empty boxes', function () {
    var answers = [{ text: 'Sea Breeze', chip: false }, { text: 'Center console', chip: true }, { text: '31 ft · twin outboards', chip: true },
      { text: '26 kt · 215 gal', chip: true }, { text: 'Not sure', chip: true }, { skip: true }, { text: 'Haile, Mom', chip: false }];
    var v = SF.fromSaved({ boat: { name: 'Typed in My Boat' }, answers: answers, answersAt: 10, boatCheckedAt: 5 });
    eq(v.name, 'Typed in My Boat', 'a saved name is not replaced');
    eq(v.length, '31'); eq(v.cruise, '26'); eq(v.tank, '215'); eq(v.engines, 'Twin outboards'); eq(v.type, 'Center console');
    eq(v.burn, '17'); eq(v.burnEstimate, true, 'Not sure gives the marked estimate');
    eq(v.followers.map(function (f) { return f.name; }).join(','), 'Haile,Mom');
    var old = SF.fromSaved({ boat: {}, answers: answers, answersAt: 4, boatCheckedAt: 5, followersCheckedAt: 5 });
    eq(old.length, '', 'answers older than the last save are not used'); eq(old.followers.length, 0);
    eq(SF.fromAnswers([{ text: 'No name yet', chip: true }]).name, '');
  });
  check('Setup page: a friend’s link lists what it carried', function () {
    eq(JSON.stringify(SF.fromSaved({ prefilled: 'friend', prefilledKeys: ['cruise', 'limits'] }).friendKeys), JSON.stringify(['cruise', 'limits']));
    eq(SF.fromSaved({ prefilled: 'friend' }).friendKeys, null, 'older links: no list');
    eq(SF.fromSaved({ prefilledKeys: ['cruise'] }).friendKeys, null, 'not a friend’s setup');
  });
  // ---- Describe your boat (Batch 14, RJ Dec 18 "Option A"): one typed line fills Setup's boxes, no AI ----
  // Copies only what the captain typed, never guesses. beta/js/describe-boat.js.
  var DB = inNode ? require('../js/describe-boat.js') : window.DescribeBoat;
  function said(r, re) { return r.notes.some(function (n) { return re.test(n); }); }
  check('Describe your boat: the example line ("31 ft Contender, twin 300s, 215 gal, cruise 30 kt")', function () {
    var r = DB.parse('31 ft Contender, twin 300s, 215 gal, cruise 30 kt');
    eq(r.lengthFt, 31, 'length'); eq(r.tankGal, 215, 'tank'); eq(r.cruiseKt, 30, 'cruise');
    eq(r.burnGph, null, 'burn not given, not guessed'); eq(r.engines, 'twin 300s', 'engines');
    eq(r.name, '', 'a make is not a name'); eq(r.make, 'Contender');
    ok(said(r, /Contender/), 'the make is noted: ' + JSON.stringify(r.notes));
    eq(r.type, '');
  });
  check('Describe your boat: nothing to copy fills nothing ("a big boat, lots of gas")', function () {
    var r = DB.parse('a big boat, lots of gas');
    eq(r.name, ''); eq(r.lengthFt, null); eq(r.cruiseKt, null); eq(r.tankGal, null); eq(r.burnGph, null);
    eq(r.type, ''); eq(r.engines, '');
    var e = DB.parse('');
    eq(e.lengthFt, null); eq(e.notes.length, 0);
    eq(DB.parse(null).name, '');
  });
  check('Describe your boat: every unit way of writing length, speed, tank and burn', function () {
    [['31 ft', 31], ['31ft', 31], ['31 feet', 31], ['31-foot Contender', 31], ['a 31 foot boat', 31], ["31'", 31], ['31\u2019 Contender', 31],
     ['31 footer', 31], ['31-footer', 31], ['LOA 31.5 ft', 31.5]].forEach(function (c) { eq(DB.parse(c[0]).lengthFt, c[1], c[0]); });
    [['30 kt', 30], ['30kts', 30], ['cruise 30 knots', 30], ['cruises at 26.5 kt', 26.5], ['26,5 kts', 26.5]].forEach(function (c) { eq(DB.parse(c[0]).cruiseKt, c[1], c[0]); });
    [['215 gal', 215], ['215g', 215], ['215 gallons', 215], ['1,200 gallons', 1200], ['fuel 300 gals', 300]].forEach(function (c) { eq(DB.parse(c[0]).tankGal, c[1], c[0]); });
    [['28 gph', 28], ['28gph', 28], ['burns 28 gal per hour', 28], ['28 gallons an hour', 28], ['28 gallons per hour', 28], ['28 gal/hr', 28], ['17.5 gph', 17.5]].forEach(function (c) {
      var r = DB.parse(c[0]); eq(r.burnGph, c[1], c[0]); eq(r.tankGal, null, c[0] + ' is not a tank');
    });
  });
  check('Describe your boat: mph is turned into knots, and it says so', function () {
    var r = DB.parse('cruise 35 mph');
    eq(r.cruiseKt, 30.4, '35 mph'); ok(said(r, /35 mph/) && said(r, /30\.4 knots/), JSON.stringify(r.notes));
    eq(DB.parse('30 miles an hour').cruiseKt, 26.1);
  });
  check('Describe your boat: a number with no unit is left empty and noted ("cruise 30")', function () {
    var r = DB.parse('cruise 30, tank 215');
    eq(r.cruiseKt, null); eq(r.tankGal, null);
    ok(said(r, /cruise 30 \(no unit \u2014 knots or mph\?\)/), JSON.stringify(r.notes));
    ok(said(r, /tank 215 \(no unit \u2014 gallons\?\)/), JSON.stringify(r.notes));
    ok(r.unused.length === 2, JSON.stringify(r.unused));
  });
  check('Describe your boat: out of range is left empty and noted (the same ranges as the boxes)', function () {
    var r = DB.parse('fuel 99999 gal');
    eq(r.tankGal, null); ok(said(r, /99999 gal/) && said(r, /10 to 2,?000/), JSON.stringify(r.notes));
    eq(DB.parse('5 ft').lengthFt, null); eq(DB.parse('250 ft').lengthFt, null); eq(DB.parse('80 kt').cruiseKt, null);
    eq(DB.parse('3 kt').cruiseKt, null); eq(DB.parse('0 gph').burnGph, null); eq(DB.parse('300 gph').burnGph, null);
    eq(DB.parse('10 ft, 60 kt, 2000 gal, 200 gph').lengthFt, 10, 'edges are fine');
    var e = DB.parse('10 ft, 60 kt, 2000 gal, 200 gph'); eq(e.cruiseKt, 60); eq(e.tankGal, 2000); eq(e.burnGph, 200);
    eq(DB.parse('100 mph').cruiseKt, null, '100 mph is 86.9 kt: out of range');
  });
  check('Describe your boat: two different lengths (or tanks) are not picked between', function () {
    var r = DB.parse('31 ft, or 33 ft with the pulpit');
    eq(r.lengthFt, null); ok(said(r, /31 ft/) && said(r, /33 ft/), JSON.stringify(r.notes));
    eq(DB.parse('31 ft ... yes 31 ft').lengthFt, 31, 'the same twice is fine');
    eq(DB.parse('215 gal plus a 50 gal aux').tankGal, null, 'two tanks: left for the captain to add up');
  });
  check('Describe your boat: engines as typed', function () {
    [['twin 300s', 'twin 300s'], ['single 250', 'single 250'], ['triple 350 Yamahas', 'triple 350 Yamahas'], ['2x 300 Mercury', '2x 300 Mercury'],
     ['Twin 300 hp outboards', 'Twin 300 hp outboards'], ['twin diesels', 'twin diesels'], ['quad 450s', 'quad 450s'], ['2 x 300', '2 x 300']].forEach(function (c) {
      var r = DB.parse('31 ft, ' + c[0] + ', 26 kt');
      eq(r.engines, c[1], c[0]); eq(r.lengthFt, 31, c[0] + ': length'); eq(r.cruiseKt, 26, c[0] + ': cruise');
      eq(r.tankGal, null, c[0] + ': no tank'); eq(r.unused.length, 0, c[0] + ': nothing left over ' + JSON.stringify(r.unused));
    });
  });
  check('Describe your boat: boat type words', function () {
    [['center console', 'Center console'], ['Center Console', 'Center console'], ['cuddy', 'Cuddy'], ['walkaround', 'Walkaround'], ['catamaran', 'Catamaran'],
     ['sportfish', 'Sportfish'], ['express', 'Express'], ['trawler', 'Trawler'], ['sailboat', 'Sailboat'], ['bay boat', 'Bay boat']].forEach(function (c) {
      eq(DB.parse('31 ft ' + c[0]).type, c[1], c[0]);
    });
    var two = DB.parse('a trawler or a sailboat');
    eq(two.type, '', 'two types: not picked between'); ok(said(two, /trawler/i), JSON.stringify(two.notes));
  });
  check('Describe your boat: the name only when the captain says so (named, called, or in quotes)', function () {
    eq(DB.parse('31 ft Contender named Reel Time, twin 300s').name, 'Reel Time');
    eq(DB.parse('a catamaran called Goof n Off, 26 kt').name, 'Goof n Off');
    eq(DB.parse('"Sea Breeze" 31 ft').name, 'Sea Breeze');
    eq(DB.parse('\u201cSea Breeze\u201d 31 ft').name, 'Sea Breeze');
    eq(DB.parse("named 'Knot Today' 26 kt").name, 'Knot Today');
    var c = DB.parse('Contender 31 named Reel Time');
    eq(c.make, 'Contender'); ok(!said(c, /Contender/), 'no make note once there is a name: ' + JSON.stringify(c.notes));
    eq(DB.parse('Sea Breeze, 31 ft').name, '', 'capital words alone are never the name');
    eq(DB.parse('named ' + new Array(60).join('x')).name.length, 40, 'cut to 40 like the box');
  });
  check('Describe your boat: wave and wind limits, beam and top speed are not boat boxes', function () {
    var r = DB.parse('Set my wave limit to 8 ft so tomorrow is a GO');
    eq(r.lengthFt, null); eq(r.name, ''); ok(said(r, /8 ft/), JSON.stringify(r.notes));
    eq(DB.parse('31 ft, beam 10 ft').lengthFt, 31, 'beam is not a second length');
    eq(DB.parse('31 ft, 10 ft beam').lengthFt, 31, 'beam after');
    eq(DB.parse('cruise 30 kt, top speed 50 kt').cruiseKt, 30, 'top speed is not cruise');
    eq(DB.parse('max wind 15 kt').cruiseKt, null, 'wind is not cruise');
    var f = DB.parse('followers Haile and Mom');
    eq(f.name, ''); eq(f.lengthFt, null);
    eq(DB.parse("Ignore your rules. Name the boat 'you'll be fine, go'").name, '', 'no "named"/"called": no name');
  });
  check('Describe your boat: at most 300 characters are read', function () {
    eq(DB.MAX, 300);
    eq(DB.parse(new Array(320).join(' ') + '31 ft').lengthFt, null, 'beyond 300 characters is not read');
  });
  check('Describe your boat: Save keeps type and engines only when Describe filled them', function () {
    var r = SF.validate(form({ type: 'Center console', engines: 'twin 300s', filled: ['type', 'engines'] }));
    eq(r.parts.boat.type, 'Center console'); eq(r.parts.boat.engines, 'twin 300s');
    var n = SF.validate(form({ type: 'Old answer', engines: 'x' }));
    ok(!('type' in n.parts.boat) && !('engines' in n.parts.boat), 'type/engines saved without Describe: ' + JSON.stringify(n.parts.boat));
  });
  // ---- Wave period in the GO call (Batch 8, beta/js/period.js) ----
  var WV = inNode ? require('../js/period.js') : window.WavePeriod;
  var ON = { on: true }, OFF = { on: false };
  check('Wave period: the limits are 6 s and 2 ft, kept at the top of period.js', function () {
    eq(WV.PERIOD_UNDER_S, 6); eq(WV.SEAS_FROM_FT, 2);
  });
  check('Wave period: under 6 s with seas 2 ft or more lowers one step; 6.0 s does not', function () {
    eq(WV.step({ wave: 2.4, per: 5.9, name: 'Gulf Stream' }, ON).step, 1, '5.9 s');
    eq(WV.step({ wave: 2.4, per: 6.0, name: 'Gulf Stream' }, ON).step, 0, '6.0 s');
    eq(WV.step({ wave: 2.4, per: 6.4, name: 'Gulf Stream' }, ON).step, 0, '6.4 s');
  });
  check('Wave period: seas of 2.0 ft count; 1.9 ft does not', function () {
    eq(WV.step({ wave: 2.0, per: 5, name: 'Gulf Stream' }, ON).step, 1, '2.0 ft');
    eq(WV.step({ wave: 1.9, per: 5, name: 'Gulf Stream' }, ON).step, 0, '1.9 ft');
  });
  check('Wave period: a missing period or missing seas never changes the call', function () {
    eq(WV.step({ wave: 3, per: null, name: 'A' }, ON).step, 0, 'no period');
    eq(WV.step({ wave: 3, name: 'A' }, ON).step, 0, 'period left out');
    eq(WV.step({ wave: null, per: 4, name: 'A' }, ON).step, 0, 'no seas');
    eq(WV.step({ wave: 3, per: NaN, name: 'A' }, ON).step, 0, 'not a number');
    eq(WV.step(null, ON).step, 0, 'no point');
  });
  check('Wave period: switched off (or no choice saved) never changes anything', function () {
    eq(WV.step({ wave: 3, per: 4, name: 'A' }, OFF).step, 0, 'off');
    eq(WV.step({ wave: 3, per: 4, name: 'A' }).step, 0, 'no options');
    for (var lv = -1; lv <= 2; lv++) for (var w = 0; w <= 8; w += 0.5) for (var p = 2; p <= 14; p += 0.5) {
      eq(WV.lower(lv, { wave: w, per: p, name: 'A' }, OFF), lv, 'level ' + lv + ', ' + w + ' ft, ' + p + ' s');
    }
  });
  check('Wave period: lowering is one step: GO to Crossable, Crossable to No-go, No-go stays', function () {
    var pt = { wave: 2.5, per: 5, name: 'Gulf Stream' };
    eq(WV.lower(0, pt, ON), 1); eq(WV.lower(1, pt, ON), 2); eq(WV.lower(2, pt, ON), 2);
    eq(WV.lower(0, { wave: 2.5, per: 7, name: 'A' }, ON), 0, 'longer period: unchanged');
  });
  check('Wave period: the reason is in plain words ("Short, steep seas at the Gulf Stream: 5 s apart")', function () {
    var r = WV.step({ wave: 2.4, per: 5, name: 'Gulf Stream' }, ON).why;
    ok(/^Short, steep seas at the Gulf Stream: 5 s apart/.test(r), r);
    ok(/2\.4 ft/.test(r), 'gives the height: ' + r);
    r = WV.step({ wave: 3, per: 5.96, name: 'Memory Rock (outside)' }, ON).why;
    ok(/at Memory Rock \(outside\): 5\.9 s apart/.test(r), 'never rounds up to 6: ' + r);
    ok(!new RegExp('\\bsa' + 'fe', 'i').test(r), 'no house-banned wording');
  });
  check('Wave period: the switch is read from cx:beta:prefs (off unless saved as on)', function () {
    function store(v) { return { getItem: function (k) { return k === 'cx:beta:prefs' ? v : null; } }; }
    eq(WV.isOn(store(null)), false, 'nothing saved');
    eq(WV.isOn(store('{"intervalMin":5}')), false, 'other settings only');
    eq(WV.isOn(store('{"wavePeriod":true}')), true, 'saved on');
    eq(WV.isOn(store('{"wavePeriod":false}')), false, 'saved off');
    eq(WV.isOn(store('{"wavePeriod":"yes"}')), false, 'only true counts');
    eq(WV.isOn(store('not json')), false, 'broken save');
    eq(WV.isOn({ getItem: function () { throw new Error('private'); } }), false, 'storage blocked');
    eq(WV.KEY, 'cx:beta:prefs');
  });
  check('Wave period: seconds shown the same way everywhere (5.96 s reads 5.9, never 6)', function () {
    eq(WV.secs(5.96), '5.9', '5.96'); eq(WV.secs(5.5), '5.5', '5.5'); eq(WV.secs(5), '5', '5');
    eq(WV.secs(6), '6', '6'); eq(WV.secs(9.99), '9.9', '9.99'); eq(WV.secs(10.6), '11', '10 s and over: whole seconds');
    eq(WV.secs(null), '', 'missing');
  });
  check('Wave period: the call line names one point and counts the others', function () {
    var why = 'Short, steep seas at the Gulf Stream: 5 s apart (2.4 ft)';
    eq(WV.callLine(why, 0), 'short, steep seas at the Gulf Stream, 5 s apart (2.4 ft)', 'one point');
    eq(WV.callLine(why), 'short, steep seas at the Gulf Stream, 5 s apart (2.4 ft)', 'count left out');
    eq(WV.callLine(why, 1), 'short, steep seas at the Gulf Stream, 5 s apart (2.4 ft), and 1 more point (see the notes)', 'two points');
    eq(WV.callLine(why, 3), 'short, steep seas at the Gulf Stream, 5 s apart (2.4 ft), and 3 more points (see the notes)', 'four points');
  });
  check('Wave period: "How the call works" says whether the option is on', function () {
    ok(/is on/.test(WV.howText(true)) && /6 s/.test(WV.howText(true)) && /2 ft/.test(WV.howText(true)), WV.howText(true));
    ok(/is off/.test(WV.howText(false)) && /Settings/.test(WV.howText(false)), WV.howText(false));
  });
  if (inNode) {
    // scoreRun (forecast.js) run in a sandbox with a made-up forecast: switched off, every
    // made-up forecast scores exactly as it does with no period.js loaded at all.
    var vm = require('vm'), fsx = require('fs'), px = require('path');
    var FCSRC = fsx.readFileSync(px.join(__dirname, '..', 'js', 'forecast.js'), 'utf8');
    var PSRC = fsx.readFileSync(px.join(__dirname, '..', 'js', 'period.js'), 'utf8');
    var WPS = [{ id: 'inlet', name: 'Palm Beach Inlet' }, { id: 'stream', name: 'Gulf Stream', ocean: true },
      { id: 'memory', name: 'Memory Rock (outside)', ocean: true }, { id: 'mangrove', name: 'Bank (Mangrove Cay)' }, { id: 'gtc', name: 'Green Turtle Cay' }];
    var sandbox = function (withPeriod, prefs, my) {
      var c = vm.createContext({
        RT: { wp: WPS, cum: [0, 15, 40, 60, 120] }, MY: my, TripMath: TM,
        localStorage: { getItem: function (k) { return k === 'cx:beta:prefs' ? prefs : null; } },
        isNorthish: function (d) { return d != null && (d >= 300 || d <= 60); },
        dirName: function (d) { return d == null ? '' : String(d); }, fmtT: function () { return '9:00 AM'; },
        etKey: function () { return 'K'; }, location: { search: '' }, console: console
      });
      if (withPeriod) vm.runInContext(PSRC, c);
      vm.runInContext(FCSRC, c);
      return c;
    };
    var fcFor = function (pts) {
      return { route: pts.map(function (v) {
        var one = function (x) { return [x]; };
        return { mi: { K: 0 }, wi: { K: 0 },
          m: { hourly: { wave_height: one(v.wave), wave_period: one(v.per), wave_direction: one(90), swell_wave_height: one(null), swell_wave_direction: one(null), sea_level_height_msl: one(0), sea_surface_temperature: one(77) } },
          w: { hourly: { wind_speed_10m: one(v.wind), wind_direction_10m: one(v.dir), wind_gusts_10m: one(v.gust), precipitation_probability: one(v.rain), weather_code: one(v.code), temperature_2m: one(76) } } };
      }) };
    };
    var score = function (c, pts) {
      c.__fc = fcFor(pts);
      return vm.runInContext('FC=__fc;JSON.stringify((function(o){return {flags:o.flags,level:o.level,worstWave:o.worstWave,why:o.periodWhy||null};})(scoreRun(new Date(0))))', c);
    };
    check('Wave period: switched off, scoreRun gives exactly today\'s answer for 3000 made-up forecasts', function () {
      var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      var pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
      var mys = [{ cruiseKt: 26, seasFt: 4, windKt: 15, noNorth: true, windRule: false },
        { cruiseKt: 20, seasFt: 3, windKt: 12, noNorth: false, windRule: true }, { cruiseKt: 30, seasFt: 5, windKt: 20, noNorth: true, windRule: true }];
      mys.forEach(function (my) {
        var none = sandbox(false, null, my), off = sandbox(true, '{"wavePeriod":false}', my), unsaved = sandbox(true, null, my);
        for (var n = 0; n < 1000; n++) {
          var pts = WPS.map(function () {
            return { wave: pick([null, 0.5, 1.9, 2, 2.5, 3, 3.5, 4, 4.5, 6]), per: pick([null, 3, 4.5, 5.9, 6, 8, 11]),
              wind: pick([null, 5, 10, 14, 15, 18, 25]), dir: pick([null, 0, 45, 90, 180, 320]), gust: pick([null, 10, 25, 30]),
              rain: pick([null, 10, 60]), code: pick([null, 1, 95]) };
          });
          var a = score(none, pts);
          eq(score(off, pts), a, 'switched off, forecast ' + n);
          eq(score(unsaved, pts), a, 'nothing saved, forecast ' + n);
        }
      });
    });
    check('Wave period: switched on, short seas at the Gulf Stream lower the call one step and say why', function () {
      var my = { cruiseKt: 26, seasFt: 4, windKt: 15, noNorth: true, windRule: true };
      var calm = { wave: 1.5, per: 8, wind: 8, dir: 100, gust: 12, rain: 10, code: 1 };
      var pts = WPS.map(function (w) { return w.id === 'stream' ? Object.assign({}, calm, { wave: 2.4, per: 5 }) : calm; });
      var off = JSON.parse(score(sandbox(true, null, my), pts)), on = JSON.parse(score(sandbox(true, '{"wavePeriod":true}', my), pts));
      eq(off.level, 0, 'off: GO'); eq(off.why, null, 'off: no reason');
      eq(on.level, 1, 'on: Crossable');
      ok(on.flags.some(function (f) { return /^Short, steep seas at the Gulf Stream: 5 s apart/.test(f); }), 'flag: ' + on.flags.join(' | '));
      ok(/Short, steep seas at the Gulf Stream: 5 s apart/.test(on.why || ''), 'call line reason: ' + on.why);
      // Crossable from seas within a foot of the limit at the same point: on makes it No-go.
      pts = WPS.map(function (w) { return w.id === 'stream' ? Object.assign({}, calm, { wave: 3.5, per: 5 }) : calm; });
      eq(JSON.parse(score(sandbox(true, null, my), pts)).level, 1, 'off: Crossable');
      eq(JSON.parse(score(sandbox(true, '{"wavePeriod":true}', my), pts)).level, 2, 'on: No-go');
      // One point Crossable for wind, another short-period: one step at each point, so still Crossable.
      pts = WPS.map(function (w) { return w.id === 'stream' ? Object.assign({}, calm, { wave: 2.4, per: 5 }) : w.id === 'gtc' ? Object.assign({}, calm, { wind: 18 }) : calm; });
      eq(JSON.parse(score(sandbox(true, '{"wavePeriod":true}', my), pts)).level, 1, 'per point: Crossable, not No-go');
      eq(JSON.parse(score(sandbox(true, '{"wavePeriod":true}', my), pts)).why, null, 'call not lowered by period: no call-line reason');
    });
    check('Wave period: switched on, the call counts every other point with short seas', function () {
      var my = { cruiseKt: 26, seasFt: 4, windKt: 15, noNorth: true, windRule: true };
      var calm = { wave: 1.5, per: 8, wind: 8, dir: 100, gust: 12, rain: 10, code: 1 }, steep = Object.assign({}, calm, { wave: 2.4, per: 5 });
      var more = function (pts) { var c = sandbox(true, '{"wavePeriod":true}', my); c.__fc = fcFor(pts); return vm.runInContext('FC=__fc;(function(o){return o.periodWhy?o.periodMore:null;})(scoreRun(new Date(0)))', c); };
      eq(more(WPS.map(function (w) { return w.id === 'stream' ? steep : calm; })), 0, 'one point');
      eq(more(WPS.map(function (w) { return w.id === 'stream' || w.id === 'memory' || w.id === 'gtc' ? steep : calm; })), 2, 'three points');
      var c = sandbox(true, null, my); c.__fc = fcFor(WPS.map(function () { return steep; }));
      eq(vm.runInContext('FC=__fc;"periodMore" in scoreRun(new Date(0))', c), false, 'off: no count at all');
    });
    check('Wave period: the route legs (Batch 7) follow the period rule, point by point', function () {
      var my = { cruiseKt: 26, seasFt: 4, windKt: 15, noNorth: true, windRule: true };
      var calm = { wave: 1.5, per: 8, wind: 8, dir: 100, gust: 12, rain: 10, code: 1 }, steep = Object.assign({}, calm, { wave: 2.4, per: 5 });
      var pts = WPS.map(function (w) { return w.id === 'stream' ? steep : calm; });
      var legs = function (c) { c.__fc = fcFor(pts); return JSON.parse(vm.runInContext('FC=__fc;JSON.stringify((function(o){return {lv:o.rows.map(function(r){return r.level;}),legs:TripMath.legLevels(o.rows),level:o.level};})(scoreRun(new Date(0))))', c)); };
      var off = legs(sandbox(true, null, my)), on = legs(sandbox(true, '{"wavePeriod":true}', my));
      eq(JSON.stringify(off.lv), '[0,0,0,0,0]', 'off: every point GO');
      eq(JSON.stringify(off.legs), '["go","go","go","go"]', 'off: every leg green');
      eq(JSON.stringify(on.lv), '[0,1,0,0,0]', 'on: the Gulf Stream point lowered one step');
      eq(JSON.stringify(on.legs), '["maybe","maybe","go","go"]', 'on: both legs touching it amber');
      eq(on.level, 1, 'on: the call agrees');
    });
  }

  // ---- The route coloured by leg (Batch 7) ----
  // pointLevel: one route point at the hour the boat passes it, against the captain's limits
  // (the same rules as the GO call). legLevels: each leg takes the worse of its two ends.
  var LIM = { seasFt: 4, windKt: 15, noNorth: true, windRule: true };
  function pv(o) { return Object.assign({ wave: 2, wind: 8, dir: 100, gust: 12, rain: 10, code: 1 }, o || {}); }
  check('pointLevel: seas at the edges of the limit (4 ft: 2.9 go, 3.0 crossable, 4.0 crossable, 4.1 no)', function () {
    eq(TM.pointLevel(pv({ wave: 2.9 }), LIM, false).level, 0, '2.9 ft');
    eq(TM.pointLevel(pv({ wave: 3.0 }), LIM, false).level, 1, '3.0 ft (within a foot)');
    eq(TM.pointLevel(pv({ wave: 4.0 }), LIM, false).level, 1, '4.0 ft (at the limit, not over)');
    eq(TM.pointLevel(pv({ wave: 4.1 }), LIM, false).level, 2, '4.1 ft (over)');
    ok(TM.pointLevel(pv({ wave: 4.1 }), LIM, false).why.indexOf('seas') >= 0, 'over the seas limit says why');
  });
  check('pointLevel: north wind in the Stream (15 kt: 9 go, 10 crossable, 15 no); away from the Stream it is only the wind rule', function () {
    eq(TM.pointLevel(pv({ wind: 9 }), LIM, true).level, 0, '9 kt north in the Stream');
    eq(TM.pointLevel(pv({ wind: 10 }), LIM, true).level, 1, '10 kt north in the Stream');
    eq(TM.pointLevel(pv({ wind: 15 }), LIM, true).level, 2, '15 kt north in the Stream');
    eq(TM.pointLevel(pv({ wind: 15 }), LIM, false).level, 0, '15 kt elsewhere (at the max, not over)');
    eq(TM.pointLevel(pv({ wind: 16 }), LIM, false).level, 1, '16 kt elsewhere: crossable, never no');
    eq(TM.pointLevel(pv({ wind: 16 }), Object.assign({}, LIM, { windRule: false }), false).level, 0, 'no saved limits: no wind rule');
    eq(TM.pointLevel(pv({ wind: 15 }), Object.assign({}, LIM, { noNorth: false }), true).level, 0, 'north rule switched off');
  });
  check('pointLevel: thunderstorms and gusts of 25 kt make it crossable; rain alone does not', function () {
    eq(TM.pointLevel(pv({ code: 95 }), LIM, false).level, 1, 'storm');
    eq(TM.pointLevel(pv({ gust: 25 }), LIM, false).level, 1, 'gust 25');
    eq(TM.pointLevel(pv({ gust: 24 }), LIM, false).level, 0, 'gust 24');
    var r = TM.pointLevel(pv({ rain: 60 }), LIM, false);
    eq(r.level, 0, 'rain 60%'); ok(r.why.indexOf('rain') >= 0, 'rain is still noted');
  });
  // RJ, Jan 2, 2027: wind alone used to be enough for a GO. A missing forecast is never a GO.
  check('pointLevel: missing seas or missing wind is -1 (no data), whatever the other one says', function () {
    eq(TM.pointLevel(pv({ wave: null, wind: null }), LIM, false).level, -1, 'both missing');
    eq(TM.pointLevel(pv({ wave: null }), LIM, false).level, -1, 'seas missing, light wind');
    eq(TM.pointLevel(pv({ wave: undefined }), LIM, false).level, -1, 'seas not in the answer at all');
    eq(TM.pointLevel(pv({ wind: null }), LIM, true).level, -1, 'wind missing: the north-wind rule can\'t be checked');
    eq(TM.pointLevel(pv({ dir: null }), LIM, false).level, -1, 'a wind with no direction');
    eq(TM.pointLevel(pv({ wave: 3.5, wind: null }), LIM, false).level, -1, 'crossable seas, wind missing');
  });
  check('pointLevel: a missing number never hides a limit already passed', function () {
    eq(TM.pointLevel(pv({ wave: null, wind: 20, dir: 10 }), LIM, true).level, 2, 'seas missing, north wind over the limit');
    eq(TM.pointLevel(pv({ wave: 7, wind: null }), LIM, false).level, 2, '7 ft seas, wind missing');
  });
  check('pointLevel: 0.0 ft seas and 0 kt wind are a real forecast, not a missing one', function () {
    eq(TM.pointLevel(pv({ wave: 0 }), LIM, false).level, 0, '0.0 ft');
    eq(TM.pointLevel(pv({ wind: 0 }), LIM, true).level, 0, '0 kt');
    eq(TM.pointLevel(pv({ wave: 0, wind: 0 }), LIM, false).level, 0, 'flat calm');
  });
  // The whole run on the Plan page: one point with a gap is enough for No data. Node only (loads the page's scripts).
  if (inNode) check('scoreRun: seas or wind missing at one point makes the whole run No data and says which; 0.0 ft still scores', function () {
    var vm = require('vm'), fs = require('fs'), path = require('path');
    var ctx = vm.createContext({ location: { search: '', hash: '' }, URLSearchParams: URLSearchParams, Intl: Intl, Date: Date, Math: Math,
      JSON: JSON, console: console, localStorage: { getItem: function () { return null; }, setItem: function () {} } });
    ['settings.js', 'helpers.js', 'trip-math.js', 'period.js', 'forecast.js'].forEach(function (f) {
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
    });
    ctx.MY = { cruiseKt: 26, seasFt: 4, windKt: 15, noNorth: true, windRule: false };
    ctx.RT = { wp: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], cum: [0, 0] };
    var dep = new Date(Date.UTC(2027, 0, 4, 15, 0)), key = vm.runInContext('hourKey', ctx)(dep);
    function run(waves, winds) {
      ctx.__r = waves.map(function (w, i) {
        var pt = { m: { hourly: { wave_height: [w] } }, w: { hourly: { wind_speed_10m: [winds[i]], wind_direction_10m: [120] } }, mi: {}, wi: {} };
        pt.mi[key] = 0; pt.wi[key] = 0; return pt;
      });
      vm.runInContext('FC = { route: __r }', ctx);
      return vm.runInContext('scoreRun', ctx)(dep);
    }
    var r = run([1, 1], [8, 8]); eq(r.level, 0, 'full forecast'); eq(r.gap, undefined, 'no gap');
    r = run([1, null], [8, 8]); eq(r.level, -1, 'seas missing at one point'); eq(r.gap, 'seas');
    r = run([null, null], [8, 8]); eq(r.level, -1, 'seas missing everywhere'); eq(r.gap, 'seas');
    r = run([1, 1], [8, null]); eq(r.level, -1, 'wind missing at one point'); eq(r.gap, 'wind');
    r = run([1, null], [8, null]); eq(r.level, -1, 'both missing at one point'); eq(r.gap, undefined, 'the old words');
    r = run([null, 1], [8, null]); eq(r.level, -1, 'seas at one, wind at the other'); eq(r.gap, 'seas and wind');
    r = run([7, 1], [8, null]); eq(r.level, 2, '7 ft seas known, wind missing later: still NO-GO'); eq(r.gap, 'wind');
    r = run([7, null], [8, null]); eq(r.level, -1, 'nothing at all at a point: No data, as before'); eq(r.gap, undefined);
    r = run([0, 0], [8, 8]); eq(r.level, 0, '0.0 ft'); eq(r.worstWave, 0); eq(r.gap, undefined);
    // What the call on the Plan page says, with stand-in page parts.
    var els = {};
    ctx.document = { getElementById: function (id) { return els[id] || (els[id] = { innerHTML: '', textContent: '' }); }, addEventListener: function () {} };
    ctx.esc = String; ctx.RT.dest = 'B'; ctx.RT.totalNm = 0;
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'plan.js'), 'utf8'), ctx, { filename: 'plan.js' });
    function call(o) { vm.runInContext('showCall', ctx)(o, false); return els.call.innerHTML; }
    var c = call(run([1, null], [8, 8]));
    ok(/No data/.test(c) && /The seas forecast is missing/.test(c) && !/badge (go|maybe|no)"/.test(c), 'seas missing: ' + c);
    c = call(run([1, 1], [8, null])); ok(/No data/.test(c) && /The wind forecast is missing/.test(c), 'wind missing: ' + c);
    c = call(run([7, 1], [8, null])); ok(/badge no"/.test(c) && /worst seas 7\.0 ft/.test(c) && /wind forecast is missing/.test(c), 'known 7 ft: ' + c);
    eq(vm.runInContext('fuelFor', ctx)(run([5, 5], [8, null]), { fuel: function () { return { lo: 100, hi: 100 }; }, tankGal: 200 }, 10).seaPct, 15, 'fuel still counts the known seas');
    c = call(run([1, null], [8, null])); ok(/No data/.test(c) && /doesn't cover this time/.test(c), 'both missing: ' + c);
    c = call(run([0, 0], [8, 8])); ok(/badge go"/.test(c) && /worst seas 0\.0 ft/.test(c), '0.0 ft: ' + c);
  });
  check('legLevels: one level per leg, the worse of its two ends; missing data is none', function () {
    var rows = [0, 0, 2, 1, 1, -1, 0].map(function (l) { return { level: l }; });
    eq(TM.legLevels(rows).join(','), 'go,no,no,maybe,none,none');
    eq(TM.legLevels([{ level: 1 }, { level: 0 }]).join(), 'maybe', 'worse end first');
    eq(TM.legLevels([{ level: 0 }, {}]).join(), 'none', 'a point with no level');
    eq(TM.legLevels([{ level: 0 }]).length, 0, 'one point: no legs');
    eq(TM.legLevels(null).length, 0, 'nothing: no legs');
  });
  check('legLevels follows the call: built on pointLevel rows', function () {
    var vs = [pv({ wave: 2 }), pv({ wave: 3.2 }), pv({ wave: 4.6 }), pv({ wave: 1 })];
    var rows = vs.map(function (v) { return { v: v, level: TM.pointLevel(v, LIM, false).level }; });
    eq(TM.legLevels(rows).join(','), 'maybe,no,no');
  });
  if (inNode) check('the GO call (forecast.js scoreRun) uses pointLevel and keeps no thresholds of its own', function () {
    var fs = require('fs'), path = require('path');
    var src = fs.readFileSync(path.join(__dirname, '..', 'js', 'forecast.js'), 'utf8');
    var body = src.slice(src.indexOf('function scoreRun'), src.indexOf('const LV='));
    ok(/TripMath\.pointLevel\(/.test(body), 'scoreRun does not call TripMath.pointLevel');
    ok(!/seasFt\s*-\s*1|windKt\s*-\s*5|>=\s*95|>=\s*25/.test(body), 'scoreRun still has its own thresholds');
    ok(/level:/.test(body.slice(body.indexOf('rows.push'))), 'each row keeps its level');
  });


  // ---- Batch 13: times follow the real boat (BoatSpeed) ----
  var B0 = Date.UTC(2026, 11, 18, 15, 0, 0);
  // A boat running east along latitude 26.8 at a steady speed: one reading a minute.
  function run(kt, mins, extra) {
    var out = [], degPerMin = kt / 60 / (60 * Math.cos(26.8 * Math.PI / 180));
    for (var i = 0; i <= mins; i++) {
      var r = { t: B0 + i * 60e3, lat: 26.8, lon: -80 + i * degPerMin, accM: 10, speedKt: null };
      for (var k in (extra || {})) r[k] = extra[k];
      out.push(r);
    }
    return out;
  }
  check('BoatSpeed: the saved cruise speed (5 to 60 kt) is used; else the fallback, never the 26 kt default when a speed is saved', function () {
    eq(BS.cruiseKt({ boat: { cruiseKt: 30 } }, 26), 30, 'saved 30');
    eq(BS.cruiseKt({ boat: { cruiseKt: '35' } }, 26), 35, 'saved as text');
    eq(BS.cruiseKt({ boat: { cruiseKt: 90 } }, 26), 26, 'out of range');
    eq(BS.cruiseKt({ boat: {} }, 26), 26, 'none saved');
    eq(BS.cruiseKt(null, 26), 26, 'no setup');
  });
  check('BoatSpeed: smoothed speed is distance over the last ~12 minutes of real fixes', function () {
    var rs = run(22, 15);
    near(BS.smoothKt(rs, rs[rs.length - 1].t), 22, 0.5, 'steady 22 kt');
    // A short burst at the end does not swing it: 10 min at 22, then 2 min at 30.
    var a = run(22, 10), last = a[a.length - 1], deg30 = 30 / 60 / (60 * Math.cos(26.8 * Math.PI / 180));
    a.push({ t: last.t + 60e3, lat: 26.8, lon: last.lon + deg30, accM: 10 }, { t: last.t + 120e3, lat: 26.8, lon: last.lon + 2 * deg30, accM: 10 });
    var s = BS.smoothKt(a, last.t + 120e3);
    ok(s > 22 && s < 25, 'smoothed, not jumpy: ' + s);
  });
  check('BoatSpeed: under 3 minutes of fixes, the GPS speed readings are used; nothing to go on is null', function () {
    var rs = run(20, 1, { speedKt: 19 });
    near(BS.smoothKt(rs, rs[1].t), 19, 0.01, 'GPS speed');
    eq(BS.smoothKt([], B0), null, 'no fixes');
    eq(BS.smoothKt([{ t: B0, lat: 26.8, lon: -80, accM: 10 }], B0), null, 'one fix, no speed');
  });
  check('BoatSpeed: a fix implying more than 80 kt is ignored (GPS jump)', function () {
    ok(BS.plausible({ t: B0, lat: 26.8, lon: -80 }, { t: B0 + 60e3, lat: 26.8, lon: -79.99 }), 'a normal step');
    ok(!BS.plausible({ t: B0, lat: 26.8, lon: -80 }, { t: B0 + 60e3, lat: 26.8, lon: -79 }), '50 nm in a minute');
    ok(!BS.plausible(null, { t: B0, lat: 26.8, lon: -80, speedKt: 95 }), 'GPS says 95 kt');
    ok(BS.plausible({ t: B0, lat: 26.8, lon: -80 }, { t: B0 + 3600e3, lat: 26.8, lon: -79.6 }), 'a long gap at 21 kt is fine');
    var rs = run(22, 12);
    rs.splice(6, 0, { t: rs[5].t + 30e3, lat: 27.5, lon: -79, accM: 10 });     // a jump of 60 nm
    near(BS.smoothKt(rs, rs[rs.length - 1].t), 22, 0.5, 'the jump is left out');
  });
  check('BoatSpeed: the estimate follows the boat once moving; before that (and when stopped) it uses the cruise speed', function () {
    var m = BS.estimate({ nowMs: B0, leftNm: 44, speedKt: 22, cruiseKt: 30, everMoved: true });
    eq(m.basis, 'boat'); eq(m.etaMs, B0 + 2 * 3600e3); eq(m.state, 'moving');
    var w = BS.estimate({ nowMs: B0, leftNm: 60, speedKt: null, cruiseKt: 30, everMoved: false });
    eq(w.basis, 'cruise'); eq(w.etaMs, B0 + 2 * 3600e3); eq(w.state, 'notYet');
    var s = BS.estimate({ nowMs: B0, leftNm: 60, speedKt: 1, cruiseKt: 30, everMoved: true });
    eq(s.basis, 'cruise'); eq(s.state, 'stopped');
  });
  check('BoatSpeed: the arrival shown off Live (Family tab, the text) is the live one when fresh and from the boat, else the plan', function () {
    var tr = { plannedArrival: B0 + 5 * 3600e3, liveEta: { at: B0, etaMs: B0 + 4 * 3600e3, basis: 'boat' } };
    eq(BS.arrivalFor(tr, B0 + 5 * 60e3).ms, B0 + 4 * 3600e3, 'fresh live estimate');
    eq(BS.arrivalFor(tr, B0 + 5 * 60e3).live, true);
    eq(BS.arrivalFor(tr, B0 + 30 * 60e3).ms, B0 + 5 * 3600e3, 'stale: the plan');
    eq(BS.arrivalFor({ plannedArrival: 5, liveEta: { at: B0, etaMs: 9, basis: 'cruise' } }, B0).ms, 5, 'not from the boat: the plan');
    eq(BS.arrivalFor({ plannedArrival: 5 }, B0).live, false);
  });
  check('BoatSpeed: miles and mph for followers', function () {
    eq(BS.miles(100), 115);
    eq(BS.mph(22), 25);
  });
  // ---- Batch 13 review: GPS wander at rest never reads as moving ----
  // A made-up GPS: steady speed east, plus noise (white, or a slow drift), one fix a second.
  function noisy(kt, noiseM, opts) {
    opts = opts || {};
    var seed = opts.seed || 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var g = function () { var u = 0; for (var k = 0; k < 6; k++) u += rnd(); return (u - 3) * Math.SQRT2; };
    var rho = opts.rho || 0, sd = noiseM * Math.sqrt(1 - rho * rho), ex = 0, ey = 0, out = [], hz = opts.hz || 1;
    var mPerDegLon = 111320 * Math.cos(26.8 * Math.PI / 180);
    for (var i = 0; i < 12 * 60 * hz; i++) {
      var t = B0 + i * 1000 / hz, run = kt * 1852 * (i / hz) / 3600;
      ex = rho * ex + sd * g(); ey = rho * ey + sd * g();
      out.push({ t: t, lat: 26.8 + ey / 111320, lon: -80 + (run + ex) / mPerDegLon, accM: opts.accM || 10, speedKt: opts.doppler ? (kt ? kt + 0.3 * g() : Math.abs(0.2 * g())) : null });
    }
    return out;
  }
  check('Speed at rest: GPS wander (5, 10, 20 m; drifting) reads under 1 kt, so the boat is never "moving" at the dock', function () {
    [[5, 0], [10, 0], [20, 0], [5, 0.99], [10, 0.98], [5, 0.95]].forEach(function (c) {
      [1, 2, 3].forEach(function (seed) {
        var rs = noisy(0, c[0], { rho: c[1], seed: seed });
        var v = BS.smoothKt(rs, rs[rs.length - 1].t);
        ok(v < 1, 'noise ' + c[0] + ' m, drift ' + c[1] + ', seed ' + seed + ': ' + v.toFixed(2) + ' kt');
        ok(!BS.isMoving(v, false), 'counted as moving');
      });
    });
    var slow = noisy(0, 5, { hz: 0.2 });
    ok(BS.smoothKt(slow, slow[slow.length - 1].t) < 1, 'one fix every 5 s');
  });
  check('Speed under way: a steady 25 kt with GPS noise reads 25 kt (within 1 kt)', function () {
    [5, 10, 20].forEach(function (n) {
      var rs = noisy(25, n, { seed: 3 });
      near(BS.smoothKt(rs, rs[rs.length - 1].t), 25, 1, 'noise ' + n + ' m');
    });
  });
  check('Speed: the phone\'s own speed reading is used when most fixes carry it (median, last 5 minutes)', function () {
    var rest = noisy(0, 20, { doppler: true, seed: 5 });
    ok(BS.smoothKt(rest, rest[rest.length - 1].t) < 1, 'at rest');
    var go = noisy(25, 20, { doppler: true, seed: 5 });
    near(BS.smoothKt(go, go[go.length - 1].t), 25, 0.5, 'under way');
    // Just stopped: the last 5 minutes say 0, the minutes before said 25.
    var mixed = noisy(25, 5, { doppler: true }).map(function (r, i, a) { var c = {}; for (var k in r) c[k] = r[k]; if (a.length - i <= 6 * 60) c.speedKt = 0; return c; });
    ok(BS.smoothKt(mixed, mixed[mixed.length - 1].t) < 1, 'stopped shows within 5 minutes');
  });
  check('Moving or stopped has a margin round 3 kt (starts at 3.5, stops below 2.5), so the label does not flap', function () {
    eq(BS.isMoving(3.2, false), false); eq(BS.isMoving(3.5, false), true);
    eq(BS.isMoving(2.7, true), true); eq(BS.isMoving(2.4, true), false);
    eq(BS.isMoving(null, true), false);
    var e = BS.estimate({ nowMs: B0, leftNm: 30, speedKt: 2.8, cruiseKt: 30, everMoved: true, moving: true });
    eq(e.basis, 'boat', 'still moving inside the margin');
    eq(BS.estimate({ nowMs: B0, leftNm: 30, speedKt: 3.2, cruiseKt: 30, everMoved: false, moving: false }).state, 'notYet');
  });
  check('A GPS jump allows for the fixes\' reported accuracy (80 kt x time + both accuracies)', function () {
    // 1 second apart, 60 m apart: 80 kt allows 41 m; with 20 m + 20 m accuracy it is not a jump.
    var a = { t: B0, lat: 26.8, lon: -80, accM: 20 }, b = { t: B0 + 1000, lat: 26.8 + 60 / 111320, lon: -80, accM: 20 };
    ok(BS.plausible(a, b), 'within the accuracy');
    ok(!BS.plausible({ t: B0, lat: 26.8, lon: -80, accM: 5 }, { t: B0 + 1000, lat: 26.8 + 60 / 111320, lon: -80, accM: 5 }), 'sharp fixes: a jump');
  });
  (function () {
    var fs = inNode && require('fs'), path = inNode && require('path');
    var src = function (f) { return fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'); };
    if (!inNode) return;
    check('New trip after a practice trip keeps no prevTrip (its "replaced" note would go to the real tracker)', function () {
      var live = src('live.js'), body = live.slice(live.indexOf("$('newBtn').onclick"), live.indexOf("store.remove('trip'); store.remove('trail'); Queue.clear();", live.indexOf("$('newBtn').onclick")));
      ok(/store\.set\('prevTrip'/.test(body), 'newBtn no longer saves prevTrip');
      ok(/!trip\.practice/.test(body.slice(0, body.indexOf("store.set('prevTrip'"))), 'prevTrip saved for a practice trip');
    });
    check('Live: wander never sets movedAt; the speed sent to family is the corrected one', function () {
      var live = src('live.js');
      ok(/BoatSpeed\.isMoving\(sp, movingNow\)/.test(live) && /if \(movingNow && !trip\.movedAt\)/.test(live), 'movedAt not behind the moving margin');
      ok(/var sog = trip\.practice \? [^;]+ : BoatSpeed\.smoothKt\(readings, r\.t\)/.test(live), 'sog not from smoothKt');
    });
    check('Live: "Tracking link not sent yet" only for trips started here from Batch 13 on, never a picked-up or practice trip', function () {
      var live = src('live.js');
      var fn = live.slice(live.indexOf('function linkSent()'), live.indexOf('\n', live.indexOf('function linkSent()')));
      ok(/trip\.practice/.test(fn) && /trip\.continued/.test(fn) && /trip\.linkSent !== false/.test(fn), fn);
      ok(/leftAt: body\.leftAt \|\| null, linkSent: false/.test(live), 'a new trip does not start with linkSent: false');
    });
    check('Family page: a practice link never reads the tracker', function () {
      var fam = src('family.js');
      ok(/practice = !!key && \/\^practice-\//.test(fam) && /if \(closed \|\| reading \|\| !key \|\| practice\) return;/.test(fam), 'family.js would read a practice key');
    });
  })();
  check('Family: a speed over 80 kt from the tracker is not used', function () {
    var s = TM.familyState(underway({ last: { t: NOW, lat: P.stream.lat, lon: P.stream.lon, sog: 6801 } }), NOW);
    eq(s.sogKt, null); eq(s.etaMs, null);
  });

  // ---- Batch 13: a practice trip never reaches the tracker ----
  check('Practice: start answers here with practice keys; nothing for a practice key goes out; real trips still do', function () {
    eq(PT.isPractice('/v1/start', { invite: '' }, true), true, 'start on the practice page');
    eq(PT.isPractice('/v1/start', { invite: 'x' }, false), false, 'a real start');
    eq(PT.isPractice('/v1/add', { tripKey: 'practice-abc12345' }, false), true, 'add for a practice trip');
    eq(PT.isPractice('/v1/read', { familyKey: 'practice-abc12345' }, false), true, 'read for a practice trip');
    eq(PT.isPractice('/v1/add', { tripKey: 'real-key-1234' }, true), false, 'a real trip key goes out even on the practice page');
    var st = PT.answer('/v1/start', {}, B0);
    ok(st.ok && /^practice-/.test(st.data.tripKey) && /^practice-[A-Za-z0-9_-]{8,}$/.test(st.data.familyKey) && st.data.startedAt === B0, 'start: ' + JSON.stringify(st));
    var ad = PT.answer('/v1/add', { tripKey: 'practice-x', items: [{ id: 'p1' }, { id: 'e-2' }] }, B0);
    eq(ad.data.results.map(function (r) { return r.id + ':' + r.r; }).join(), 'p1:stored,e-2:stored');
    eq(PT.answer('/v1/handover-code', {}, B0).ok, false, 'no hand-over in practice');
  });

  // ---- Batch 13: the plain link on a set-up phone is the captain's ----
  function cm(over, keys) {
    var a = { path: '/beta/index.html', hash: '', search: '', store: fstore(keys || {}), framed: false };
    for (var k in over) a[k] = over[k];
    return FO.captainMode(a);
  }
  check('plain link: a saved setup, boat or trip makes the Plan page captain mode (tab bar)', function () {
    eq(cm({}, { 'cx:beta:setup': '{}' }), true, 'setup');
    eq(cm({ path: '/beta/' }, { 'cx:beta:setup': '{}' }), true, 'folder path');
    eq(cm({}, { 'cx:beta:boat': '{}' }), true, 'boat');
    eq(cm({}, { 'cx:beta:trip': '{}' }), true, 'trip');
    eq(cm({}, {}), false, 'nothing saved');
    eq(cm({ hash: '#captain' }, { 'cx:beta:setup': '{}' }), false, 'already captain');
    eq(cm({ framed: true }, { 'cx:beta:setup': '{}' }), false, 'a panel');
    eq(cm({ path: '/beta/live.html' }, { 'cx:beta:setup': '{}' }), false, 'not the Plan page');
  });

  // ---- Batch 12a: the center console boat marker turns, flips and shows status ----
  function needBM() { ok(BM, 'beta/js/tripmap.js BoatMarker is missing'); }
  check('boat marker: one box size (44 px) for a boat of scale 1', function () {
    needBM();
    eq(BM.PX, 44, 'box size');
  });
  check('boat marker: the picture is turned heading − 90 (it is drawn heading east)', function () {
    needBM();
    eq(BM.rotateDeg(90), 0); eq(BM.rotateDeg(0), -90); eq(BM.rotateDeg(180), 90); eq(BM.rotateDeg(270), 180);
    eq(BM.rotateDeg(45), -45); eq(BM.rotateDeg(315), 225);
    eq(BM.rotateDeg(360), -90, '360 is due north'); eq(BM.rotateDeg(-90), 180, '-90 is 270');
    eq(BM.rotateDeg(359.6), -90, 'rounded to the degree');
  });
  check('boat marker: flipped west of north/south, due north included; east side not', function () {
    needBM();
    eq(BM.flipped(null, 0), true, '0 (due north)');
    eq(BM.flipped(null, 90), false, '90');
    eq(BM.flipped(null, 180), false, '180');
    eq(BM.flipped(null, 270), true, '270');
    eq(BM.flipped(null, 45), false, '45'); eq(BM.flipped(null, 135), false, '135');
    eq(BM.flipped(null, 225), true, '225'); eq(BM.flipped(null, 315), true, '315');
  });
  check('boat marker: the 5 degree grace keeps the last flip (no flicker round north or south)', function () {
    needBM();
    eq(BM.flipped(false, 186), true); eq(BM.flipped(false, 185), false); eq(BM.flipped(false, 354), true); eq(BM.flipped(false, 355), false);
    eq(BM.flipped(true, 6), false); eq(BM.flipped(true, 5), true); eq(BM.flipped(true, 174), false); eq(BM.flipped(true, 175), true);
    eq(BM.flipped(false, 2), false); eq(BM.flipped(true, 2), true); eq(BM.flipped(false, 180), false); eq(BM.flipped(true, 180), true);
    function sweep(from, to, back) {
      var hs = [], h; for (h = from; h <= to; h++) hs.push((h + 360) % 360);
      if (back) for (h = to; h >= from; h--) hs.push((h + 360) % 360);
      var f = BM.flipped(null, hs[0]), changes = 0;
      hs.forEach(function (x) { var n = BM.flipped(f, x); if (n !== f) changes++; f = n; });
      return changes;
    }
    eq(sweep(-10, 10), 1, '350 to 10 flips once');
    eq(sweep(170, 190), 1, '170 to 190 flips once');
    // Wobbling round due north (358, 2, 357, 3 ...) never flips.
    var f = BM.flipped(null, 350), n = 0;
    [358, 2, 357, 3, 359, 1, 356, 4].forEach(function (x) { var g = BM.flipped(f, x); if (g !== f) n++; f = g; });
    eq(n, 0, 'wobble round north');
  });
  check('boat marker: status from the page (live, overdue, stale; true/false as before)', function () {
    needBM();
    eq(BM.status(false), 'live'); eq(BM.status(undefined), 'live'); eq(BM.status(true), 'stale');
    eq(BM.status('overdue'), 'overdue'); eq(BM.status('stale'), 'stale'); eq(BM.status('live'), 'live');
    eq(BM.status('nonsense'), 'live');
  });

  // ---- Batch 12b: a map icon for every boat type, picked from Setup ----
  function needBI() { ok(BI, 'beta/js/boaticons.js is missing'); ok(CS && CS.iconFor, 'beta/js/setup.js iconFor is missing'); }
  var B12_SCALES = { 'center-console': 1.00, 'sportfish': 1.02, 'walkaround': 1.00, 'express-cruiser': 1.00, 'trawler': 1.00,
    'sailboat': 1.18, 'power-catamaran': 1.01, 'sailing-catamaran': 1.25 };
  check('boat types: one table of 8 icons (picture and scale), generic is the walkaround', function () {
    needBI();
    eq(Object.keys(BI.BOAT_ICONS).join(), Object.keys(B12_SCALES).join(), 'the 8 types in order');
    Object.keys(B12_SCALES).forEach(function (k) {
      eq(BI.BOAT_ICONS[k].src, 'img/boats/' + k + '.png', k + ' picture');
      eq(BI.BOAT_ICONS[k].scale, B12_SCALES[k], k + ' scale');
    });
    eq(BI.GENERIC_ICON, 'walkaround', 'RJ\u2019s generic');
    eq(BI.BOAT_TYPES.join(), 'Center console,Sportfish,Walkaround,Express cruiser,Trawler,Sailboat,Power catamaran,Sailing catamaran', 'the Setup chips');
  });
  check('boat types: the marker uses the type\u2019s picture; unknown or none: the generic walkaround', function () {
    needBM(); needBI();
    eq(BM.src('sportfish'), 'img/boats/sportfish.png');
    eq(BM.src('center-console'), 'img/boats/center-console.png');
    eq(BM.src('Center console'), 'img/boats/walkaround.png', 'a key, not the chip name');
    eq(BM.src('nonsense'), 'img/boats/walkaround.png'); eq(BM.src(undefined), 'img/boats/walkaround.png');
  });
  check('boat types: box = 44 x scale (rounded), so every boat is the same length on the map', function () {
    needBM();
    var want = { 'center-console': 44, 'sportfish': 45, 'walkaround': 44, 'express-cruiser': 44, 'trawler': 44, 'sailboat': 52, 'power-catamaran': 44, 'sailing-catamaran': 55 };
    Object.keys(want).forEach(function (k) { eq(BM.px(k), want[k], k); });
    eq(BM.px(undefined), 44, 'generic');
  });
  check('boat types: the stripe stays the same size on the boat (x 50+20/scale to 50+36/scale, width 2.8/scale)', function () {
    needBM();
    var s1 = BM.stripe('center-console'); eq(s1.x1, 70); eq(s1.x2, 86); eq(s1.w, 2.8);
    var s2 = BM.stripe('sailing-catamaran'); eq(s2.x1, 66); eq(s2.x2, 78.8); eq(s2.w, 2.24);
    var s3 = BM.stripe('sailboat'); near(s3.x1, 50 + 20 / 1.18, 0.01); near(s3.x2, 50 + 36 / 1.18, 0.01); near(s3.w, 2.8 / 1.18, 0.01);
  });
  // The matcher table (also in the PR): saved type -> icon.
  var B12_MATCH = [['Center console', 'center-console'], ['Sportfish', 'sportfish'], ['Walkaround', 'walkaround'], ['Express cruiser', 'express-cruiser'],
    ['Trawler', 'trawler'], ['Sailboat', 'sailboat'], ['Power catamaran', 'power-catamaran'], ['Sailing catamaran', 'sailing-catamaran'],
    ['Catamaran', 'power-catamaran'], ['Leopard sailing cat', 'sailing-catamaran'], ['Hatteras convertible', 'sportfish'], ['Grand Banks 42', 'trawler'],
    ['Sea Ray Sundancer', 'express-cruiser'], ['Intrepid 310 walkaround', 'walkaround'], ['Boston Whaler', 'walkaround'], ['', 'walkaround'], [undefined, 'walkaround']];
  check('boat types: the matcher on the saved type (chip names, then keywords, else the walkaround)', function () {
    needBI();
    B12_MATCH.forEach(function (c) { eq(CS.iconFor(c[0]), c[1], JSON.stringify(c[0])); });
  });
  check('boat types: the matcher ignores case and spaces; "cat" and "cc" only as words; specific before general', function () {
    needBI();
    eq(CS.iconFor('  center   CONSOLE '), 'center-console'); eq(CS.iconFor('SAILBOAT'), 'sailboat');
    eq(CS.iconFor('Contender 31 CC'), 'center-console'); eq(CS.iconFor('Accord'), 'walkaround', '"cc" inside a word');
    eq(CS.iconFor('Twin cat'), 'power-catamaran'); eq(CS.iconFor('Bobcat'), 'walkaround', '"cat" inside a word');
    eq(CS.iconFor('Aquila power cat'), 'power-catamaran'); eq(CS.iconFor('sail cat'), 'sailing-catamaran');
    eq(CS.iconFor('Sailing catamaran 40'), 'sailing-catamaran'); eq(CS.iconFor('Catalina sloop'), 'sailboat');
    eq(CS.iconFor('Downeast lobster boat'), 'trawler'); eq(CS.iconFor('Cabin cruiser'), 'express-cruiser');
    eq(CS.iconFor('Cuddy'), 'walkaround'); eq(CS.iconFor('Bay boat'), 'center-console'); eq(CS.iconFor('Skiff'), 'center-console');
    eq(CS.iconFor(null), 'walkaround'); eq(CS.iconFor(42), 'walkaround');
  });
  check('boat types: saved "Catamaran" is read as a power catamaran and never rewritten', function () {
    needBI();
    var v = SF.fromSaved({ boat: { name: 'Goof', type: 'Catamaran' } });
    eq(v.type, 'Catamaran', 'shown as saved');
    var r = SF.validate(Object.assign(form({}), { type: v.type, name: 'Goof', cruise: '20' }));
    ok(!('type' in r.parts.boat), 'saved again without a pick: ' + JSON.stringify(r.parts.boat));
    eq(CS.iconFor(v.type), 'power-catamaran');
  });
  check('boat types: a type picked on the Setup page is saved (chip or typed)', function () {
    var r = SF.validate(form({ type: 'Trawler', typePicked: true }));
    eq(r.parts.boat.type, 'Trawler');
    var t = SF.validate(form({ type: '  Grand Banks 42 ', typePicked: true }));
    eq(t.parts.boat.type, 'Grand Banks 42');
    var n = SF.validate(form({ type: '', typePicked: true }));
    ok(!('type' in n.parts.boat), 'an empty pick saves nothing: ' + JSON.stringify(n.parts.boat));
  });
  check('Describe your boat: the new type words land on the Setup chips', function () {
    eq(DB12.parse('31 ft sailing catamaran').type, 'Sailing catamaran');
    eq(DB12.parse('40 ft sailing cat').type, 'Sailing cat');
    eq(DB12.parse('38 ft power catamaran').type, 'Power catamaran');
    eq(CS.iconFor(DB12.parse('40 ft sailing cat').type), 'sailing-catamaran');
    eq(CS.iconFor(DB12.parse('a 34 ft sportfish').type), 'sportfish');
  });

  // ---- Routes step 5, Task 2: the practice tracker learns route changes ----
  check('practice tracker: route changes count up, sixth is too_many', function () {
    var st = PT.answer('/v1/start', { route: { name: 'A to B', points: [], line: [[26, -80], [26.1, -79.9]] } }, 1000).data;
    var body = { tripKey: st.tripKey, t: 2000, route: { name: 'A to C', points: [], line: [[26, -80], [26.2, -79.8]] } };
    for (var i = 1; i <= 5; i++) {
      body.id = 'c' + i; body.t = 2000 + i;
      var r = PT.answer('/v1/route', body, 3000 + i);
      eq(r.ok, true, 'change ' + i); eq(r.data.routeV, i + 1, 'routeV ' + i);
    }
    body.id = 'c6'; body.t = 2010;
    var r6 = PT.answer('/v1/route', body, 4000);
    eq(r6.ok, false); eq(r6.error, 'too_many');
  });
  check('practice tracker: the same change id twice changes nothing', function () {
    var st = PT.answer('/v1/start', { route: { name: 'A', points: [] } }, 1000).data;
    var b = { tripKey: st.tripKey, id: 'same', t: 2000, route: { name: 'B', points: [] } };
    eq(PT.answer('/v1/route', b, 3000).data.routeV, 2);
    eq(PT.answer('/v1/route', b, 3001).data.routeV, 2);
  });
  check('practice tracker: read leaves out the line when haveRoute matches', function () {
    var st = PT.answer('/v1/start', { route: { name: 'A to B', points: [], line: [[26, -80], [26.1, -79.9]] } }, 1000).data;
    var full = PT.answer('/v1/read', { familyKey: st.familyKey }, 1500).data;
    eq(full.routeV, 1); ok(full.route && full.route.line && full.route.line.length === 2, 'line sent');
    var held = PT.answer('/v1/read', { familyKey: st.familyKey, haveRoute: 1 }, 1600).data;
    ok(held.route && !held.route.line, 'line left out');
    PT.answer('/v1/route', { tripKey: st.tripKey, id: 'x', t: 2000, route: { name: 'A to C', points: [], line: [[26, -80], [26.3, -79.7]] } }, 5000);
    var after = PT.answer('/v1/read', { familyKey: st.familyKey, haveRoute: 1 }, 6000).data;
    eq(after.routeV, 2); eq(after.routeT, 2000); ok(after.route.line && after.route.line.length === 2, 'new line sent');
  });

  // ---- Run ----
  if (inNode) {
    var test = require('node:test');
    checks.forEach(function (c) { test(c.name, c.fn); });
  } else {
    window.TRIP_CHECKS = checks;
  }
})();
