// ---------- First open: offer Setup before anything else (F4) ----------
// Any captain page (the Plan page with or without #captain, and Live) with no
// saved setup goes to Setup once per device. After that, or after "Skip for
// now", the pages open as usual. The family page never loads this file.
// Never for: a saved trip (?t=), a panel frame, a hand-over (#cont=), a pick-up
// code (#pick=), practice mode, or a phone that already holds a trip.
var FirstOpen = (function () {
  'use strict';
  function needsSetup(o) {
    var page = String(o.path || '').split('/').pop();
    if (page === '' || page === 'index.html') { /* Plan */ }
    else if (page !== 'live.html') return false;
    if (o.framed) return false;
    var hash = String(o.hash || ''), search = String(o.search || '');
    if (hash.indexOf('cont=') >= 0 || hash.indexOf('pick=') >= 0) return false;
    if (/[?&]practice=1(&|$)/.test(search)) return false;
    if (/[?&]t=[^&]/.test(search)) return false;
    var s = o.store;
    if (s.get('cx:beta:setup') || s.get('cx:beta:boat') || s.get('cx:beta:setupOffered') || s.get('cx:beta:trip')) return false;
    return true;
  }
  function setupUrl(path) {
    return String(path || '').split('/').pop() === 'live.html' ? 'setup.html?first=1&from=live' : 'setup.html?first=1';
  }
  return { needsSetup: needsSetup, setupUrl: setupUrl };
})();
if (typeof window !== 'undefined') {
  (function () {
    try {
      var ls = window.localStorage;
      if (FirstOpen.needsSetup({
        path: location.pathname, hash: location.hash, search: location.search,
        store: { get: function (k) { return ls.getItem(k); } },
        framed: window.self !== window.top
      })) {
        ls.setItem('cx:beta:setupOffered', String(Date.now()));
        location.replace(FirstOpen.setupUrl(location.pathname));
      }
    } catch (e) {}
  })();
}
if (typeof module !== 'undefined') module.exports = FirstOpen;
