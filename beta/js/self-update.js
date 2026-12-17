// ---------- Open pages pick up new versions by themselves (F10) ----------
// A page left open (the tracking page on a follower's phone, or a captain
// page) used to keep the old app until someone reloaded it by hand. Now it
// asks the site for version.json (a few bytes, no personal data) every
// 5 minutes and whenever the page comes back to the front. When the version
// there is different from the one this page opened with, the page reloads
// itself at the next quiet moment, at the same scroll position.
// - Quiet moment: the page is in the background, or nobody has touched,
//   typed or scrolled for 60 seconds.
// - Never while: the overdue notice shows, a trip is underway on this page
//   (the Live screen shows one line instead and loads the new version after
//   the trip), a text field has focus, a pop-up or sheet is open, or the
//   tracking page shows a held (last known) position.
// - Captain pages (saved for no signal): it first waits until the phone has
//   saved the new version, so the page still opens with no signal.
// Not loaded on the two test pages' own runs and does nothing inside a panel
// over the Live screen (the Live page around it decides).
// Undo: remove the <script src="js/self-update.js"> lines and this file.
var SelfUpdate = (function () {
  'use strict';
  // s: { newer, saving, overdueShowing, underway, typing, dialogOpen,
  //      heldPosition, recentTouch, hidden } (all true/false)
  function mayReload(s) {
    if (!s || !s.newer || s.saving) return false;
    if (s.overdueShowing || s.underway || s.typing || s.dialogOpen || s.heldPosition) return false;
    // A touch in the last 60 s waits, unless the person has since left the page.
    if (s.recentTouch && !s.hidden) return false;
    return true;
  }
  return { mayReload: mayReload, CHECK_MS: 5 * 60e3, IDLE_MS: 60e3, LIVE_LINE: 'A new version is ready. It loads after this trip.' };
})();

