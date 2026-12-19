// ---------- Settings screen (MVP row 7) ----------
// Saved on this device only, as cx:next:prefs = { intervalMin, overdueMin, keepAwake, wavePeriod }.
// wavePeriod (Batch 8): "Count wave period in the GO call", off unless turned on;
// the Plan page reads it at once (period.js).
// Reached from Menu → Settings (Batch 8 review). Live reads Overdue time (for the next
// trip started) and Keep screen on (at once) through TripEvents.livePrefs (Batch 15).
// Tracking interval is kept but not shown: Live sends every minute while moving and every
// 5 minutes when stopped, and the family page calls 20 minutes without news "quiet", so a
// 10 or 30 minute interval needs the tracker and family page to know it first.
(function () {
  var KEY = 'cx:next:prefs';
  function $(id) { return document.getElementById(id); }
  var GROUPS = [
    { id: 'intervalMin', title: 'Tracking interval', help: 'How often the boat\'s position is sent. Shorter uses more battery and data.',
      opts: [[1, '1 min'], [5, '5 min'], [10, '10 min'], [30, '30 min']], def: 5, hidden: true },
    { id: 'overdueMin', title: 'Overdue time', help: 'How long after your planned arrival your followers see an overdue notice. Used for the next trip you start; you can still change it under Adjust this trip.',
      opts: [[30, '30 min'], [60, '60 min'], [80, '80 min'], [120, '2 hours']], def: 80 },
    { id: 'keepAwake', title: 'Keep screen on while sharing', help: 'Stops the phone or iPad from pausing tracking when it would go dark. Off: the screen may lock and sharing pauses until you open the page again.',
      opts: [[true, 'On'], [false, 'Off']], def: true }
  ];
  var prefs = {};
  try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && typeof v === 'object') prefs = v; } catch (e) {}
  // Only values on the list count; anything else falls back to the default.
  GROUPS.forEach(function (g) { if (!g.opts.some(function (o) { return o[0] === prefs[g.id]; })) prefs[g.id] = g.def; });

  prefs.wavePeriod = prefs.wavePeriod === true;   // Batch 8: on only when saved as on
  function result(s, kind, id) { var el = $(id || 'prefsResult'); el.textContent = s; el.className = 'result' + (kind ? ' ' + kind : ''); }
  function save(id) {
    try { localStorage.setItem(KEY, JSON.stringify({ intervalMin: prefs.intervalMin, overdueMin: prefs.overdueMin, keepAwake: prefs.keepAwake, wavePeriod: prefs.wavePeriod, savedAt: Date.now() })); result('Saved on this device.', 'good', id); }
    catch (e) { result('Couldn\'t save on this device. Check that private browsing is off.', 'wait', id); }
  }
  var box = $('prefsBox');
  function draw() {
    box.innerHTML = '';
    GROUPS.forEach(function (g) {
      if (g.hidden) return;
      var sec = document.createElement('div'); sec.className = 'pgroup';
      var h = document.createElement('div'); h.className = 'ptitle'; h.id = 'pt_' + g.id; h.textContent = g.title;
      var row = document.createElement('div'); row.className = 'seg'; row.setAttribute('role', 'radiogroup'); row.setAttribute('aria-labelledby', h.id);
      g.opts.forEach(function (o) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = o[1];
        var on = prefs[g.id] === o[0];
        b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on ? 'true' : 'false'); if (on) b.className = 'on';
        b.onclick = function () {
          prefs[g.id] = o[0];
          save('prefsResult');
          draw();
        };
        row.appendChild(b);
      });
      var p = document.createElement('div'); p.className = 'note'; p.textContent = g.help;
      sec.append(h, row, p); box.appendChild(sec);
    });
  }
  draw();

  // ---- Batch 8: Count wave period in the GO call (off by default) ----
  var sw = $('wavePeriodSw');
  if (sw) {
    if (typeof WavePeriod !== 'undefined') $('wavePeriodHelp').textContent = 'Seas under ' + WavePeriod.PERIOD_UNDER_S + ' s apart and ' +
      WavePeriod.SEAS_FROM_FT + ' ft or more lower that point one step: GO to Crossable, Crossable to No-go. Off by default.';
    var drawSw = function () {
      sw.setAttribute('aria-checked', prefs.wavePeriod ? 'true' : 'false');
      $('wavePeriodState').textContent = prefs.wavePeriod ? 'On' : 'Off';
    };
    sw.onclick = function () { prefs.wavePeriod = !prefs.wavePeriod; save('callResult'); drawSw(); };
    drawSw();
  }
})();
