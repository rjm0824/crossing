// ---------- Setup as one page: reading and checking the boxes (Batch 7b) ----------
// RJ, Dec 18: Welcome, then one page (boat, limits, route, followers) instead
// of the questions. One box holds one answer: "31 ft" in Length is 31 feet,
// "215 gal" in Fuel tank is 215 gallons. Two numbers in one box are never split
// or guessed; the box says so beside it. Only boat name and cruise speed are
// needed. Ranges are the same as the old question steps and My Boat.
// No page code here (Node checks: beta/test/trip.test.js).
var SetupForm = (function () {
  'use strict';
  var NUMS = {
    length: { label: 'Length', unit: 'feet', min: 10, max: 200, eg: '31' },
    cruise: { label: 'Cruise speed', unit: 'knots', min: 5, max: 60, eg: '26', key: 'cruiseKt' },
    tank:   { label: 'Fuel tank', unit: 'gallons', min: 10, max: 2000, eg: '215', key: 'tankGal' },
    burn:   { label: 'Fuel burn', unit: 'gallons an hour', min: 1, max: 200, eg: '28', key: 'burnGph' }
  };
  // Where each number goes when it is typed in the wrong box.
  var OTHER = { length: 'Cruise speed, Fuel tank and Fuel burn have their own boxes below.',
    cruise: 'Fuel tank and Fuel burn have their own boxes below.',
    tank: 'Length and Fuel burn have their own boxes.', burn: 'Length and Fuel tank have their own boxes above.' };
  // Top to bottom, so the first problem is the highest one on the page.
  var ORDER = ['name', 'length', 'cruise', 'tank', 'burn', 'captain'];
  var LIMITS = { seasFt: [1, 8], windKt: [5, 30] };
  var PRESETS = [['cautious', 'Cautious', 3, 12], ['standard', 'Standard', 4, 15], ['experienced', 'Experienced', 5, 18]];
  var MAX_FOLLOWERS = 12;

  function clip(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }

  // One number from a box: "31", "31 ft", "31'", "1,200", "26,5". Returns
  // { empty } | { n } | { many } (two or more numbers) | { bad }.
  function readNum(raw) {
    var t = clip(raw, 40);
    if (!t) return { empty: true };
    var found = t.match(/\d+(?:[.,]\d+)*/g) || [];
    if (found.length > 1) return { many: true };
    if (!found.length) return { bad: true };
    var s = found[0];
    if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');   // 1,200 gallons
    else s = s.replace(',', '.');                                  // 26,5 knots
    var n = Number(s);
    if (!isFinite(n)) return { bad: true };
    if (/^\s*-/.test(t)) n = -n;
    return { n: n };
  }
  function rangeMsg(k) {
    var f = NUMS[k];
    return 'Enter a number from ' + f.min + ' to ' + f.max + ' ' + f.unit + ', like ' + f.eg + '.';
  }
  // Limits keep half steps (a friend's link can carry 4.5 ft); never rounded to a whole foot.
  function clamp(v, r, dflt) { v = Number(v); return isFinite(v) ? Math.max(r[0], Math.min(r[1], Math.round(v * 2) / 2)) : dflt; }
  // The preset whose numbers these are, else 'custom'.
  function presetFor(seas, wind) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i][2] === seas && PRESETS[i][3] === wind) return PRESETS[i][0];
    return 'custom';
  }

  // Rough fuel burn for "Estimate for me": by length, engines and boat type.
  function estimateBurn(length, engines, type) {
    var len = Number(length);
    if (!len || !isFinite(len)) return null;
    var e = String(engines || '').toLowerCase(), k = 1;
    if (/single|one\b/.test(e)) k = 0.7;
    if (/triple|three/.test(e)) k = 1.35;
    if (/quad|four/.test(e)) k = 1.7;
    if (/diesel/.test(e)) k *= 0.75;
    if (/catamaran/i.test(type || '')) k *= 0.9;
    return Math.max(3, Math.round(len * 0.55 * k));
  }

  // values: the page's boxes (strings) plus limits, routeId and followers.
  // Returns { ok, errors: { field: words }, first: field or null, parts } where
  // parts is what CXSetup.save() takes (boat fields merge; followers replace).
  function validate(v) {
    v = v || {};
    var errors = {}, boat = {};
    boat.name = clip(v.name, 40);
    if (!boat.name) errors.name = 'Add your boat’s name. A nickname is fine.';
    boat.captain = clip(v.captain, 30);
    Object.keys(NUMS).forEach(function (k) {
      var f = NUMS[k], r = readNum(v[k]);
      if (r.empty) {
        if (k === 'cruise') errors.cruise = 'Add your cruise speed in knots, like 26. Plan uses it for times and fuel.';
        if (k === 'length') boat.length = ''; else if (f.key) boat[f.key] = null;
        return;
      }
      if (r.many) { errors[k] = 'One number here, the ' + f.label.toLowerCase() + ' in ' + f.unit + '. ' + OTHER[k]; return; }
      if (r.bad || r.n < f.min || r.n > f.max) { errors[k] = rangeMsg(k); return; }
      if (k === 'length') boat.length = String(Math.round(r.n));
      else boat[f.key] = Math.round(r.n * 10) / 10;
    });
    boat.burnEstimate = !!(v.burnEstimate && boat.burnGph != null);
    // Engines have no box here; saved only when "Describe your boat" filled
    // them (Batch 14), else what is saved is kept. Boat type: saved when
    // Describe filled it or the captain picked a chip or typed one (Batch 12b,
    // typePicked); else the saved type is kept as it was (never rewritten).
    var filled = Array.isArray(v.filled) ? v.filled : [];
    if ((filled.indexOf('type') >= 0 || v.typePicked) && clip(v.type, 40)) boat.type = clip(v.type, 40);
    if (filled.indexOf('engines') >= 0 && clip(v.engines, 60)) boat.engines = clip(v.engines, 60);
    var L = v.limits || {};
    var limits = {
      preset: ['cautious', 'standard', 'experienced', 'custom'].indexOf(L.preset) >= 0 ? L.preset : 'custom',
      seasFt: clamp(L.seasFt, LIMITS.seasFt, 4), windKt: clamp(L.windKt, LIMITS.windKt, 15),
      noNorthInStream: L.noNorthInStream !== false
    };
    var followers = (Array.isArray(v.followers) ? v.followers : []).map(function (f) {
      return { name: clip(f && f.name, 40), phone: clip(f && f.phone, 24) };
    }).filter(function (f) { return f.name; }).slice(0, MAX_FOLLOWERS);
    var first = null;
    for (var i = 0; i < ORDER.length; i++) if (errors[ORDER[i]]) { first = ORDER[i]; break; }
    return {
      ok: !first, errors: errors, first: first,
      parts: { boat: boat, limits: limits, route: { id: String(v.routeId || 'abaco'), dir: v.routeDir === 'home' ? 'home' : 'over' }, followers: followers }
    };
  }

  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  // The old question answers (before Batch 7b) as box values, as the old
  // Setup read them: chips exactly, typed answers as written, for the captain
  // to check. Only used to fill boxes that are still empty.
  function fromAnswers(a) {
    var f = { name: '', type: '', length: '', engines: '', cruise: '', tank: '', burn: '', burnEstimate: false, followers: [] };
    a = Array.isArray(a) ? a : [];
    function A(i) { return a[i] && !a[i].skip && typeof a[i].text === 'string' ? a[i] : null; }
    var m;
    if (A(0)) f.name = A(0).chip && A(0).text === 'No name yet' ? '' : A(0).text;
    if (A(1)) f.type = A(1).text;
    if (A(2)) {
      if (A(2).chip && (m = /^(\d+) ft · (.+)$/.exec(A(2).text))) { f.length = m[1]; f.engines = cap(m[2]); }
      else f.engines = A(2).text;
    }
    if (A(3)) {
      if (A(3).chip && (m = /^(\d+) kt · (\d+) gal$/.exec(A(3).text))) { f.cruise = m[1]; f.tank = m[2]; }
      else f.cruise = A(3).text;
    }
    if (A(4)) {
      if (A(4).chip && A(4).text === 'Not sure') {
        var est = estimateBurn(f.length, f.engines, f.type);
        if (est) { f.burn = String(est); f.burnEstimate = true; }
      } else if (A(4).chip && (m = /^(\d+) gph$/.exec(A(4).text))) f.burn = m[1];
      else f.burn = A(4).text;
    }
    if (A(6)) {
      var t = A(6).text;
      if (A(6).chip && t === 'Set up later') f.followers = [];
      else if (A(6).chip && t === 'Just one person') f.followers = [''];
      else f.followers = t.split(/\s*(?:,|\+|&|\band\b)\s*/i).map(function (n) { return clip(n, 40); }).filter(Boolean).slice(0, 6);
    }
    return f;
  }

  // The page's starting values: what is saved, else sensible starting values
  // (Standard limits, the Abaco route, no followers). Old question answers
  // that were never saved into the boat fill only the boxes still empty.
  function fromSaved(s) {
    s = s || {};
    var b = s.boat || {}, L = s.limits || {};
    var str = function (x) { return x == null || x === '' ? '' : String(x); };
    var inR = function (x, r, d) { return typeof x === 'number' && x >= r[0] && x <= r[1] ? x : d; };
    var seas = inR(L.seasFt, LIMITS.seasFt, 4), wind = inR(L.windKt, LIMITS.windKt, 15);
    var preset = ['cautious', 'standard', 'experienced', 'custom'].indexOf(L.preset) >= 0 ? L.preset
      : s.limits ? presetFor(seas, wind) : 'standard';
    // The route last picked (routes.js routeChoice: the setup's, or the pick made before any setup).
    var pick = typeof routeChoice === 'function' ? routeChoice(s) : (s.route || null);
    var v = {
      name: str(b.name), captain: str(b.captain), length: str(b.length),
      cruise: str(b.cruiseKt), tank: str(b.tankGal), burn: str(b.burnGph), burnEstimate: !!b.burnEstimate,
      type: str(b.type), engines: str(b.engines),
      limits: { preset: preset, seasFt: seas, windKt: wind, noNorthInStream: L.noNorthInStream !== false },
      routeId: (pick && pick.id) || 'abaco',
      routeDir: pick && pick.dir === 'home' ? 'home' : 'over',
      followers: Array.isArray(s.followers) ? s.followers.map(function (f) { return { name: str(f && f.name), phone: str(f && f.phone) }; }) : [],
      friend: s.prefilled === 'friend',
      // What the friend's link carried (share.js); null for links from before the list was kept.
      friendKeys: s.prefilled === 'friend' && Array.isArray(s.prefilledKeys) ? s.prefilledKeys.slice() : null
    };
    if (Array.isArray(s.answers) && s.answers.length) {
      var f = fromAnswers(s.answers);
      if ((s.answersAt || 0) > (s.boatCheckedAt || 0)) {
        ['name', 'type', 'length', 'engines', 'cruise', 'tank'].forEach(function (k) { if (v[k] === '' && f[k]) v[k] = f[k]; });
        if (v.burn === '' && f.burn) { v.burn = f.burn; v.burnEstimate = f.burnEstimate; }
      }
      if ((s.answersAt || 0) > (s.followersCheckedAt || 0) && !v.followers.length && f.followers.length) {
        v.followers = f.followers.map(function (n) { return { name: n, phone: '' }; });
      }
    }
    return v;
  }

  return { NUMS: NUMS, ORDER: ORDER, PRESETS: PRESETS, LIMITS: LIMITS, MAX_FOLLOWERS: MAX_FOLLOWERS,
    readNum: readNum, validate: validate, fromSaved: fromSaved, fromAnswers: fromAnswers, presetFor: presetFor, estimateBurn: estimateBurn, clip: clip };
})();
if (typeof window !== 'undefined') window.SetupForm = SetupForm;
if (typeof module !== 'undefined') module.exports = SetupForm;
