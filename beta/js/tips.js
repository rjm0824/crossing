// ---------- One-at-a-time tips (Batch 6, RJ Dec 18) ----------
// One small tip with an arrow pointing at the real button, the first time a
// person reaches each place: Plan (the call), Live Start (Start trip), Live
// during a trip (the bottom bar) and the Family tab (the tracking link).
// Each has "Got it"; never chained: at most one tip per page visit, the next
// waits for a later visit. Research (NN/g): one just-in-time tip on the real
// screen helps; up-front tutorials and chained tips don't.
// A tip counts as seen only when dismissed (Got it, Escape, a tap outside): if the
// page is closed with it open, or an overdue notice closes it, it shows again later.
// Never on the family tracking page (family.html doesn't load this file) and
// never inside a panel over Live. Seen tips are saved on this phone as one
// list, cx:beta:tipsSeen; Menu > Show tips again clears it.
// API: Tips.show(id, target, text[, opts]) with a CSS selector or element;
// Tips.close(); Tips.reset(); Tips.nextFor(place, seen, state) (pure, tested in Node).
// Undo: delete this file and css/tips.css, their tags on index, live,
// family-tab and menu, the Menu row, and the .cxtip line in self-update.js.
var Tips = (function () {
  'use strict';
  var KEY = 'cx:beta:tipsSeen';
  var LIST = [
    { id: 'plan-call', place: 'plan', target: '#call .badge',
      text: 'This is the call for the selected day and time. It\'s a planning aid: you decide.' },
    { id: 'live-start', place: 'live-ready', target: '#startBtn', prefer: 'above',   // Adjust this trip, below it, stays in sight
      text: 'Start sharing here. Adjust this trip below changes overdue time, when you left and your home port.' },
    { id: 'live-bar', place: 'live-trip', target: '#thumbBar .tbIn', above: true,
      text: 'Stop sharing and Copy tracking link are always here. Trip tools has the rest.' },
    { id: 'family-link', place: 'family', target: '#famLink',
      text: 'Send this link to the people who follow you. They need no app.' }
  ];

  function parseSeen(raw) {
    var v = null;
    try { v = JSON.parse(raw); } catch (e) { return []; }
    if (!Array.isArray(v)) return [];
    return v.filter(function (x) { return typeof x === 'string'; });
  }
  function addSeen(seen, id) { return seen.indexOf(id) < 0 ? seen.concat([id]) : seen.slice(); }

  // Which place a page is: { tab: body data-tab, hash, screen: Live's shown section }.
  function place(p) {
    if (p.tab === 'plan') return /^#captain/.test(p.hash || '') ? 'plan' : null;
    if (p.tab === 'live') return p.screen === 'ready' ? 'live-ready' : p.screen === 'live' ? 'live-trip' : null;
    if (p.tab === 'family') return 'family';
    return null;
  }

  // The tip to show now, or null. state: { inPanel, trackingPage, shownThisVisit,
  // overdue (an overdue notice shows), busy (a sheet or dialog is open) }.
  function nextFor(where, seen, state) {
    state = state || {};
    if (state.inPanel || state.trackingPage || state.shownThisVisit || state.busy) return null;
    if (where === 'live-trip' && state.overdue) return null;
    for (var i = 0; i < LIST.length; i++) {
      if (LIST[i].place === where && seen.indexOf(LIST[i].id) < 0) return LIST[i];
    }
    return null;
  }

  return { KEY: KEY, LIST: LIST, parseSeen: parseSeen, addSeen: addSeen, place: place, nextFor: nextFor };
})();
if (typeof module !== 'undefined') module.exports = Tips;

