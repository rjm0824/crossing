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
    if (s.get('cx:next:setup') || s.get('cx:next:boat') || s.get('cx:next:setupOffered') || s.get('cx:next:trip')) return false;
    return true;
  }
  function setupUrl(path) {
    return String(path || '').split('/').pop() === 'live.html' ? 'setup.html?first=1&from=live' : 'setup.html?first=1';
  }
  // Batch 13: the plain Plan link (/next/) on a phone with a saved setup, boat
  // or trip is the captain's: it opens as #captain, with the tab bar.
  function captainMode(o) {
    var page = String(o.path || '').split('/').pop();
    if (page !== '' && page !== 'index.html') return false;
    if (o.framed) return false;
    if (String(o.hash || '').indexOf('#captain') === 0) return false;
    var s = o.store;
    return !!(s.get('cx:next:setup') || s.get('cx:next:boat') || s.get('cx:next:trip'));
  }
  return { needsSetup: needsSetup, setupUrl: setupUrl, captainMode: captainMode };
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
        ls.setItem('cx:next:setupOffered', String(Date.now()));
        location.replace(FirstOpen.setupUrl(location.pathname));
      } else if (!location.hash && FirstOpen.captainMode({
        path: location.pathname, hash: location.hash, search: location.search,
        store: { get: function (k) { return ls.getItem(k); } },
        framed: window.self !== window.top
      }) && history.replaceState) {
        history.replaceState(null, '', location.pathname + location.search + '#captain');
      }
    } catch (e) {}
  })();
}
if (typeof module !== 'undefined') module.exports = FirstOpen;
