// ---------- App frame (MVP row 7) ----------
// The bottom bar for the captain's app. On the Plan page it shows only in
// captain mode (#captain), so the plain preview link looks as before. Other
// frame pages (Menu and its screens) always show it.
// It only READS the trip the Live screen saved (cx:beta:trip); it never writes it.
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
  try { var tr = JSON.parse(localStorage.getItem('cx:beta:trip') || 'null'); underway = !!(tr && tr.status === 'underway'); } catch (e) {}

  // Tabs appear here only once their screen exists (no dead buttons).
  // My Trips joined in MVP row 14a (beta, Nov 26), in the mockup's order.
  var tabs = [
    { id: 'plan', label: 'Plan', ic: '⚓', href: 'index.html' + q + '#captain' },
    { id: 'live', label: 'Live', ic: '◉', href: 'live.html' + q, dot: underway },
    { id: 'mytrips', label: 'My Trips', ic: '▤', href: 'mytrips.html' + q },
    { id: 'family', label: 'Family', ic: '♥', href: 'family-tab.html' + q },
    { id: 'menu', label: 'Menu', ic: '☰', href: 'menu.html' + q }
  ];

  // Keep the bar on the bottom of what's actually on screen. iPhone Safari's
  // toolbar sliding in or out moves the visible area, and a fixed bar can lag
  // behind it mid-scroll; this nudges it back on every change (one frame).
  (function () {
    var vv = window.visualViewport;
    if (!vv) return;
    var queued = false, root = document.documentElement;
    function sync() {
      queued = false;
      var shift = Math.round(vv.offsetTop + vv.height - window.innerHeight);
      if (shift > 0 || vv.scale > 1.01) shift = 0;      // pinch-zoomed: leave it alone
      if (document.body && document.body.classList.contains('kbd')) shift = 0;   // typing: the bars are hidden, no shift
      root.style.setProperty('--vv-shift', shift + 'px');
    }
    function later() { if (!queued) { queued = true; requestAnimationFrame(sync); } }
    vv.addEventListener('resize', later);
    vv.addEventListener('scroll', later);
    window.addEventListener('scroll', later, { passive: true });
    sync();
  })();

  // While a text field has focus (so the keyboard is up) hide the bottom bars:
  // pinned to the shrunken visual viewport they would sit on top of the keyboard
  // and cover the fields. The `kbd` class on <body> hides them (css/app.css).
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
    document.addEventListener('focusin', function () { clearTimeout(timer); apply(); });
    document.addEventListener('focusout', function () { clearTimeout(timer); timer = setTimeout(apply, 120); });
  })();

  var nav = document.createElement('nav');
  nav.className = 'tabbar';
  nav.setAttribute('aria-label', 'App sections');
  tabs.forEach(function (t) {
    var a = document.createElement('a');
    a.href = t.href;
    if (t.id === page) { a.className = 'on'; a.setAttribute('aria-current', 'page'); }
    var ic = document.createElement('span'); ic.className = 'ic'; ic.setAttribute('aria-hidden', 'true'); ic.textContent = t.ic;
    var lb = document.createElement('span'); lb.textContent = t.label;
    if (t.dot) { var d = document.createElement('span'); d.className = 'live'; d.title = 'Trip underway'; lb.appendChild(d); }
    a.append(ic, lb);
    nav.appendChild(a);
  });
  document.body.appendChild(nav);
  document.body.classList.add('framed');

  // Menu pages: BETA banner and the trip direction on their own links.
  if (!isPlan) {
    var bar = document.getElementById('previewBar');
    if (bar && location.pathname.indexOf('/beta/') !== -1) { bar.style.display = 'block'; document.title = 'BETA · ' + document.title; }
    document.querySelectorAll('a[data-keep-trip]').forEach(function (a) {
      var h = a.getAttribute('href'), i = h.indexOf('#');   // the trip goes before any #captain
      a.href = i < 0 ? h + q : h.slice(0, i) + q + h.slice(i);
    });
  }
})();
