// ---------- Trip events: pause notes, the door, the family wording ----------
// Live screen rework, piece 1 (live-family.md revision 3 and 4). The only
// place that writes or reads the machine notes "#paused" and "#back". They
// travel as waypoint items (labels up to 60 characters, no tracker change)
// and the family page never shows a label that starts with "#".
// Pure functions are loaded by Node for tests; door() needs a browser.
var TripEvents = (function () {
  'use strict';
  var PAUSED = '#paused', BACK = '#back';
  var PICKED = '#pickedup';      // the other device picked up this trip (RJ, Dec 16); hidden from family
  // Just tracking (piece 6): "Hide my trail" travels as a machine note too,
  // so the family page shows only the current position (R4). Display only.
  var HIDE_TRAIL = '#hidetrail';
  var GATE_NM = 0.247;                     // 500 yards, as trip-math.js
  var HOUR = 3600e3;
  var isNum = function (v) { return typeof v === 'number' && isFinite(v); };

  // A label the app writes for itself, never shown to followers as text.
  function isMachine(label) { return typeof label === 'string' && label.charAt(0) === '#'; }

  // The newest of "#paused" and "#back", by the time on the item (never by the
  // order the tracker received them: a pause note can arrive after "back").
  // Returns { paused: bool, at: ms or null }.
  function pauseState(items) {
    var newest = null;
    (items || []).forEach(function (it) {
      if (!it || it.kind !== 'waypoint' || (it.label !== PAUSED && it.label !== BACK) || !isNum(it.t)) return;
      if (!newest || it.t > newest.t) newest = it;
    });
    return newest && newest.label === PAUSED ? { paused: true, at: newest.t } : { paused: false, at: null };
  }

  // R2 (RJ, Dec 7): while the captain's phone is paused, the overdue notice is
  // held back. Safety net: one hour past the overdue time it shows anyway.
  // Returns 'none' | 'held' | 'overdue'.
  function overdueShown(isOverdue, pause, overdueAt, nowMs) {
    if (!isOverdue) return 'none';
    if (!pause || !pause.paused) return 'overdue';
    if (isNum(overdueAt) && nowMs >= overdueAt + HOUR) return 'overdue';
    return 'held';
  }

  // "I've arrived" (L13 and review round 2): within about 1 nm of where the
  // trip ends it is an arrival; further away it ends as stopped, and the
  // confirm says how far. No reading: trust the captain.
  var ARRIVE_NM = 1;
  function arriveCheck(distNm) {
    if (!isNum(distNm)) return { how: 'arrived', far: false };
    return distNm <= ARRIVE_NM ? { how: 'arrived', far: false } : { how: 'stopped', far: true };
  }

  // Which door the page was opened from. A Home Screen icon and a Safari tab
  // keep separate saved data on iPhone and iPad, so a trip started from one
  // can't be seen from the other (the likely cause of Nov 30, note 4).
  function door() {
    try {
      if (window.navigator.standalone === true) return 'home';
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return 'home';
    } catch (e) {}
    return 'browser';
  }
  function doorText(d) {
    return d === 'home' ? 'Opened from your Home Screen icon.' : 'Opened in Safari (or your browser).';
  }

  // Just tracking shares from about 500 yards off the dock (R8): the gate is
  // distance from the home port only, never a line on the chart.
  function trackMayShare(distFromHomeNm, hideStart, radiusNm) {
    if (hideStart !== true) return true;
    return isNum(distFromHomeNm) && distFromHomeNm > (isNum(radiusNm) ? radiusNm : GATE_NM);
  }
  // "Hide my home" on: is the boat inside the circle round the home port? Checked against the
  // home port itself as well as where the trip ends, because the destination can be changed
  // to somewhere far away and the boat can still go home (Dec 28).
  function insideHiddenHome(r, trip, home, radiusNm, distNm) {
    if (!r || !trip || trip.hideStart !== true) return false;
    var end = trip.endRule && trip.endRule.kind === 'home' ? trip.endRule : null, rad = isNum(radiusNm) ? radiusNm : GATE_NM;
    if (end && distNm(r, end) <= (isNum(end.r) ? end.r : GATE_NM)) return true;
    return !!home && isNum(home.lat) && isNum(home.lon) && distNm(r, home) <= rad;
  }
  function hidesTrail(items) {
    return (items || []).some(function (it) { return it && it.kind === 'waypoint' && it.label === HIDE_TRAIL; });
  }
  // "Back by": the next half hour at least 30 minutes away, plus steps of 30 min.
  function backByDefault(nowMs, hours) {
    var half = 30 * 60e3;
    return Math.ceil((nowMs + (hours || 4) * HOUR) / half) * half;
  }

  // Change destination (L15, R7). Where the trip ends afterwards: the home
  // port if it is within 15 nm of the new place (as today's rule), else the
  // 500 yards round the new place. A pick inside the home-port circle is
  // refused: the dock stays private.
  var HOME_PORT_NM = 15;
  function destRule(dest, home, distNm) {
    if (home && distNm(home, dest) <= HOME_PORT_NM) return { kind: 'home', lat: home.lat, lon: home.lon };
    return { kind: 'dest', lat: dest.lat, lon: dest.lon };
  }
  function destRefused(dest, home, distNm) { return !!home && distNm(home, dest) <= GATE_NM; }
  // The newest destination change: the tracker's answer (newDest), else the
  // newest "dest" item this page has seen.
  function latestDest(read, items) {
    var best = read && read.newDest && isNum(read.newDest.lat) ? read.newDest : null;
    (items || []).forEach(function (it) {
      if (it && it.kind === 'dest' && isNum(it.lat) && isNum(it.lon) && (!best || it.t > (best.t || 0))) {
        best = { name: it.label, lat: it.lat, lon: it.lon, t: it.t };
      }
    });
    return best;
  }

  // The captain's own boat name and first name (friends launch): from the
  // saved setup (Menu → Setup or My Boat), never RJ's. Browser only.
  function names() {
    var b = {};
    try { var s = JSON.parse(localStorage.getItem('cx:beta:setup') || 'null'); b = (s && s.boat) || {}; } catch (e) {}
    var clean = function (v, n) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : ''; };
    return { boat: clean(b.name, 40), captain: clean(b.captain, 30) };
  }
  function saveCaptain(name) {
    try {
      var s = JSON.parse(localStorage.getItem('cx:beta:setup') || 'null') || {};
      s.boat = s.boat || {};
      s.boat.captain = String(name).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 30);
      localStorage.setItem('cx:beta:setup', JSON.stringify(s));
      return true;
    } catch (e) { return false; }
  }

  // "Left at" (L12, note 5): when the boat really left, in 15-minute steps
  // back from now (0 = now, sent as nothing), never more than 12 hours ago.
  var Q15 = 15 * 60e3;
  function leftAtFor(nowMs, steps) {
    if (!steps || steps >= 0) return null;
    var v = Math.floor(nowMs / Q15) * Q15 + steps * Q15;
    if (v >= nowMs) v -= Q15;
    return v < nowMs - 12 * HOUR ? null : v;
  }
  function minLeftSteps(nowMs) {
    var s = -1;
    while (leftAtFor(nowMs, s - 1) !== null) s--;
    return s;
  }

  // Arrival circle (piece 4, R5): 250, 500 (default) or 1,000 yards. The same
  // circle is the privacy zone round the home port.
  var CIRCLES = [250, 500, 1000];
  function circleYd(v) { return CIRCLES.indexOf(v) !== -1 ? v : 500; }
  function ydToNm(yd) { return yd * 0.9144 / 1852; }
  // A good arrival reading inside a circle (review round 2, "late arrival"):
  // slow (under about 5 kt, or no speed), accuracy within half the circle,
  // and the trip more than 30 minutes old. Two such readings 5 s apart end it.
  function arrivalReadingOk(reading, radiusNm, tripAgeMs) {
    if (!reading || !isNum(reading.accM)) return false;
    if (!(tripAgeMs > 30 * 60e3)) return false;
    if (reading.accM > radiusNm * 1852 / 2) return false;
    return !(isNum(reading.speedKt) && reading.speedKt >= 5);
  }
  // Resume after an arrival that was wrong ("Not in yet?"), for 10 minutes.
  var RESUME_MS = 10 * 60e3;
  function canResume(trip, nowMs) {
    return !!trip && trip.status === 'ended' && trip.endedHow === 'arrived' && isNum(trip.endedAt) && nowMs - trip.endedAt < RESUME_MS;
  }

  // "Continue on another device" (piece 2): everything a second device or the
  // other door needs to pick up the same trip, after # (never sent to the
  // website). Never the start point or the home port.
  var KEY = /^[0-9a-f]{32}$/;
  // Ready-made route ids a hand-over link may name (routes step 2). A My routes id
  // means nothing on another phone, so it is dropped (routeIdOwn).
  var READY_IDS = ['abaco', 'ftl-bimini', 'mia-bimini', 'test-boynton'];
  function handoverHash(trip) {
    var o = { k: trip.tripKey, f: trip.familyKey, d: trip.dir, s: trip.startedAt, p: trip.plannedArrival, o: trip.overdueAt,
      y: trip.type === 'track' ? 't' : 'c', h: trip.hideStart === true ? 1 : 0, g: trip.gateOpened ? 1 : 0 };
    if (trip.leftAt) o.l = trip.leftAt;
    if (trip.practice) o.x = 1;
    // The start point travels with the trip (RJ, Dec 16): the other device hides
    // the same circle when "Hide my home" is on. The home port never does.
    if (trip.startPoint) o.sp = [Math.round(trip.startPoint.lat * 1e5) / 1e5, Math.round(trip.startPoint.lon * 1e5) / 1e5];          // a practice run stays a practice run (RJ's test, Dec 16)
    if (trip.boat) o.b = trip.boat;
    if (trip.captain) o.n = trip.captain;
    // The trip's route (routes step 2). Only a ready-made route is trusted on the other device.
    if (trip.routeId) o.r = String(trip.routeId).slice(0, 40);
    return '#cont=' + encodeURIComponent(JSON.stringify(o));
  }
  function readHandover(hash) {
    var m = /[#&]cont=([^&]+)/.exec(hash || '');
    if (!m) return null;
    var o;
    try { o = JSON.parse(decodeURIComponent(m[1])); } catch (e) { return null; }
    if (!o || !KEY.test(o.k) || !KEY.test(o.f) || !isNum(o.s) || !isNum(o.p) || !isNum(o.o)) return null;
    var rid = typeof o.r === 'string' && o.r ? o.r : null;
    return {
      routeId: rid && READY_IDS.indexOf(rid) >= 0 ? rid : null, routeIdOwn: !!rid && READY_IDS.indexOf(rid) < 0,
      tripKey: o.k, familyKey: o.f, dir: o.d === 'home' ? 'home' : 'over', startedAt: o.s, plannedArrival: o.p, overdueAt: o.o,
      type: o.y === 't' ? 'track' : 'crossing', hideStart: o.h === 1, gateOpened: o.g === 1,
      startPoint: Array.isArray(o.sp) && isNum(o.sp[0]) && isNum(o.sp[1]) ? { lat: o.sp[0], lon: o.sp[1] } : null,
      leftAt: isNum(o.l) ? o.l : null, practice: o.x === 1, boat: typeof o.b === 'string' ? o.b.slice(0, 40) : '', captain: typeof o.n === 'string' ? o.n.slice(0, 30) : ''
    };
  }
  // A replaced link (R3): the new trip's family key, from the tracker's
  // ended answer or a "replaced" item.
  function replacedBy(read, items) {
    if (read && typeof read.replacedBy === 'string' && KEY.test(read.replacedBy)) return read.replacedBy;
    var best = null;
    (items || []).forEach(function (it) { if (it && it.kind === 'replaced' && KEY.test(it.value || '') && (!best || it.t > best.t)) best = it; });
    return best ? best.value : null;
  }

  // How often a position is sent (RJ, Dec 16, option 1): every minute while
  // moving (2 kt or more), every 5 minutes when stopped or drifting, so a
  // boat sitting on a fishing spot doesn't send for nothing.
  var MOVING_KT = 2;
  function recordEveryMs(speedKt) {
    return isNum(speedKt) && speedKt >= MOVING_KT ? 60e3 : 5 * 60e3;
  }

  // Start screen, "Adjust this trip" (F2, RJ Dec 17): one line that says what
  // the closed options are set to. Times in this device's own time zone.
  function clock(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' '); }
  function adjustSummary(o) {
    o = o || {};
    return [
      'Overdue at ' + (isNum(o.overdueMs) ? clock(o.overdueMs) : '\u2013'),
      isNum(o.leftAtMs) ? 'left ' + clock(o.leftAtMs) : 'leaving now',
      o.homePort ? 'home port set' : 'no home port',
      'Hide my home ' + (o.hideHome === true ? 'on' : 'off')
    ].join(' \u00b7 ');
  }

  // The calm line on the family page while the phone is quiet (A1, Dec 15).
  var CALM = 'Normal offshore. Signal drops mid-crossing and it picks back up on its own.';

  // The screen-lock note (F12, Dec 17): 'warn' whenever the stay-awake
  // request is not held. When it is held: 'full' until the first trip it was
  // shown on ends (seen = { at, trip }), then 'line' on later trips. An empty
  // value is the first time; an old plain-string value counts as another trip.
  // nowMs (Batch 15): on the trip it was first shown on, the full note folds to one line after a minute.
  function lockNoteMode(seen, awakeHeld, tripKey, nowMs) {
    if (!awakeHeld) return 'warn';
    if (!seen) return 'full';
    if (!(typeof seen === 'object' && seen.trip && seen.trip === tripKey)) return 'line';
    return isNum(nowMs) && isNum(seen.at) && nowMs - seen.at > 60e3 ? 'line' : 'full';
  }

  // Settings (cx:beta:prefs) that Live uses (Batch 15): the overdue time for new trips and
  // whether to keep the screen on. Only values Settings offers count; else 80 min and on.
  var OVERDUE_CHOICES = [30, 60, 80, 120];
  function livePrefs(raw) {
    var v = null;
    try { v = JSON.parse(raw); } catch (e) {}
    v = v && typeof v === 'object' ? v : {};
    return { overdueMin: OVERDUE_CHOICES.indexOf(v.overdueMin) >= 0 ? v.overdueMin : 80, keepAwake: v.keepAwake !== false };
  }
  // The overdue time for a planned arrival: the chosen minutes plus any 30-minute steps from
  // Adjust this trip, never before the arrival itself.
  function overdueAfter(plannedMs, overdueMin, steps) {
    var m = OVERDUE_CHOICES.indexOf(overdueMin) >= 0 ? overdueMin : 80;
    return Math.max(plannedMs, plannedMs + m * 60e3 + (steps || 0) * 30 * 60e3);
  }

  return {
    lockNoteMode: lockNoteMode, livePrefs: livePrefs, overdueAfter: overdueAfter,
    PAUSED: PAUSED, BACK: BACK, PICKED: PICKED, HIDE_TRAIL: HIDE_TRAIL, ARRIVE_NM: ARRIVE_NM, CALM: CALM,
    adjustSummary: adjustSummary, names: names, saveCaptain: saveCaptain, recordEveryMs: recordEveryMs, handoverHash: handoverHash, readHandover: readHandover, replacedBy: replacedBy, circleYd: circleYd, ydToNm: ydToNm, CIRCLES: CIRCLES,
    arrivalReadingOk: arrivalReadingOk, canResume: canResume, leftAtFor: leftAtFor, minLeftSteps: minLeftSteps,
    destRule: destRule, destRefused: destRefused, latestDest: latestDest, HOME_PORT_NM: HOME_PORT_NM,
    trackMayShare: trackMayShare, hidesTrail: hidesTrail, backByDefault: backByDefault,
    isMachine: isMachine, pauseState: pauseState, overdueShown: overdueShown,
    insideHiddenHome: insideHiddenHome, arriveCheck: arriveCheck, door: door, doorText: doorText
  };
})();
if (typeof module !== 'undefined') module.exports = TripEvents;
