// ---------- The automatic start tide (routes step 4b) ----------
// For a route other than Abaco, the Plan page shows a tide for where the trip starts:
// the nearest NOAA tide station within 10 nm (real predictions), else the ocean model's
// estimate at the start, else it says so. Needs tide-station-list.js (TIDE_STATIONS).
// Pure functions, so they run in the Node tests. Planning aid, not for navigation.
var TideStations = (function () {
  'use strict';
  var MAX_NM = 10;
  function list() {
    if (typeof TIDE_STATIONS !== 'undefined') return TIDE_STATIONS;
    if (typeof module !== 'undefined' && typeof require === 'function') {
      var ctx = {};
      new Function('ctx', require('fs').readFileSync(require('path').join(__dirname, 'tide-station-list.js'), 'utf8') + '\nctx.l = TIDE_STATIONS;')(ctx);
      return ctx.l;
    }
    return [];
  }
  function distNm(aLat, aLon, bLat, bLon) {
    var R = 3440.065, r = Math.PI / 180, dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  // The nearest station to a point, within maxNm (10 if left out); null if none.
  function nearest(lat, lon, maxNm, stations) {
    var max = maxNm == null ? MAX_NM : maxNm, best = null;
    (stations || list()).forEach(function (s) {
      var d = distNm(lat, lon, s[2], s[3]);
      if (d <= max && (!best || d < best.nm)) best = { id: s[0], name: s[1], nm: d };
    });
    return best;
  }
  // The chart title and the words under it, by source: { station }, { model: true } or neither.
  function startText(start, src) {
    var s = src || {};
    if (s.station) {
      var n = Math.max(1, Math.round(s.station.nm));
      return { title: s.station.name.toUpperCase() + ' TIDE', line: s.station.name + ' tide (NOAA station, ' + n + ' nm away)' };
    }
    if (s.model) return { title: String(start).toUpperCase() + ' TIDE (MODEL)', line: start + ' (model estimate)' };
    return { title: '', line: 'Tide not available for ' + start };
  }
  return { MAX_NM: MAX_NM, nearest: nearest, startText: startText, distNm: distNm };
})();
if (typeof module !== 'undefined') module.exports = TideStations;
