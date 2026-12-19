// ---------- The saved setup (MVP row 8) ----------
// One record on this device: localStorage 'cx:beta:setup'. Onboarding, My Boat
// and the Plan page's verdict read it; later steps (routes, saved trips, Share
// my setup, the AI helper) add to it. Not sent anywhere.
// Decided by RJ, Nov 27: one setup; My Boat moved into it.
//
// Shape (version 1). Every part may be missing; readers fall back to today's
// numbers in settings.js.
// {
//   v: 1,
//   boat: {
//     name, make, length, engines, colour, marina,  // My Boat profile (strings)
//     captain,     // the captain's first name, shown to followers (friends launch)
//     type,        // a Setup chip ('Center console', 'Sportfish', 'Walkaround', 'Express cruiser', 'Trawler',
//                  // 'Sailboat', 'Power catamaran', 'Sailing catamaran'; boaticons.js) or typed text. Older
//                  // setups may say 'Catamaran': iconFor() reads it as a power catamaran, it is never rewritten.
//     cruiseKt,    // number, 5 to 60
//     tankGal,     // number, 10 to 2000
//     burnGph,     // number, 1 to 200
//     burnEstimate // true when burnGph is the rough estimate ("Not sure")
//   },
//   limits: { preset: 'cautious'|'standard'|'experienced'|'custom', seasFt, windKt, noNorthInStream },
//   route: { id: 'abaco' | 'mine' | ... },  // the chosen route (routes.js)
//   myRoute: { name, points: [ { name, lat, lon, stream } ] },  // tapped on the map in Setup; 2 to 12 points
//   followers: [ { name, phone } ],  // first names; phone optional, only pre-fills the text at Start trip
//   answers: [ { text, chip } | { skip: true } ],  // the 7 setup questions, as tapped or typed
//   answersAt, boatCheckedAt, followersCheckedAt,  // (ms) so newer answers refill the forms, but older ones never undo an edit
//   agreedAt,  // when the safety box was ticked (ms)
//   doneAt,    // when onboarding was finished (ms)
//   savedAt
// }
// The boat photo is kept apart, by photo.js, in the browser's database on
// this device (IndexedDB 'cx-beta' > 'files' > 'boat-photo'); never uploaded.
// No ID numbers anywhere (RJ, Nov 26): no hull ID, registration, passport or card.
(function () {
  var KEY = 'cx:beta:setup', OLD_BOAT = 'cx:beta:boat';

  function read(k) {
    try { var v = JSON.parse(localStorage.getItem(k) || 'null'); if (v && typeof v === 'object') return v; } catch (e) {}
    return null;
  }

  // Returns the saved setup, or null if there is none. The first time, it
  // copies My Boat's old record in (the old key is left as it was).
  function load() {
    var s = read(KEY);
    if (s) return s;
    var old = read(OLD_BOAT);
    if (!old) return null;
    var boat = {};
    ['name', 'make', 'length', 'engines', 'colour', 'marina'].forEach(function (k) { if (old[k] != null) boat[k] = String(old[k]); });
    s = { v: 1, boat: boat, savedAt: old.savedAt || Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  // Merges the given parts into the saved setup. Sections that are objects
  // (boat, limits, route) merge field by field; followers is replaced whole.
  // Returns true if it saved.
  function save(parts) {
    var s = load() || { v: 1 };
    Object.keys(parts || {}).forEach(function (k) {
      var v = parts[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) {
        Object.keys(v).forEach(function (f) { s[k][f] = v[f]; });
      } else {
        s[k] = v;
      }
    });
    s.v = 1; s.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
  }

  // ---------- Which map picture for the saved boat type (Batch 12b; RJ, Dec 19) ----------
  // Returns a key of BOAT_ICONS (boaticons.js). Case and extra spaces don't matter. In order:
  // 1. a Setup chip name exactly; 2. words in it, the more specific types first (so "sailing cat"
  // is a sailing catamaran before "cat" makes it a power one; "cat" and "cc" only as whole words);
  // 3. nothing found, or no type: the generic (the walkaround). Only reads; the saved type stays as typed.
  var ICON_WORDS = [
    ['sailing-catamaran', ['sailing cat', 'sail cat', 'sailing catamaran']],
    ['power-catamaran', ['power cat', 'catamaran', /\bcat\b/]],
    ['sailboat', ['sail', 'sloop', 'ketch', 'yawl', 'cutter', 'schooner']],
    ['sportfish', ['sportfish', 'sport fish', 'convertible', 'flybridge fish']],
    ['trawler', ['trawler', 'grand banks', 'downeast', 'lobster']],
    ['express-cruiser', ['express', 'cruiser', 'sundancer', 'cabin cruiser']],
    ['walkaround', ['walkaround', 'walk around', 'walk-around', 'cuddy']],
    ['center-console', ['center console', 'centre console', /\bcc\b/, 'console', 'skiff', 'bay boat']]
  ];
  var BI = typeof BOAT_TYPES !== 'undefined' ? { BOAT_TYPES: BOAT_TYPES, GENERIC_ICON: GENERIC_ICON }
    : typeof require === 'function' ? require('./boaticons.js') : { BOAT_TYPES: [], GENERIC_ICON: 'walkaround' };
  function iconFor(type) {
    var t = typeof type === 'string' ? type.toLowerCase().replace(/\s+/g, ' ').trim() : '';
    if (!t) return BI.GENERIC_ICON;
    for (var i = 0; i < BI.BOAT_TYPES.length; i++) {
      if (BI.BOAT_TYPES[i].toLowerCase() === t) return BI.BOAT_TYPES[i].toLowerCase().replace(/ /g, '-');
    }
    for (var j = 0; j < ICON_WORDS.length; j++) {
      var words = ICON_WORDS[j][1];
      for (var k = 0; k < words.length; k++) {
        if (typeof words[k] === 'string' ? t.indexOf(words[k]) >= 0 : words[k].test(t)) return ICON_WORDS[j][0];
      }
    }
    return BI.GENERIC_ICON;
  }

  var api = { KEY: KEY, load: load, save: save, iconFor: iconFor };
  if (typeof window !== 'undefined') window.CXSetup = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
