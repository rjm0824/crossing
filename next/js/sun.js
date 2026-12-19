// ---------- Sunrise and sunset, worked out on the phone (Batch 6b) ----------
// For Menu > Look > Auto: Dark by day, Night from sunset to sunrise where the
// boat is. No network, nothing sent: plain maths from NOAA's solar calculator
// (the equations in NOAA's "General Solar Position Calculations" and its
// sunrise/sunset spreadsheet, after Jean Meeus, "Astronomical Algorithms").
// Good to about a minute in Florida and the Bahamas.
// Sunrise and sunset are the sun's top edge on the horizon, as in tide tables
// and weather apps (the sun's centre 0.833 degrees below it).
// Undo: delete this file and its <script> lines; look.js then treats Auto as Dark.
var Sun = (function () {
  var RAD = Math.PI / 180, DAY = 86400e3, EDGE = -0.833;

  // The sun's place in the sky for a moment: declination (degrees) and the
  // equation of time (minutes: how far sundial time runs ahead of clock time).
  function solar(ms) {
    var T = (ms / DAY + 2440587.5 - 2451545) / 36525;           // Julian centuries since 2000
    var L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    var M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    var e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    var C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
      Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
    var om = 125.04 - 1934.136 * T;
    var lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(om * RAD);
    var eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    var eps = eps0 + 0.00256 * Math.cos(om * RAD);
    var decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD)) / RAD;
    var y = Math.pow(Math.tan(eps * RAD / 2), 2);
    var eot = 4 / RAD * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) +
      4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) -
      0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
    return { decl: decl, eot: eot };
  }

  // How high the sun is (degrees; below zero after sunset) at a moment and place.
  function altitude(ms, lat, lon) {
    var s = solar(ms);
    var minutes = ((ms % DAY) + DAY) % DAY / 60e3;                 // UTC minutes into the day
    var tst = ((minutes + s.eot + 4 * lon) % 1440 + 1440) % 1440;   // sundial minutes at this longitude
    var ha = tst / 4 - 180;
    var cz = Math.sin(lat * RAD) * Math.sin(s.decl * RAD) + Math.cos(lat * RAD) * Math.cos(s.decl * RAD) * Math.cos(ha * RAD);
    return 90 - Math.acos(Math.max(-1, Math.min(1, cz))) / RAD;
  }

  // Sunrise, solar noon and sunset (ms) for the local day that holds the moment
  // `ms` at this place. In the far north rise/set are null and `always` says
  // 'day' (midnight sun) or 'night' (polar night).
  function times(ms, lat, lon) {
    var localDay = Math.floor((ms + lon / 15 * 3600e3) / DAY) * DAY;  // 00:00 UTC of the place's own date
    function noonNear(t) { return localDay + (720 - 4 * lon - solar(t).eot) * 60e3; }
    function halfDay(t) {
      var d = solar(t).decl * RAD, la = lat * RAD;
      var c = (Math.cos((90 - EDGE) * RAD) - Math.sin(la) * Math.sin(d)) / (Math.cos(la) * Math.cos(d));
      if (c > 1) return 'night';
      if (c < -1) return 'day';
      return Math.acos(c) / RAD * 4 * 60e3;                        // ms from noon to sunrise or sunset
    }
    var noon = noonNear(localDay + DAY / 2);
    noon = noonNear(noon);
    var h = halfDay(noon);
    if (typeof h === 'string') return { rise: null, set: null, noon: noon, always: h };
    // Once more at each end, with the sun's place at that time (the sun moves through the day).
    var hr = halfDay(noon - h), hs = halfDay(noon + h);
    var rise = noon - (typeof hr === 'number' ? hr : h), set = noon + (typeof hs === 'number' ? hs : h);
    return { rise: rise, set: set, noon: noon, always: null };
  }

  // After sunset and before sunrise.
  function isDark(ms, lat, lon) { return altitude(ms, lat, lon) < EDGE; }

  return { times: times, altitude: altitude, isDark: isDark };
})();
if (typeof module !== 'undefined') module.exports = Sun;
