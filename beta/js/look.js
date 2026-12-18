// ---------- The look: Auto, Dark, Night or Light (F11, F16; Night: Batch 6b, Dec 18) ----------
// Loaded in <head> of every captain page, right after js/sun.js and before
// anything draws, so the page never flashes the wrong look.
// Menu > Look saves the choice on this phone as cx:beta:look:
//   "auto"  (the default): Dark by day, Night from sunset to sunrise where the boat is;
//   "dark", "night" or "light": always that look.
// The phone's own light/dark setting no longer decides anything on captain pages.
// The look goes on <html> as data-look="dark" | "night" | "light" (css/look.css),
// with Safari's bar colour (theme-color) and color-scheme to match.
// Where the boat is, for Auto (worked out on this phone, nothing sent; js/sun.js):
//   the boat's last shared position during a trip on Live (cx:beta:trail), else
//   where the trip started; else the start of the route chosen in Setup; else the
//   home port; else West Palm Beach. Checked again every 5 minutes and whenever the
//   page comes back to the front, and the look changes without a reload.
// The family tracking page does not load this (it follows the follower's phone).
// Undo: put back the previous look.js and menu.html (Auto then follows the phone again).
var CXLookRules = (function () {
  var SunRef = typeof Sun !== 'undefined' ? Sun : (typeof require === 'function' ? require('./sun.js') : null);
  var WEST_PALM = { lat: 26.7153, lon: -80.0534 };
  var ABACO_START = { lat: 26.7722, lon: -80.0301 };   // Palm Beach Inlet (settings.js; the only ready preset)
  var LOOKS = ['auto', 'dark', 'night', 'light'];

  function norm(v) { return v === 'dark' || v === 'night' || v === 'light' ? v : 'auto'; }
  function good(p) {
    return !!p && typeof p.lat === 'number' && typeof p.lon === 'number' && isFinite(p.lat) && isFinite(p.lon) &&
      Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  }
  function at(p, from) { return { lat: p.lat, lon: p.lon, from: from }; }

  // get(name) gives what is saved under cx:beta:<name> (parsed), or null.
  function place(get) {
    var trip = get('trip');
    if (trip && trip.status === 'underway') {
      var trail = get('trail');
      if (Array.isArray(trail) && trail.length && good(trail[trail.length - 1])) return at(trail[trail.length - 1], 'boat');
      if (good(trip.startPoint)) return at(trip.startPoint, 'boat');
    }
    var s = get('setup');
    if (s && typeof s === 'object' && s.route && s.route.id) {
      var mine = s.route.id === 'mine' && s.myRoute && Array.isArray(s.myRoute.points) ? s.myRoute.points[0] : null;
      return good(mine) ? at(mine, 'route') : at(ABACO_START, 'route');   // routes.js: anything else falls back to Abaco
    }
    var hp = get('homeport');
    if (good(hp)) return at(hp, 'home');
    return at(WEST_PALM, 'default');
  }

  // The look to show: the saved choice, or for Auto, Dark by day and Night after sunset.
  function pick(setting, nowMs, where) {
    var v = norm(setting);
    if (v !== 'auto') return v;
    var p = good(where) ? where : WEST_PALM;
    return SunRef && SunRef.isDark(nowMs, p.lat, p.lon) ? 'night' : 'dark';
  }

  return { norm: norm, place: place, pick: pick, LOOKS: LOOKS, WEST_PALM: WEST_PALM };
})();
if (typeof module !== 'undefined') module.exports = CXLookRules;

(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var R = CXLookRules, KEY = 'cx:beta:look', CHECK_MS = 5 * 60e3;
  var BG = { light: '#F4F7F8', dark: '#0B1A26', night: '#000000' };
  var NAMES = { dark: 'Dark', night: 'Night', light: 'Light' };
  function read(name) {
    try { var raw = localStorage.getItem('cx:beta:' + name); return raw === null ? null : JSON.parse(raw); }
    catch (e) { return null; }
  }
  function saved() {
    try { return R.norm(localStorage.getItem(KEY)); } catch (e) { return 'auto'; }
  }
  function meta(name, value) {
    var m = document.querySelector('meta[name="' + name + '"]');
    if (!m) { m = document.createElement('meta'); m.setAttribute('name', name); document.head.appendChild(m); }
    if (m.getAttribute('content') !== value) m.setAttribute('content', value);
  }
  var shown = null;
  function apply() {
    var now = R.pick(saved(), Date.now(), R.place(read)), de = document.documentElement;
    if (de.getAttribute('data-look') !== now) de.setAttribute('data-look', now);
    meta('theme-color', BG[now]);
    meta('color-scheme', now === 'light' ? 'light' : 'dark');
    if (shown !== now) {
      shown = now;
      try { window.dispatchEvent(new CustomEvent('cx:look', { detail: now })); } catch (e) {}
    }
    return now;
  }
  apply();
  setInterval(apply, CHECK_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) apply(); });
  // Another page (or the Menu panel over Live) changed it, or a trip moved the boat.
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === 'cx:beta:trail' || e.key === 'cx:beta:trip') apply(); });
  window.addEventListener('pageshow', apply);

  // Menu > Look: Auto / Dark / Night / Light (only menu.html has #lookSeg).
  // Works like a set of radio buttons: one tab stop (the chosen one); the arrow keys move and choose.
  function wire() {
    var seg = document.getElementById('lookSeg');
    if (!seg) return;
    var bs = seg.querySelectorAll('button[data-look]'), note = document.getElementById('lookNow');
    function draw() {
      var v = saved();
      for (var i = 0; i < bs.length; i++) {
        var on = bs[i].getAttribute('data-look') === v;
        bs[i].setAttribute('aria-checked', on ? 'true' : 'false');
        bs[i].setAttribute('tabindex', on ? '0' : '-1');
        bs[i].className = on ? 'on' : '';
      }
      if (note) note.textContent = v === 'auto' ? 'Now: ' + NAMES[apply()] + '.' : '';
    }
    function choose(b) { window.CXLook.set(b.getAttribute('data-look')); draw(); }
    for (var i = 0; i < bs.length; i++) {
      bs[i].addEventListener('click', function () { choose(this); });
    }
    seg.addEventListener('keydown', function (e) {
      var k = e.key, at = -1, n = bs.length, to;
      for (var i = 0; i < n; i++) if (bs[i] === document.activeElement) at = i;
      if (at < 0) return;
      if (k === 'ArrowRight' || k === 'ArrowDown') to = (at + 1) % n;
      else if (k === 'ArrowLeft' || k === 'ArrowUp') to = (at + n - 1) % n;
      else if (k === 'Home') to = 0;
      else if (k === 'End') to = n - 1;
      else return;
      e.preventDefault();
      choose(bs[to]);
      bs[to].focus();
    });
    draw();
    window.addEventListener('storage', function (e) { if (e.key === KEY) draw(); });
    window.addEventListener('pageshow', draw);   // back to Menu from another page (iPhone keeps it in memory)
    window.addEventListener('cx:look', draw);    // Auto changed at sunset or sunrise
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  window.CXLook = {
    get: saved,
    now: function () { return shown; },
    refresh: apply,
    set: function (v) {
      try { localStorage.setItem(KEY, R.norm(v)); } catch (e) {}
      return apply();
    }
  };
})();
