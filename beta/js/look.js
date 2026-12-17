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
  function wire() {
    var seg = document.getElementById('lookSeg');
    if (!seg) return;
    var bs = seg.querySelectorAll('button[data-look]');
    function draw() {
      var v = saved();
      for (var i = 0; i < bs.length; i++) {
        var on = bs[i].getAttribute('data-look') === v;
        bs[i].setAttribute('aria-checked', on ? 'true' : 'false');
        bs[i].className = on ? 'on' : '';
      }
    }
    for (var i = 0; i < bs.length; i++) {
      bs[i].addEventListener('click', function () { window.CXLook.set(this.getAttribute('data-look')); draw(); });
    }
    draw();
    window.addEventListener('storage', function (e) { if (e.key === KEY) draw(); });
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
