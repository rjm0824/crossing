// ---------- Live page: Ready, Live and Ended screens ----------
// Reads GPS on the tracking device, records one position a minute (5 when stopped) once
// the start gate allows, saves it to the send queue and sends it. Planning aid,
// not for navigation: it says where the boat is and when it may arrive.
(function () {
  'use strict';
  // Never run a second copy of the trip inside a panel (R6): close the panel.
  if (window.self !== window.top) {
    try { if (window.top.CXPanel) { window.top.CXPanel.close(); return; } } catch (e) {}
    document.body.innerHTML = '<main><p class="card">Your trip is open behind this panel. Go back to Live.</p></main>';
    return;
  }
  var store = Queue.store;
  // A drawn warning sign in the text colour (a ⚠ symbol can show as a yellow emoji, even in Night).
  var WARN_ICON = '<svg class="ico" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3 2 20.5h20z"/><path d="M12 9.5v5M12 17.6v.01"/></svg>';
  var params = new URLSearchParams(location.search);

  // ---- Rules for each direction (live-family.md, D1 and D11) ----
  var DIRS = {
    home: {
      name: 'Crossing home: Guana Cay to Palm Beach Inlet',
      gate: { side: 'west', lon: -77.36 }, gatePlace: 'past Green Turtle',
      arrive: { lat: 26.7722, lon: -80.0301, pastSide: 'west', pastLon: -80.035 }
    },
    over: {
      name: 'Crossing over: Palm Beach Inlet to Green Turtle Cay',
      gate: { side: 'east', lon: -80.02 }, gatePlace: 'outside the inlet',
      arrive: { lat: 26.7700, lon: -77.3300, pastSide: 'east', pastLon: -77.325 }
    }
  };
  var DIR = HOME ? 'home' : 'over';
  // ---- The route this page runs (routes step 2) ----
  // A trip keeps its route (trip.routeId and its own copy); otherwise the route
  // chosen in Setup (setup.route.id), or the hidden test route with ?testroute=1.
  // Abaco keeps every rule above; LR hands back WP, TRACK and DEST for it.
  var SETUP0 = (function () { try { return JSON.parse(localStorage.getItem('cx:beta:setup') || 'null'); } catch (e) { return null; } })();
  var TRIP0 = store.get('trip');
  function pickedRouteId() {
    if (params.get('testroute') === '1') return 'test-boynton';
    var c = typeof routeChoice === 'function' ? routeChoice(SETUP0) : null;
    return (c && c.id) || 'abaco';
  }
  // A hand-over link names its trip's route (routes step 2). A My routes id means
  // nothing here, so that trip shows "Route from the other device" for now.
  var HAND0 = !(TRIP0 && TRIP0.status === 'underway') ? TripEvents.readHandover(location.hash) : null;
  var ROUTE_OTHER = HAND0 ? HAND0.routeIdOwn : !!(TRIP0 && TRIP0.routeOther);
  var OTHER_TEXT = 'Route from the other device';
  var ROUTE_ID = ROUTE_OTHER ? 'abaco' : HAND0 ? (HAND0.routeId || 'abaco') : TRIP0 ? (TRIP0.routeId || 'abaco') : pickedRouteId();
  var ROUTE = typeof findRoute === 'function' ? findRoute(ROUTE_ID, SETUP0, TRIP0 && TRIP0.routeCopy) : null;
  // Only a trip can lose its route: with no trip, a missing Setup route means Abaco (as on the Plan page).
  var ROUTE_MISSING = !!((TRIP0 || HAND0) && !ROUTE && ROUTE_ID !== 'abaco');
  // True when this page was built for a trip's route, not the one Setup picks now.
  function routeStale() { return LR.id !== pickedRouteId() || ROUTE_MISSING || ROUTE_OTHER || !!(ROUTE && ROUTE.asRun); }
  var NO_ROUTE_TEXT = 'This trip\'s route is no longer saved';
  var ABACO_G = { WP: WP, TRACK: TRACK, DEST: DEST, DIRS: DIRS };
  var LR = LiveRoute.forRoute(ROUTE_MISSING ? null : ROUTE, ROUTE && ROUTE.asRun ? 'over' : DIR, ABACO_G);
  LR.dir = DIR;
  // The Route weather view and the forecast read RT (as on the Plan page).
  window.RT = { id: LR.id, abaco: LR.abaco, wp: LR.points.map(function (p) {
    return { id: p.id, name: p.name, lat: p.lat, lon: p.lon, ocean: !!(p.stream || p.ocean) };
  }) };
  // The boat's own cruise speed from Setup (Batch 13), else the old 26 kt. Used only
  // for the plan at Start and as the fallback before the boat moves or while it is stopped.
  var CRUISE = (function () { var s = null; try { s = JSON.parse(localStorage.getItem('cx:beta:setup') || 'null'); } catch (e) {} return BoatSpeed.cruiseKt(s, CRUISE_KT); })();
  var RULES = {
    dir: DIR, name: LR.name, gate: DIRS[DIR].gate, arrive: LR.arrive || LR.finish,
    points: LR.points.map(function (p) { return { name: p.name, lat: p.lat, lon: p.lon }; }),
    dest: LR.dest, cruiseKt: CRUISE
  };
  // Any other route arrives inside the captain's circle round its finish (no line to pass).
  Object.defineProperty(RULES, 'arriveNm', { get: function () { return TripEvents.ydToNm(circle()); } });
  function GATE_TEXT() { return 'Hide my home is on: waiting until you\'re about ' + ydText(tripYd()) + ' from where you started to share your position.'; }
  // Arrival circle (piece 4): the captain's pick, 250 / 500 / 1,000 yards.
  function circle() { return TripEvents.circleYd(store.get('circleYd')); }
  function ydText(yd) { return (yd === 1000 ? '1,000' : yd) + ' yards'; }
  function tripYd() { return trip && trip.endRule && trip.endRule.r ? Math.round(trip.endRule.r * 1852 / 0.9144 / 50) * 50 : circle(); }
  function TRACK_GATE() { return 'Waiting until you\'re about ' + ydText(tripYd()) + ' from your home port to share your position.'; }
  // Trip type (piece 6): a crossing on the route, or Just tracking (fishing,
  // short runs: no route, a "Back by" time, ends at the home port).
  var TYPE = store.get('tripType') === 'track' ? 'track' : 'crossing';
  var bbSteps = 0;
  function gateText() { return trip && trip.type === 'track' ? TRACK_GATE() : GATE_TEXT(); }

  var PRACTICE_URL = params.get('practice') === '1';
  var OVERDUE_TEST = params.get('overdue') === '1';
  var MIN = 60e3, HOUR = 3600e3;
  var RECORD_MS = 5 * MIN, PRACTICE_RECORD_MS = 5000, PRACTICE_SPEEDUP = 60;
  var NO_GPS_MS = 2 * MIN, ASK_GPS_MS = 5 * MIN;
  var ARRIVE_GAP_MS = 5000;

  // ---- Small helpers ----
  function show(id, on) {
    var el = $(id);
    if (el.tagName === 'DIALOG' && el.classList.contains('dialog')) { modal(el, on); return; }
    el.hidden = !on;
  }
  // The confirmation boxes (Stop sharing, You're in?, Change destination, Delete and the hand-over
  // questions) are real modal dialogs, like Trip tools (Batch 15): the page behind is switched off,
  // Tab stays inside, Escape picks the "don't do it" button and focus goes back to the button that opened it.
  var CANCEL = { stopDialog: 'stopNo', arrDialog: 'arrNo', destDialog: 'destCancel', delDialog: 'delNo', tookDialog: 'tookKeep', handAskDialog: 'handAskKeep' };
  function modal(d, on) {
    var isOpen = !!d.open || d.hasAttribute('open');
    if (on) {
      d.hidden = false;
      if (isOpen) return;
      d._back = document.activeElement;
      try { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); } catch (e) { d.setAttribute('open', ''); }
      return;
    }
    d.hidden = true;
    if (!isOpen) return;
    var back = d._back; d._back = null;
    if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
    var a = document.activeElement;
    if (back && back.isConnected && back.getClientRects().length && (!a || a === document.body || d.contains(a))) {
      try { back.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  // Tab and Shift+Tab go round inside an open box (the browser would otherwise leave it for its own bar).
  function trapTab(d) {
    d.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var list = Array.prototype.filter.call(d.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'), function (x) {
        return !x.disabled && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden';
      });
      if (!list.length) return;
      var first = list[0], last = list[list.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || !d.contains(a))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (a === last || !d.contains(a))) { e.preventDefault(); first.focus(); }
    });
  }
  Object.keys(CANCEL).forEach(function (id) {
    var d = $(id);
    if (!d || d.tagName !== 'DIALOG') return;
    d.addEventListener('cancel', function (e) { e.preventDefault(); $(CANCEL[id]).click(); });
    trapTab(d);
  });
  function text(id, s) { $(id).textContent = s; }
  function setResult(el, s, kind) { el.textContent = s; el.className = 'result' + (kind ? ' ' + kind : '') + (el.classList.contains('odResult') ? ' odResult' : ''); }
  // Times in this device's own time zone (RJ, Nov 25). tz() adds the zone's
  // short name ("7:05 AM EST") for the key times and the family message.
  function t(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function tz(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); }
  function dur(ms) {
    var m = Math.max(0, Math.floor(ms / MIN));
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' m';
  }
  var round5 = function (v) { return Math.round(v * 1e5) / 1e5; };
  var trip = null;
  function svcNow() { return Math.round(Date.now() + (trip && trip.clockOffsetMs || 0)); }
  function saveTrip() { store.set('trip', trip); }
  function linkWith(dir) {
    var p = new URLSearchParams(location.search);
    if (dir === 'home') p.set('trip', 'home'); else p.delete('trip');
    var q = p.toString();
    return location.pathname + (q ? '?' + q : '');
  }
  function familyLink() {
    // The family page sits next to this one; the key goes after # so it is never sent to GitHub.
    return location.origin + location.pathname.replace(/live\.html$/, '') + 'family.html#k=' + trip.familyKey;
  }

  // ---- On load ----
  trip = store.get('trip');
  // A "Continue on another device" link (piece 2): read it, then take it out
  // of the address bar so it isn't left in the history.
  var handIn = TripEvents.readHandover(location.hash);
  // Opened from the QR code: #pick=123456 (only the code).
  var pickFromQr = (/[#&]pick=([0-9]{6})/.exec(location.hash) || [])[1] || null;
  if (pickFromQr && history.replaceState) history.replaceState(null, '', location.pathname + location.search);
  if (handIn && handIn.dir !== DIR && !(trip && trip.status === 'underway')) {
    location.replace(linkWith(handIn.dir) + location.hash); return;
  }
  if (handIn) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  if (handIn && trip && trip.status === 'underway') handIn = null;     // a trip is already running here
  if (trip && trip.dir && trip.dir !== DIR) { location.replace(linkWith(trip.dir)); return; }
  // No trip and no direction in the address: the direction last picked (setup.route.dir).
  if (!trip && !handIn && !params.has('trip') && typeof routeChoice === 'function' && (routeChoice(SETUP0) || {}).dir === 'home') { location.replace(linkWith('home') + (pickFromQr ? '#pick=' + pickFromQr : location.hash)); return; }

  var map = null;
  function boatIcon() {
    var S = window.CXSetup, s = S && S.load ? S.load() : null;
    return S && S.iconFor ? S.iconFor(s && s.boat && s.boat.type) : undefined;
  }
  function ensureMap() {
    var want = trip && trip.type === 'track' ? 'track' : 'crossing';
    if (map && map.kind !== want) { map.map.remove(); map = null; }
    if (!map) {
      // The boat's picture (Batch 12b): from the boat type saved in Setup (setup.js iconFor).
      var bi = boatIcon();
      map = want === 'track' ? makeTripMap($('map'), { line: [], points: [], center: trip.endRule, boatIcon: bi })
        : makeTripMap($('map'), { line: LR.line, points: RULES.points, saveRain: true, boatIcon: bi });
      map.kind = want;
      // The radar bar (Batch 10, radar.js) sits between the map and the views: when radar is
      // turned on or off, or its bar grows (a message, large text), the map is re-fitted so
      // the views and Trip tools stay above the thumb bar.
      var rb = $('map').parentNode.querySelector('.rbar');
      if (rb && ro) ro.observe(rb);
    }
    setTimeout(function () { map.invalidate(); }, 50);
  }

  // =====================================================================
  // Ready screen
  // =====================================================================
  var odSteps = 0;       // 30-minute steps added to the default overdue time
  var laSteps = 0;       // 15-minute steps back for "Left at" (piece 5); 0 = now
  function leftAtNow() { return TripEvents.leftAtFor(Date.now(), laSteps); }
  function since(tr) { return tr.leftAt || tr.startedAt; }
  var startBusy = false;
  function plannedNow() {
    if (PRACTICE_URL && OVERDUE_TEST) return Math.ceil((Date.now() + 2 * MIN) / 1000) * 1000;
    if (TYPE === 'track') return Math.max(TripEvents.backByDefault(Date.now(), 0.5), TripEvents.backByDefault(Date.now()) + bbSteps * 30 * MIN);
    var hours = TripMath.lineLength(RULES.points) / CRUISE;
    return Math.ceil((Date.now() + hours * HOUR) / MIN) * MIN;
  }
  // Settings › Overdue time and Keep screen on (Batch 15), read fresh each time (a change in
  // Settings applies to the next trip started; Keep screen on applies at once).
  function prefs() { var raw = null; try { raw = localStorage.getItem('cx:beta:prefs'); } catch (e) {} return TripEvents.livePrefs(raw); }
  function overdueFor(planned) {
    if (PRACTICE_URL && OVERDUE_TEST) return planned + MIN;
    return TripEvents.overdueAfter(planned, prefs().overdueMin, odSteps);
  }
  function renderReady() {
    var tr = TYPE === 'track';
    $('typeCross').setAttribute('aria-checked', String(!tr));
    $('typeTrack').setAttribute('aria-checked', String(tr));
    show('plannedRow', !tr); show('backByRow', tr); show('hideTrailBox', tr);
    text('rRoute', tr ? 'Fishing or a short run: no route. Followers see the boat, time out and when you\'ll be back.' : ROUTE_MISSING ? NO_ROUTE_TEXT : ROUTE_OTHER ? OTHER_TEXT : RULES.name);
    text('typeHelp', tr ? 'Ends by itself when you\'re back within about ' + ydText(circle()) + ' of your home port.' + (homePort() ? '' : ' Set your home port first.')
      : 'A run on your route, with an arrival estimate.');
    var p = plannedNow(), o = overdueFor(p);
    text('rPlanned', 'about ' + tz(p));
    text('rBackBy', t(p));
    var la = leftAtNow();
    text('rLeftAt', la ? t(la) : 'now');
    $('laPlus').disabled = laSteps >= 0;
    $('laMinus').disabled = laSteps <= TripEvents.minLeftSteps(Date.now());
    $('bbMinus').disabled = p - 30 * MIN < TripEvents.backByDefault(Date.now(), 0.5);
    text('rOverdue', t(o));
    $('odMinus').disabled = o - 30 * MIN < p;
    text('hideHelp', $('hideStart').checked
      ? 'On: your position is hidden within about ' + ydText(circle()) + ' of ' + (tr ? 'your home port' : 'where you start and of your home port') + '.' +
        (!tr && !homePort() ? ' Save a home port in Setup to hide where you keep the boat at both ends.' : '')
      : 'Off: followers see the whole trip, dock to dock. Turn on to keep your home or dock off the map.');
    renderHome();
    renderDoor();
    if (!$('capName').value) $('capName').value = TripEvents.names().captain;
    var saved = store.get('invite');
    if (!saved && !PRACTICE_URL) show('inviteBox', true);
    if (PRACTICE_URL) show('inviteBox', false);      // practice needs no invite code (Batch 13)
    show('inviteChange', !!saved && $('inviteBox').hidden && !PRACTICE_URL);
    renderPracticeRow();
    renderStartNow(tr);
    // Where to (Crossing) or Back by (Just tracking), above Start (F2)
    text('whereLabel', tr ? 'Back by' : 'Where to');
    text('whereVal', tr ? t(p) : LR.dest);
    text('whereSub', tr ? (homePort() ? 'Ends by itself back at your home port.' : 'Ends at your home port: set it below.')
      : 'from ' + ORIG + ' \u00b7 about ' + t(p).replace(' ', '\u00a0') + dayWord(p));
    if (tr) $('whereBtn').removeAttribute('aria-haspopup'); else $('whereBtn').setAttribute('aria-haspopup', 'dialog');
    text('adjSum', TripEvents.adjustSummary({ overdueMs: o, leftAtMs: la, homePort: homePort(), hideHome: $('hideStart').checked }));
  }
  // " tomorrow" or " Sat" after a time that is not today (Batch 13).
  function dayWord(ms) {
    var d = new Date(ms), n = new Date();
    if (d.toDateString() === n.toDateString()) return '';
    var tm = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    return d.toDateString() === tm.toDateString() ? ' tomorrow' : ' ' + d.toLocaleDateString('en-US', { weekday: 'short' });
  }
  // Batch 13: a practice trip from inside the app. On the practice page the
  // link goes back to real trips.
  function renderPracticeRow() {
    var a = $('practiceLink'), p = new URLSearchParams(location.search);
    if (PRACTICE_URL) p.delete('practice'); else p.set('practice', '1');
    var q = p.toString();
    a.href = location.pathname + (q ? '?' + q : '');
    a.textContent = PRACTICE_URL ? 'Leave practice: back to a real trip' : 'Try a practice trip';
    text('practiceSays', PRACTICE_URL ? 'This is a practice trip: a made-up boat runs the route. Nothing is sent and no invite code is needed.'
      : 'A made-up boat runs the route. Nothing is sent and no invite code is needed.');
  }
  // Batch 13: Start the night before. Start always starts now (one tap, RJ); when
  // the departure picked on Plan is more than an hour away, the line above says so.
  function renderStartNow(track) {
    var dep = null;
    try { dep = JSON.parse(localStorage.getItem('cx:beta:crossDep') || 'null'); } catch (e) {}
    var on = !PRACTICE_URL && !track && dep && typeof dep.ms === 'number' && !dep.actual && !!dep.home === HOME && dep.ms - Date.now() > HOUR;
    show('startNowNote', !!on);
    if (on) {
      var day = new Date(dep.ms).toDateString() === new Date().toDateString() ? '' : new Date(dep.ms).toLocaleDateString('en-US', { weekday: 'short' }) + ' ';
      text('startNowNote', 'This starts the trip now, not at ' + day + t(dep.ms) + '.');
    }
  }
  // First trip on this device (RJ, Dec 17): the name, the invite code and (for
  // Just tracking) the home port show above Start only while they are missing;
  // otherwise they live inside "Adjust this trip". Placed when the screen opens
  // or the trip type changes, never while typing.
  function put(id, slot) { var el = $(id), s = $(slot); if (el.parentNode !== s || el !== s.lastElementChild) s.appendChild(el); }
  function placeFirst() {
    put('nameWrap', TripEvents.names().captain ? 'nameSlot' : 'firstSlot');
    put('inviteBox', store.get('invite') || PRACTICE_URL ? 'inviteSlot' : 'firstSlot');
    put('hpWrap', TYPE === 'track' && !homePort() ? 'firstSlot' : 'hpSlot');
  }
  // "Adjust this trip" (F2): a row button that opens the options; Done closes it.
  function setAdj(open) {
    show('adjPanel', open);
    $('adjBtn').setAttribute('aria-expanded', String(open));
  }
  function reveal(id) {
    if ($('adjPanel').contains($(id))) setAdj(true);
    $(id).focus();
  }
  $('adjBtn').onclick = function () { setAdj($('adjPanel').hidden); };
  $('adjSum').onclick = function () { $('adjBtn').click(); };
  $('adjDone').onclick = function () { setAdj(false); $('adjBtn').focus(); };
  // Change: Crossing picks the direction (the page opens on that route);
  // Just tracking opens the options at Back by.
  // Where to (routes step 4): the whole row opens the Where to sheet. Just tracking opens the options at Back by.
  $('whereBtn').onclick = function () {
    if (TYPE === 'track') { setAdj(true); $('bbPlus').focus(); return; }
    if (typeof WhereToSheet === 'undefined') return;
    WhereToSheet.open({ from: 'live', current: { id: ROUTE_ID, dir: DIR },
      onUse: function (id, dir) { location.href = linkWith(dir); } });
  };
  function showReady() {
    show('ready', true); show('live', false); show('ended', false);
    tripScreen(false);
    show('contIn', !!handIn);
    if (handIn) text('contInText', 'Pick up ' + (handIn.captain ? handIn.captain + '\u2019s' : 'the') + ' trip started ' + tz(handIn.startedAt) +
      ' on this device. Same trip, same tracking link. Your followers won\'t notice a thing.');
    show('practiceTag', PRACTICE_URL);
    var go = false;
    try { go = sessionStorage.getItem('cx:beta:pickGo') === '1'; sessionStorage.removeItem('cx:beta:pickGo'); } catch (e) {}
    if (go && handIn) setTimeout(function () { $('contInYes').click(); }, 0);   // the code was already typed
    $('hideStart').checked = false;         // off by default (RJ, Dec 16); not remembered between trips
    odSteps = 0; laSteps = 0;
    show('inviteBox', !store.get('invite') && !PRACTICE_URL);
    setAdj(false);
    placeFirst();
    renderReady();
  }
  // ---- The captain's own names (friends launch) ----
  function boatName() { return TripEvents.names().boat || 'My boat'; }
  function captainName() { return ($('capName').value || '').trim().slice(0, 30); }
  text('liveBoat', boatName());
  document.title = 'BETA · Live · ' + boatName();

  // ---- Which door (piece 1): Home Screen icon or Safari keep separate saved data ----
  var DOOR = TripEvents.door();
  function renderDoor() {
    var other = DOOR === 'home' ? 'in Safari' : 'from your Home Screen icon';
    $('doorNote').textContent = TripEvents.doorText(DOOR) + ' Start and track your trip from the same place every time.' +
      (store.get('startedHere') ? '' : ' If a trip is already running ' + other + ', open it there instead of starting a new one.');
  }

  // ---- Home port (D15): saved on this device only ----
  function homePort() { var h = store.get('homeport'); return h && typeof h.lat === 'number' && typeof h.lon === 'number' ? h : null; }
  function renderHome() {
    var h = homePort(), rule = TripMath.endRule(RULES, h);
    var yd = circle();
    var cb = $('circleSeg').querySelectorAll('button');
    for (var ci = 0; ci < cb.length; ci++) cb[ci].setAttribute('aria-checked', String(+cb[ci].dataset.yd === yd));
    text('circleHelp', 'Sharing ends when you are back inside this circle round your home port, and your position is never shown inside it. Bigger if your marina is large or GPS is rough there.');
    text('hpState', !h ? 'not set' : TYPE === 'track' || rule.kind === 'home' ? 'set' : 'set, not used for this route');
    if (TYPE === 'track') {
      text('hpHelp', !h ? 'Needed for Just tracking: it is where the trip ends. Easiest: tap "Use my location" while you are at the dock.'
        : 'The trip ends within about ' + ydText(yd) + ' of your home port. It stays on this device: never sent and never in a link.');
      text('hpBtn', h ? 'Change home port on the map' : 'Set home port on the map');
      return;
    }
    text('hpHelp', !h ? 'Optional. Set where the boat is kept, and the trip keeps sharing past ' + LR.dest + ' until you are nearly home.'
      : rule.kind === 'home' ? 'This trip keeps sharing past ' + LR.dest + ' and ends within about ' + ydText(yd) + ' of your home port. Followers see the boat until then.'
      : 'Your home port is more than 15 nm from ' + LR.dest + ', so this trip ends at ' + LR.dest + '.');
    text('hpBtn', h ? 'Change home port' : 'Set home port');
  }
  // Picking the spot: a fixed crosshair in the middle of the map. Move the map
  // until the crosshair is on the dock, then Save (always on). A tap moves the
  // crosshair there too. (A tap alone did not register on RJ's iPad, Nov 25.)
  var hpMap = null;
  function sizeHpMap() {
    if (!hpMap) return;
    hpMap.invalidate();
    requestAnimationFrame(function () { hpMap.invalidate(); });
    setTimeout(function () { hpMap.invalidate(); }, 350);
  }
  $('hpBtn').onclick = function () {
    show('hpBox', true); show('hpBtn', false);
    var h = homePort(), last = RULES.points[RULES.points.length - 1];
    if (!hpMap) {
      hpMap = makeTripMap($('hpMap'), { line: LR.line, points: RULES.points, pick: true });
      hpMap.map.on('click', function (e) { hpMap.map.panTo(e.latlng); });
    }
    sizeHpMap();
    var c = h || last;
    setTimeout(function () { hpMap.map.setView([c.lat, c.lon], 13, { animate: false }); sizeHpMap(); }, 80);
    show('hpRemove', !!h);
    $('hpSave').disabled = false;
  };
  function closeHome() { show('hpBox', false); show('hpBtn', true); setResult($('startResult'), ''); renderReady(); }
  $('hpSave').onclick = function () {
    var c = hpMap.map.getCenter();
    store.set('homeport', { lat: round5(c.lat), lon: round5(c.lng) });
    closeHome();
  };
  $('hpRemove').onclick = function () { store.remove('homeport'); closeHome(); };
  $('hpCancel').onclick = function () { closeHome(); };

  (function () {
    var cb = $('circleSeg').querySelectorAll('button');
    for (var i = 0; i < cb.length; i++) cb[i].onclick = function () { store.set('circleYd', +this.dataset.yd); renderReady(); };
  })();
  // Home port by address (piece 4): one lookup to OpenStreetMap's free search
  // (Nominatim). Only the pin the captain saves is kept; the address is not.
  $('hpFind').onclick = function () {
    var q = ($('hpAddr').value || '').trim();
    if (q.length < 4) { setResult($('hpAddrResult'), 'Type a street address or marina name first.', 'bad'); return; }
    var btn = $('hpFind'); btn.disabled = true; setResult($('hpAddrResult'), 'Looking it up…', 'wait');
    fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q), {
      headers: { 'Accept': 'application/json' }, referrerPolicy: 'origin', cache: 'no-store'
    }).then(function (r) { return r.json(); }).then(function (list) {
      setTimeout(function () { btn.disabled = false; }, 1500);      // their rule: one search a second
      var hit = list && list[0];
      if (!hit) { setResult($('hpAddrResult'), 'Couldn\'t find that address. Try adding the town, or move the map instead.', 'wait'); return; }
      hpMap.map.setView([+hit.lat, +hit.lon], 17, { animate: false }); sizeHpMap();
      setResult($('hpAddrResult'), 'Found: ' + String(hit.display_name || '').slice(0, 120) + '. Now put the crosshair right on your slip, then Save.', 'good');
    }).catch(function () {
      btn.disabled = false;
      setResult($('hpAddrResult'), 'Couldn\'t reach the address search. Move the map instead.', 'bad');
    });
  };
  // ---- Continue a trip here (piece 2) ----
  $('contInNo').onclick = function () { handIn = null; show('contIn', false); };
  $('contInYes').onclick = function () {
    show('handedNote', false);
    if (!handIn) return;
    var h = homePort(), c = handIn;
    var rule = c.type === 'track' ? (h ? { kind: 'home', lat: h.lat, lon: h.lon } : null) : TripMath.endRule(RULES, h);
    if (!rule) { put('hpWrap', 'firstSlot'); setResult($('contInResult'), 'Fishing trips end at the home port: set it on this device first, then tap Continue again.', 'bad'); return; }
    if (rule.kind === 'home') rule.r = TripEvents.ydToNm(circle());
    Queue.clear(); store.remove('trail');
    trip = {
      tripKey: c.tripKey, familyKey: c.familyKey, dir: DIR, startedAt: c.startedAt, clockOffsetMs: 0,
      plannedArrival: c.plannedArrival, overdueAt: c.overdueAt, hideStart: c.hideStart, startPoint: c.startPoint, gateOpened: c.gateOpened,
      status: 'underway', endedAt: null, endedHow: null, practice: !!c.practice, overdueTest: false, lastRecordT: 0,
      endRule: rule, passedLast: false, type: c.type, hideTrail: false, boat: c.boat, captain: c.captain, leftAt: c.leftAt, continued: true, joinedAt: svcNow()
    };
    if (c.type !== 'track') {
      if (ROUTE_OTHER) trip.routeOther = true;
      else { trip.routeId = LR.id; if (!LR.abaco) trip.routeCopy = LiveRoute.copyOf(LR); }
    }
    saveTrip();
    store.set('startedHere', true);
    handIn = null; show('contIn', false);
    showLive();          // starts the queue on this trip's key first
    // Tell the first device (it asks whether to stop). A hidden note: the family page skips it.
    Queue.enqueue({ id: QueueRules.eventId(), t: svcNow(), kind: 'waypoint', label: TripEvents.PICKED });
  };
  $('typeCross').onclick = function () { TYPE = 'crossing'; store.set('tripType', TYPE); placeFirst(); renderReady(); };
  $('typeTrack').onclick = function () { TYPE = 'track'; store.set('tripType', TYPE); bbSteps = 0; placeFirst(); renderReady(); };
  $('bbMinus').onclick = function () { bbSteps--; renderReady(); };
  $('bbPlus').onclick = function () { bbSteps++; renderReady(); };
  // "Use my location (I'm at the dock)" (A2): one sharp GPS fix, kept on this device.
  $('hpHere').onclick = function () {
    var btn = $('hpHere');
    btn.disabled = true; text('hpHere', 'Finding you…'); setResult($('hpHereResult'), '');
    getOneReading().then(function (r) {
      btn.disabled = false; text('hpHere', 'Use my location (I\'m at the dock)');
      if (!r) { setResult($('hpHereResult'), 'Couldn\'t get your location. Allow location for this page, or use the map.', 'bad'); return; }
      if (!(r.accM <= 30)) { setResult($('hpHereResult'), 'GPS isn\'t sharp enough yet (± ' + Math.round(r.accM) + ' m). Wait a moment and try again, or use the map.', 'wait'); return; }
      store.set('homeport', { lat: round5(r.lat), lon: round5(r.lon) });
      setResult($('startResult'), '');
      setResult($('hpHereResult'), '✓ Home port set right here (± ' + Math.round(r.accM) + ' m). Saved on this device only.', 'good');
      renderReady();
    });
  };
  $('laMinus').onclick = function () { laSteps--; renderReady(); };
  $('laPlus').onclick = function () { if (laSteps < 0) laSteps++; renderReady(); };
  $('odMinus').onclick = function () { odSteps--; renderReady(); };
  $('odPlus').onclick = function () { odSteps++; renderReady(); };
  $('hideStart').onchange = renderReady;
  $('inviteChange').onclick = function (e) { e.preventDefault(); show('inviteBox', true); show('inviteChange', false); reveal('invite'); };
  setInterval(function () { if (!$('ready').hidden && !startBusy) renderReady(); }, 30e3);

  function startFail(msg, help) {
    startBusy = false;
    $('startBtn').disabled = false;
    text('startBtn', 'Start trip');
    setResult($('startResult'), msg, 'bad');
    $('startHelp').innerHTML = help || '';
    show('startHelp', !!help);
  }

  function getOneReading() {
    if (PRACTICE_URL) return Promise.resolve(practiceReading(0));
    return new Promise(function (resolve) {
      if (!navigator.geolocation) { resolve(null); return; }
      navigator.geolocation.getCurrentPosition(function (p) { resolve(toReading(p)); }, function () { resolve(null); },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    });
  }

  $('startBtn').onclick = function () {
    show('handedNote', false);
    if (startBusy) return;
    var inviteTyped = ($('invite').value || '').trim();
    var invite = PRACTICE_URL ? 'practice' : !$('inviteBox').hidden ? inviteTyped : store.get('invite');
    if (!captainName()) { setResult($('startResult'), 'Type your first name first. Your followers see it.', 'bad'); put('nameWrap', 'firstSlot'); reveal('capName'); return; }
    if (!invite) { setResult($('startResult'), 'Type the invite code first. Ask the person who invited you for it.', 'bad'); put('inviteBox', 'firstSlot'); reveal('invite'); return; }
    if (!PRACTICE_URL) TripEvents.saveCaptain(captainName());
    startBusy = true;
    $('startBtn').disabled = true;
    text('startBtn', 'Starting…');
    setResult($('startResult'), '');
    show('startHelp', false);
    var hideStart = $('hideStart').checked;

    getOneReading().then(function (reading) {
      if (!reading) {
        startFail('This page needs your location to start a trip. No trip was started.',
          'On iPhone or iPad: Settings › Privacy &amp; Security › Location Services: on. Then Safari Websites: While Using the App. Come back, reload this page and tap Start trip again.');
        return;
      }
      if (TYPE === 'track') { startTrack(invite, reading, hideStart); return; }
      // Direction guard: a trip home must start nearer Guana than the inlet, and the reverse.
      if (!TripMath.nearerStart(reading, RULES.points)) {
        var other = DIR === 'home' ? 'over' : 'home';
        startFail('This looks like the crossing ' + other + '. No trip was started.',
          '<a href="' + linkWith(other) + '">Switch to Crossing ' + other + '</a>');
        return;
      }
      var planned = plannedNow(), overdue = overdueFor(planned);
      var leftAt = leftAtNow();
      // Already underway: the planned arrival is "now + what's left from here
      // at cruise speed" (review round 2), so the tracker never refuses it.
      if (leftAt && TripMath.isGood(reading)) {
        planned = Math.ceil((Date.now() + TripMath.leftNm(reading, RULES.points) / CRUISE * HOUR) / MIN) * MIN;
        overdue = overdueFor(planned);
      }
      var rule = TripMath.endRule(RULES, homePort());
      if (rule.kind === 'home') rule.r = TripEvents.ydToNm(circle());
      // Hide my home (routes step 2): check points near where the phone is now and
      // near the home port are left out before anything is sent.
      var sendPoints = LiveRoute.pointsForSend(LR.points), sendLine = LR.line;
      if (hideStart) {
        var centres = [{ lat: reading.lat, lon: reading.lon }], hp = homePort();
        if (hp) centres.push(hp);
        var cut = LiveRoute.cutNearHome(LR.points, LR.line, centres, TripEvents.ydToNm(circle()));
        if (!cut) { startFail('This route is all inside your Hide my home circle. No trip was started.'); return; }
        sendPoints = LiveRoute.pointsForSend(cut.points);
        sendLine = cut.line;
      }
      // The curvy line (routes step 5): family draw the same line the captain sees.
      var linePairs = LiveRoute.lineForSend(sendLine);
      var body = {
        invite: invite,
        boat: (PRACTICE_URL ? 'Practice run' : boatName()), captain: captainName(),
        // With a home port the destination is saved as "Home" (never where it is),
        // so the family page knows to say "heading in" and "RJ is home!".
        route: { name: RULES.name, points: sendPoints, dest: rule.kind === 'home' ? 'Home' : RULES.dest, cruiseKt: CRUISE },
        plannedArrival: planned, overdueAt: overdue
      };
      if (linePairs.length >= 2) body.route.line = linePairs;
      if (leftAt) body.leftAt = leftAt;
      body.endRule = rule;                    // kept on this device; removed before sending
      tryStart(body, reading, hideStart, 1);
    });
  };

  // Just tracking (L16, R1, R8): no route; "Back by" is the planned time;
  // the trip ends at the home port, which is never sent.
  function startTrack(invite, reading, hideStart) {
    var h = homePort();
    if (!h) { startFail('Set your home port first. Just tracking ends there.'); return; }
    var planned = plannedNow(), overdue = overdueFor(planned);
    var body = {
      invite: invite,
      boat: (PRACTICE_URL ? 'Practice run' : boatName()), captain: captainName(),
      type: 'track',
      route: { name: 'Just tracking', points: [], dest: 'Home', cruiseKt: CRUISE },
      plannedArrival: planned, overdueAt: overdue
    };
    var la = leftAtNow();
    if (la) body.leftAt = la;
    body.endRule = { kind: 'home', lat: h.lat, lon: h.lon, r: TripEvents.ydToNm(circle()) };
    body.hideTrail = $('hideTrail').checked;
    tryStart(body, reading, hideStart, 1);
  }

  function tryStart(body, reading, hideStart, attempt) {
    var sentAt = Date.now();
    var send = {};
    for (var k in body) if (k !== 'endRule' && k !== 'hideTrail') send[k] = body[k];
    Tracker.call('/v1/start', send).then(function (res) {
      if (res.ok) { started(res.data, body, reading, hideStart, sentAt); return; }
      var e = res.error;
      if (e === 'invite') { show('inviteBox', true); show('inviteChange', false); put('inviteBox', 'firstSlot'); return startFail('Invite code not accepted. Check it and try again.'); }
      if (e === 'cap') return startFail('The tracker has reached today\'s limit for new trips. Try again after 7 PM Eastern.');
      if (e === 'bad_request') return startFail('The tracker did not accept this trip. Nothing was started.');
      if (attempt < 3) {
        setResult($('startResult'), 'Couldn\'t reach the tracker. Trying again…', 'wait');
        setTimeout(function () { tryStart(body, reading, hideStart, attempt + 1); }, 15000);
        return;
      }
      startFail('Couldn\'t reach the tracker.');
      text('startBtn', 'Try again');
    });
  }

  function started(data, body, reading, hideStart, sentAt) {
    var gotAt = Date.now();
    // A practice trip keeps no invite code and leaves real trips' notes alone (Batch 13).
    if (!PRACTICE_URL) { store.set('invite', body.invite); store.set('startedHere', true); }
    var prev = PRACTICE_URL ? null : store.get('prevTrip');
    if (prev && prev.tripKey && Date.now() - prev.endedAt < 2 * HOUR) {
      var box = store.get('outbox') || [];
      box.push({ tripKey: prev.tripKey, item: { id: QueueRules.eventId(), t: Math.round(Date.now()), kind: 'replaced', value: data.familyKey } });
      store.set('outbox', box);
      setTimeout(flushOutbox, 500);
    }
    if (!PRACTICE_URL) store.remove('prevTrip');
    Queue.clear();
    store.remove('trail');
    trip = {
      tripKey: data.tripKey, familyKey: data.familyKey, dir: DIR,
      startedAt: data.startedAt, clockOffsetMs: Math.round(data.startedAt - (sentAt + gotAt) / 2),
      plannedArrival: body.plannedArrival, overdueAt: body.overdueAt,
      hideStart: hideStart, startPoint: null, gateOpened: false,
      status: 'underway', endedAt: null, endedHow: null,
      practice: PRACTICE_URL, overdueTest: PRACTICE_URL && OVERDUE_TEST,
      lastRecordT: 0,
      endRule: body.endRule || { kind: 'route' }, passedLast: false,
      type: body.type === 'track' ? 'track' : 'crossing', hideTrail: !!body.hideTrail,
      boat: body.boat, captain: body.captain, leftAt: body.leftAt || null, linkSent: false, overdueMin: prefs().overdueMin
    };
    // The trip keeps its route (routes step 2): Abaco is built in; any other route keeps a copy,
    // so deleting it from My routes never breaks this trip or its place in My Trips.
    if (trip.type !== 'track') {
      trip.routeId = LR.id;
      if (!LR.abaco) trip.routeCopy = LiveRoute.copyOf(LR);
    }
    if (TripMath.isGood(reading)) trip.startPoint = { lat: reading.lat, lon: reading.lon };
    saveTrip();
    if (trip.hideTrail) Queue.enqueue({ id: QueueRules.eventId(), t: svcNow(), kind: 'waypoint', label: TripEvents.HIDE_TRAIL });
    startBusy = false;
    $('startBtn').disabled = false;
    text('startBtn', 'Start trip');
    $('invite').value = '';
    showLive();
  }

  // =====================================================================
  // GPS (or the practice boat)
  // =====================================================================
  var watchId = null, practiceTimer = null, readings = [], lastGood = null, lastAny = 0, lastAsk = 0;
  var gpsError = '', arriveFirst = null, gateOpenNow = false, jumps = [];
  var cur = null;          // the latest reading, for the captain's own map and stats

  function toReading(p) {
    var c = p.coords;
    return {
      t: Date.now(), lat: c.latitude, lon: c.longitude,
      speedKt: (c.speed != null && c.speed >= 0) ? c.speed * 1.943844 : null, accM: c.accuracy
    };
  }

  // Practice: a made-up boat runs the detailed line at 26 kt, 60 times fast.
  var practiceLine = LR.line.map(function (p) { return { lat: p.lat, lon: p.lon }; });
  var practiceTotal = TripMath.lineLength(practiceLine);
  function practiceFor(t) {      // with a home port, the made-up boat runs on to it
    var line = LR.line.map(function (p) { return { lat: p.lat, lon: p.lon }; });
    if (t && t.endRule && t.endRule.kind === 'home') line.push({ lat: t.endRule.lat, lon: t.endRule.lon });
    practiceLine = line; practiceTotal = TripMath.lineLength(line);
  }
  function pointAlong(d) {
    for (var i = 1; i < practiceLine.length; i++) {
      var seg = TripMath.distNm(practiceLine[i - 1], practiceLine[i]);
      if (d <= seg) {
        var f = seg > 0 ? d / seg : 0, a = practiceLine[i - 1], b = practiceLine[i];
        return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
      }
      d -= seg;
    }
    return practiceLine[practiceLine.length - 1];
  }
  function practiceReading(elapsedMs) {
    if (!(elapsedMs > 0)) elapsedMs = 0; // a start time in the future must not run the boat backwards
    var d = CRUISE * (elapsedMs * PRACTICE_SPEEDUP / HOUR);
    var stopAt = trip && trip.overdueTest ? practiceTotal / 2 : practiceTotal;
    var moving = d < stopAt;
    var p = pointAlong(Math.min(d, stopAt));
    return { t: Date.now(), lat: p.lat, lon: p.lon, speedKt: moving ? CRUISE : 0, accM: 5 };
  }

  function startGps() {
    stopGps();
    practiceFor(trip);
    if (trip.practice) {
      var tick = function () { onReading(practiceReading(svcNow() - trip.startedAt)); };
      tick();
      practiceTimer = setInterval(tick, 1000);
      return;
    }
    if (!navigator.geolocation) { gpsError = 'This browser has no location.'; render(); return; }
    watchId = navigator.geolocation.watchPosition(function (p) { gpsError = ''; onReading(toReading(p)); },
      function (e) { gpsError = e && e.code === 1 ? 'Location is not allowed for this page. Settings › Privacy & Security › Location Services › Safari Websites › While Using the App.' : ''; render(); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 60000 });
  }
  function stopGps() {
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    clearInterval(practiceTimer); practiceTimer = null;
  }
  function askOnce() {
    if (trip.practice || !navigator.geolocation) return;
    lastAsk = Date.now();
    navigator.geolocation.getCurrentPosition(function (p) { onReading(toReading(p)); }, function () {},
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }

  function onReading(r) {
    if (handing) return;            // stopping here: nothing new
    if (!trip || trip.status !== 'underway') return;
    lastAny = Date.now();
    // A fix that means more than 80 kt from the last good one is a GPS jump:
    // left out (Batch 13). Three in a row that agree are taken as the real place.
    if (!trip.practice && TripMath.isGood(r) && lastGood && !BoatSpeed.plausible(lastGood, r)) {
      jumps.push(r);
      if (jumps.length < 3 || !jumps.every(function (j, i) { return i === 0 || BoatSpeed.plausible(jumps[i - 1], j); })) { render(); return; }
      readings = [];
    }
    jumps = [];
    cur = r;
    readings.push(r);
    readings = readings.filter(function (x) { return r.t - x.t <= BoatSpeed.WINDOW_MS; });
    if (TripMath.isGood(r)) {
      lastGood = r;
      // Picked up after the first device had left the start: nothing to hide, so
      // this device's spot is never taken as a new start (RJ's test, Dec 16).
      if (!trip.startPoint && !(trip.continued && trip.gateOpened)) { trip.startPoint = { lat: r.lat, lon: r.lon }; saveTrip(); }
      gateOpenNow = trip.type === 'track'
        ? TripEvents.trackMayShare(TripMath.distNm(r, trip.endRule), trip.hideStart, trip.endRule.r)
        : TripMath.mayShare(r, trip, RULES, trip.endRule && trip.endRule.r);
      if (gateOpenNow && !trip.gateOpened) { trip.gateOpened = true; saveTrip(); }
      maybeRecord(r);
      checkArrival(r);
    }
    render();
  }

  // One recorded position a minute while moving, every 5 minutes when stopped
  // (5 seconds in practice), if the gate allows.
  function maybeRecord(r) {
    if (!gateOpenNow || trip.status !== 'underway') return;
    // Never record inside the 500 yards round a home port (privacy page: followers
    // see the boat "to within about 500 yards" of where it is kept).
    // Only with "Hide my home" on (RJ, Dec 16): off, followers see the boat come all the way in.
    // Wherever the trip ends: a destination changed far away must not uncover the dock (Dec 28).
    if (TripEvents.insideHiddenHome(r, trip, homePort(), TripEvents.ydToNm(circle()), TripMath.distNm)) return;
    keepFine(r);
    var every = trip.practice ? PRACTICE_RECORD_MS : TripEvents.recordEveryMs(BoatSpeed.smoothKt(readings, r.t));
    var now = svcNow();
    if (now - (trip.lastRecordT || 0) < every) return;
    trip.lastRecordT = now;
    saveTrip();
    var sog = trip.practice ? (r.speedKt > 0 ? CRUISE : 0) : BoatSpeed.smoothKt(readings, r.t);
    var item = { id: QueueRules.posId(now), t: now, kind: 'pos', lat: round5(r.lat), lon: round5(r.lon) };
    if (sog != null) item.sog = Math.round(sog * 10) / 10;
    var trail = store.get('trail') || [];
    trail.push({ lat: item.lat, lon: item.lon, t: now });
    store.set('trail', trail.slice(-3000));
    Queue.enqueue(item);
  }

  // The closer track (build 3): on this phone only, under the same rule as the shared
  // positions above. No room for it: it stops for this trip, and sharing goes on.
  function fineOn() { return typeof FineTrack !== 'undefined' && !!trip && !trip.practice && !trip.fineOff; }
  function fineStop() { FineTrack.clear(); trip.fineOff = true; saveTrip(); }
  function keepFine(r) { if (fineOn() && !FineTrack.add(trip.startedAt, r, svcNow())) fineStop(); }
  function saveFine() { if (fineOn() && !FineTrack.flush()) fineStop(); }

  // Arrival: two good readings at least 5 seconds apart in the zone, after the gate has opened once.
  function checkArrival(r) {
    if (!trip.gateOpened) return;
    var rule = trip.endRule || { kind: 'route' };
    // With a home port: passing the route's end is told to followers ("heading in").
    if (trip.type !== 'track' && !trip.newDest && rule.kind === 'home' && !trip.passedLast && TripMath.inArrivalZone(r, RULES)) {
      trip.passedLast = true;
      saveTrip();
      Queue.enqueue({ id: QueueRules.eventId(), t: svcNow(), kind: 'waypoint', label: 'Passed ' + LR.dest }, 'Passed ' + LR.dest);
    }
    var inZone = TripMath.inEndZone(r, RULES, rule);
    // After "Resume sharing": the boat must leave the circle before it can arrive again.
    if (trip.needLeave) { if (!inZone) { trip.needLeave = false; saveTrip(); } return; }
    if (!inZone) { arriveFirst = null; return; }
    // Circles (home port, new destination): slow, sharp readings on a trip over
    // 30 minutes old (piece 4, late arrival), so passing by doesn't end it.
    if ((rule.kind === 'home' || rule.kind === 'dest') && !trip.practice &&
        !TripEvents.arrivalReadingOk(r, rule.r || TripMath.GATE_NM, svcNow() - trip.startedAt)) return;
    if (!arriveFirst) { arriveFirst = r; return; }
    if (r.t - arriveFirst.t >= ARRIVE_GAP_MS) endTrip('arrived');
  }

  // =====================================================================
  // Live screen
  // =====================================================================
  var pendingOk = null, pendingOd = null, okTimer = null, liveSince = Date.now(), movingNow = false;

  function showLive() {
    show('practiceTag', !!(trip && trip.practice) || PRACTICE_URL);
    show('ready', false); show('ended', false); show('live', true);
    tripScreen(true);
    show('practiceTag', !!trip.practice);
    text('started', (trip.leftAt ? 'Left ' + tz(trip.leftAt) + ' · sharing since ' + t(trip.startedAt) : 'Trip started ' + tz(trip.startedAt)) +
      (trip.practice ? ' · practice, made-up boat' : '') + (ROUTE_MISSING ? ' · ' + NO_ROUTE_TEXT : ROUTE_OTHER ? ' · ' + OTHER_TEXT : ''));
    text('every', trip.practice ? 'every 5 seconds (practice)' : 'every minute while moving');
    text('doorLive', DOOR === 'home' ? 'Tracking from your Home Screen icon: come back to the trip through the same icon.'
      : 'Tracking in Safari: come back to the trip through this Safari tab, not the Home Screen icon.');
    sendBack();
    var tr = trip.type === 'track';
    text('lLeft', tr ? 'From home port' : 'Left to go');
    text('lEta', tr ? 'Back by' : 'Live arrival estimate');
    show('destBtn', !tr);
    // A new trip on the same page starts with the hand-over box shut (review fix 3).
    clearTimeout(codeTimer); showQr(null);
    show('contBox', false); show('contBtn', true); show('handAskDialog', false);
    // Shown on its own once the trip has been handed over or picked up here (RJ, Dec 16).
    if (trip.newDest) showDestMarker();
    text('stopsAt', trip.endRule && trip.endRule.kind === 'dest' ? 'Stops by itself within about ' + ydText(tripYd()) + ' of ' + trip.newDest.name + '.'
      : trip.endRule && trip.endRule.kind === 'home'
      ? 'Stops by itself within about ' + ydText(tripYd()) + ' of your home port.' : 'Stops by itself at ' + LR.dest + '.');
    // Every trip opens on the Live view (Batch 9). A fault there must not stop the trip screen.
    try { if (window.CXViews) window.CXViews.reset(); } catch (e) {}
    ensureMap();
    var trail = store.get('trail') || [];
    if (trail.length) map.setTrail(trail);
    Queue.start(trip.tripKey);
    lastAny = liveSince = Date.now();
    startGps();
    keepAwake();
    render();
  }

  // ---- Trip tools sheet (F3) ----
  // A native dialog: Escape and Close shut it and focus goes back to Trip tools.
  // Any action shuts it first (before the action's own handler runs, so the
  // action's question gets the focus); the result shows in the status line.
  var tools = $('toolsSheet');
  // Old Safari has no <dialog>: the open attribute is set and removed by hand.
  function toolsOpen() { return !!tools.open || tools.hasAttribute('open'); }
  function closeTools() {
    if (!toolsOpen()) return;
    if (typeof tools.close === 'function') tools.close(); else tools.removeAttribute('open');
  }
  $('toolsBtn').onclick = function () {
    if (toolsOpen()) return;
    if (typeof tools.showModal === 'function') tools.showModal(); else tools.setAttribute('open', '');
  };
  $('toolsClose').onclick = function () { closeTools(); $('toolsBtn').focus(); };
  trapTab(tools);
  tools.addEventListener('cancel', function () { setTimeout(function () { $('toolsBtn').focus(); }, 0); });
  tools.addEventListener('click', function (e) {
    if (e.target === tools) {          // the sheet's own padding, or the dimmed page around it
      var r = tools.getBoundingClientRect();
      var outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (outside) { closeTools(); $('toolsBtn').focus(); }   // only a tap on the dimmed page closes it
      return;
    }
    var b = e.target.closest && e.target.closest('.toolRows button');
    if (b) closeTools();
  }, true);
  // Only the latest action's result shows (review b). id: the one about to show.
  function lastAction(id) {
    var els = $('tripStatus').querySelectorAll('.tsAct .result');
    for (var i = 0; i < els.length; i++) if (els[i].id !== id) setResult(els[i], '');
    show('shareBox', false); show('linkBox', false);
  }

  // The thumb bar sits right above the tab bar (frame.js draws that one, after
  // this file runs). Their heights are measured, the page leaves room for both,
  // and the map gives up height so the numbers and Trip tools stay above the bars.
  function tripScreen(on) {
    document.body.classList.toggle('tripOn', on);
    if (!on) closeTools();
    if (on) setTimeout(layoutBars, 0);
  }
  var mapMax = 0;
  function layoutBars() {
    if ($('live').hidden) return;
    var root = document.documentElement, tab = document.querySelector('nav.tabbar');
    var tabH = tab && getComputedStyle(tab).display !== 'none' ? tab.offsetHeight : 0;
    root.style.setProperty('--tabbar-h', tabH + 'px');
    root.style.setProperty('--thumb-h', $('thumbBar').offsetHeight + 'px');
    fitMap(tabH + $('thumbBar').offsetHeight);
  }
  function fitMap(barsH) {
    var m = $('map'), tb = $('toolsBtn');
    m.style.height = '';
    mapMax = m.offsetHeight;                            // the CSS height is the most it gets
    var sc = document.getElementById('scroller');      // the page scrolls in here (frame.js, F9)
    // The view tabs sit above the views (Batch 15), so Trip tools, the Live view's last line, is
    // the lowest thing to fit, whichever view shows: a long Route weather list must not squeeze the map.
    var low = tb.getBoundingClientRect().bottom;
    var room = window.innerHeight - barsH - 8 - (low + (sc ? sc.scrollTop : window.pageYOffset));
    // Never shorter than its buttons plus 60 px of map (they wrap at 200 % text).
    var btns = m.querySelector('.tm-btns');
    var least = Math.max(120, btns ? Math.ceil(btns.getBoundingClientRect().height) + 60 : 0);
    var h = Math.max(least, Math.min(mapMax, mapMax + room));
    if (h !== mapMax) m.style.height = h + 'px';
    if (map) map.invalidate();
  }
  var barsTimer = null;
  function layoutSoon() { clearTimeout(barsTimer); barsTimer = setTimeout(layoutBars, 120); }
  window.addEventListener('resize', layoutSoon);
  window.addEventListener('orientationchange', layoutSoon);
  window.addEventListener('load', layoutSoon);
  window.addEventListener('cx:views', layoutSoon);    // views.js: a view was chosen (Batch 9)
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(layoutSoon);
    ['awake', 'odAlert', 'started', 'tripStatus', 'thumbBar'].forEach(function (id) { ro.observe($(id)); });
    var rb0 = $('map').parentNode.querySelector('.rbar');   // a map made before this line ran
    if (rb0) ro.observe(rb0);
  }

  function heading() {
    for (var i = readings.length - 2; i >= 0; i--) {
      if (TripMath.distNm(readings[i], cur) > 0.02) return tripHeading(readings[i], cur);
    }
    return DIR === 'home' ? 255 : 75;
  }

  function render() {
    if (!trip) return;
    if (trip.status !== 'underway') { renderEnded(); return; }
    var now = svcNow();
    // Map and stats follow every reading, recorded or not (they stay on this device).
    if (cur) {
      map.setBoat(cur, heading(), now > trip.overdueAt ? 'overdue' : 'live');   // the boat's stripe (Batch 12a)
      var trail = store.get('trail') || [];
      map.setTrail(trail);
      // Practice runs 60 times fast, so a 10-minute average would lag: use the made-up boat's speed.
      // The boat's real speed, smoothed over the last 12 minutes (Batch 13).
      var sp = trip.practice ? cur.speedKt : BoatSpeed.smoothKt(readings, Date.now());
      // Moving from 3.5 kt, stopped again below 2.5 kt (BoatSpeed.isMoving), so the
      // label and the estimate don't flap round the 3 kt line; GPS wander never sets movedAt.
      movingNow = trip.practice ? sp >= 3 : BoatSpeed.isMoving(sp, movingNow);
      var mo = sp == null ? 'unknown' : !movingNow ? 'stopped' : TripMath.motion(Math.max(sp, 3), CRUISE);
      if (movingNow && !trip.movedAt) { trip.movedAt = now; saveTrip(); }
      var waiting = !trip.movedAt && (mo === 'stopped' || mo === 'unknown');
      text('sSpeed', sp == null ? '–' : Math.round(sp) + ' kt');
      show('sMotion', waiting || mo === 'slow' || mo === 'stopped');
      text('sMotion', waiting ? 'Not moving yet' : mo === 'slow' ? 'Slow' : mo === 'stopped' ? 'Stopped' : '');
      if (trip.type === 'track') {
        var fromHome = TripMath.distNm(cur, trip.endRule);
        text('sLeft', (fromHome < 10 ? Math.round(fromHome * 10) / 10 : Math.round(fromHome)) + ' nm');
        text('sEta', t(trip.plannedArrival)); $('sEta').dataset.v = '';
      } else {
        // The estimate follows the boat once it moves; before that, and while it
        // is stopped, it is at the cruise speed and says so. Never the overdue time.
        var left = trip.newDest ? destLeft(trip.newDest) : TripMath.leftNm(cur, RULES.points);
        text('sLeft', !trip.newDest && trip.passedLast ? 'Heading in' : Math.round(left) + ' nm');
        var est = BoatSpeed.estimate({ nowMs: now, leftNm: left, speedKt: sp, cruiseKt: CRUISE, everMoved: !!trip.movedAt, moving: movingNow });
        var noEta = !trip.newDest && trip.passedLast;
        text('lEta', noEta || est.basis === 'boat' ? 'Live arrival estimate' : 'Arrival at your ' + Math.round(CRUISE) + ' kt cruise');
        // "about" smaller than the time, so the big time keeps to one line (Batch 15).
        var eta = $('sEta'), etaText = noEta || !est.etaMs ? '–' : t(est.etaMs);
        if (eta.dataset.v !== etaText) {
          eta.dataset.v = etaText; eta.textContent = '';
          if (etaText !== '–') { var ab = document.createElement('small'); ab.textContent = 'about '; eta.appendChild(ab); }
          eta.appendChild(document.createTextNode(etaText));
        }
        keepLiveEta(noEta ? null : est, now);
      }
      text('sAcc', 'GPS accuracy ± ' + Math.round(cur.accM) + ' m' + (TripMath.isGood(cur) ? '' : ' · too rough to use'));
    }
    text('sUnder', dur(now - since(trip)));

    // Overdue.
    var over = now > trip.overdueAt;
    if (over && $('odAlert').hidden) closeTools();       // the notice comes first (review d)
    show('odAlert', over);
    if (over) text('odAlertText', 'You are past your overdue time (' + tz(trip.overdueAt) + '). Your followers see an overdue notice.');
    text('odLine', over ? 'Overdue notice showing since ' + tz(trip.overdueAt) + '.'
      : 'Overdue notice at ' + tz(trip.overdueAt) + ' if you\'re not in.');

    // Until the link has gone out once, the first status line says so in place of
    // where the trip stops (no extra height: the map and Trip tools keep their room).
    show('linkLine', !linkSent()); show('stopsAt', linkSent());
    renderStatus($('status'), Queue.status());

    // Route weather (Batch 9, views.js) works from the same position and speed. Last, and
    // on its own: a fault there must never stop the overdue notice or the status line.
    // Its pass times use Live's own call (Batch 13): the smoothed speed while moving
    // (BoatSpeed.isMoving, so no flapping round 3 kt), stopped (0) otherwise, cruise from Setup.
    var rwSog = !cur || sp == null ? null : movingNow ? Math.max(sp, 3) : 0;
    try { if (window.CXViews) window.CXViews.update({ pos: cur, sog: rwSog, cruise: CRUISE, trip: trip }); } catch (e) {}
  }

  // Live's estimate, kept on the trip for the Family tab and the text to family
  // (BoatSpeed.arrivalFor). Saved at most once a minute unless it moves.
  function keepLiveEta(est, now) {
    var old = trip.liveEta;
    var next = est && est.etaMs ? { at: now, etaMs: est.etaMs, basis: est.basis } : null;
    if (!next) { if (old) { trip.liveEta = null; saveTrip(); } return; }
    if (old && old.basis === next.basis && Math.abs(old.etaMs - next.etaMs) < MIN && now - old.at < MIN) return;
    trip.liveEta = next; saveTrip();
  }
  // Has the tracking link gone out once on this trip? (Copy or Send here, or on the Family tab.)
  // A trip picked up from another device, or started before this was recorded
  // (no linkSent field at all), counts as sent: only trips started here from
  // Batch 13 on carry linkSent: false. A practice trip has no link to send.
  function linkSent() { return !!trip && (trip.practice || trip.continued || trip.linkSent !== false || store.get('linkSent') === trip.tripKey); }
  function markLinkSent() { if (!trip || trip.linkSent || trip.practice) return; trip.linkSent = true; saveTrip(); show('linkLine', false); show('stopsAt', true); }

  function renderStatus(el, q) {
    var lines = [], level = '';
    var add = function (s, lv) { lines.push(s); if (lv === 'bad' || (lv === 'wait' && level !== 'bad')) level = lv; };
    if (q.saveFailed) add('This device can\'t save updates. They will be lost if the page closes.', 'bad');
    if (trip.status === 'underway') {
      if (gpsError) add(gpsError, 'bad');
      else if (Date.now() - (lastGood ? lastGood.t : liveSince) > NO_GPS_MS) add('No GPS position right now.', 'wait');
      if (trip.hideStart === true && !gateOpenNow) add(gateText(), 'wait');
      if (trip.passedLast) add('Past ' + LR.dest + ', heading in. Sharing until you are within about ' + ydText(tripYd()) + ' of your home port.');
    }
    if (q.notFound) add('The tracker can\'t find this trip. Still saving. Trying again each minute.', 'bad');
    if (q.sending) add('Sending ' + q.sending + (q.sending === 1 ? ' update…' : ' updates…'));
    else if (q.waiting && q.lastError) add('Saved ' + q.waiting + (q.waiting === 1 ? ' update' : ' updates') + '. Will send when signal returns. Keep this page open.', 'wait');
    else if (q.waiting) add('Saved ' + q.waiting + (q.waiting === 1 ? ' update' : ' updates') + '. Sending soon.');
    else if (trip.status === 'underway' && trip.practice) add('Practice: nothing is sent.');
    else if (trip.status === 'underway') add(q.lastReceivedMs ? 'All sent. Tracker last received ' + t(q.lastReceivedMs) + '.' : 'Nothing to send yet.');
    if (q.notAccepted) add(q.notAccepted + (q.notAccepted === 1 ? ' position was' : ' positions were') + ' not accepted by the tracker.', 'wait');
    if (q.eventError) add('The tracker did not accept ‘' + q.eventError + '’. Followers may not see it.', 'bad');
    el.innerHTML = '';
    lines.forEach(function (s) { var d = document.createElement('div'); d.textContent = s; el.appendChild(d); });
    el.className = 'status' + (level ? ' ' + level : '');
  }

  function renderLog(q) {
    var rows = (q.log || []).slice().reverse();
    show('logCard', rows.length > 0);
    var ul = $('log');
    ul.innerHTML = '';
    rows.forEach(function (r) {
      var li = document.createElement('li'), s = document.createElement('small');
      li.textContent = r.text + ' · ' + t(r.t);
      s.textContent = r.state === 'received' ? 'Received by tracker ' + t(r.rt)
        : r.state === 'refused' ? 'Not accepted by the tracker' : 'Saved on this device, not yet received';
      li.appendChild(s);
      ul.appendChild(li);
    });
  }

  // Button results follow the item's log row: saved, then received.
  Queue.onStatus(function (q) {
    if (!trip) return;
    renderLog(q);
    var rowOf = function (id) { return (q.log || []).filter(function (r) { return r.id === id; })[0]; };
    if (pendingOk) {
      var r = rowOf(pendingOk);
      if (r && r.state === 'received') {
        setResult($('okResult'), '✓ "All good" received ' + t(r.rt), 'good');
        pendingOk = null; resetOk();
      } else if (r && r.state === 'refused') {
        setResult($('okResult'), 'The tracker did not accept "All good". Followers may not see it.', 'bad');
        pendingOk = null; resetOk();
      } else if (!q.sending && q.lastError) {
        setResult($('okResult'), 'Couldn\'t send "All good". Saved, will retry.', 'wait');
        resetOk();
      }
    }
    if (pendingOd) {
      var o = rowOf(pendingOd.id);
      var els = document.querySelectorAll('.odResult');
      var msg = null, kind = '';
      if (o && o.state === 'received') { msg = 'New overdue time ' + tz(pendingOd.value) + ' received'; kind = 'good'; pendingOd = null; }
      else if (o && o.state === 'refused') { msg = 'The tracker did not accept the new time. Followers still see ' + t(pendingOd.before) + '.'; kind = 'bad'; pendingOd = null; }
      else if (!q.sending && q.lastError) { msg = pendingOd.wasOver ? 'Saved, will retry. Followers still see overdue.' : 'Saved, will retry.'; kind = 'wait'; }
      if (msg) { for (var i = 0; i < els.length; i++) setResult(els[i], msg, kind); setOdButtons(false); }
    }
    if (trip.status === 'underway') renderStatus($('status'), q); else renderEnded();
  });

  function resetOk() {
    clearTimeout(okTimer);
    $('okBtn').disabled = false;
    text('okBtn', 'Send "All good" to family');
  }
  $('okBtn').onclick = function () {
    if (!trip || trip.status !== 'underway') return;
    $('okBtn').disabled = true;
    text('okBtn', 'Sending…');
    lastAction('okResult');
    setResult($('okResult'), 'Sending "All good"…', 'wait');
    var now = svcNow();
    pendingOk = QueueRules.eventId();
    Queue.enqueue({ id: pendingOk, t: now, kind: 'checkin' }, 'All good');
  };

  function setOdButtons(busy) {
    var bs = document.querySelectorAll('.odAdd');
    for (var i = 0; i < bs.length; i++) { bs[i].disabled = busy; bs[i].textContent = busy ? 'Sending…' : 'I\'m fine, add 1 hour'; }
  }
  var odClick = function () {
    if (!trip || trip.status !== 'underway') return;
    var now = svcNow();
    var before = trip.overdueAt;
    var value = Math.round(Math.max(now, before) + HOUR);
    trip.overdueAt = value;           // shown at once, marked saved until the tracker confirms
    saveTrip();
    setOdButtons(true);
    lastAction();
    var els = document.querySelectorAll('.odResult');
    for (var i = 0; i < els.length; i++) setResult(els[i], '');
    pendingOd = { id: QueueRules.eventId(), value: value, before: before, wasOver: now > before };
    render();
    Queue.enqueue({ id: pendingOd.id, t: now, kind: 'overdue', value: value }, 'Overdue time changed to ' + t(value));
  };
  var odButtons = document.querySelectorAll('.odAdd');
  for (var i = 0; i < odButtons.length; i++) odButtons[i].onclick = odClick;

  // "Send link to family" (version A, chosen by RJ on Nov 25). Draft wording
  // for RJ's attorney, like the overdue notice. The page only opens the share
  // screen; the iPad or iPhone does the sending, so it never says "sent".
  function familyText() {
    var home = DIR === 'home';
    var boat = trip.practice ? 'Practice run' : (trip.boat || boatName());
    if (trip.type === 'track') {
      return 'Out on ' + boat + ' from ' + tz(since(trip)) + ', back by ' + tz(trip.plannedArrival) + '. ' +
        'You can follow the boat live here, no app needed: ' + familyLink() + '\n' +
        'If you haven\'t heard from me by ' + tz(trip.overdueAt) + ', check the link first, then give me a call.';
    }
    return (home ? 'Heading home! ' : LR.abaco ? 'Heading to Abaco! ' : 'Heading to ' + LR.dest + '! ') +
      (trip.leftAt ? 'Left ' : 'Leaving ') + RULES.points[0].name + ' on ' + boat + ' at ' + tz(since(trip)) +
      ', aiming for ' + LR.dest + ' around ' + tz(BoatSpeed.arrivalFor(trip, svcNow()).ms) + '. ' +
      'You can follow the boat live here, no app needed: ' + familyLink() + '\n' +
      'If you haven\'t heard from me by ' + tz(trip.overdueAt) + ', check the link first, then give me a call.';
  }
  var PRACTICE_LINK = 'Practice trip: the link only works for a real trip.';
  $('shareBtn').onclick = function () {
    lastAction('shareResult');
    if (trip && trip.practice) { setResult($('shareResult'), PRACTICE_LINK, 'wait'); return; }   // nothing to send (review fix)
    var msg = familyText();
    var copyInstead = function () {
      var shown = function () {
        markLinkSent();
        $('shareBox').value = msg; show('shareBox', true); $('shareBox').select();
        setResult($('shareResult'), 'Couldn\'t open the share screen. The message is below: press and hold it to copy.', 'wait');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).then(function () { markLinkSent(); setResult($('shareResult'), 'Message copied. Paste it into a text to your family.', 'good'); }, shown);
      } else shown();
    };
    if (navigator.share) {
      setResult($('shareResult'), 'Share screen opened', 'good');
      markLinkSent();
      navigator.share({ text: msg }).catch(function (e) {
        if (e && e.name === 'AbortError') setResult($('shareResult'), '');   // closed without choosing
        else copyInstead();
      });
    } else copyInstead();
  };

  var copiedTimer = null;
  $('copyBtn').onclick = function () {
    lastAction('copyResult');
    clearTimeout(copiedTimer); text('copyBtn', 'Copy tracking link');
    if (trip && trip.practice) { setResult($('copyResult'), PRACTICE_LINK, 'wait'); return; }   // the practice link is never handed out
    var link = familyLink();
    var shown = function () {
      markLinkSent();
      $('linkBox').value = link; show('linkBox', true); $('linkBox').select();
      setResult($('copyResult'), 'Couldn\'t copy by itself. The link is below: press and hold it to copy.', 'wait');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(function () {
        markLinkSent();
        setResult($('copyResult'), '✓ Tracking link copied. Paste it into a text or email.', 'good'); show('linkBox', false);
        text('copyBtn', 'Copied \u2713');            // on the button too, for 2 seconds (review fix 2)
        copiedTimer = setTimeout(function () { text('copyBtn', 'Copy tracking link'); }, 2000);
      }, shown);
    } else shown();
  };

  // "I've arrived" (L13). Within about 1 nm of where the trip ends: arrived.
  // Further away: the confirm says how far and the trip ends as stopped.
  var arrHow = 'arrived';
  function endPoint() {
    var rule = trip.endRule || { kind: 'route' };
    if (rule.kind === 'home') return { lat: rule.lat, lon: rule.lon, name: 'your home port' };
    if (rule.kind === 'dest' && trip.newDest) return { lat: rule.lat, lon: rule.lon, name: trip.newDest.name };
    return { lat: RULES.arrive.lat, lon: RULES.arrive.lon, name: LR.dest };
  }
  $('arrBtn').onclick = function () {
    if (!trip || trip.status !== 'underway') return;
    var p = endPoint();
    var d = cur && TripMath.isGood(cur) ? TripMath.distNm(cur, p) : null;
    var c = TripEvents.arriveCheck(d);
    arrHow = c.how;
    text('arrQ', c.far ? 'End sharing?' : 'You\'re in?');
    text('arrText', c.far
      ? 'You\'re ' + (Math.round(d * 10) / 10) + ' nm from ' + p.name + '. Followers will see that sharing stopped, not that you arrived.'
      : 'Your followers will see that you arrived, and sharing stops.');
    text('arrYes', c.far ? 'End sharing' : 'Yes, I\'m in');
    show('arrDialog', true); $('arrNo').focus();
  };
  $('arrNo').onclick = function () { show('arrDialog', false); };
  $('arrYes').onclick = function () { show('arrDialog', false); endTrip(arrHow); };

  // =====================================================================
  // Change destination (piece 6b, L15, R7)
  // =====================================================================
  var destPick = null, dOdSteps = 0, destMapObj = null, destMarker = null;
  // Distance left: along the route to a named point on it, else as the crow flies.
  function destLeft(d) {
    if (!cur) return 0;
    return d.idx ? TripMath.leftNm(cur, RULES.points.slice(0, d.idx + 1)) : TripMath.distNm(cur, d);
  }
  function destEstimate(d) {
    if (!cur || !TripMath.isGood(cur)) return null;
    var sp = trip.practice ? CRUISE : BoatSpeed.smoothKt(readings, Date.now());
    if (!(sp >= 3)) sp = CRUISE;
    return svcNow() + destLeft(d) / sp * HOUR;
  }
  function destOverdue() {
    var e = destPick ? destEstimate(destPick) : null;
    var base = e || Math.max(svcNow(), trip.plannedArrival);
    return Math.max(svcNow() + 30 * MIN, Math.ceil((base + (trip.overdueMin || 80) * MIN + dOdSteps * 30 * MIN) / MIN) * MIN);
  }
  function renderDest() {
    text('dOd', tz(destOverdue()));
    $('destSave').disabled = !destPick;
    var btns = $('destPlaces').querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', String(!!destPick && destPick.idx === +btns[i].dataset.idx && !destPick.onMap));
  }
  function showDestMarker() {
    if (!map || !trip.newDest) return;
    if (destMarker) map.map.removeLayer(destMarker);
    destMarker = L.circleMarker([trip.newDest.lat, trip.newDest.lon], { radius: 8, color: '#fff', weight: 2, fillColor: '#f2b33d', fillOpacity: 1 }).addTo(map.map);
    var b = document.createElement('b'); b.textContent = trip.newDest.name; destMarker.bindTooltip(b);
  }
  $('destBtn').onclick = function () {
    if (!trip || trip.status !== 'underway') return;
    destPick = null; dOdSteps = 0;
    var box = $('destPlaces'); box.innerHTML = '';
    RULES.points.forEach(function (p, i) {
      if (i === 0) return;
      var b = document.createElement('button'); b.type = 'button'; b.dataset.idx = i; b.textContent = p.name;
      b.onclick = function () { destPick = { name: p.name, lat: p.lat, lon: p.lon, idx: i }; show('destMapBox', false); setResult($('destSaveResult'), ''); renderDest(); };
      box.appendChild(b);
    });
    show('destMapBox', false); setResult($('destSaveResult'), '');
    show('destDialog', true);
    renderDest();
  };
  $('destMapBtn').onclick = function () {
    show('destMapBox', true);
    if (!destMapObj) destMapObj = makeTripMap($('destMap'), { line: LR.line, points: RULES.points, pick: true });
    var c = cur || RULES.points[RULES.points.length - 1];
    setTimeout(function () { destMapObj.invalidate(); destMapObj.map.setView([c.lat, c.lon], 11, { animate: false }); }, 60);
    var pickCentre = function () {
      var m = destMapObj.map.getCenter();
      destPick = { name: ($('destName').value || '').trim() || 'New destination', lat: round5(m.lat), lon: round5(m.lng), idx: 0, onMap: true };
      renderDest();
    };
    destMapObj.map.off('moveend').on('moveend', pickCentre);
    $('destName').oninput = pickCentre;
    setTimeout(pickCentre, 120);
  };
  $('dOdMinus').onclick = function () { dOdSteps--; if (destOverdue() <= svcNow() + 30 * MIN) dOdSteps++; renderDest(); };
  $('dOdPlus').onclick = function () { dOdSteps++; renderDest(); };
  $('destCancel').onclick = function () { show('destDialog', false); };
  $('destSave').onclick = function () {
    if (!destPick || !trip || trip.status !== 'underway') return;
    var h = homePort();
    if (TripEvents.destRefused(destPick, h, TripMath.distNm)) {
      setResult($('destSaveResult'), 'That spot is inside your home port circle. Pick a place further out, or tap "I\'ve arrived" when you\'re in.', 'bad');
      return;
    }
    // A spot off the route (routes step 5, RJ Dec 21): follow this route to its point
    // nearest the spot, then one straight leg, when that leg is under 10 nm.
    if (destPick.onMap && cur && TripMath.isGood(cur) && (trip.routeChanges || 0) < ROUTE_CHANGES_MAX) {
      var base = { name: LR.name, dest: LR.dest, points: LR.points, line: LR.line };
      var ahead = LiveRoute.nearLine(cur, base.line).ok ? LiveRoute.fromBoat(base, cur) : null;
      var leg = ahead ? LiveRoute.directLeg(ahead, { name: destPick.name.slice(0, 40), lat: round5(destPick.lat), lon: round5(destPick.lon) }) : null;
      if (leg && !changeRoute(leg, dOdSteps * 30)) { show('destDialog', false); return; }
    }
    var now = svcNow(), od = destOverdue();
    var d = { name: destPick.name.slice(0, 40), lat: round5(destPick.lat), lon: round5(destPick.lon), idx: destPick.idx || 0 };
    trip.newDest = d;
    trip.endRule = TripEvents.destRule(d, h, TripMath.distNm);
    trip.endRule.r = TripEvents.ydToNm(circle());
    trip.passedLast = false;
    trip.overdueAt = od;
    saveTrip();
    arriveFirst = null;
    Queue.enqueue({ id: QueueRules.eventId(), t: now, kind: 'dest', lat: d.lat, lon: d.lon, label: d.name }, 'New destination: ' + d.name);
    Queue.enqueue({ id: QueueRules.eventId(), t: now + 1, kind: 'overdue', value: od }, 'Overdue time changed to ' + t(od));
    show('destDialog', false);
    lastAction('destResult');
    setResult($('destResult'), '✓ Now heading to ' + d.name + '. Your followers see it with the new estimate.', 'good');
    text('stopsAt', trip.endRule.kind === 'dest' ? 'Stops by itself within about ' + ydText(tripYd()) + ' of ' + d.name + '.'
      : 'Stops by itself within about ' + ydText(tripYd()) + ' of your home port.');
    showDestMarker();
    render();
  };

  // ---- A whole new route during a trip (routes step 5, RJ's D1) ----
  // The new route starts at the boat: the part behind it is dropped, and family see
  // the boat's real track so far, then the new line. The change waits in
  // trip.routePending until the tracker has it (no signal: sent when signal is back).
  var ROUTE_CHANGES_MAX = 5;
  var TOO_MANY_TEXT = 'You\u2019ve changed the route 5 times on this trip. Start a new trip to change it again.';
  var FAR_TEXT = 'This route doesn\u2019t pass near where you are now.';
  function boatKt() {
    var sp = trip.practice ? CRUISE : BoatSpeed.smoothKt(readings, Date.now());
    return sp >= 3 ? sp : CRUISE;
  }
  function hideFor() {
    if (!trip.hideStart) return null;
    var c = [trip.startPoint, homePort()].filter(Boolean);
    return c.length ? { centres: c, radiusNm: TripEvents.ydToNm(circle()) } : null;
  }
  // Works out and keeps a route change. route: { name, dest, points, line }. Returns an error text or ''.
  function changeRoute(route, extraOdMin) {
    if (!trip || trip.status !== 'underway') return '';
    if ((trip.routeChanges || 0) >= ROUTE_CHANGES_MAX) return TOO_MANY_TEXT;
    if (!cur || !TripMath.isGood(cur)) return 'Waiting for your position. Try again in a moment.';
    var last = route.points[route.points.length - 1], h = homePort();
    var rule = TripEvents.destRule(last, h, TripMath.distNm);
    var now = svcNow();
    var c = LiveRoute.routeChange({ route: route, boat: { lat: cur.lat, lon: cur.lon }, now: now, speedKt: boatKt(),
      overdueMin: trip.overdueMin || 80, tripKey: trip.tripKey, id: QueueRules.eventId(), cruiseKt: CRUISE,
      destName: rule.kind === 'home' ? 'Home' : route.dest, hide: hideFor() });
    if (c.error === 'far') return FAR_TEXT;
    if (c.error === 'end') return 'You\u2019re already at the end of this route.';
    if (c.error) return 'This route is all inside your Hide my home circle.';
    if (extraOdMin) {
      // Never before the new arrival estimate: the tracker refuses that (review 1).
      c.overdueAt = Math.max(now + 30 * MIN, c.plannedArrival, c.overdueAt + extraOdMin * MIN);
      c.body.overdueAt = c.overdueAt;
    }
    trip.routeId = c.copy.id; trip.routeCopy = c.copy;
    trip.plannedArrival = c.plannedArrival; trip.overdueAt = c.overdueAt;
    trip.endRule = rule; trip.endRule.r = TripEvents.ydToNm(circle());
    trip.newDest = null; trip.passedLast = false;
    trip.routeChanges = (trip.routeChanges || 0) + 1;
    trip.routePending = c.body;
    trip.routeFromV = trip.routeV || 1;      // the version this change replaces
    trip.routeJustChanged = route.dest;
    saveTrip();
    // Send, then rebuild this page on the new route (it runs from the trip's copy).
    var done = false, go = function () { if (!done) { done = true; location.reload(); } };
    sendRoute().then(go, go);
    setTimeout(go, 3000);
    return '';
  }
  var routeSending = false;
  function sendRoute() {
    if (!trip || !trip.routePending || routeSending) return Promise.resolve();
    routeSending = true;
    var body = trip.routePending;
    return Tracker.call('/v1/route', body).then(function (res) {
      routeSending = false;
      if (!trip || !trip.routePending || trip.routePending.id !== body.id) return;
      if (res.ok) {
        // The version this change made; any other version means the other device's newer
        // change won, and the next read takes that route (review 3).
        var mine = (trip.routeFromV || 1) + 1, got = res.data && res.data.routeV;
        trip.routePending = null;
        if (got === mine) trip.routeV = got; else if (got) trip.routeV = trip.routeFromV || 1;
        saveTrip(); return;
      }
      // Only a final answer drops the change; anything else (no signal, server busy) is tried again later.
      if (['too_many', 'not_underway', 'bad_request', 'not_found'].indexOf(res.error) < 0) return;
      trip.routePending = null; saveTrip();
      if (res.error === 'not_underway') return;                     // the trip has ended
      lastAction('destResult');
      setResult($('destResult'), res.error === 'too_many' ? TOO_MANY_TEXT
        : 'Your followers couldn\u2019t get the new route, so they still see the old one. Try changing the route again.', 'bad');
    }, function () { routeSending = false; });
  }
  setInterval(sendRoute, 30e3);
  // The Abaco route in either direction (review 2): this page's WP and TRACK are its own direction only.
  function abacoFor(dir) {
    if (dir === DIR) return ABACO_G;
    var wp = dir === 'home' ? [{ id: 'guana', name: 'Guana Cay', lat: 26.6950, lon: -77.1300 }, { id: 'whale', name: 'Whale Cay Passage', lat: 26.7400, lon: -77.1900 }].concat(WP_OUT.slice().reverse()) : WP_OUT;
    var tr = dir === 'home' ? [wp[0], wp[1]].concat(TRACK_OUT.slice().reverse()) : TRACK_OUT;
    return { WP: wp, TRACK: tr, DEST: wp[wp.length - 1].name, DIRS: DIRS };
  }
  window.addEventListener('online', function () { sendRoute(); });
  if (trip && trip.routeJustChanged) {
    var jc = trip.routeJustChanged; trip.routeJustChanged = null; saveTrip();
    setTimeout(function () {
      lastAction('destResult');
      setResult($('destResult'), '\u2713 Now heading to ' + jc + ' on the new route. Your followers see it with the new estimate.', 'good');
    }, 0);
  }
  if (trip && trip.routePending) setTimeout(sendRoute, 0);
  $('destRouteBtn').onclick = function () {
    if (!trip || trip.status !== 'underway' || typeof WhereToSheet === 'undefined') return;
    if ((trip.routeChanges || 0) >= ROUTE_CHANGES_MAX) { setResult($('destSaveResult'), TOO_MANY_TEXT, 'bad'); return; }
    show('destDialog', false);
    WhereToSheet.open({ from: 'trip', current: { id: ROUTE_ID, dir: DIR },
      // Drawing opens Setup, which would leave this trip's page (review 4).
      onDraw: function () { lastAction('destResult'); setResult($('destResult'), 'Draw or change routes after this trip, in Setup. During a trip, pick a saved route or load a route file.', 'bad'); },
      onUse: function (id, dir) {
        var r = typeof findRoute === 'function' ? findRoute(id, SETUP0, null) : null;
        var lr2 = r ? LiveRoute.forRoute(r, dir, r.id === 'abaco' ? abacoFor(dir) : ABACO_G) : null;
        var err = lr2 ? changeRoute({ name: lr2.name, dest: lr2.dest, points: lr2.points, line: lr2.line }, 0) : 'That route is no longer saved.';
        if (err) { lastAction('destResult'); setResult($('destResult'), err, 'bad'); }
      } });
  };

  // ---- Continue on another device (piece 2): shown only behind a yes ----
  // Hand-over by 6-digit code (RJ, Dec 16): good once, for 10 minutes. The
  // tracker keeps the hand-over details until the code is used or expires.
  var codeTimer = null;
  function getCode() {
    clearTimeout(codeTimer);
    text('contCode', '…'); text('contCodeNote', 'Getting a code…'); show('contNewCode', false);
    var payload = decodeURIComponent(TripEvents.handoverHash(trip).slice(6));
    Tracker.call('/v1/handover-code', { tripKey: trip.tripKey, payload: payload }).then(function (res) {
      if (!trip || trip.status !== 'underway') return;
      if (!res.ok) {
        text('contCode', '– – –'); showQr(null);
        text('contCodeNote', res.error === 'network' ? 'No signal: could not get a code. Try again when you have signal.'
          : res.error === 'ended' ? 'This trip has ended.' : 'Could not get a code. Try again.');
        show('contNewCode', true); return;
      }
      trip.handoverShown = true; trip.codeAt = svcNow(); trip.pickupSeen = false; saveTrip();
      text('contWatch', 'Waiting for your other device\u2026');
      text('contCode', res.data.code.slice(0, 3) + ' ' + res.data.code.slice(3));
      showQr(res.data.code);
      text('contCodeNote', 'Works once, until ' + tz(res.data.expiresAt) + '.');
      show('contNewCode', true);
      codeTimer = setTimeout(function () { text('contCode', '– – –'); showQr(null); text('contCodeNote', 'That code has expired.'); }, Math.max(0, res.data.expiresAt - svcNow()));
    });
  }
  // QR code (RJ, Dec 16): the same 6 digits as a link for the other device's
  // camera. It carries only the code, never the trip keys.
  function showQr(code) {
    var box = $('contQr');
    // The line on how to pick up shows whenever a code is out, with or without the square.
    show('contQrNote', !!code); show('contQrCam', false);
    if (!code || typeof qrcode !== 'function') { box.innerHTML = ''; show('contQr', false); return; }
    var url = location.origin + location.pathname + '#pick=' + code;
    var q = qrcode(0, 'M'); q.addData(url); q.make();
    box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
    show('contQr', true); show('contQrCam', true);
  }
  $('contBtn').onclick = function () {
    show('contBox', true); show('contBtn', false); getCode();
    setTimeout(function () { $('contBox').scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
  };
  $('contNewCode').onclick = getCode;

  // The other device: type the code, then pick up the trip.
  $('pickBtn').onclick = function () { show('pickBox', true); show('pickBtn', false); $('pickCode').focus(); };
  var picking = false;
  $('pickGo').onclick = function () {
    if (picking) return;
    var code = $('pickCode').value.replace(/\s+/g, '');
    if (!/^[0-9]{6}$/.test(code)) { setResult($('pickResult'), 'Type the 6 digits shown on your other device.', 'bad'); return; }
    picking = true; setResult($('pickResult'), 'Checking the code…', 'wait');
    Tracker.call('/v1/pickup', { code: code }).then(function (res) {
      picking = false;
      if (!res.ok) {
        setResult($('pickResult'), res.error === 'code' ? 'That code didn\'t work. Check the 6 digits, or get a new code (they last 10 minutes).'
          : res.error === 'slow' ? 'Too many tries. Wait 10 minutes, then try again.'
          : res.error === 'ended' ? 'That trip has already ended.'
          : res.error === 'network' ? 'No signal. Try again when you have signal.' : 'Something went wrong. Try again.', 'bad');
        return;
      }
      var hash = '#cont=' + encodeURIComponent(res.data.payload);
      var c = TripEvents.readHandover(hash);
      if (!c) { setResult($('pickResult'), 'Something went wrong. Get a new code and try again.', 'bad'); return; }
      if (c.dir !== DIR) {                       // the other direction's page: go there and carry on
        try { sessionStorage.setItem('cx:beta:pickGo', '1'); } catch (e) {}
        location.href = linkWith(c.dir) + hash; return;
      }
      // This page was built for its own route: if the trip's route differs, open it afresh with the trip (review I1).
      var want = c.routeIdOwn ? 'other' : (c.routeId || 'abaco'), have = ROUTE_OTHER ? 'other' : LR.id;
      if (c.type !== 'track' && (want !== have || ROUTE_MISSING)) {
        try { sessionStorage.setItem('cx:beta:pickGo', '1'); history.replaceState(null, '', linkWith(c.dir) + hash); } catch (e) {}
        location.reload(); return;
      }
      setResult($('pickResult'), '');
      handIn = c; showReady(); $('contInYes').click();
    });
  };
  if (pickFromQr) setTimeout(function () {
    if (trip && trip.status === 'underway') return;       // a trip already runs here
    show('pickBox', true); show('pickBtn', false); $('pickCode').value = pickFromQr.slice(0, 3) + ' ' + pickFromQr.slice(3);
    $('pickGo').click();
  }, 0);
  // Stop tracking here (RJ, Dec 16: it refused while anything was queued, and
  // a moving boat always has something queued). Stop GPS first so nothing new
  // is added, give saved updates up to 20 s to go, then stop either way: the
  // other device keeps the trip going.
  var handing = false;
  // Before the other device has picked up, ask first (review fix 1): stopping
  // here then leaves followers without the boat.
  $('contHand').onclick = function () {
    if (handing || !trip) return;
    if (!trip.pickupSeen) { show('handAskDialog', true); $('handAskKeep').focus(); return; }
    handOver();
  };
  $('handAskKeep').onclick = function () { show('handAskDialog', false); $('contHand').focus(); };
  $('handAskStop').onclick = function () { show('handAskDialog', false); handOver(); };
  function handOver() {
    if (handing) return;
    handing = true;
    stopGps(); releaseAwake();
    $('contHand').disabled = true;
    var until = Date.now() + 20e3;
    (function wait() {
      if (Queue.status().waiting && Date.now() < until) {
        setResult($('contResult'), 'Sending the last ' + Queue.status().waiting + ' update(s)…', 'wait');
        Queue.sendNow();
        setTimeout(wait, 1000);
        return;
      }
      handing = false; $('contHand').disabled = false; setResult($('contResult'), '');
      finishHandover();
    })();
  }
  function finishHandover() {
    store.remove('trip'); store.remove('trail'); Queue.clear(); if (typeof FineTrack !== 'undefined') FineTrack.clear();
    // The page was showing the old trip's route: open fresh on the route chosen now.
    if (routeStale()) { location.reload(); return; }
    trip = null; cur = null; readings = []; lastGood = null; arriveFirst = null; gateOpenNow = false; movingNow = false;
    if (map) map.clearBoat();
    show('contBox', false); show('contBtn', true);
    showReady();
    // Say so at the top, where it's seen (RJ, Dec 16: the old line was below the fold).
    var dev = /iPad/.test(navigator.userAgent) ? 'iPad' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : 'device';
    $('handedNote').querySelector('b').textContent = '\u2713 This ' + dev + ' stopped tracking.';
    show('handedNote', true);
    var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0;
    window.scrollTo(0, 0);
  };

  // On more than one device (RJ, Dec 16): "Stop sharing" ends the trip on every
  // device, so say so, and offer stopping only this one.
  function multiDevice() { return !!(trip && (trip.handoverShown || trip.continued)); }
  $('stopBtn').onclick = function () {
    var m = multiDevice();
    text('stopQ', m ? 'Stop sharing on every device?' : 'Stop sharing?');
    text('stopText', m ? 'This ends the trip everywhere, including your other device, and followers see that sharing stopped. To hand over instead, stop only this device.'
      : 'Your followers will no longer see the boat. To share again you would start a new trip.');
    text('stopYes', m ? 'End the trip everywhere' : 'Stop sharing');
    show('stopHere', m);
    show('stopDialog', true); $(m ? 'stopHere' : 'stopNo').focus();
  };
  $('stopHere').onclick = function () { show('stopDialog', false); $('contHand').click(); };
  // "I've arrived" (review a): does exactly what the I've arrived button does.
  $('stopArr').onclick = function () { show('stopDialog', false); $('arrBtn').click(); };

  // The trip's route from the tracker (routes step 5): a second device that picked up
  // a trip on one of the captain's own routes, or a route the other device changed.
  // The page then runs on it (rebuilt from the trip's copy). False when nothing changed.
  function adoptTrackerRoute(d) {
    if (!trip || trip.type === 'track' || trip.routePending || !d || !d.route) return false;
    var v = d.routeV || 1, r = d.route;
    if (!(trip.routeOther || v > (trip.routeV || 1))) return false;
    if (!Array.isArray(r.points) || r.points.length < 2) return false;
    var pts = r.points.map(function (p, i) { return { id: 'p' + (i + 1), name: p.name, lat: p.lat, lon: p.lon, stream: !!p.stream }; });
    var line = Array.isArray(r.line) && r.line.length >= 2 ? r.line : pts.map(function (p) { return [p.lat, p.lon]; });
    trip.routeCopy = { id: 'trk-' + v, name: String(r.name || (pts[0].name + ' to ' + pts[pts.length - 1].name)).slice(0, 60), points: pts, line: line };
    trip.routeId = trip.routeCopy.id; trip.routeOther = false; trip.routeV = v;
    if (v > 1 && typeof d.plannedArrival === 'number') trip.plannedArrival = d.plannedArrival;
    if (v > 1 && typeof d.overdueAt === 'number') trip.overdueAt = d.overdueAt;
    var last = pts[pts.length - 1], h = homePort();
    trip.endRule = TripEvents.destRule(last, h, TripMath.distNm); trip.endRule.r = TripEvents.ydToNm(circle());
    trip.newDest = null; trip.passedLast = false;
    saveTrip();
    location.reload();
    return true;
  }
  function readTrackerRoute() {
    if (!trip || trip.status !== 'underway') return;
    Tracker.call('/v1/read', { familyKey: trip.familyKey, after: 1e12 }).then(function (res) {
      if (res.ok) adoptTrackerRoute(res.data);
    });
  }
  if (trip && trip.status === 'underway' && trip.routeOther) setTimeout(readTrackerRoute, 0);
  // A trip that may run on two devices: notice when the other one ends it,
  // once a minute, so this one stops too instead of sharing into a closed trip.
  setInterval(function () {
    if (!multiDevice() || !trip || trip.status !== 'underway' || handing) return;
    var rb = { familyKey: trip.familyKey, after: 1e12 };
    if (!trip.routeOther && trip.routeV) rb.haveRoute = trip.routeV;   // the line only when it changed
    Tracker.call('/v1/read', rb).then(function (res) {
      if (!res.ok || !trip || trip.status !== 'underway') return;
      if (res.data && res.data.status === 'underway' && adoptTrackerRoute(res.data)) return;
      var st = res.data && res.data.status;
      if (st !== 'arrived' && st !== 'stopped') return;
      stopGps(); releaseAwake(); saveFine();
      trip.status = 'ended'; trip.endedHow = st; trip.endedAt = res.data.endedAt || svcNow(); trip.endedElsewhere = true;
      saveTrip(); Queue.clear();
      showEnded();
    });
  }, 60e3);
  // Any device running this trip notices when another device picks it up
  // (RJ, Dec 16: the pop-up must not depend on the code still being on screen
  // or the page not being reloaded). Every 3 s for 20 min after this device
  // showed a code; otherwise every 30 s while underway. Only new items are read.
  var lookingPick = false, lastPickLook = 0;
  function joinedAt() { return trip.joinedAt || trip.startedAt || 0; }
  setInterval(function () {
    if (lookingPick || handing || !trip || trip.status !== 'underway' || trip.pickupSeen) return;
    if (document.visibilityState === 'hidden') return;      // looks again as soon as the page is back
    var fast = trip.codeAt && svcNow() - trip.codeAt < 20 * MIN;
    if (!fast && Date.now() - lastPickLook < 30e3) return;
    lastPickLook = Date.now();
    lookingPick = true;
    Tracker.call('/v1/read', { familyKey: trip.familyKey, after: trip.seenSeq || 0 }).then(function (res) {
      lookingPick = false;
      if (!trip || trip.status !== 'underway') return;
      if (!res.ok || !res.data || !res.data.items) { if (fast) text('contWatch', 'No signal: still waiting for your other device.'); return; }
      if (fast) text('contWatch', 'Waiting for your other device… (checked ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) + ')');
      var found = false, since = Math.max(joinedAt() + 5000, trip.codeAt ? trip.codeAt - 2 * MIN : 0);
      res.data.items.forEach(function (it) {
        if (it.seq > (trip.seenSeq || 0)) trip.seenSeq = it.seq;
        if (it.kind === 'waypoint' && it.label === TripEvents.PICKED && it.t > since) found = true;
      });
      if (found) { closeTools(); trip.pickupSeen = true; text('contWatch', '✓ Your other device picked up the trip.'); show('tookDialog', true); $('tookStop').focus(); }
      saveTrip();
    });
  }, 3e3);
  $('tookStop').onclick = function () { show('tookDialog', false); $('contHand').click(); };
  $('tookKeep').onclick = function () { show('tookDialog', false); };
  $('stopNo').onclick = function () { show('stopDialog', false); };
  $('stopYes').onclick = function () { show('stopDialog', false); endTrip('stopped'); };

  function endTrip(how) {
    if (!trip || trip.status !== 'underway') return;
    var now = svcNow();
    trip.status = 'ended'; trip.endedAt = now; trip.endedHow = how; trip.pausedAt = null;
    trip.endId = QueueRules.eventId();
    saveTrip();
    stopGps();
    releaseAwake();
    saveFine();
    Queue.enqueue({ id: trip.endId, t: now, kind: 'ended', value: how },
      how === 'arrived' ? 'Trip ended, arrived' : 'Sharing stopped');
    showEnded();
  }

  // =====================================================================
  // Ended screen
  // =====================================================================
  function showEnded() {
    show('ready', false); show('live', false); show('ended', true);
    tripScreen(false);
    show('practiceTag', !!trip.practice);
    Queue.start(trip.tripKey);      // anything still waiting goes when there is signal
    // Into My Trips now, not at the next 30 s look: "Start a new trip" clears this one (Dec 28).
    // (When the page opens on an ended trip, mytrips.js loads later and does it itself.)
    try { if (typeof MyTrips !== 'undefined') MyTrips.capture(); } catch (e) {}
    renderEnded();
  }
  // The end time, with its date when it was not today (Batch 13: last week's trip read as today's).
  function endedWhen() {
    var d = new Date(trip.endedAt);
    return (d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ') + tz(trip.endedAt);
  }
  function renderEnded() {
    if (!trip || trip.status === 'underway') return;
    text('eHow', trip.endedHow === 'arrived'
      ? (trip.endRule && trip.endRule.kind === 'home' ? 'Arrived at your home port ' : 'Arrived at ' + LR.dest + ' ') + endedWhen() + '. Sharing has stopped.'
      : 'Sharing stopped at ' + endedWhen() + '.');
    if (trip.endedElsewhere) text('eHow', 'Your other device ended this trip at ' + endedWhen() + '. This one has stopped too.');
    var arrived = trip.endedHow === 'arrived';
    $('eIcon').textContent = arrived ? '\u2713' : '\u25A0';
    $('eIcon').className = 'endIcon' + (arrived ? '' : ' stop');
    text('eUnder', 'Underway ' + dur(trip.endedAt - since(trip)) + (trip.practice ? ' · practice run' : ''));
    var q = Queue.status();
    var el = $('eStatus');
    var row = (q.log || []).filter(function (r) { return r.id === trip.endId; })[0];
    if (q.waiting) {
      renderStatus(el, q);
      var d = document.createElement('div');
      d.textContent = trip.endedHow === 'arrived'
        ? 'Open this page when you have signal so your followers see you arrived.'
        : 'Open this page when you have signal so your followers see sharing has stopped.';
      el.insertBefore(d, el.firstChild);
      el.className = 'status wait';
    } else if (trip.deleted) {
      el.textContent = 'Deleted from the tracker. Your followers\' link no longer works.';
      el.className = 'status';
    } else {
      el.textContent = 'Your followers can see the trip has ended.' + (row && row.rt ? ' Received ' + t(row.rt) + '.' : '');
      el.className = 'status';
    }
    show('resumeBtn', TripEvents.canResume(trip, svcNow()));
    show('newBtn', !q.waiting);
    show('delBtn', !q.waiting && !trip.deleted);
  }
  // "Delete this trip from the tracker": only once everything has been delivered.
  $('delBtn').onclick = function () { show('delDialog', true); $('delNo').focus(); };
  $('delNo').onclick = function () { show('delDialog', false); };
  $('delYes').onclick = function () {
    show('delDialog', false);
    if (!trip || trip.deleted) return;
    $('delBtn').disabled = true;
    text('delBtn', 'Deleting…');
    setResult($('delResult'), '');
    Tracker.call('/v1/delete', { tripKey: trip.tripKey }).then(function (res) {
      $('delBtn').disabled = false;
      text('delBtn', 'Delete this trip from the tracker');
      if (res.ok || res.error === 'not_found') {
        trip.deleted = true;
        saveTrip();
        setResult($('delResult'), '');            // the status line says it was deleted
      } else {
        setResult($('delResult'), 'Couldn\'t delete. Try again with signal.', 'bad');
      }
      renderEnded();
    });
  };

  // "Not in yet? Resume sharing" (piece 4): for 10 minutes after an arrival.
  $('resumeBtn').onclick = function () {
    if (!TripEvents.canResume(trip, svcNow())) { renderEnded(); return; }
    var now = svcNow();
    trip.status = 'underway'; trip.endedAt = null; trip.endedHow = null; trip.needLeave = true;
    saveTrip();
    arriveFirst = null;
    Queue.enqueue({ id: QueueRules.eventId(), t: now, kind: 'resumed' }, 'Sharing resumed');
    showLive();
  };
  setInterval(function () { if (trip && trip.status === 'ended') show('resumeBtn', TripEvents.canResume(trip, svcNow())); }, 30e3);

  $('newBtn').onclick = function () {
    setResult($('delResult'), '');
    if (Queue.status().waiting) return;
    // R3: remember the old trip, so its link can point to the next one.
    // Never for a practice trip: its "replaced" note would go to the real tracker (review fix).
    if (trip && trip.status === 'ended' && !trip.deleted && !trip.practice && trip.endedAt && svcNow() - trip.endedAt < 2 * HOUR) {
      store.set('prevTrip', { tripKey: trip.tripKey, endedAt: trip.endedAt });
    }
    store.remove('trip'); store.remove('trail'); Queue.clear(); if (typeof FineTrack !== 'undefined') FineTrack.clear();
    // The page was showing the old trip's route: open fresh on the route chosen now (review I3).
    if (routeStale()) { location.reload(); return; }
    trip = null; cur = null; readings = []; lastGood = null; arriveFirst = null; gateOpenNow = false; movingNow = false;
    if (map) map.clearBoat();
    showReady();
  };
  // The old trip's "replaced" note waits in a small outbox until it lands
  // (so it still goes if there is no signal right now).
  function flushOutbox() {
    var box = store.get('outbox') || [];
    if (!box.length) return;
    var item = box[0];
    Tracker.call('/v1/add', { tripKey: item.tripKey, items: [item.item] }).then(function (res) {
      var keep = store.get('outbox') || [];
      if (res.ok || res.error === 'not_found' || res.error === 'bad_request') { keep = keep.filter(function (x) { return x.item.id !== item.item.id; }); store.set('outbox', keep); if (keep.length) flushOutbox(); }
    });
  }
  setInterval(flushOutbox, 60e3);
  setTimeout(flushOutbox, 3000);

  // =====================================================================
  // Keep the screen awake (copied from tracking.js)
  // =====================================================================
  var wakeLock = null, lastTick = Date.now(), pauseNote = '';
  var underway = function () { return !!trip && trip.status === 'underway'; };
  var awakeShown = '';
  function showAwake() {
    var el = $('awake');
    if (!underway()) return;
    var awake = !!(wakeLock && !wakeLock.released);
    var seen = store.get('lockNoteSeen');
    // The full note shows for the first minute of the trip, then one line (Batch 15).
    var mode = TripEvents.lockNoteMode(seen, awake, trip.tripKey, Date.now());
    var line = '<b>Keep this page open in front while sharing.</b>';
    var cls = 'note' + (mode === 'line' ? ' quiet' : awake ? ' ok' : ''), html;
    if (!prefs().keepAwake) {
      // Settings › Keep screen on is off (Batch 15): the captain chose it; say what it means.
      cls = 'note';
      html = '<b>Keep screen on is off</b> (Menu › Settings), so the screen may lock and pause sharing. ' + line;
    } else if (mode === 'line') html = line;
    else {
      html = awake ? '<b>✓ Screen will stay awake.</b> ' + line + ' Other apps or tabs pause it.'
        : '<b>' + WARN_ICON + ' The screen may lock.</b> Tap anywhere on this page, or set Settings › Display &amp; Brightness › Auto-Lock to Never. ' +
          line + ' Switching apps or tabs pauses it, even with the screen awake.';
      if (mode === 'full' && !(seen && typeof seen === 'object' && seen.trip === trip.tripKey)) store.set('lockNoteSeen', { at: Date.now(), trip: trip.tripKey });
    }
    // Only a change is written (the note is a status: screen readers read each change).
    var key = cls + '|' + html + '|' + pauseNote;
    if (key === awakeShown) return;
    awakeShown = key;
    el.className = cls;
    el.innerHTML = html;
    if (pauseNote) { var s = document.createElement('div'); s.textContent = pauseNote; el.appendChild(s); }
  }
  function keepAwake() {
    if (!prefs().keepAwake) { releaseAwake(); showAwake(); return; }
    try {
      if ('wakeLock' in navigator && (!wakeLock || wakeLock.released) && document.visibilityState === 'visible') {
        navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; w.addEventListener('release', showAwake); showAwake(); }, function () { wakeLock = null; showAwake(); });
      }
    } catch (e) { wakeLock = null; }
    showAwake();
  }
  function releaseAwake() { try { if (wakeLock && !wakeLock.released) wakeLock.release(); } catch (e) {} wakeLock = null; }
  function resumed(gap) {
    if (!underway()) return;
    if (gap > 6 * MIN) pauseNote = 'Sharing was paused for about ' + Math.round(gap / MIN) + ' min (page in the background or screen off). It\'s back on now.';
    keepAwake();
    askOnce();
  }
  document.addEventListener('click', function () { if (underway() && (!wakeLock || wakeLock.released)) keepAwake(); });
  // Keep screen on changed in Settings (a panel over Live, or another tab): hold or let go at once.
  window.addEventListener('storage', function (e) { if (e.key === 'cx:beta:prefs' && underway()) keepAwake(); });
  // Pause notes (piece 1): going to the background tells followers at once
  // ("#paused", best effort, skips the queue: a late copy would land after
  // "back"); coming back sends "#back" through the queue so it always lands.
  function sendPaused() {
    if (!underway()) return;
    var now = svcNow();
    trip.pausedAt = now; saveTrip();
    Tracker.sendNow('/v1/add', { tripKey: trip.tripKey, items: [{ id: QueueRules.eventId(), t: now, kind: 'waypoint', label: TripEvents.PAUSED }] });
  }
  function sendBack() {
    if (!underway() || !trip.pausedAt) return;
    var now = Math.max(svcNow(), trip.pausedAt + 1);
    trip.pausedAt = null; saveTrip();
    Queue.enqueue({ id: QueueRules.eventId(), t: now, kind: 'waypoint', label: TripEvents.BACK });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { sendPaused(); if (underway()) saveFine(); return; }
    if (document.visibilityState === 'visible') { sendBack(); var g = Date.now() - lastTick; lastTick = Date.now(); resumed(g); render(); }
  });
  setInterval(function () {
    var now = Date.now(), g = now - lastTick; lastTick = now;
    if (!underway()) return;
    if (g > 2 * MIN) { resumed(g); return; }
    if (document.visibilityState === 'visible' && (!wakeLock || wakeLock.released)) keepAwake();
    else showAwake();                  // the full note folds to one line after the first minute
    if (now - lastAny > ASK_GPS_MS && now - lastAsk > ASK_GPS_MS) askOnce();
    render();
  }, 30e3);
  // Keep the clock and "No GPS" line fresh between readings.
  setInterval(function () { if (underway() && !trip.practice) render(); }, 10e3);

  // ---- First screen ----
  if (!trip || (handIn && trip.status !== 'underway')) showReady();
  else if (trip.status === 'underway') showLive();
  else showEnded();
})();
