// ---------- Light or dark (F11, F16, Dec 17) ----------
// Loaded in <head> of every captain page, before anything draws, so the page
// never flashes the wrong look. Menu > "Light or dark" saves the choice on this
// phone as cx:beta:look: "auto" (follow the phone, the default), "light" or "dark".
// Auto leaves <html> alone and css/look.css follows the phone's setting;
// Light or Dark puts data-look on <html>. Safari's bar colour (theme-color)
// follows too. The family tracking page does not load this (it saves nothing).
(function () {
  var KEY = 'cx:beta:look';
  var BG = { light: '#F4F7F8', dark: '#0B1A26' };
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function saved() {
    try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; }
    catch (e) { return 'auto'; }
  }
  function apply() {
    var v = saved(), de = document.documentElement;
    if (v === 'auto') de.removeAttribute('data-look'); else de.setAttribute('data-look', v);
    var now = v === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : v;
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'theme-color'); document.head.appendChild(m); }
    m.setAttribute('content', BG[now]);
    return now;
  }
  apply();
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply); }
  // Another page (or the Menu panel over Live) changed it.
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  window.addEventListener('pageshow', apply);
  // Menu > Light or dark: Auto / Light / Dark (only menu.html has #lookSeg).
  // Works like a set of radio buttons: one tab stop (the chosen side); the arrow keys move and choose.
  function wire() {
    var seg = document.getElementById('lookSeg');
    if (!seg) return;
    var bs = seg.querySelectorAll('button[data-look]');
    function draw() {
      var v = saved();
      for (var i = 0; i < bs.length; i++) {
        var on = bs[i].getAttribute('data-look') === v;
        bs[i].setAttribute('aria-checked', on ? 'true' : 'false');
        bs[i].setAttribute('tabindex', on ? '0' : '-1');
        bs[i].className = on ? 'on' : '';
      }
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
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  window.CXLook = {
    get: saved,
    set: function (v) {
      try { localStorage.setItem(KEY, v === 'light' || v === 'dark' ? v : 'auto'); } catch (e) {}
      return apply();
    }
  };
})();
