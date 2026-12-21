// ---------- Family page ----------
// Reads one trip with the family key from the link (#k=...). Holds everything
// in memory only: nothing is saved on the follower's phone. All text from the
// tracker is placed on the page as plain text, never as page code.
// Planning aid, not for navigation. This page cannot call for help.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var MIN = 60e3;
  var key = (location.hash.match(/[#&]k=([A-Za-z0-9_-]+)/) || [])[1] || null;

  var held = null;          // the last good underway answer
  var ended = null;         // the last good ended answer
  var items = [], maxSeq = 0;
  var clockOffset = 0;      // service time minus this phone's time
  var lastGoodAt = null;    // this phone's time of the last good read
  // A practice trip's link (review fix, Dec 18): it only works for a real trip, and
  // this page never asks the tracker about a made-up key.
  var practice = !!key && /^practice-/.test(key);
  var error = !key ? 'nokey' : practice ? 'practice' : null;
  var closed = false, timer = null, reading = false, pollMs = 30e3;
  var map = null;
  // Kept from the underway answers for the arrived page (D16): the named
  // route points and the start time. Never a position.
  var seenRoute = null, parked = false, arrTip = null, destMk = null;
  // The last position this page itself was sent during the trip (memory only), for
  // the "stopped sharing" note. The tracker sends no position once a trip ends.
  var lastSeen = null;

  // Times in the follower's own zone.
  function t(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function tz(ms) { return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); }
  function ago(ms) {
    var m = Math.max(0, Math.round(ms / MIN));
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min ago';
  }
  function dur(ms) {
    var m = Math.max(0, Math.floor(ms / MIN));
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' m';
  }
  // Followers get miles and mph (Batch 13); the captain's own screens keep nm and kt.
  function nm(v) { var m = v * 1.150779; return (m < 10 ? Math.round(m * 10) / 10 : BoatSpeed.miles(v)) + (m >= 0.95 && m < 1.05 ? ' mile' : ' miles'); }
  function svcNow() { return Date.now() + clockOffset; }
  function set(id, s) { $(id).textContent = s || ''; $(id).hidden = !s; }

  // ---- Reading ----
  function schedule(ms) { clearTimeout(timer); if (!closed) timer = setTimeout(readNow, ms); }
  // The route this page holds (routes step 5): points, the curvy line when the trip
  // has one ([{lat, lon}]), its version and when the captain changed it.
  function linePts(l) { return Array.isArray(l) ? l.map(function (q) { return { lat: q[0], lon: q[1] }; }) : null; }
  function keepRoute(r, v, t, startedAt) {
    var line = linePts(r.line) || (seenRoute && (v || 1) === seenRoute.v ? seenRoute.line : null);
    var changed = !!seenRoute && (v || 1) > (seenRoute.v || 1);
    // The start of a changed route reads "Route changed here, 2:40 PM" (the plan's start mark).
    var pts = (r.points || []).map(function (p, i) {
      return i === 0 && (v || 1) > 1 && t && p.name === 'Route changed here'
        ? { name: p.name + ', ' + new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), lat: p.lat, lon: p.lon } : p;
    });
    seenRoute = { points: pts, line: line, v: v || 1, t: t || null, startedAt: startedAt };
    if (changed && map && map.setRoute) map.setRoute(seenRoute.points, seenRoute.line);
  }
  function readNow() {
    if (closed || reading || !key || practice) return;
    if (document.visibilityState === 'hidden') return;     // read again on return
    reading = true;
    var body = { familyKey: key };
    if (held && maxSeq) body.after = maxSeq;
    // The curvy line (routes step 5) is sent only when this page doesn't hold its version.
    if (seenRoute && seenRoute.line && seenRoute.v) body.haveRoute = seenRoute.v;
    var sentAt = Date.now();
    Tracker.call('/v1/read', body).then(function (res) {
      reading = false;
      var gotAt = Date.now();
      if (!res.ok) {
        error = res.error === 'not_found' ? 'not_found' : (res.error || 'network');
        if (error === 'not_found') { closed = true; held = null; ended = null; }
        render();
        schedule(pollMs);
        return;
      }
      var d = res.data;
      error = null;
      lastGoodAt = gotAt;
      if (typeof d.now === 'number') clockOffset = d.now - (sentAt + gotAt) / 2;
      if (d.pollSeconds) pollMs = Math.max(10, d.pollSeconds) * 1000;
      if (d.status === 'underway') {
        held = d;
        if (d.last && typeof d.last.lat === 'number') lastSeen = d.last;
        if (d.route && d.route.points && d.route.points.length) keepRoute(d.route, d.routeV, d.routeT, d.startedAt);
        (d.items || []).forEach(function (it) {
          if (it.seq > maxSeq) maxSeq = it.seq;
          items.push(it);
        });
        ended = null;
      } else if (d.status === 'closed') {
        closed = true; ended = d; held = null; items = [];
      } else {
        ended = d; held = null; items = [];    // arrived or stopped: no position is kept
      }
      render();
      if (d.more) readNow(); else schedule(pollMs);
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { render(); readNow(); }
  });
  setInterval(function () { if (document.visibilityState === 'visible') render(); }, 15e3);

  // ---- Showing ----
  function view() {
    if (error === 'nokey' || error === 'not_found' || error === 'practice') return { error: error };
    var v = ended || held;
    if (!v) return error ? { error: error } : null;
    var out = {};
    for (var k in v) out[k] = v[k];
    if (error) out.error = error;
    // With a home port the captain's device tells us when the route's end was passed.
    out.passedLast = !!held && items.some(function (it) { return it.kind === 'waypoint' && /^Passed /.test(it.label || ''); });
    return out;
  }

  function positions() {
    return items.filter(function (it) { return it.kind === 'pos'; }).sort(function (a, b) { return a.t - b.t; });
  }

  function render() {
    var v = view();
    if (!v && !error) return;                      // first read not back yet
    if (v && v.error === 'practice') {
      $('line1').textContent = 'Practice trip: the link only works for a real trip.';
      set('line2', 'Nothing from a practice trip is sent, so there is no boat to show here.');
      $('map').hidden = true; $('arrived').hidden = true; $('remindBtn').hidden = true; $('listCard').hidden = true; $('explain').hidden = true; $('odAlert').hidden = true; $('worry').hidden = true;
      return;
    }
    var s = TripMath.familyState(v, svcNow());
    // The captain's name; without one, "the captain" inside a sentence and "The captain" at its start.
    var name = (held && held.captain) || (ended && ended.captain) || '';
    var cap = name || 'the captain', Cap = name || 'The captain';
    var rawDest = (held && held.route && held.route.dest) || (ended && ended.dest) || 'the destination';
    // Home port trips are saved with the destination "Home" (never where it is):
    // distances and "passed" use the route's last named point instead.
    var homeMode = rawDest === 'Home';
    var pts0 = (held && held.route && held.route.points) || (ended && ended.points) || (seenRoute && seenRoute.points) || [];
    var dest = homeMode ? (pts0.length ? pts0[pts0.length - 1].name : 'the end of the route') : rawDest;
    var boat = (held && held.boat) || (ended && ended.boat);
    // Just tracking (piece 6): no route, no distance or estimate; "back by".
    var isTrack = (held && held.type === 'track') || (ended && ended.type === 'track');
    // Plans changed underway (piece 6b): the newest new destination, if any.
    var nd = isTrack ? null : held ? TripEvents.latestDest(held, items) : ended ? TripEvents.latestDest(ended, []) : null;
    // A whole new route replaces an older new destination (routes step 5).
    if (nd && seenRoute && seenRoute.t && seenRoute.v > 1 && nd.t && nd.t < seenRoute.t) nd = null;   // the tracker already drops an older newDest
    if (!nd && destMk && map) { map.map.removeLayer(destMk); destMk = null; }
    // "Route changed at [time]" (RJ, Dec 20).
    var rc = !isTrack && seenRoute && seenRoute.v > 1 && seenRoute.t && !(s.state === 'arrived');
    $('routeChanged').hidden = !rc;
    if (rc) $('routeChanged').textContent = 'Route changed at ' + tz(seenRoute.t) + '.';
    if (nd) {
      dest = nd.name; homeMode = false;
      if (held && held.last) {               // as the crow flies (R7)
        s.leftNm = TripMath.distNm(held.last, nd);
        s.etaMs = TripMath.etaMs(held.last.t, s.leftNm, s.sogKt);
        s.etaPast = s.etaMs !== null && s.etaMs < svcNow();
        s.nearDest = s.leftNm <= 2;
      }
    }
    if (boat) { $('titleText').textContent = boat; document.title = boat + ' · Crossing'; }

    // Cannot reach the tracker.
    if (s.unavailable && s.state !== 'unavailable') {
      set('unavail', 'Your phone can\'t reach the tracker right now; trying again. That\'s this phone\'s connection or the service, not the boat. Showing what this page had at ' + t(lastGoodAt) + '.');
    } else set('unavail', '');

    // The captain's phone said it was going to the background ("#paused"),
    // newer than any "#back" (piece 1). Only while the trip is underway.
    var pause = held ? TripEvents.pauseState(items) : { paused: false, at: null };
    // R2: while paused, the overdue notice is held back for one hour.
    var odShow = held ? TripEvents.overdueShown(s.overdue, pause, held.overdueAt, svcNow()) : 'none';

    // Overdue notice, above whichever state applies.
    $('odAlert').hidden = odShow !== 'overdue';
    if (odShow === 'overdue') {
      var last = held && held.last;
      $('odHead').textContent = pause.paused
        ? Cap + '’s phone stopped sharing at ' + tz(pause.at) + ' and ' + cap + ' has not arrived by the overdue time, ' + tz(held.overdueAt) + '.'
        : (s.nearDest ? 'Last heard close to ' + dest + '. ' : '') +
          (s.nearDest ? cap : Cap) + ' has not arrived by the overdue time, ' + tz(held.overdueAt) + '.';
      $('odStep1').textContent = 'Try calling ' + cap + ' first.';
      if (last) {
        $('odWhere').textContent = 'Last known position (read this to the Coast Guard): ' + TripMath.fmtLatLon(last.lat, last.lon) + '.';
        $('odPos').textContent = 'At ' + tz(last.t) + ', ' + ago(svcNow() - last.t) +
          (isTrack ? '.' : ', ' + (v.passedLast ? 'past ' + dest + ', heading in.' : nm(s.leftNm) + ' from ' + dest + '.'));
      } else {
        $('odWhere').textContent = 'No position was received for this trip.';
        $('odPos').textContent = '';
      }
    }

    var l1 = '', l2 = '', l3 = '', l4 = '', amber = '', calm = '';
    var showMap = false, greyed = false, worry = false;
    switch (s.state) {
      case 'badlink':
        l1 = 'This link doesn\'t work. Ask the captain for a new one.';
        break;
      case 'unavailable':
        l1 = 'Your phone can\'t reach the tracker right now. Trying again.';
        l2 = 'That\'s this phone\'s connection or the service, not the boat.';
        break;
      case 'closed':
        l1 = 'This trip has ended.';
        break;
      case 'arrived':
        break;                                     // shown in the arrived card below
      case 'stopped':
        // The captain tapped Stop (Batch 15): one plain cause, not an alarm. "May be outside
        // service coverage" belongs to the quiet state only (no update for a while).
        l1 = Cap + ' turned sharing off at ' + tz(ended.endedAt) + '. This is not an alarm.';
        // The last place this page itself was sent (memory only; the tracker sends none after the end).
        if (lastSeen) l3 = 'Last known position ' + TripMath.fmtLatLon(lastSeen.lat, lastSeen.lon) + ' at ' + tz(lastSeen.t) + '.';
        l2 = 'This page no longer shows the boat. If ' + cap + ' is still out, ask for the new link.';
        worry = true;
        break;
      case 'started':
        showMap = true;
        l1 = (held.leftAt ? 'Left at ' + tz(held.leftAt) : 'Trip started at ' + tz(held.startedAt)) + '. The boat\'s position will appear here shortly.';
        l2 = isTrack ? 'Back by ' + tz(held.plannedArrival) + '.' : 'Planned arrival about ' + tz(held.plannedArrival) + '.';
        if (s.noPosLate) amber = 'No position received yet, ' + Math.round(s.sinceStartMs / MIN) + ' min after the start.';
        if (pause.paused) { amber = Cap + '’s phone isn’t sharing right now (since ' + t(pause.at) + ').'; calm = TripEvents.CALM; }
        break;
      default: {  // underway or quiet
        showMap = true;
        var quiet = s.state === 'quiet';
        greyed = quiet;
        // Has the boat moved yet? Not until it reports 3 kt or more, or the captain
        // said when they left. Before that, "stopped" would scare people (review fix).
        var moved = !!held.leftAt || (held.last && held.last.sog >= 3) || positions().some(function (p) { return p.sog >= 3; });
        var notYet = !moved && (s.motion === 'stopped' || s.motion === 'unknown');
        var cruise = held.route && held.route.cruiseKt >= 5 && held.route.cruiseKt <= 60 ? held.route.cruiseKt : null;
        l1 = s.motion === 'stopped' && !notYet ? Cap + ' is stopped, ' + nm(s.leftNm) + ' from ' + dest : Cap + ' is ' + nm(s.leftNm) + ' from ' + dest;
        if (v.passedLast) l1 = Cap + ' has passed ' + dest + ' and is heading in.';   // no distance or estimate
        if (v.passedLast) l2 = '';
        else if (notYet) l2 = 'Not moving yet · Planned arrival about ' + tz(held.plannedArrival);
        // Stopped mid-trip (owner decision 4): the time at the captain's usual cruise, said as such.
        else if (s.motion === 'stopped' && cruise && s.leftNm != null) {
          l2 = 'At ' + (name ? name + '’s' : 'the') + ' usual ' + BoatSpeed.mph(cruise) + ' mph once moving again: about ' +
            tz(svcNow() + s.leftNm / cruise * 3600e3);
        }
        else if (s.motion === 'stopped') l2 = Cap + ' has stopped. No arrival time until moving again.';
        else if (s.etaMs) l2 = (quiet ? 'Estimate was about ' : s.etaPast ? 'Was due about ' : 'Arriving about ') + tz(s.etaMs);
        else l2 = 'Arrival estimate: not yet';
        if (isTrack) {
          l1 = s.motion === 'stopped' ? Cap + ' is out on the water, stopped' : Cap + ' is out on the water';
          l2 = 'Out since ' + t(held.leftAt || held.startedAt) + ' · back by ' + tz(held.plannedArrival);
        }
        if (s.motion === 'slow') l2 += ' · Moving slowly';
        l3 = 'Last update ' + ago(s.ageMs);
        // Her own phone offline: the last known place and time stay on screen (memory only).
        if (s.unavailable && held.last) l3 = 'Last seen ' + t(held.last.t) + (isTrack || v.passedLast || s.leftNm == null ? '' : ', ' + nm(s.leftNm) + ' from ' + dest);
        l4 = (s.sogKt != null ? BoatSpeed.mph(s.sogKt) + ' mph · ' : '') + dur(svcNow() - (held.leftAt || held.startedAt)) + ' underway' +
          (held.leftAt ? ' (left ' + t(held.leftAt) + ')' : '');
        if (quiet) { amber = 'No update for ' + Math.round(s.ageMs / MIN) + ' min. ' + Cap + ' may be outside service coverage. This page fills in when it reconnects.'; calm = TripEvents.CALM; }
        if (pause.paused) {
          greyed = true;
          amber = Cap + '’s phone isn’t sharing right now. Last position ' + t(held.last.t) + ' (' + ago(svcNow() - held.last.t) + '). This page fills in when it’s back.';
          calm = TripEvents.CALM;
        }
      }
    }
    // R2: overdue held back while the phone is paused.
    if (odShow === 'held') {
      amber = Cap + '’s phone stopped sharing at ' + tz(pause.at) + '. Overdue time was ' + tz(held.overdueAt) +
        '. If there’s still no word by ' + tz(held.overdueAt + 60 * MIN) + ', this page shows an overdue notice.';
      calm = '';
    }
    if (odShow === 'overdue') calm = '';             // never once overdue shows (A1)
    // Arrived (D16): celebrate, and keep the map with the boat parked on the
    // destination's named point if this page saw the route during the trip.
    var arr = s.state === 'arrived';
    // The route for the arrived map: what this page saw during the trip, or,
    // after a reload or a late first open, the named points the tracker now
    // sends with its arrived answer (D17). Never a position.
    var arrRoute = seenRoute || (ended && ended.points && ended.points.length
      ? { points: ended.points, line: linePts(ended.line), startedAt: ended.startedAt } : null);
    $('arrived').hidden = !arr;
    $('statusCard').hidden = arr;
    if (arr) {
      $('arrHead').textContent = homeMode ? Cap + ' is home!' : Cap + ' has arrived!';
      // After a change of plans the trip may end at the new place or at home: say only the time.
      $('arrWhere').textContent = homeMode || nd ? tz(ended.endedAt) : dest + ' \u00B7 ' + tz(ended.endedAt);
      if (isTrack) set('arrCross', ended.startedAt ? 'Time out about ' + dur(ended.endedAt - (ended.leftAt || ended.startedAt)) : '');
      else set('arrCross', arrRoute && arrRoute.startedAt ? 'Crossing time about ' + dur(ended.endedAt - (ended.leftAt || arrRoute.startedAt)) : '');
    }

    // "Plans changed" for 30 minutes after the change, then in the list.
    var recent = nd && held && nd.t && svcNow() - nd.t < 30 * MIN;
    set('planChange', recent ? 'Plans changed ' + t(nd.t) + ': now heading to ' + nd.name +
      (s.etaMs && s.motion !== 'stopped' ? ', about ' + t(s.etaMs) : '') + '.' : '');
    // R3: a newer trip replaced this one: send followers there.
    var newer = TripEvents.replacedBy(ended || held, items);
    $('newTripBox').hidden = !newer;
    if (newer) {
      l1 = Cap + ' started a new trip.'; l2 = ''; l3 = ''; l4 = ''; amber = ''; calm = '';
      $('newTripBtn').onclick = function () { location.hash = '#k=' + newer; };
    }
    $('line1').textContent = l1;
    set('line2', l2); set('line3', l3); set('line4', l4); set('amber', amber); set('calm', calm);
    // An old estimate reads as old in the soft text colour, never faded below 4.5:1 (Batch 15).
    $('line2').classList.toggle('stale', greyed);
    // "If you are worried" after the captain turned sharing off (Batch 15): the same two steps as overdue.
    $('worry').hidden = !worry || !!newer;
    if (worry) {
      $('worryStep1').textContent = 'Try calling ' + cap + ' first.';
      $('worryStep2').textContent = 'No answer: call the US Coast Guard (24 hours) or 911' +
        (lastSeen ? ', and read them the last known position above.' : ', and tell them where ' + cap + ' was heading.');
    }

    // Map: boat, trail, route. Removed once the trip has ended.
    $('map').hidden = !showMap;
    if (showMap) {
      if (!map) {
        map = makeTripMap($('map'), { points: (seenRoute && seenRoute.points) || (held.route && held.route.points) || [], line: seenRoute && seenRoute.line, center: held.last });
      }
      map.invalidate();
      var pos = positions();
      map.setTrail(TripEvents.hidesTrail(items) ? [] : pos);    // "Hide my trail" (R4)
      if (nd) {
        if (!destMk && held.last) {
          // Show both the boat and the new place the first time (RJ, Dec 16).
          try { map.map.fitBounds(L.latLngBounds([[held.last.lat, held.last.lon], [nd.lat, nd.lon]]).pad(0.25), { animate: false, maxZoom: 11 }); } catch (e) {}
        }
        if (!destMk) {
          destMk = L.circleMarker([nd.lat, nd.lon], { radius: 8, color: '#fff', weight: 2, fillColor: '#f2b33d', fillOpacity: 1 }).addTo(map.map);
          var dl = document.createElement('b'); dl.textContent = nd.name; destMk.bindTooltip(dl);
        } else destMk.setLatLng([nd.lat, nd.lon]);
      }
      if (held.last) {
        var prev = null;
        for (var i = pos.length - 1; i >= 0; i--) {
          if (TripMath.distNm(pos[i], held.last) > 0.02) { prev = pos[i]; break; }
        }
        // The boat's stripe (Batch 12a): amber once the overdue notice shows (it says more than an
        // old position), grey for an old position, else green.
        map.setBoat(held.last, prev ? tripHeading(prev, held.last) : 270, odShow === 'overdue' ? 'overdue' : greyed ? 'stale' : 'live');
      }
    } else if (arr && arrRoute) {
      $('map').hidden = false;
      if (!map) map = makeTripMap($('map'), { points: arrRoute.points, line: arrRoute.line });   // opened after arrival
      map.invalidate();
      if (!parked) {
        var pts = arrRoute.points, n = pts.length, end = pts[n - 1];
        map.clearBoat();                           // removes the real trail and boat
        map.setBoat(end, n > 1 ? tripHeading(pts[n - 2], end) : 270, false);
        arrTip = L.tooltip({ permanent: true, direction: 'top', offset: [0, -16], className: 'arr-tip' })
          .setLatLng([end.lat, end.lon]).setContent(homeMode ? '\u2713 Made it in' : '\u2713 Arrived').addTo(map.map);
        parked = true;
      }
    } else if (map) {
      map.clearBoat();
      if (arrTip) { map.map.removeLayer(arrTip); arrTip = null; }
      parked = false;
    }

    // "Remind me at [overdue time]": while underway and the overdue time is ahead.
    var canRemind = !!held && (s.state === 'started' || s.state === 'underway' || s.state === 'quiet') && held.overdueAt > svcNow();
    $('remindBtn').hidden = !canRemind;
    if (canRemind) $('remindBtn').textContent = 'Remind me at ' + tz(held.overdueAt) + ' (overdue time)';
    else $('remindResult').textContent = '';

    // Check-ins and overdue-time changes, newest first.
    var rows = held ? items.filter(function (it) {
      return it.kind === 'checkin' || it.kind === 'overdue' || it.kind === 'dest' || (it.kind === 'waypoint' && !TripEvents.isMachine(it.label));
    })
      .sort(function (a, b) { return b.t - a.t; }) : [];
    $('listCard').hidden = !rows.length;
    var ul = $('list');
    ul.innerHTML = '';
    rows.forEach(function (it) {
      var li = document.createElement('li');
      li.textContent = it.kind === 'checkin' ? '✓ “All good” from ' + cap + ' · ' + t(it.t)
        : it.kind === 'waypoint' ? (it.label || 'Passed a point') + ' · ' + t(it.t)
        : it.kind === 'dest' ? 'Plans changed: now heading to ' + (it.label || 'a new place') + ' · ' + t(it.t)
        : 'Overdue time changed to ' + t(it.value) + ' · ' + t(it.t);
      ul.appendChild(li);
    });

    set('selfUpd', held && !newer ? 'This page updates by itself.' : '');
    var ex = $('explain');
    if (held && odShow === 'overdue') ex.hidden = true;     // the notice is already showing (Batch 13)
    else if (held) {
      ex.textContent = 'If ' + cap + ' isn\'t in by ' + tz(held.overdueAt) + ' this page shows an overdue notice with the boat\'s last known position. The link closes 2 hours after the trip ends.';
      ex.hidden = false;
    } else ex.hidden = true;
  }

  $('remindBtn').onclick = function () {
    if (!held) return;
    var link = location.origin + location.pathname + '#k=' + key;
    var text = CalendarFile.calendarFile({ captain: held.captain, overdueAt: held.overdueAt, startedAt: held.startedAt }, link, svcNow());
    $('remindResult').textContent = 'Calendar opened. Tap Add there to save the reminder. If nothing opened, open this page in Safari.';
    $('remindResult').className = 'result good';
    CalendarFile.openCalendarFile(text);
  };

  // A newer family link opened over this one only changes the part after #,
  // and Safari keeps the old page: reload so the new trip is read.
  window.addEventListener('hashchange', function () { location.reload(); });

  if (!key || practice) render(); else readNow();
})();
