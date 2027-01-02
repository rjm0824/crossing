// ---------- Live: swipe between Live and Route weather (Batch 9) ----------
// The area below the map holds two views: Live (the numbers and Trip tools,
// shown first on every trip) and Route weather (hour by hour for the rest of the
// route from the boat). On a phone one shows at a time: swipe sideways in this
// area, tap a tab, or use the arrow keys on a tab. The map never swipes: a finger
// on it moves the map. From 760 px wide both show side by side. Nothing is saved:
// each trip opens on Live. live.js hands over the boat's position and speed
// (CXViews.update) and resets the views for a new trip (CXViews.reset).
// The forecast is the Plan page's own (forecast.js), for the Live route (settings.js),
// saved on the phone under cx:beta:lastfc so it still shows with no signal.
// Planning aid, not for navigation. The captain decides.
(function () {
  'use strict';
  var box = document.getElementById('views');
  if (!box || window.self !== window.top) return;
  var el = function (id) { return document.getElementById(id); };
  var tabs = [el('vtLive'), el('vtWx')], panes = [el('vpLive'), el('vpWx')];
  var win = el('viewWin'), track = el('viewTrack'), dots = box.querySelectorAll('.vDots i');
  var wideMq = window.matchMedia('(min-width: 760px)');
  var calmMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var idx = 0, offTimer = null;

  function wide() { return wideMq.matches; }
  function fitHeight() { win.style.height = wide() ? '' : panes[idx].offsetHeight + 'px'; }
  function hideOthers() {
    panes.forEach(function (p, i) { p.classList.toggle('off', !wide() && i !== idx); });
  }
  // fromUser: a tap, key or swipe (not the page setting itself up), so the forecast may be fetched now.
  function choose(i, focus, fromUser) {
    i = Math.max(0, Math.min(tabs.length - 1, i));
    idx = i;
    tabs.forEach(function (t, k) {
      t.setAttribute('aria-selected', k === i ? 'true' : 'false');
      t.setAttribute('tabindex', k === i ? '0' : '-1');
      dots[k].classList.toggle('on', k === i);
    });
    // Both stay visible while sliding; the other one hides once it is out of sight.
    panes.forEach(function (p) { p.classList.remove('off'); });
    track.style.transition = '';
    track.style.transform = wide() ? '' : 'translateX(' + (-100 * i) + '%)';
    clearTimeout(offTimer);
    offTimer = setTimeout(hideOthers, calmMq.matches ? 0 : 280);
    fitHeight();
    if (focus) tabs[i].focus();
    if (weatherShows()) { if (fromUser) getForecast(false); draw(); }
    // live.js fits the map to the room left (the tab row's place does not change).
    try { window.dispatchEvent(new Event('cx:views')); } catch (e) {}
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { choose(i, false, true); });
    t.addEventListener('keydown', function (e) {
      var k = e.key, to = k === 'ArrowRight' ? idx + 1 : k === 'ArrowLeft' ? idx - 1 : k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : null;
      if (to === null) return;
      e.preventDefault();
      choose(to, true, true);
    });
  });

  // Wide screens: no tabs, both panes are plain labelled areas side by side.
  function layout() {
    var w = wide();
    panes.forEach(function (p, i) {
      if (w) { p.setAttribute('role', 'region'); p.setAttribute('aria-label', tabs[i].textContent); p.removeAttribute('aria-labelledby'); }
      else { p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', tabs[i].id); p.removeAttribute('aria-label'); }
    });
    choose(w ? 0 : idx);
  }
  if (wideMq.addEventListener) wideMq.addEventListener('change', layout); else if (wideMq.addListener) wideMq.addListener(layout);
  if (window.ResizeObserver) { var ro = new ResizeObserver(fitHeight); panes.forEach(function (p) { ro.observe(p); }); }
  window.addEventListener('resize', fitHeight);

  // ---- Swipe: one finger, mostly sideways, in this area only (the map is outside it) ----
  // A touch that starts within 24 px of either screen edge is left to the phone's own
  // Back and Forward gestures (the tabs still work there).
  var EDGE_PX = 24;
  var x0 = null, y0 = 0, dx = 0, side = null;
  win.addEventListener('touchstart', function (e) {
    x0 = null;
    if (wide() || e.touches.length !== 1) return;
    var x = e.touches[0].clientX, w = window.innerWidth || document.documentElement.clientWidth;
    if (x < EDGE_PX || x > w - EDGE_PX) return;
    x0 = x; y0 = e.touches[0].clientY; dx = 0; side = null;
  }, { passive: true });
  win.addEventListener('touchmove', function (e) {
    if (x0 === null || e.touches.length !== 1) return;
    dx = e.touches[0].clientX - x0;
    var dy = e.touches[0].clientY - y0;
    if (side === null && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) side = Math.abs(dx) > Math.abs(dy);
    if (!side) return;
    // The views follow the finger (slower past either end).
    var edge = (idx === 0 && dx > 0) || (idx === tabs.length - 1 && dx < 0);
    panes.forEach(function (p) { p.classList.remove('off'); });
    track.style.transition = 'none';
    track.style.transform = 'translateX(calc(' + (-100 * idx) + '% + ' + Math.round(edge ? dx / 3 : dx) + 'px))';
  }, { passive: true });
  function swipeEnd() {
    if (x0 === null) return;
    var sideways = side;
    x0 = null; side = null;
    if (!sideways) return;                      // a tap or an up-and-down scroll: nothing to do
    choose(Math.abs(dx) > 50 ? (dx < 0 ? idx + 1 : idx - 1) : idx, false, true);
    // Focus left inside the view that is now hidden goes to the chosen tab.
    var a = document.activeElement;
    if (a && a !== document.body && !panes[idx].contains(a) && panes.some(function (p) { return p.contains(a); })) tabs[idx].focus();
  }
  win.addEventListener('touchend', swipeEnd);
  win.addEventListener('touchcancel', swipeEnd);

  // ---- Route weather ----
  var CRUISE = typeof CRUISE_KT !== 'undefined' ? CRUISE_KT : 26;
  var state = { pos: null, sog: null, cruise: CRUISE, trip: null };
  var fcInfo = null, loading = false, triedAt = 0, lastHtml = null, failWhy = null;
  var REFRESH_MS = 60 * 60e3;
  // The longest wait for the forecast service (the checks shorten it through window.__viewsTest).
  function waitMs() { return (window.__viewsTest && window.__viewsTest.waitMs) || 20e3; }
  function weatherShows() { return wide() || idx === 1; }
  // Times in the app's own time zone (settings.js TZ), as Live's other lines; the "from" line says ET.
  var ZONE = typeof TZ !== 'undefined' ? TZ : 'America/New_York';
  function time(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: ZONE }); }
  function timeEt(ms) { return time(ms) + ' ET'; }
  function readSetup() { try { return JSON.parse(localStorage.getItem('cx:beta:setup') || 'null'); } catch (e) { return null; } }
  function crossing() { var tr = state.trip; return !!(tr && tr.status === 'underway' && tr.type !== 'track'); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function setText(id, s) { if (el(id).textContent !== s) el(id).textContent = s; }

  // The forecast saved on this phone for the Live route (forecast.js's own key and shape),
  // for when the forecast service hangs: forecast.js only falls back to it on an error.
  function useSaved() {
    if (typeof savedForecast !== 'function') return false;
    var pts = RT.wp.concat(RT.abaco ? [INSIDE, WHALE] : []);
    var lat = pts.map(function (p) { return p.lat; }).join(','), lon = pts.map(function (p) { return p.lon; }).join(',');
    var sv = savedForecast((RT.id || 'abaco') + (HOME ? ':home:' : ':over:') + lat + '/' + lon);
    if (!sv) return false;
    var mA = Array.isArray(sv.m) ? sv.m : [sv.m], wA = Array.isArray(sv.w) ? sv.w : [sv.w];
    var idxOf = function (a) { var o = {}; a.hourly.time.forEach(function (t, i) { o[t] = i; }); return o; };
    var all = pts.map(function (p, i) { return { p: p, m: mA[i], w: wA[i], mi: idxOf(mA[i]), wi: idxOf(wA[i]) }; });
    var n = RT.wp.length;
    FC = { route: all.slice(0, n), inside: RT.abaco ? all[n] : null, whale: RT.abaco ? all[n + 1] : null, daily: wA[0].daily };
    fcInfo = { at: sv.at, saved: true };
    return true;
  }
  // Only during a crossing on a route (not Just tracking, not before or after a trip).
  // Waits at most waitMs() (20 s): then the saved copy (or what is already here) shows, with the button to try again.
  function getForecast(force) {
    if (loading || typeof loadForecast !== 'function' || !crossing()) return;
    if (!force && triedAt && Date.now() - triedAt < (fcInfo ? REFRESH_MS : 5 * 60e3)) return;
    // The Live route (settings.js), in forecast.js's shape: the same saved copy as the Plan page.
    if (typeof RT === 'undefined') window.RT = { id: 'abaco', abaco: true, wp: WP };
    FC_USE_SAVED = true;
    loading = true; draw();
    var done = false;
    function end() { loading = false; triedAt = Date.now(); draw(); }
    var timer = setTimeout(function () {
      if (done) return;
      done = true; failWhy = 'server';
      try {
        if (fcInfo) { if (!fcInfo.saved) fcInfo = { at: fcInfo.at, saved: true }; }
        else useSaved();
      } catch (e) {}
      end();
    }, waitMs());
    loadForecast().then(function () {
      clearTimeout(timer);
      fcInfo = { at: FC_SAVED_AT || Date.now(), saved: !!FC_SAVED_AT };   // a late answer still counts
      failWhy = null;
      if (!done) { done = true; end(); } else draw();
    }, function (e) {
      clearTimeout(timer);
      if (done) return;
      done = true;
      // An answer with an error code (busy, too many asks) is not a lack of signal.
      failWhy = e && /^\d{3} /.test(e.message || '') && navigator.onLine !== false ? 'server' : 'signal';
      if (fcInfo && !fcInfo.saved) fcInfo = { at: fcInfo.at, saved: true };   // the one already here is now the newest
      end();
    });
  }
  el('rwAgain').addEventListener('click', function () { getForecast(true); });

  function rowHtml(r, L) {
    var v = fcInfo && typeof FC !== 'undefined' && FC && FC.route[r.i] ? at(FC.route[r.i], hourKey(new Date(r.t))) : null;
    var lv = v ? RouteWeather.levelOf(v, r, L) : { lv: -1 };
    // Only part of the forecast is missing: no call for this point, but show what there is.
    var part = !!v && ['seas', 'wind'].indexOf(TripMath.missingPart(v)) >= 0;
    var top = '<div class="rwTop"><span class="rwName">' + esc(r.name) + '</span>' +
      (lv.lv >= 0 ? '<span class="lv ' + RouteWeather.LV[lv.lv] + '">' + RouteWeather.WORD[lv.lv] + '</span>' : part ? '<span class="lv na">No data</span>' : '') + '</div>';
    var when = '<div class="rwSmall">Pass about ' + time(r.t) + ' · ' + (r.nm < 10 ? Math.round(r.nm * 10) / 10 : Math.round(r.nm)) + ' nm ahead</div>';
    var wx;
    if (lv.lv < 0 && !part) wx = '<div class="rwSmall">' + (fcInfo ? 'No forecast for that hour.' : 'No forecast yet.') + '</div>';
    else {
      var seas = v.wave == null ? 'Seas –' : 'Seas ' + v.wave.toFixed(1) + ' ft' + (v.per == null ? '' : ', ' + Math.round(v.per) + ' s');
      var wind = v.wind == null ? 'Wind –' : 'Wind ' + Math.round(v.wind) + ' kt ' + dirName(v.dir) + (v.gust == null ? '' : ', gusts ' + Math.round(v.gust));
      wx = '<div><span class="' + lv.seas + '">' + seas + '</span> · <span class="' + lv.wind + '">' + wind + '</span></div>';
    }
    // Rounded (to the minute and 0.1 nm) so the list is only rebuilt when something shown changes:
    // a screen reader keeps its place.
    return '<li data-t="' + Math.round(r.t / 60e3) * 60e3 + '" data-nm="' + Math.round(r.nm * 10) / 10 + '">' + top + when + wx + '</li>';
  }

  function draw() {
    var tr = state.trip;
    if (!tr || !weatherShows()) return;
    var head, rows = [];
    if (tr.type === 'track') {
      head = 'Route weather is for a crossing on a route. This trip is Just tracking, so there are no route points.';
    } else {
      var sp = RouteWeather.speedFor(state.sog, state.cruise), kt = Math.round(sp.kt) + ' kt';
      head = !sp.atCruise ? 'For the rest of the route, at your current speed (' + kt + ').'
        : state.sog == null ? 'No speed yet, so times use your cruise speed (' + kt + ').'
        : 'You\'re stopped right now (under ' + RouteWeather.MOVING_KT + ' kt), so times use your cruise speed (' + kt + ').';
      // The trip's own route (routes step 2: live.js sets RT); Abaco's points otherwise.
      var pts = (typeof RT !== 'undefined' && RT.wp ? RT.wp : WP).map(function (p) { return { id: p.id, name: p.name, lat: p.lat, lon: p.lon, ocean: !!p.ocean }; });
      rows = tr.passedLast ? [] : RouteWeather.withTimes(RouteWeather.ahead(state.pos, pts), Date.now(), sp.kt);
      if (!rows.length) head = 'You are past the last point of the route: nothing left to show.';
      else if (tr.newDest) head += ' These are the planned route\'s points (you changed the destination).';
    }
    setText('rwHead', head);
    setText('rwFrom', tr.type === 'track' ? '' : (loading || !triedAt) && !fcInfo ? 'Getting the forecast…' : RouteWeather.fromLine(fcInfo, timeEt, failWhy));
    el('rwFrom').hidden = tr.type === 'track';
    el('rwAgain').hidden = tr.type === 'track' || loading;
    var L = RouteWeather.limits(readSetup());
    var html = rows.map(function (r) { return rowHtml(r, L); }).join('');
    if (html !== lastHtml) { el('rwList').innerHTML = html; lastHtml = html; }
  }

  window.CXViews = {
    // A new trip on this page opens on Live (the view is not remembered).
    reset: function () { choose(0); },
    // Called by live.js on every render; the only place the forecast is fetched without a tap.
    update: function (o) {
      // Times at the captain's saved cruise speed (My Boat), as the Plan page; else live.js's.
      state = { pos: o.pos || null, sog: o.sog, cruise: RouteWeather.cruiseKt(readSetup(), o.cruise || CRUISE), trip: o.trip || null };
      if (weatherShows()) { getForecast(false); draw(); }
    }
  };
  layout();
})();
