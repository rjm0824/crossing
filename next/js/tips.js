// ---------- One-at-a-time tips (Batch 6, RJ Dec 18) ----------
// One small tip with an arrow pointing at the real button, the first time a
// person reaches each place: Plan (the call), Live Start (Start trip), Live
// during a trip (the bottom bar) and the Family tab during a trip (Share again).
// Each has "Got it"; never chained: at most one tip per page visit, the next
// waits for a later visit. The one exception: the captain's own Start turns the
// Start screen into the trip screen, a new place, so the bar tip may show then.
// Research (NN/g): one just-in-time tip on the real screen helps; up-front
// tutorials and chained tips don't.
// A tip counts as seen only when dismissed (Got it, a tap outside, Escape with
// focus in the tip): if the page is closed with it open, or an overdue notice, a
// sheet or a text field takes over, it closes unseen and shows again later.
// No tip while typing, while a sheet or dialog is open, or during an overdue
// notice. Never on the family tracking page (family.html doesn't load this
// file); inside a panel over Live only the Family tip. Seen tips are saved on
// this phone as one list, cx:next:tipsSeen; Menu > Show tips again clears it.
// API: Tips.show(id, target, text[, opts]) with a CSS selector or element;
// Tips.close(); Tips.reset(); Tips.nextFor(place, seen, state) (pure, tested in Node).
// Undo: delete this file and css/tips.css, their tags on index, live,
// family-tab and menu, the Menu row, and the .cxtip line in self-update.js.
var Tips = (function () {
  'use strict';
  var KEY = 'cx:next:tipsSeen';
  var LIST = [
    { id: 'plan-call', place: 'plan', target: '#call .badge',
      text: 'This is the call for the selected day and time. It\'s a planning aid: you decide.' },
    { id: 'live-start', place: 'live-ready', target: '#startBtn', prefer: 'above',   // Adjust this trip, below it, stays in sight
      text: 'Start sharing here. Adjust this trip below changes overdue time, when you left and your home port.' },
    { id: 'live-bar', place: 'live-trip', target: '#thumbBar .tbIn', above: true, clear: '#toolsBtn',   // Trip tools stays in sight
      text: 'Stop sharing and Copy tracking link always stay in the bar at the bottom. Trip tools, above that bar, has the rest.' },
    { id: 'family-link', place: 'family', target: '#famShare',      // only while a trip is underway (Share again shows)
      text: 'Tap Share again to send the tracking link to the people who follow you. They need no app.',
      // A practice trip has no Share again (Batch 15): the same tip points at the practice message instead.
      practice: { target: '#famLinkHead', text: 'On a real trip your tracking link shows here, with Share again to send it. They need no app.' } }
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
  // overdue (an overdue notice shows), busy (a sheet, dialog or text field is in
  // use), underway (Family: a trip is sharing now, so Share again shows) }.
  function nextFor(where, seen, state) {
    state = state || {};
    if (state.trackingPage || state.shownThisVisit || state.busy || state.overdue) return null;
    if (state.inPanel && where !== 'family') return null;     // the Family panel over Live is the only panel with a tip
    if (where === 'family' && !state.underway) return null;   // never with no trip or after it ends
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
  var skipThisVisit = false;   // Plan: the captain had scrolled away from the call
  var open = null;    // { el, id, sel, target, above, prefer, clear, lift, minTop, back, watch }

  function $(id) { return document.getElementById(id); }
  function shown(el) { return !!el && !el.hidden && el.getClientRects().length > 0; }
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
  // A text field has focus (the keyboard is up): the same rule as frame.js.
  function typing(el) {
    if (!el || el === document.body) return false;
    var t = el.tagName;
    if (t === 'TEXTAREA' || t === 'SELECT') return true;
    if (t === 'INPUT') return !/^(checkbox|radio|button|submit|reset|range|image|file|color|hidden)$/i.test(el.type);
    return !!el.isContentEditable;
  }
  // Something else has the captain's attention: a sheet, dialog, panel, full-screen map or the keyboard.
  function busy() {
    if (typing(document.activeElement)) return true;
    var l = document.querySelectorAll('dialog[open], .dialog:not([hidden]), .lp:not([hidden]), .lm-back');
    for (var i = 0; i < l.length; i++) if (shown(l[i])) return true;
    return document.body.classList.contains('mapfull');
  }
  // The overdue notice: on Live, or on the Live page under a panel.
  function odEl() {
    var el = $('odAlert');
    if (!el && inPanel) { try { el = window.parent.document.getElementById('odAlert'); } catch (e) {} }
    return el;
  }
  function overdue() { return shown(odEl()); }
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
  function scrollBy(el, delta) {
    var sc = $('scroller');
    if (sc && sc.contains(el)) sc.scrollTop += delta; else window.scrollBy(0, delta);
  }
  // Bring the target into the part of the screen that shows (inside #scroller).
  function reveal(el) {
    if (fixedEl(el)) return;
    var b = band(false), r = el.getBoundingClientRect();
    if (r.top >= b.top + 8 && r.bottom <= b.bottom - 8) return;
    scrollBy(el, (r.top + r.height / 2) - (b.top + b.bottom) / 2);
  }
  // When the tip does not fit where it should (a short screen, big text),
  // scroll once: for a tip that goes above (Start trip, so "Adjust this trip"
  // under it stays clear), the button to the bottom with the tip over it;
  // otherwise the button to the top with the tip under it.
  function makeRoom(el, bh, prefer) {
    if (fixedEl(el)) return;
    var b = band(false), r = el.getBoundingClientRect(), gap = 12, m = 8;
    if (r.height + gap + bh > b.bottom - b.top - 2 * m) return;
    var under = r.top >= b.top + m && r.bottom + gap + bh <= b.bottom - m;
    var over = r.bottom <= b.bottom - m && r.top - gap - bh >= b.top + m;
    if (prefer === 'above') { if (!over) scrollBy(el, r.bottom - (b.bottom - m)); return; }
    if (under || over) return;
    scrollBy(el, r.top - (b.top + m));
  }
  function inBand(el) {
    var fixed = fixedEl(el), b = band(fixed), r = el.getBoundingClientRect();
    return r.bottom > b.top + 4 && r.top < b.bottom - 4 && r.right > 0 && r.left < window.innerWidth;
  }
  function wholeInBand(el) {
    var b = band(fixedEl(el)), r = el.getBoundingClientRect();
    return r.top >= b.top + 8 && r.bottom <= b.bottom - 8;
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
    // The bar tip: when it would sit on Trip tools and there is room, it goes
    // above Trip tools instead. It follows Trip tools down if the page scrolls,
    // but never climbs higher than where it first showed (no jumps while reading).
    var cl = open.clear && up ? document.querySelector(open.clear) : null;
    if (cl && rendered(cl)) {
      var cr = cl.getBoundingClientRect(), over = cr.top - gap - bh;
      if (open.lift == null) {
        open.lift = cr.bottom > top && cr.top < top + bh && over >= margin;
        open.minTop = over;
      }
      if (open.lift) top = Math.min(top, Math.max(open.minTop, over));
    }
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
    clearInterval(o.watch);
    o.el.remove();
    if (seen) markSeen(o.id);
    if (restore && o.back && o.back.isConnected && o.back !== document.body &&
        (document.activeElement === document.body || !document.activeElement)) {
      try { o.back.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  // Something else takes over (a sheet, dialog, text field or the overdue
  // notice): the tip closes at once, unseen, and shows on a later visit.
  function giveWay() {
    if (open && (busy() || overdue())) close(false, false);
  }

  // Show one tip. target: a CSS selector (looked up again if the page redraws
  // it) or an element. opts.above: always above the target (the bottom bar);
  // opts.prefer 'above': above when it fits there, else under; opts.clear: a
  // button the tip keeps clear of when there is room; opts.still: don't scroll.
  function show(id, tgt, text, opts) {
    opts = opts || {};
    if (trackingPage || open) return false;
    if (inPanel && id !== 'family-link') return false;
    var sel = typeof tgt === 'string' ? tgt : null;
    var el = sel ? document.querySelector(sel) : tgt;
    if (!rendered(el)) return false;
    if (!opts.still) reveal(el);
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
    open = { el: tip, id: id, sel: sel, target: el, above: !!opts.above, prefer: opts.prefer, clear: opts.clear || null,
      lift: null, minTop: 0, back: document.activeElement, watch: setInterval(giveWay, 200) };
    if (!open.above && !opts.still) makeRoom(el, tip.offsetHeight, open.prefer);
    place();
    if (!open) return false;
    // No room beside its button (a very short screen): a tip that hides the
    // button it points at is worse than none. Not shown; it waits for a later visit.
    var tr = el.getBoundingClientRect(), pr = tip.getBoundingClientRect();
    if (pr.bottom > tr.top + 1 && pr.top < tr.bottom - 1) { close(false, false); return false; }
    shownThisVisit = true;      // only once it is really open
    try { tip.querySelector('.cxgot').focus({ preventScroll: true }); } catch (e) {}
    return true;
  }

  // A tap anywhere outside the tip closes it (the tap still goes through to
  // whatever was under the finger: the bars are never blocked). Escape closes
  // it only when focus is in the tip; otherwise Escape belongs to the page.
  document.addEventListener('keydown', function (e) {
    if (!open || e.key !== 'Escape' || !open.el.contains(document.activeElement)) return;
    e.stopPropagation();
    close(true, true);
  }, true);
  document.addEventListener('pointerdown', function (e) {
    if (open && !open.el.contains(e.target)) close(false, true);
  }, true);
  document.addEventListener('focusin', function () { setTimeout(giveWay, 0); });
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
  var again = $('menuTipsAgain');
  if (again) again.addEventListener('click', function () {
    Tips.reset();
    var s = $('tipsAgainSay');
    if (s) s.textContent = 'Done. Plan, Live, a first trip and Family each show their tip again, one at a time.';
  });

  if (trackingPage) return;
  var tab = document.body.getAttribute('data-tab');
  if (inPanel && tab !== 'family') return;     // the Family panel over Live is the only panel with a tip

  // ---- Which page, and when its tip may show ----
  function screen() {
    if (tab !== 'live') return null;
    return shown($('ready')) ? 'ready' : shown($('live')) ? 'live' : shown($('ended')) ? 'ended' : null;
  }
  // Family tab: a trip is sharing now (Share again shows; in a practice trip the tab says so instead).
  function famUnderway() { var f = $('famTrip'); return shown($('famShare')) || (shown(f) && f.getAttribute('data-underway') === '1'); }
  function scrolledAway() {
    var sc = $('scroller');
    return (sc ? sc.scrollTop : 0) > 8 || window.pageYOffset > 8;
  }
  function tryNow() {
    if (open || skipThisVisit) return;
    var where = Tips.place({ tab: tab, hash: location.hash, screen: screen() });
    if (!where) return;
    var t = Tips.nextFor(where, readSeen(), {
      inPanel: inPanel, shownThisVisit: shownThisVisit, overdue: overdue(), busy: busy(),
      underway: where === 'family' && famUnderway()
    });
    if (!t) return;
    var tgt = t.target, txt = t.text;
    if (t.practice && !shown(document.querySelector(t.target)) && $('famTrip') && $('famTrip').getAttribute('data-practice') === '1') { tgt = t.practice.target; txt = t.practice.text; }
    var still = false;
    if (where === 'plan') {      // only once the call is a real GO / Crossable / No-go
      var bd = document.querySelector('#call .badge');
      if (!bd || bd.classList.contains('na')) return;
      // The captain scrolled on to read something else: don't pull the page
      // back to the call. No tip this visit; it shows on a later one.
      if (scrolledAway()) {
        if (!wholeInBand(bd)) { skipThisVisit = true; return; }
        still = true;
      }
    }
    show(t.id, tgt, txt, { above: t.above, prefer: t.prefer, clear: t.clear, still: still });
  }
  var timer = 0;
  function trySoon(ms) { clearTimeout(timer); timer = setTimeout(tryNow, ms == null ? 500 : ms); }

  // Live: the captain's own Start turns the Start screen into the trip screen,
  // a new place, so its tip may show (still one at a time).
  var lastScreen = screen();
  function screenChanged() {
    var now = screen();
    if (lastScreen === 'ready' && now === 'live') {
      if (open && open.id === 'live-start') close(false, false);
      if (!open) shownThisVisit = false;
    }
    lastScreen = now;
  }
  if (window.MutationObserver) {
    var mo = new MutationObserver(function () { screenChanged(); giveWay(); trySoon(); });
    ['call', 'ready', 'live', 'ended', 'odAlert', 'famTrip', 'famShare'].forEach(function (id) {
      var el = $(id);
      if (el) mo.observe(el, { attributes: true, attributeFilter: ['hidden', 'class'], childList: id === 'call' });
    });
    var pod = inPanel ? odEl() : null;     // in the Family panel: Live's overdue notice underneath
    if (pod) { try { mo.observe(pod, { attributes: true, attributeFilter: ['hidden', 'class'] }); } catch (e) {} }
  }
  window.addEventListener('hashchange', function () { trySoon(); });
  if (document.readyState === 'complete') trySoon(); else window.addEventListener('load', function () { trySoon(); });
})();
