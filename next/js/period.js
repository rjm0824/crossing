// ---------- Wave period in the GO call (Batch 8) ----------
// An option in Settings, off unless the captain turns it on (saved as
// cx:next:prefs.wavePeriod). When on, a point on the route where the seas come
// close together (short period) and are big enough to matter lowers that point's
// call one step: GO to Crossable, Crossable to No-go. Any wave direction for now.
// Why: on Nov 30, short, steep head seas were the worst of the crossing, and the
// seas height alone missed them.
// Calculations only, no screen code. Loaded by the Plan and Setup pages before
// forecast.js runs scoreRun, and by Node for tests.
// Planning aid, not for navigation. The captain decides.
var WavePeriod = (function () {
  'use strict';

  // The limits: easy to change later.
  var PERIOD_UNDER_S = 6;    // seas closer together than this (seconds) count as short...
  var SEAS_FROM_FT = 2;      // ...when they are this high or more (feet)
  var KEY = 'cx:next:prefs', FIELD = 'wavePeriod';

  var isNum = function (v) { return typeof v === 'number' && isFinite(v); };
  // "the Gulf Stream" reads better than "Gulf Stream"; other names as they are.
  var place = function (name) { name = String(name || 'a point on the route'); return /^Gulf Stream/.test(name) ? 'the ' + name : name; };
  // Seconds as shown everywhere (call line, notes, hour-by-hour table). Under 10 s:
  // rounded DOWN to one decimal, so 5.96 s shows as 5.9, never 6 (which would read
  // as over the limit). 10 s and over: whole seconds.
  var secs = function (p) {
    if (!isNum(p)) return '';
    if (p >= 10) return String(Math.round(p));
    var t = Math.floor(p * 10) / 10; return (t % 1 ? t.toFixed(1) : String(t));
  };

  // point: { wave (ft), per (s), name }; opts: { on }.
  // Returns { step: 0 or 1, why: plain words or '' }.
  function step(point, opts) {
    if (!opts || opts.on !== true || !point) return { step: 0, why: '' };
    var w = point.wave, p = point.per;
    if (!isNum(w) || !isNum(p) || p <= 0) return { step: 0, why: '' };
    if (p < PERIOD_UNDER_S && w >= SEAS_FROM_FT) {
      return { step: 1, why: 'Short, steep seas at ' + place(point.name) + ': ' + secs(p) + ' s apart (' + w.toFixed(1) + ' ft)' };
    }
    return { step: 0, why: '' };
  }
  // A point's level (0 GO, 1 Crossable, 2 No-go; -1 no data) after the rule.
  function lower(level, point, opts) {
    if (level < 0) return level;
    return Math.min(2, level + step(point, opts).step);
  }
  // On only when saved as true.
  function isOn(store) {
    try {
      var s = store || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!s) return false;
      var v = JSON.parse(s.getItem(KEY) || 'null');
      return !!(v && typeof v === 'object' && v[FIELD] === true);
    } catch (e) { return false; }
  }
  // For "How the call works" on the Plan page.
  // The call line under the badge: the point that lowered the call, plus how many
  // other points also had short seas ("... and 2 more points (see the notes)").
  function callLine(why, more) {
    why = String(why || '');
    var s = why.charAt(0).toLowerCase() + why.slice(1).replace(': ', ', ');
    more = isNum(more) ? Math.floor(more) : 0;
    if (more > 0) s += ', and ' + more + ' more point' + (more === 1 ? '' : 's') + ' (see the notes)';
    return s;
  }
  function howText(on) {
    var rule = 'seas under ' + PERIOD_UNDER_S + ' s apart and ' + SEAS_FROM_FT + ' ft or more at a point lower that point one step (GO to Crossable, Crossable to No-go).';
    return on ? 'Wave period is on (Settings): ' + rule
      : 'Wave period is off. Turn it on in Menu \u2192 Settings to count it: ' + rule;
  }

  return { PERIOD_UNDER_S: PERIOD_UNDER_S, SEAS_FROM_FT: SEAS_FROM_FT, KEY: KEY, FIELD: FIELD,
    step: step, lower: lower, isOn: isOn, howText: howText, secs: secs, callLine: callLine };
})();
if (typeof module !== 'undefined') module.exports = WavePeriod;
