// ---------- Storage check (routes design, build step 1) ----------
// One-off page: finds how many characters this app can still save on this phone,
// adds what it already saves, then deletes its test data. Nothing leaves the phone.
(function () {
  'use strict';
  var KEY = 'cx:beta:storagetest';
  function fits(n) {
    try { localStorage.setItem(KEY, 'x'.repeat(n)); return true; }
    catch (e) { return false; }
    finally { try { localStorage.removeItem(KEY); } catch (e2) { /* nothing to undo */ } }
  }
  function used() {
    var t = 0;
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i); t += k.length + (localStorage.getItem(k) || '').length;
    }
    return t;
  }
  function mb(chars) { return (chars / 1048576).toFixed(2); }
  document.getElementById('measure').onclick = function () {
    var out = document.getElementById('out');
    out.textContent = 'Measuring…';
    setTimeout(function () {
      var lo = 0, hi = 1024;
      while (fits(hi) && hi < 32 * 1048576) { lo = hi; hi *= 2; }
      while (hi - lo > 1024) { var mid = Math.floor((lo + hi) / 2); if (fits(mid)) lo = mid; else hi = mid; }
      var now = used();
      out.innerHTML = '<b>Free: ' + lo.toLocaleString() + ' characters (' + mb(lo) + ' M)</b><br>' +
        'Already used by this app: ' + now.toLocaleString() + ' characters (' + mb(now) + ' M)<br>' +
        'Total: ' + (lo + now).toLocaleString() + ' characters (' + mb(lo + now) + ' M)<br>' +
        '<span class="note">Send RJ\'s Claude the Total line. Test data deleted.</span>';
    }, 50);
  };
})();
