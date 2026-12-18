// What the OLD next/ (before Dec 18, 2026) saved on a phone, in its own shapes,
// taken from its code (git show 375d878:next/js/...). Used by migrate.test.js
// and migrate-screens.js to check the rebuilt next/ reads all of it.
// opts.underway: the trip is still running (else it ended on arrival).
'use strict';
function oldNextData(now, opts) {
  opts = opts || {};
  var H = 3600e3, M = 60e3;
  var started = opts.underway ? now - 2 * H : now - 20 * 24 * H;
  var ended = started + 5 * H + 40 * M;
  // The last shared position: 6 minutes ago on an underway trip, 10 minutes before the end otherwise.
  var lastT = opts.underway ? now - 6 * M : ended - 10 * M, step = opts.underway ? 1.5 * M : 5 * M;
  var trip = {                                     // live.js startTrip(), as saved by saveTrip()
    tripKey: 'old-trip-key-0001', familyKey: 'old-family-key-0001', dir: 'home',
    startedAt: started, clockOffsetMs: 120,
    plannedArrival: started + 6 * H, overdueAt: started + 7 * H + 20 * M,
    hideStart: true, startPoint: { lat: 26.69501, lon: -77.13002 }, gateOpened: true,
    status: opts.underway ? 'underway' : 'ended',
    endedAt: opts.underway ? null : ended, endedHow: opts.underway ? null : 'arrived',
    practice: false, overdueTest: false, lastRecordT: lastT,
    endRule: { kind: 'route' }, passedLast: false
  };
  // The trail of shared positions: Guana Cay toward Palm Beach.
  var trail = [];
  for (var i = 0; i < 60; i++) trail.push({ lat: Math.round((26.70 + i * 0.0012) * 1e5) / 1e5, lon: Math.round((-77.20 - i * 0.045) * 1e5) / 1e5, t: lastT - (59 - i) * step });
  return {
    // Saved through Queue.store (prefix cx:next:)
    'cx:next:trip': JSON.stringify(trip),
    'cx:next:trail': JSON.stringify(trail),
    'cx:next:invite': JSON.stringify('example-invite-for-tests'),
    'cx:next:homeport': JSON.stringify({ lat: 26.7725, lon: -80.05123 }),
    'cx:next:queue': JSON.stringify(opts.underway ? [{ id: 'p' + (now - M), t: now - M, kind: 'pos', lat: 26.77, lon: -79.9, sog: 22.5 }] : []),
    'cx:next:log': JSON.stringify([{ id: 'p' + (now - 2 * M), t: now - 2 * M, text: 'Position', state: 'received', rt: now - 2 * M + 900 }]),
    'cx:next:lastrx': JSON.stringify(now - 2 * M),
    // My Boat (boat.js)
    'cx:next:boat': JSON.stringify({ name: "Goof n' Off", make: 'Center console 39', length: '39', engines: 'Twin 300 hp outboards', colour: 'White with a blue stripe', marina: 'North Palm Beach', savedAt: now - 30 * 24 * H }),
    // Settings (prefs.js)
    'cx:next:prefs': JSON.stringify({ intervalMin: 10, overdueMin: 120, keepAwake: true, savedAt: now - 25 * 24 * H }),
    // Safety checklist (safety.js)
    'cx:next:safety': JSON.stringify({ ticks: { pfd: true, flares: true, vhf: true, epirb: false }, savedAt: now - 21 * 24 * H }),
    // Crossing log (log.js)
    'cx:next:crosslog': JSON.stringify([
      { t: now - 21 * 24 * H, what: 'Left the dock', text: '' },
      { t: now - 21 * 24 * H + 3 * H, what: 'Note', text: 'Seas 2 ft, light east wind' },
      { t: now - 21 * 24 * H + 6 * H, what: 'Arrived', text: '' }
    ]),
    // Plan page (plan.js, boot.js): no prefix, shared with the live page's crossDay
    'crossDay': '2026-11-29',
    'crossDep': JSON.stringify({ day: '2026-11-29', ms: Date.UTC(2026, 10, 29, 12, 0), home: true, actual: true }),
    'goday-ticks': JSON.stringify({ 0: true, 1: true, 3: true })
  };
}
module.exports = oldNextData;
