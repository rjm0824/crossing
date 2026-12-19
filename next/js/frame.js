// ---------- App frame (MVP row 7) ----------
// The bottom bar for the captain's app. On the Plan page it shows only in
// captain mode (#captain), so the plain preview link looks as before. Other
// frame pages (Menu and its screens) always show it.
// It only READS the trip the Live screen saved (cx:next:trip); it never writes it.
(function () {
  // Inside a panel over the Live screen (piece 3, R6): no bar and no banner
  // of its own; the Live page around it has both.
  if (window.self !== window.top) {
    document.documentElement.classList.add('in-panel');
    var st = document.createElement('style');
    st.textContent = '.in-panel .preview,.in-panel #previewBar,.in-panel .tabbar{display:none!important}';
    document.head.appendChild(st);
    return;
  }
  var page = document.body.getAttribute('data-tab') || 'plan';
  var isPlan = page === 'plan';
  if (isPlan && !location.hash.startsWith('#captain')) return;

  var home = new URLSearchParams(location.search).get('trip') === 'home';
  var q = home ? '?trip=home' : '';
  var underway = false;
  try { var tr = JSON.parse(localStorage.getItem('cx:next:trip') || 'null'); underway = !!(tr && tr.status === 'underway'); } catch (e) {}

  // Tabs appear here only once their screen exists (no dead buttons).
  // My Trips joined in MVP row 14a (next, Nov 26), in the mockup's order.
  // Icons that a phone could draw as a colour emoji (the anchor, the heart) are a drawn
  // icon in the text colour or carry U+FE0E (draw as text), so Night stays all red (fix round, Dec 18).
  var ANCHOR = '<svg class="ico" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="5" r="2.5"/><path d="M12 7.5V21M7.5 11h9M4 14a8 7 0 0 0 16 0"/></svg>';
  var tabs = [
    { id: 'plan', label: 'Plan', svg: ANCHOR, href: 'index.html' + q + '#captain' },
    { id: 'live', label: 'Live', ic: '◉', href: 'live.html' + q, dot: underway },
    { id: 'mytrips', label: 'My Trips', ic: '▤', href: 'mytrips.html' + q },
    { id: 'family', label: 'Family', ic: '\u2665\uFE0E', href: 'family-tab.html' + q },
    { id: 'menu', label: 'Menu', ic: '☰', href: 'menu.html' + q }
  ];

  // The page scrolls inside its own area (#scroller) and the page itself never
  // moves (RJ, Dec 16, F9): on iPhone, Safari's toolbar slid in and out as the
  // page scrolled and the bottom bar jumped with it. Now the window stays still,
  // the toolbar stays put, and the bar has nothing to jump against.
  // Everything on the page moves into the scroll area except the bars, pop-up
  // sheets (<dialog>) and anything that already stays fixed on screen.
  var scroller = document.createElement('div');
  scroller.id = 'scroller';
  Array.prototype.slice.call(document.body.children).forEach(function (el) {
    if (/^(SCRIPT|STYLE|LINK|DIALOG|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) return;
    if (el.classList.contains('tabbar') || el.classList.contains('thumbbar')) return;
    if (getComputedStyle(el).position === 'fixed') return;
    scroller.appendChild(el);
  });
  document.body.insertBefore(scroller, document.body.firstChild);
  document.documentElement.classList.add('inscroll');

  // Pull down from the top to reload. Safari did this for the whole page; it
  // can't see inside the scroll area, so the page does it (the Plan page's
  // "Pull to refresh" line). Not on Live: a pull mid-trip must never reload it.
  // Never from a field or slider, while typing, while something typed is not
  // saved yet (self-update.js), or for a sideways swipe: only a straight pull down.
  if (page !== 'live') (function () {
    var PULL = 90, x0 = 0, y0 = null, dx = 0, dy = 0;
    var tip = document.createElement('div');
    tip.className = 'pulltip'; tip.setAttribute('aria-hidden', 'true'); tip.hidden = true;
    document.body.appendChild(tip);
    function done() { y0 = null; dx = dy = 0; tip.hidden = true; }
    function blocked(e) {
      var b = document.body.classList;
      if (b.contains('mapfull') || b.contains('kbd')) return true;
      if (window.SelfUpdate && SelfUpdate.unsaved()) return true;
      var t = e.target;
      return !!(t && t.closest && (t.closest('#map, input, textarea, select, [contenteditable]:not([contenteditable="false"])') || t.isContentEditable));
    }
    scroller.addEventListener('touchstart', function (e) {
      y0 = scroller.scrollTop <= 0 && e.touches.length === 1 && !blocked(e) ? e.touches[0].clientY : null;
      x0 = y0 === null ? 0 : e.touches[0].clientX;
      dx = dy = 0;
    }, { passive: true });
    scroller.addEventListener('touchmove', function (e) {
      if (y0 === null) return;
      if (e.touches.length !== 1 || scroller.scrollTop > 0) { done(); return; }
      dy = e.touches[0].clientY - y0;
      dx = e.touches[0].clientX - x0;
      if (Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(dy)) { done(); return; }   // sideways: not a pull
      tip.hidden = dy < 24;
      tip.textContent = dy >= PULL ? '\u21bb Let go to refresh' : '\u2193 Pull to refresh';
    }, { passive: true });
    scroller.addEventListener('touchend', function () {
      var go = y0 !== null && dy >= PULL && Math.abs(dy) > Math.abs(dx);
      done();
      if (go) location.reload();
    });
    scroller.addEventListener('touchcancel', done);
  })();

  // While a text field has focus (so the keyboard is up) hide the bottom bars:
  // on iPhone they would sit on top of the keyboard and cover the fields. The `kbd` class on <body> hides them (css/app.css).
  (function () {
    var timer = 0;
    function typing(el) {
      if (!el || el === document.body) return false;
      var t = el.tagName;
      if (t === 'TEXTAREA' || t === 'SELECT') return true;
      if (t === 'INPUT') return !/^(checkbox|radio|button|submit|reset|range|image|file|color|hidden)$/i.test(el.type);
      return !!el.isContentEditable;
    }
    function apply() {
      timer = 0;
      document.body.classList.toggle('kbd', typing(document.activeElement));
    }
    // Inside the scroll area iPhone may not bring the field up above the
    // keyboard on its own, so once the keyboard is up, scroll the field into
    // the middle of what's still showing (only if it is out of sight).
    var revealT = 0;
    function reveal() {
      var el = document.activeElement;
      if (!typing(el) || !scroller.contains(el)) return;
      var vv = window.visualViewport;
      var top = vv ? vv.offsetTop : 0, h = vv ? vv.height : window.innerHeight;
      var r = el.getBoundingClientRect(), pad = 12;
      if (r.top >= top + pad && r.bottom <= top + h - pad) return;
      scroller.scrollTop += (r.top + r.height / 2) - (top + h / 2);
    }
    function revealSoon(ms) { clearTimeout(revealT); revealT = setTimeout(reveal, ms); }
    document.addEventListener('focusin', function () { clearTimeout(timer); apply(); revealSoon(350); });
    // After the keyboard closes, put the window back if iPhone left it shifted
    // (the page itself never scrolls; only #scroller does).
    document.addEventListener('focusout', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        apply();
        if (!document.body.classList.contains('kbd') && (window.pageYOffset || window.pageXOffset)) window.scrollTo(0, 0);
      }, 120);
    });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () {
      if (document.body.classList.contains('kbd')) revealSoon(60);
    });
  })();

  var nav = document.createElement('nav');
  nav.className = 'tabbar';
  nav.setAttribute('aria-label', 'App sections');
  tabs.forEach(function (t) {
    var a = document.createElement('a');
    a.href = t.href;
    if (t.id === page) { a.className = 'on'; a.setAttribute('aria-current', 'page'); }
    var ic = document.createElement('span'); ic.className = 'ic'; ic.setAttribute('aria-hidden', 'true'); if (t.svg) ic.innerHTML = t.svg; else ic.textContent = t.ic;
    var lb = document.createElement('span'); lb.textContent = t.label;
    if (t.dot) { var d = document.createElement('span'); d.className = 'live'; d.title = 'Trip underway'; lb.appendChild(d); }
    a.append(ic, lb);
    nav.appendChild(a);
  });
  document.body.appendChild(nav);
  document.body.classList.add('framed');

  // Menu pages: PREVIEW banner and the trip direction on their own links.
  if (!isPlan) {
    var bar = document.getElementById('previewBar');
    if (bar && location.pathname.indexOf('/next/') !== -1) { bar.style.display = 'block'; document.title = 'PREVIEW · ' + document.title; }
    document.querySelectorAll('a[data-keep-trip]').forEach(function (a) {
      var h = a.getAttribute('href'), i = h.indexOf('#');   // the trip goes before any #captain
      var qq = q && h.indexOf('?') >= 0 ? '&' + q.slice(1) : q;   // a link with its own ?practice=1 (Batch 13)
      a.href = i < 0 ? h + qq : h.slice(0, i) + qq + h.slice(i);
    });
  }
})();