// ---------- On the page ----------
if (typeof document !== 'undefined') (function () {
  'use strict';
  var inPanel = window.self !== window.top || new URLSearchParams(location.search).get('panel') === '1';
  var trackingPage = /(^|\/)family\.html$/.test(location.pathname);
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var shownThisVisit = false;
  var open = null;    // { el, id, sel, target, above, back }

  function readSeen() { try { return Tips.parseSeen(localStorage.getItem(Tips.KEY)); } catch (e) { return []; } }
  function markSeen(id) { try { localStorage.setItem(Tips.KEY, JSON.stringify(Tips.addSeen(readSeen(), id))); } catch (e) {} }
  function rendered(el) {
    if (!el || !el.isConnected || !el.getClientRects().length) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function fixedEl(el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true;
    return false;
  }
  // The strip of screen the page shows: below the top, above the bottom bars.
  function band(forFixed) {
    var bottom = window.innerHeight;
    var bars = forFixed ? ['nav.tabbar'] : ['nav.tabbar', '#thumbBar'];
    bars.forEach(function (s) {
      var b = document.querySelector(s);
      if (b && rendered(b)) bottom = Math.min(bottom, b.getBoundingClientRect().top);
    });
    return { top: 0, bottom: bottom };
  }
  function target() {
    if (!open) return null;
    if (open.target && open.target.isConnected) return open.target;
    return open.sel ? document.querySelector(open.sel) : null;
  }
  // Bring the target into the part of the screen that shows (inside #scroller).
  function reveal(el) {
    if (fixedEl(el)) return;
    var b = band(false), r = el.getBoundingClientRect();
    if (r.top >= b.top + 8 && r.bottom <= b.bottom - 8) return;
    var sc = document.getElementById('scroller');
    var delta = (r.top + r.height / 2) - (b.top + b.bottom) / 2;
    if (sc && sc.contains(el)) sc.scrollTop += delta; else window.scrollBy(0, delta);
  }
  // When the tip fits neither under nor over its button (a short screen, big
  // text), scroll once so the button sits at the top with the tip under it.
  function makeRoom(el, bh) {
    if (fixedEl(el)) return;
    var b = band(false), r = el.getBoundingClientRect(), gap = 12, m = 8;
    var under = r.top >= b.top + m && r.bottom + gap + bh <= b.bottom - m;
    var over = r.bottom <= b.bottom - m && r.top - gap - bh >= b.top + m;
    if (under || over || r.height + gap + bh > b.bottom - b.top - 2 * m) return;
    var sc = document.getElementById('scroller'), delta = r.top - (b.top + m);
    if (sc && sc.contains(el)) sc.scrollTop += delta; else window.scrollBy(0, delta);
  }
  function inBand(el) {
    var fixed = fixedEl(el), b = band(fixed), r = el.getBoundingClientRect();
    return r.bottom > b.top + 4 && r.top < b.bottom - 4 && r.right > 0 && r.left < window.innerWidth;
  }

  function place() {
    if (!open) return;
    var el = target();
    if (!rendered(el) || !inBand(el)) { close(false, false); return; }   // its button went away or scrolled off: done
    var tip = open.el, arrow = tip.querySelector('.cxarrow');
    var vw = window.innerWidth, gap = 12, margin = 8;
    var r = el.getBoundingClientRect(), b = band(fixedEl(el));
    var bw = tip.offsetWidth, bh = tip.offsetHeight;
    var below = b.bottom - r.bottom - gap - margin, above = r.top - gap - margin;
    var up = open.above || (open.prefer === 'above' && above >= bh) || (below < bh && above > below);
    var top = up ? r.top - gap - bh : r.bottom + gap;
    top = Math.max(margin, Math.min(top, b.bottom - margin - bh));
    var cx = r.left + r.width / 2;
    var left = Math.max(margin, Math.min(cx - bw / 2, vw - margin - bw));
    tip.style.top = Math.round(top) + 'px';
    tip.style.left = Math.round(left) + 'px';
    tip.classList.toggle('up', up);
    arrow.style.left = Math.round(Math.max(16, Math.min(cx - left, bw - 16)) - 7) + 'px';
  }

  // seen: the person dismissed it, so it never comes back by itself.
  function close(restore, seen) {
    if (!open) return;
    var o = open; open = null;
    o.el.remove();
    if (seen) markSeen(o.id);
    if (restore && o.back && o.back.isConnected && o.back !== document.body &&
        (document.activeElement === document.body || !document.activeElement)) {
      try { o.back.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  // Show one tip. target: a CSS selector (looked up again if the page redraws
  // it) or an element. opts.above: always above the target (the bottom bar);
  // opts.prefer 'above': above when it fits there, else under.
  function show(id, tgt, text, opts) {
    if (inPanel || trackingPage || open) return false;
    var sel = typeof tgt === 'string' ? tgt : null;
    var el = sel ? document.querySelector(sel) : tgt;
    if (!rendered(el)) return false;
    reveal(el);
    if (!inBand(el)) return false;
    var tip = document.createElement('div');
    tip.className = 'cxtip' + (reduce ? '' : ' cxin');
    tip.setAttribute('role', 'dialog');
    tip.setAttribute('aria-modal', 'false');
    tip.setAttribute('aria-labelledby', 'cxtipText');
    tip.setAttribute('data-tip', id);
    tip.innerHTML = '<span class="cxarrow" aria-hidden="true"></span><p id="cxtipText"></p><button type="button" class="cxgot">Got it</button>';
    tip.querySelector('p').textContent = text;
    tip.querySelector('.cxgot').addEventListener('click', function () { close(true, true); });
    document.body.appendChild(tip);
    open = { el: tip, id: id, sel: sel, target: el, above: !!(opts && opts.above), prefer: opts && opts.prefer, back: document.activeElement };
    if (!open.above) makeRoom(el, tip.offsetHeight);
    place();
    if (!open) return false;
    shownThisVisit = true;      // only once it is really open
    try { tip.querySelector('.cxgot').focus({ preventScroll: true }); } catch (e) {}
    return true;
  }

  // Escape, or a tap anywhere outside the tip, closes it (the tap still goes
  // through to whatever was under the finger: the bars are never blocked).
  document.addEventListener('keydown', function (e) {
    if (!open || e.key !== 'Escape') return;
    if (open.el.contains(document.activeElement)) e.stopPropagation();   // the page's own Escape (a dialog) is left alone otherwise
    close(true, true);
  }, true);
  document.addEventListener('pointerdown', function (e) {
    if (open && !open.el.contains(e.target)) close(false, true);
  }, true);
  var raf = 0;
  function placeSoon() { if (!open || raf) return; raf = requestAnimationFrame(function () { raf = 0; place(); }); }
  window.addEventListener('resize', placeSoon);
  window.addEventListener('orientationchange', placeSoon);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', placeSoon);
  document.addEventListener('scroll', placeSoon, true);    // #scroller and any inner scroll area

  Tips.show = show;
  Tips.close = function () { close(true, true); };
  Tips.isOpen = function () { return !!open; };
  Tips.reset = function () { try { localStorage.removeItem(Tips.KEY); } catch (e) {} };

  // ---- Menu > Show tips again (works in a panel over Live too) ----
  var again = document.getElementById('menuTipsAgain');
  if (again) again.addEventListener('click', function () {
    Tips.reset();
    var s = document.getElementById('tipsAgainSay');
    if (s) s.textContent = 'Done. Plan, Live and Family each show their tip again, one at a time.';
  });

  if (inPanel || trackingPage) return;

  // ---- Which page, and when its tip may show ----
  var tab = document.body.getAttribute('data-tab');
  function $(id) { return document.getElementById(id); }
  function shown(el) { return !!el && !el.hidden && el.getClientRects().length > 0; }
  function screen() {
    if (tab !== 'live') return null;
    return shown($('ready')) ? 'ready' : shown($('live')) ? 'live' : shown($('ended')) ? 'ended' : null;
  }
  function busy() {
    var l = document.querySelectorAll('dialog[open], .dialog:not([hidden]), .lp:not([hidden]), .lm-back');
    for (var i = 0; i < l.length; i++) if (shown(l[i])) return true;
    return document.body.classList.contains('mapfull');
  }
  function tryNow() {
    if (open) return;
    var where = Tips.place({ tab: tab, hash: location.hash, screen: screen() });
    if (!where) return;
    var t = Tips.nextFor(where, readSeen(), {
      shownThisVisit: shownThisVisit, overdue: shown($('odAlert')), busy: busy()
    });
    if (!t) return;
    if (where === 'plan') {      // only once the call is a real GO / Crossable / No-go
      var bd = document.querySelector('#call .badge');
      if (!bd || bd.classList.contains('na')) return;
    }
    show(t.id, t.target, t.text, { above: t.above, prefer: t.prefer });
  }
  var timer = 0;
  function trySoon(ms) { clearTimeout(timer); timer = setTimeout(tryNow, ms == null ? 500 : ms); }

  // An overdue notice closes the trip tip at once (the notice comes first).
  function watchOverdue() {
    if (open && open.id === 'live-bar' && shown($('odAlert'))) close(false, false);   // left unseen: it shows on a later visit
  }
  if (window.MutationObserver) {
    var mo = new MutationObserver(function () { watchOverdue(); trySoon(); });
    ['call', 'ready', 'live', 'ended', 'odAlert', 'famTrip', 'famLink'].forEach(function (id) {
      var el = $(id);
      if (el) mo.observe(el, { attributes: true, attributeFilter: ['hidden', 'class'], childList: id === 'call' || id === 'famLink' });
    });
  }
  window.addEventListener('hashchange', function () { trySoon(); });
  if (document.readyState === 'complete') trySoon(); else window.addEventListener('load', function () { trySoon(); });
})();
