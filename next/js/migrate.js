// ---------- One-time move of what the old /next/ saved (next replaces next) ----------
// next/ was rebuilt from next on Dec 18, 2026 (docs/promote-plan.md, step 1).
// Almost everything the old next/ saved on a phone is read as it is by the new
// code (see docs/promote-next-audit.md). This file fills the few gaps, once,
// before any other script on the page reads saved data:
//   1. My Boat (cx:next:boat) is copied into the saved setup (cx:next:setup),
//      the one record the new pages read for the boat's name and details.
//      The old record is left as it was.
//   2. A trip the old Live screen saved on this device (cx:next:trip) means a
//      trip was started here, so the new "started here" flag is set.
// Rules: versioned (cx:next:migrated holds the last step done), runs again
// harmlessly, never deletes or changes an old value, and never overwrites a
// value the new code already saved. If the phone can't save, it tries again
// on the next page open. Not loaded by the family page (it saves nothing).
// This file lives in tools/promote/next-only/js/ and is copied into next/ by
// tools/promote-next-to-next.sh. Undo: delete it and its <script> lines.
var CXMigrate = (function () {
  'use strict';
  var P = 'cx:next:', MARK = P + 'migrated', VERSION = 1;

  function read(ls, k) {
    try { var v = JSON.parse(ls.getItem(k)); return v && typeof v === 'object' ? v : null; } catch (e) { return null; }
  }

  var STEPS = [
    // 1 (Dec 18): My Boat -> setup.boat (the same copy setup.js makes, done up front
    //   so the Plan page, Live and the family text show the boat's name at once).
    function boatIntoSetup(ls, now) {
      if (ls.getItem(P + 'setup') !== null) return;          // the new setup is there: leave it
      var old = read(ls, P + 'boat');
      if (!old) return;
      var boat = {};
      ['name', 'make', 'length', 'engines', 'colour', 'marina'].forEach(function (k) {
        if (old[k] != null && String(old[k]).trim() !== '') boat[k] = String(old[k]);
      });
      ls.setItem(P + 'setup', JSON.stringify({ v: 1, boat: boat, savedAt: typeof old.savedAt === 'number' ? old.savedAt : now }));
    },
    // 1 (Dec 18): a trip saved here was started here.
    function startedHere(ls) {
      if (ls.getItem(P + 'startedHere') !== null) return;
      var t = read(ls, P + 'trip');
      if (t && typeof t.tripKey === 'string') ls.setItem(P + 'startedHere', 'true');
    }
  ];
  // Which steps belong to which version (VERSION 1: both steps above).
  var UPTO = { 1: 2 };

  // ls: localStorage (or a stand-in with getItem / setItem). Returns what it did.
  function run(ls, now) {
    var done = 0;
    try { done = +ls.getItem(MARK) || 0; } catch (e) { return { ok: false, from: 0, to: 0 }; }
    if (done >= VERSION) return { ok: true, from: done, to: done, ran: 0 };
    var ran = 0;
    try {
      for (var i = 0; i < UPTO[VERSION]; i++) { STEPS[i](ls, now || Date.now()); ran++; }
      ls.setItem(MARK, String(VERSION));               // only after every step saved
    } catch (e) { return { ok: false, from: done, to: done, ran: ran }; }
    return { ok: true, from: done, to: VERSION, ran: ran };
  }

  return { VERSION: VERSION, MARK: MARK, run: run };
})();
if (typeof module !== 'undefined') module.exports = CXMigrate;
else { try { CXMigrate.run(window.localStorage); } catch (e) {} }