if (typeof window !== 'undefined' && typeof document !== 'undefined') (function () {
  'use strict';
  if (window.self !== window.top) return;                               // a panel over Live
  if (/\/(tracker-test|trip-test)\.html$/.test(location.pathname)) return; // test pages
  if (!window.fetch) return;
  // Shorter timers only for the screen checks (beta/test/screens.js); never set by the app.
  var T = window.__selfUpdateTest || {};
  var CHECK_MS = T.checkMs || SelfUpdate.CHECK_MS, IDLE_MS = T.idleMs || SelfUpdate.IDLE_MS;
  var TICK_MS = T.tickMs || 5e3, SAVE_WAIT_MS = T.saveWaitMs || 10 * 60e3;
  var $ = function (id) { return document.getElementById(id); };
  var isLive = /\/live\.html$/.test(location.pathname);
  var isFamily = /\/family\.html$/.test(location.pathname);
  var SCROLL_KEY = 'cx:beta:scroll:' + location.pathname;
  // Where the page was scrolled to, kept only across the reload. Captain pages
  // use this tab's session storage; the tracking page saves nothing on the
  // follower's phone, so it keeps the number in the tab's own history entry.
  function takeScroll() {
    var v = null;
    try {
      if (isFamily) {
        var hs = history.state;
        if (hs && hs.cxScroll != null) {
          v = hs.cxScroll;
          var rest = {}; for (var k in hs) if (k !== 'cxScroll') rest[k] = hs[k];
          history.replaceState(rest, '');
        }
      } else { v = sessionStorage.getItem(SCROLL_KEY); sessionStorage.removeItem(SCROLL_KEY); }
    } catch (e) {}
    return v;
  }
  function keepScroll(top) {
    try {
      if (isFamily) {
        var st = {}, hs = history.state || {};
        for (var k in hs) st[k] = hs[k];
        st.cxScroll = top;
        history.replaceState(st, '');
      } else sessionStorage.setItem(SCROLL_KEY, String(top));
    } catch (e) {}
  }

  // ---- The scroll area: #scroller on framed pages, else the window ----
  function scrollBox() { return $('scroller') || document.scrollingElement || document.documentElement; }

  // ---- Back at the same place after a reload (once) ----
  var lastTouch = Date.now(), lastInput = 0;   // lastInput: a finger or key, not a scroll
  (function restore() {
    var want = null;
    want = takeScroll();
    want = want == null ? NaN : Number(want);
    if (!(want > 0)) return;
    var tries = 0;
    // The page fills in over a moment (forecast, map), so try a few times,
    // and stop as soon as the person moves the page themselves.
    (function again() {
      if (lastInput) return;
      var el = scrollBox();
      el.scrollTop = want;
      if (Math.abs(el.scrollTop - want) > 2 && ++tries < 12) setTimeout(again, 250);
    })();
    window.addEventListener('load', function () { if (!lastInput) scrollBox().scrollTop = want; });
  })();

  // ---- Activity ----
  function touched() { lastTouch = lastInput = Date.now(); }
  ['touchstart', 'pointerdown', 'keydown', 'wheel', 'input'].forEach(function (ev) {
    document.addEventListener(ev, touched, { capture: true, passive: true });
  });
  // Scrolling inside #scroller does not bubble, so listen while it passes down.
  document.addEventListener('scroll', function () { lastTouch = Date.now(); }, { capture: true, passive: true });

  // ---- What the page is showing ----
  function shown(el) { return !!el && !el.hidden && el.getClientRects().length > 0; }
  function anyShown(sel) {
    var l = document.querySelectorAll(sel);
    for (var i = 0; i < l.length; i++) if (shown(l[i])) return true;
    return false;
  }
  function typing() {
    var el = document.activeElement;
    if (!el || el === document.body) return false;
    var t = el.tagName;
    if (t === 'TEXTAREA' || t === 'SELECT') return !el.readOnly;
    if (t === 'INPUT') return !el.readOnly && !/^(checkbox|radio|button|submit|reset|range|image|file|color|hidden)$/i.test(el.type);
    return !!el.isContentEditable;
  }
  function underway() {
    if (!isLive) return false;
    try {
      var tr = JSON.parse(localStorage.getItem('cx:beta:trip') || 'null');
      if (tr && tr.status === 'underway') return true;
    } catch (e) {}
    return shown($('live'));
  }
  function state() {
    return {
      newer: !!newVer,
      saving: !!newVer && !saved,
      overdueShowing: shown($('odAlert')),
      underway: underway(),
      typing: typing(),
      dialogOpen: anyShown('dialog[open], .dialog:not([hidden]), #adjPanel:not([hidden])'),
      heldPosition: isFamily && shown($('amber')),   // "not sharing right now / last position …"
      recentTouch: Date.now() - lastTouch < IDLE_MS,
      hidden: document.visibilityState === 'hidden'
    };
  }

  // ---- Versions ----
  var base = null, newVer = null, saved = false, savingSince = 0, askedAt = 0, reloading = false;
  function fetchVersion() {
    return fetch('version.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return d && typeof d.version === 'string' ? d.version : null; })
      .catch(function () { return null; });
  }
  // The version a service worker holds (captain pages): the copy this page
  // came from when it opened with no signal.
  var sw = ('serviceWorker' in navigator) ? navigator.serviceWorker : null;
  var waiting = [];
  if (sw) {
    sw.addEventListener('message', function (e) {
      var v = e.data && e.data.version;
      if (!v) return;
      var w = waiting; waiting = [];
      w.forEach(function (f) { f(v); });
    });
    if (sw.startMessages) sw.startMessages();
  }
  function workerVersion(worker) {
    return new Promise(function (resolve) {
      if (!worker) { resolve(null); return; }
      var done = false, f = function (v) { if (!done) { done = true; resolve(v); } };
      waiting.push(f);
      setTimeout(function () { f(null); }, 3000);
      try { worker.postMessage('version'); } catch (e) { f(null); }
    });
  }

  // Captain pages: the new version is saved for no signal once the phone's
  // active service worker is the new one (it saves every file before it
  // takes over). No service worker (the tracking page): nothing to wait for.
  function checkSaved() {
    if (saved || !newVer) return Promise.resolve();
    if (!sw || !sw.controller) { saved = true; return Promise.resolve(); }
    if (Date.now() - savingSince > SAVE_WAIT_MS) { saved = true; return Promise.resolve(); }   // don't stay stale for ever
    return sw.getRegistration().then(function (reg) {
      if (!reg) { saved = true; return; }
      return workerVersion(reg.active).then(function (v) {
        if (v === newVer) { saved = true; return; }
        // Ask for the new worker now and then (not on every tick).
        if (!reg.installing && !reg.waiting && Date.now() - askedAt > 30e3) { askedAt = Date.now(); return reg.update().catch(function () {}); }
      });
    }).catch(function () {});
  }

  function check() {
    if (reloading) return Promise.resolve();
    return fetchVersion().then(function (v) {
      if (!v) return;
      if (!base) { base = v; return; }
      if (v !== base && v !== newVer) { newVer = v; saved = false; savingSince = Date.now(); }
      return checkSaved();
    }).then(decide);
  }

  // ---- Live: one line during a trip (RJ, Dec 17) ----
  function liveLine(on) {
    if (!isLive) return;
    var el = $('suNote');
    if (!on) { if (el) el.hidden = true; return; }
    if (!el) {
      var box = $('tripStatus');
      if (!box) return;
      el = document.createElement('div');
      el.className = 'tsLine'; el.id = 'suNote'; el.setAttribute('role', 'status');
      el.textContent = SelfUpdate.LIVE_LINE;
      var st = $('status');
      box.insertBefore(el, st && st.parentNode === box ? st : null);
    }
    el.hidden = false;
  }

  function decide() {
    if (reloading || !newVer) return;
    var s = state();
    liveLine(s.underway);
    if (!SelfUpdate.mayReload(s)) return;
    reloading = true;
    var top = Math.round(scrollBox().scrollTop || 0);
    if (top > 0) keepScroll(top);
    location.reload();
  }

  // ---- Start: the version this page opened with ----
  fetchVersion().then(function (v) {
    if (v) { base = v; return; }
    // No signal: the page came from the saved copy, so that is its version.
    if (sw && sw.controller) return workerVersion(sw.controller).then(function (w) { if (w && !base) base = w; });
  });
  setInterval(check, CHECK_MS);
  setInterval(function () { if (newVer) { if (!saved) checkSaved().then(decide); else decide(); } }, TICK_MS);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') check(); else decide();
  });
  // For the screen checks only.
  SelfUpdate._state = function () { return { base: base, newVer: newVer, saved: saved, s: state() }; };
  SelfUpdate._check = check;
})();

if (typeof module !== 'undefined') module.exports = SelfUpdate;
