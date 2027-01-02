// ---------- Family tab (captain's view, MVP row 7) ----------
// Shows the family link for the trip on this device, "Share again" and
// "Open the family page". It only READS the trip the Live screen saved
// (cx:beta:trip) and never changes it or calls the tracker. It notes when the
// link was shared (cx:beta:linkSent, the trip key) for the Live screen.
(function () {
  var MIN = 60e3, HOUR = 3600e3, LINK_OPEN_MS = 2 * HOUR;   // the link closes 2 h after the trip ends
  var trip = null;
  try { trip = JSON.parse(localStorage.getItem('cx:beta:trip') || 'null'); } catch (e) {}
  // Same direction as the trip, like the Live screen does (route names come from settings.js).
  if (trip && trip.dir && trip.dir !== (HOME ? 'home' : 'over')) {
    var p = new URLSearchParams(location.search);
    if (trip.dir === 'home') p.set('trip', 'home'); else p.delete('trip');
    location.replace(location.pathname + (p.toString() ? '?' + p : '')); return;
  }
  var PRACTICE_LINK = 'Practice trip: the link only works for a real trip.';
  var key = trip && typeof trip.familyKey === 'string' && /^[A-Za-z0-9_-]{8,200}$/.test(trip.familyKey) ? trip.familyKey : null;

  function tz(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); }
  function t(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function show(id, on) { $(id).hidden = !on; }
  function say(id, s) { $(id).textContent = s; }
  function result(s, kind) { var el = $('famResult'); el.textContent = s; el.className = 'result' + (kind ? ' ' + kind : ''); }
  // The trip's start and finish (routes step 2): from the trip's own route copy. A trip
  // with no copy is Abaco, unless it says it ran another route: then null, and no place
  // is named, so a follower is never told the wrong one.
  function tripRoute() {
    var pts = trip.routeCopy && Array.isArray(trip.routeCopy.points) ? trip.routeCopy.points : null;
    if (pts && pts.length >= 2) return { abaco: false, from: pts[0].name, to: pts[pts.length - 1].name };
    if (trip.routeOther || (trip.routeId && trip.routeId !== 'abaco')) return null;
    return { abaco: true, from: WP[0].name, to: DEST };
  }
  function routeText() {
    if (trip.type === 'track') return 'Just tracking';
    var r = tripRoute();
    if (!r) return trip.routeOther ? 'Route from the other device' : 'This trip\'s route is no longer saved';   // Live's words
    return r.from + ' \u2192 ' + r.to;
  }
  function familyLink() {
    return location.origin + location.pathname.replace(/[^/]*$/, '') + 'family.html#k=' + key;
  }
  // Word for word the Live screen's "Send link to family" message (version A,
  // draft wording for RJ's attorney). Keep the two in step.
  function familyText() {
    var boat = trip.practice ? 'Practice run' : (trip.boat || 'the boat');
    if (trip.type === 'track') {
      return 'Out on ' + boat + ' from ' + tz(trip.leftAt || trip.startedAt) + ', back by ' + tz(trip.plannedArrival) + '. ' +
        'You can follow the boat live here, no app needed: ' + familyLink() + '\n' +
        'If you haven\'t heard from me by ' + tz(trip.overdueAt) + ', check the link first, then give me a call.';
    }
    var r = tripRoute();
    return (HOME ? 'Heading home! ' : !r ? 'On the way! ' : r.abaco ? 'Heading to Abaco! ' : 'Heading to ' + r.to + '! ') +
      (trip.leftAt ? 'Left ' : 'Leaving ') + (r ? r.from + ' ' : '') + 'on ' + boat + ' at ' + tz(trip.leftAt || trip.startedAt) +
      ', aiming ' + (r ? 'for ' + r.to : 'to arrive') + ' around ' + tz(BoatSpeed.arrivalFor(trip, Date.now()).ms) + '. ' +
      'You can follow the boat live here, no app needed: ' + familyLink() + '\n' +
      'If you haven\'t heard from me by ' + tz(trip.overdueAt) + ', check the link first, then give me a call.';
  }

  var now = Date.now();
  var underway = !!(key && trip.status === 'underway');
  var ended = !!(key && trip.status === 'ended' && trip.endedAt);
  var linkOpen = underway || (ended && now < trip.endedAt + LINK_OPEN_MS);

  show('famNone', !key || !linkOpen);
  show('famTrip', !!key && linkOpen);
  if (!key) {
    say('famNoneText', 'No trip on this device right now. Start a trip on Live to get a tracking link.');
  } else if (!linkOpen) {
    say('famNoneText', 'Your last trip ended at ' + t(trip.endedAt) + '. Its tracking link has closed. Start a new trip on Live to get a new link.');
  } else {
    say('famRoute', (trip.practice ? 'Practice run: ' : '') + routeText());
    if (underway) {
      say('famState', 'Sharing now');
      $('famState').className = 'fstate on';
      // Batch 13: the Live screen's estimate from the boat's real speed while it is fresh, else the plan.
      var arr = BoatSpeed.arrivalFor(trip, now);
      say('famWhen', (arr.live ? 'Arriving about ' + tz(arr.ms) + ' at the boat\'s speed now' : 'Planned arrival about ' + tz(arr.ms)) + '. If you are not in by ' + t(trip.overdueAt) + ', your followers see an overdue notice.');
    } else {
      say('famState', trip.endedHow === 'stopped' ? 'Sharing stopped' : 'Arrived');
      $('famState').className = 'fstate';
      say('famWhen', 'Trip ended at ' + t(trip.endedAt) + '. Followers see how it ended, with no position, until about ' + t(trip.endedAt + LINK_OPEN_MS) + '. Then the link closes.');
    }
    // A practice trip's link only works for a real trip (review fix): it is never
    // shown, copied or opened, and Share again is hidden (Batch 15; the Family tip
    // points at this message instead).
    $('famLink').textContent = trip.practice ? PRACTICE_LINK : familyLink();
    if (trip.practice) $('famLink').style.fontFamily = 'inherit';
    $('famOpen').href = trip.practice ? '#' : familyLink();
    show('famCopy', !trip.practice); show('famOpen', !trip.practice);
    // Nothing new to share once the trip is over, and nothing to send in a practice trip (Batch 15).
    show('famShare', underway && !trip.practice);
    $('famTrip').setAttribute('data-underway', underway ? '1' : '');
    $('famTrip').setAttribute('data-practice', trip.practice ? '1' : '');
    if (trip.practice) say('famShareNote', 'On a real trip, Share again sends your followers the tracking link. Nothing from a practice trip is sent.');
  }

  // The Live screen's "Tracking link not sent yet" line goes once the link has gone
  // out here too. A separate note, so this tab still never changes the trip.
  function sent() { try { localStorage.setItem('cx:beta:linkSent', JSON.stringify(trip.tripKey)); } catch (e) {} }
  $('famShare').onclick = function () {
    if (trip.practice) { result(PRACTICE_LINK, 'wait'); return; }
    sent();
    var msg = familyText();
    var copyInstead = function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).then(function () { result('Message copied. Paste it into a text to your family.', 'good'); },
          function () { result('Couldn\'t open the share screen. Use Copy link instead.', 'wait'); });
      } else result('Couldn\'t open the share screen. Use Copy link instead.', 'wait');
    };
    if (navigator.share) {
      result('Share screen opened', 'good');
      navigator.share({ text: msg }).catch(function (e) {
        if (e && e.name === 'AbortError') result(''); else copyInstead();
      });
    } else copyInstead();
  };
  $('famCopy').onclick = function () {
    if (trip.practice) { result(PRACTICE_LINK, 'wait'); return; }
    var link = familyLink();
    var fallback = function () {
      var r = document.createRange(); r.selectNodeContents($('famLink'));
      var s = getSelection(); s.removeAllRanges(); s.addRange(r);
      result('Couldn\'t copy by itself. The link above is selected: press and hold it to copy.', 'wait');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(function () { sent(); result('Link copied', 'good'); }, fallback);
    } else fallback();
  };
})();
