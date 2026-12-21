// ---------- Trip map (Live and family pages) ----------
// map.js stays with the Plan page; this one needs nothing from it.
// makeTripMap(element, { line, points }) draws the chart layers, the route
// (line, or straight lines between points) and the named points, and returns
// { setBoat(pos, headingDeg, status), setTrail(list), clearBoat(), recenter(), fitRoute(), map }.
// Its buttons: the Chart | Satellite switch, Find boat (only once there is a
// boat; its place is kept so the row doesn't shift) and Whole route. opts.pick
// (a map for picking a spot: home port, new destination): the switch only.
// opts.saveRain (Live only): the radar's rain-ahead forecast may be kept on this phone for an hour;
// without it nothing is saved (the tracking page).
// opts.boatIcon (Batch 12b): which boat picture (a key of BOAT_ICONS in boaticons.js, which loads
// first; setup.js iconFor() turns the saved boat type into one). None: the generic walkaround.
// addChartLayers(map) alone gives any other map the Chart | Satellite switch and
// addButton() for more (My Trips past-trip map, onboarding route map).
// Uses TripMath for distances.

// ---------- The boat marker (Batch 12a; RJ, Dec 19; one per boat type from Batch 12b) ----------
// The pictures and their scales are in boaticons.js (BOAT_ICONS, one line per type, GENERIC_ICON
// for no type or one setup.js can't place). All drawn the same way: nose pointing right (heading
// 90°, due east), the boat's centre line straight through the middle, hull side at the bottom
// (img/boats/README.md). BOAT_ICON_PX is the one base size: a type's box is BOAT_ICON_PX x scale,
// rounded, so every boat is the same length on the map; the box is anchored at its centre.
var BOAT_ICON_PX = 44;
var BoatIcons = typeof BOAT_ICONS !== 'undefined' ? { BOAT_ICONS: BOAT_ICONS, GENERIC_ICON: GENERIC_ICON }
  : typeof require === 'function' ? require('./boaticons.js') : { BOAT_ICONS: {}, GENERIC_ICON: '' };
// The turn and flip rules (checked in test/trip.test.js):
// - turned heading − 90 (the picture starts at 90°), to the degree;
// - flipped top to bottom (scaleY(-1)) heading west, due north included, so the hull side
//   never shows upside down; with no earlier state: flipped when h is 0 or above 180;
// - a 5° grace round north and south: the last state stays until the heading is clear of it.
// status: 'live' (fresh), 'overdue' (past the overdue time) or 'stale' (old position); true and
// false still mean stale and live. Only the stripe on the foredeck changes colour.
var BoatMarker = (function () {
  function norm(h) { h = Math.round(+h || 0) % 360; return h < 0 ? h + 360 : h; }
  function icon(key) {
    var I = BoatIcons.BOAT_ICONS;
    return (Object.prototype.hasOwnProperty.call(I, key) && I[key]) || I[BoatIcons.GENERIC_ICON] || { src: '', scale: 1 };
  }
  return {
    PX: BOAT_ICON_PX, ICONS: BoatIcons.BOAT_ICONS, DEFAULT: BoatIcons.GENERIC_ICON,
    // icon: a key of BOAT_ICONS ('sportfish'); anything else gets the generic.
    icon: icon,
    src: function (key) { return icon(key).src; },
    px: function (key) { return Math.round(BOAT_ICON_PX * icon(key).scale); },
    // The status stripe on the foredeck, in the picture's 0-100 box: the same place and size on the
    // boat whatever the scale (scale 1: 70 to 86, 2.8 wide).
    stripe: function (key) {
      var k = icon(key).scale, r = function (x) { return Math.round(x * 100) / 100; };
      return { x1: r(50 + 20 / k), x2: r(50 + 36 / k), w: r(2.8 / k) };
    },
    norm: norm,
    rotateDeg: function (h) { return norm(h) - 90; },
    flipped: function (prev, h) {
      h = norm(h);
      if (prev !== true && prev !== false) return h === 0 || h > 180;
      if (!prev && h > 185 && h < 355) return true;
      if (prev && h > 5 && h < 175) return false;
      return prev;
    },
    status: function (s) {
      if (s === true) return 'stale';
      return s === 'overdue' || s === 'stale' ? s : 'live';
    }
  };
})();
function tripHeading(a, b) {
  var r = function (d) { return d * Math.PI / 180; };
  var y = Math.sin(r(b.lon - a.lon)) * Math.cos(r(b.lat));
  var x = Math.cos(r(a.lat)) * Math.sin(r(b.lat)) - Math.sin(r(a.lat)) * Math.cos(r(b.lat)) * Math.cos(r(b.lon - a.lon));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// Chart layers (row 239, crossing note 2): Esri's ocean map has no detail
// around Abaco past a middle zoom and draws "Map data not yet available".
// From SAT_ZOOM in, Esri's satellite picture takes over (islands, docks and
// the boat up close), with place names on top; zoom out and the ocean map
// comes back. Both are Esri's free tiles: licence check before selling.
// The Chart | Satellite switch (RJ, Dec 16; a two-part switch from Dec 18): Satellite
// keeps the satellite picture on at every zoom; Chart is the chart, with the satellite
// picture only up close (Auto). The side that is on is filled, like Crossing / Just
// tracking. The captain's choice is remembered on his device; the family page saves
// nothing, so there it lasts for the visit only.
// The dark chart (Batch 10): on the captain's maps, in Dark, the chart tiles go dark like a
// chartplotter (css/look.css, by data-chart); Night keeps its red chart; satellite and radar are
// never filtered. The tracking page keeps the calm light chart. CHART_STYLE picks one of the
// options for RJ to choose from screenshots: 'deep' (inverted to navy water and dark land, light
// labels), 'dim' (the day chart dimmed) or 'teal' (inverted and tinted to the app's teal).
// Only CSS filters on the same free Esri tiles: no new tile source.
// RJ, Dec 18: in Dark the chart looks exactly as in Light ('plain', no filter). The other
// options stay available here in case that changes.
var CHART_STYLES = ['plain', 'deep', 'dim', 'teal'];
var CHART_STYLE = 'plain';
function addChartLayers(map) {
  var KEY = 'cx:beta:mapSat';
  var remember = !/family\.html$/.test(location.pathname);
  if (remember) { map.getContainer().classList.add('tm-captain'); map.getContainer().setAttribute('data-chart', CHART_STYLE); }
  var always = false;
  if (remember) { try { always = localStorage.getItem(KEY) === '1'; } catch (e) {} }
  var SAT_ZOOM = 11;
  var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  var ocean = L.layerGroup([
    L.tileLayer(esri + 'Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, maxNativeZoom: 13, className: 'tm-chart', attribution: 'Tiles ©\uFE0E Esri, GEBCO, NOAA, Garmin' }),
    L.tileLayer(esri + 'Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, maxNativeZoom: 13, className: 'tm-chart' })
  ]);
  var sat = L.layerGroup([
    L.tileLayer(esri + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, maxNativeZoom: 18, className: 'tm-sat', attribution: 'Imagery ©\uFE0E Esri, Maxar, Earthstar Geographics' }),
    L.tileLayer(esri + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, maxNativeZoom: 18, className: 'tm-sat' })
  ]);
  var seamarks = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', { maxZoom: 18, maxNativeZoom: 17, attribution: '©\uFE0E OpenSeaMap' });
  function pick() {
    var close = always || map.getZoom() >= SAT_ZOOM;
    var on = close ? sat : ocean, off = close ? ocean : sat;
    if (map.hasLayer(off)) map.removeLayer(off);
    if (!map.hasLayer(on)) { on.addTo(map); on.eachLayer(function (l) { l.bringToBack(); }); }
    if (!map.hasLayer(seamarks)) seamarks.addTo(map);
    seamarks.bringToFront();
  }
  // The map's buttons (F8, F13, RJ Dec 17): words, not icons, in one row in
  // the top-right corner (it wraps on a narrow map). No + and −: pinch or
  // double-tap to zoom (the keyboard's + and − still work).
  var bar = null;
  var ButtonBar = L.Control.extend({
    options: { position: 'topright' },
    onAdd: function () {
      bar = L.DomUtil.create('div', 'leaflet-control tm-btns');
      L.DomEvent.disableClickPropagation(bar);
      L.DomEvent.disableScrollPropagation(bar);
      return bar;
    }
  });
  map.addControl(new ButtonBar());
  map.getContainer().classList.add('tm-hasbtns');
  function addButton(label, onTap) {
    var b = L.DomUtil.create('button', 'tm-btn', bar);
    b.type = 'button';
    b.textContent = label;
    L.DomEvent.on(b, 'click', function (e) { L.DomEvent.stop(e); onTap(b); });
    return b;
  }
  // The switch: two real buttons in a labelled group; aria-pressed says which side is on.
  var seg = L.DomUtil.create('div', 'tm-seg', bar);
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Map picture');
  function side(label, sat) {
    var b = L.DomUtil.create('button', 'tm-btn tm-side', seg);
    b.type = 'button';
    b.textContent = label;
    L.DomEvent.on(b, 'click', function (e) {
      L.DomEvent.stop(e);
      if (always === sat) return;
      always = sat;
      if (remember) { try { localStorage.setItem(KEY, always ? '1' : '0'); } catch (err) {} }
      showSat(); pick();
    });
    return b;
  }
  var chartBtn = side('Chart', false), satBtn = side('Satellite', true);
  function showSat() {
    chartBtn.setAttribute('aria-pressed', always ? 'false' : 'true');
    satBtn.setAttribute('aria-pressed', always ? 'true' : 'false');
  }
  showSat();
  map.setMaxZoom(18);
  map.on('zoomend', pick);
  map.whenReady(pick);
  return { pick: pick, SAT_ZOOM: SAT_ZOOM, addButton: addButton };
}

// The map credit on a small map (Live and the tracking page on a phone; RJ, Dec 18): folded into a
// small "©" button in the bottom-right corner that opens the full credit line on tap (and closes it
// on a second tap or a tap on the map). The credit must stay reachable (tile and radar licences),
// but on a 390 px phone it wrapped to three lines over half the map. Maps 600 px wide and more keep
// the line open, with no button. The corner starts after the Radar button (css/app.css), so the
// two never overlap.
function foldCredits(map) {
  'use strict';
  var box = map.getContainer(), btn = null, open = false;
  var Ctl = L.Control.extend({
    options: { position: 'bottomright' },
    onAdd: function () {
      var wrap = L.DomUtil.create('div', 'leaflet-control tm-credit');
      btn = L.DomUtil.create('button', 'tm-credit-btn', wrap);
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Map credits');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = '<span aria-hidden="true">\u00a9\uFE0E</span>';
      L.DomEvent.disableClickPropagation(wrap);
      L.DomEvent.on(btn, 'click', function (e) { L.DomEvent.stop(e); set(!open); });
      return wrap;
    }
  });
  var ctl = new Ctl();
  map.addControl(ctl);
  // Leaflet puts newer bottom controls on top: move the button under (after) the credit line.
  var wrap = ctl.getContainer();
  wrap.parentNode.appendChild(wrap);
  function set(v) {
    open = v;
    box.classList.toggle('credit-open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function fit() {
    var small = map.getSize().x < 600;
    box.classList.toggle('credit-fold', small);
    if (!small) set(false);
  }
  map.on('resize', fit);
  map.on('click', function () { if (open) set(false); });
  fit();
}

function makeTripMap(element, opts) {
  'use strict';
  var FOLLOW_MAX_NM = 40;       // recenter zooms in to about 40 nm across
  var map = L.map(element, { zoomControl: false, attributionControl: true });
  var chart = addChartLayers(map);

  var points = opts.points || [];
  var lineSrc = opts.line && opts.line.length ? opts.line : points;
  // The route (routes step 5: the curvy line when the trip has one). A route ending
  // in a direct leg (its next-to-last point is named DIRECT_NAME) draws that leg in
  // its own dashes, labelled, from that point to the end.
  var DIRECT_NAME = 'Direct line, not a route';
  var route = L.polyline([], { color: '#5cc8ff', weight: 3, dashArray: '6 6' }).addTo(map);
  var routeMarks = L.layerGroup().addTo(map);
  function drawRoute(pts, src) {
    routeMarks.clearLayers();
    var ll = src.map(function (p) { return [p.lat, p.lon]; });
    var n = pts.length, dp = n >= 3 && pts[n - 2].name === DIRECT_NAME ? pts[n - 2] : null;
    if (dp && ll.length >= 2) {
      var k = 0, best = Infinity;
      for (var i = 0; i < ll.length - 1; i++) {
        var dd = Math.abs(ll[i][0] - dp.lat) + Math.abs(ll[i][1] - dp.lon);
        if (dd < best) { best = dd; k = i; }
      }
      var main = ll.slice(0, k + 1);
      if (best > 1e-6) main.push([dp.lat, dp.lon]);
      route.setLatLngs(main);
      var legLabel = document.createElement('b'); legLabel.textContent = DIRECT_NAME;
      L.polyline([[dp.lat, dp.lon], ll[ll.length - 1]], { color: '#f2b33d', weight: 3, dashArray: '2 7' })
        .addTo(routeMarks).bindTooltip(legLabel, { sticky: true });
    } else route.setLatLngs(ll);
    pts.forEach(function (p) {
      if (p === dp) return;
      var label = document.createElement('b');
      label.textContent = p.name;          // names from the tracker are text, never page code
      L.circleMarker([p.lat, p.lon], { radius: 5, color: '#fff', weight: 1, fillColor: '#5cc8ff', fillOpacity: 1 }).addTo(routeMarks).bindPopup(label);
    });
  }
  drawRoute(points, lineSrc);
  // A new route during the trip (routes step 5): redrawn, and the map fits it once.
  function setRoute(pts, line) {
    pts = pts || [];
    drawRoute(pts, line && line.length ? line : pts);
    var b = L.latLngBounds([]);
    if (route.getLatLngs().length) b.extend(route.getBounds());
    routeMarks.eachLayer(function (l) { if (l.getBounds) b.extend(l.getBounds()); });
    if (boatPos) b.extend([boatPos.lat, boatPos.lon]);
    if (b.isValid()) moveMap(function () { map.fitBounds(b, { padding: [20, 20], maxZoom: 13, animate: false }); });
  }

  var boat = null, boatPos = null, trail = null;
  var follow = true, quiet = 0;           // quiet > 0 while the page itself moves the map

  function moveMap(fn) { quiet++; fn(); setTimeout(function () { quiet = Math.max(0, quiet - 1); }, 400); }
  function fitRoute() { if (route.getLatLngs().length) moveMap(function () { map.fitBounds(route.getBounds(), { padding: [20, 20] }); }); }
  // Whole route: the route, the trail and the boat all in view (with no
  // route, Just tracking: the trail and the boat). Stops following the boat.
  function wholeRoute() {
    var b = L.latLngBounds([]);
    if (route.getLatLngs().length) b.extend(route.getBounds());
    if (trail && trail.getLatLngs().length) b.extend(trail.getBounds());
    if (boatPos) b.extend([boatPos.lat, boatPos.lon]);
    follow = false;
    if (b.isValid()) moveMap(function () { map.fitBounds(b, { padding: [20, 20], maxZoom: 13, animate: false }); });
  }

  // Find boat: back to the boat, and keep following it. Shown once there is a boat.
  var btn = null;
  if (!opts.pick) {
    btn = chart.addButton('Find boat', function () { recenter(); });
    chart.addButton('Whole route', function () { wholeRoute(); showFollow(); });
    // Radar with its time slider (Batch 10): Live and the tracking page too (followers can check
    // the weather ahead of the boat; nothing is saved on their phone).
    // Times are the phone's own, with the zone name, as on the rest of Live and the tracking page.
    // A radar fault never stops the map (or Live's start) from working.
    // Rain ahead (Batch 11): forecast rain around the route after the radar pictures. Saved for an
    // hour on this phone only when the page asks for it (opts.saveRain: Live, the captain's page);
    // the tracking page and anything else keep the forecast in memory only. compact: the one-row bar.
    var rainOpts = lineSrc.length ? { line: lineSrc, save: !!opts.saveRain } : null;
    if (typeof CXRadar !== 'undefined') { try { CXRadar.attach(map, { zone: 'local', compact: true, rain: rainOpts }); } catch (e) { if (window.console) console.warn('radar', e); } }
  }
  foldCredits(map);
  function showFollow() {
    if (btn) btn.classList.toggle('tm-wait', !boatPos);   // unseen and untappable, its place kept
  }

  // Someone drags or zooms the map: stop following until Find boat is tapped.
  map.on('dragstart', function () { follow = false; showFollow(); });
  map.on('zoomstart', function () { if (!quiet) { follow = false; showFollow(); } });

  function widthNm() {
    var b = map.getBounds(), c = b.getCenter();
    return TripMath.distNm({ lat: c.lat, lon: b.getWest() }, { lat: c.lat, lon: b.getEast() });
  }
  function centreOnBoat(zoomIn) {
    if (!boatPos) return;
    moveMap(function () {
      if (zoomIn && widthNm() > FOLLOW_MAX_NM) {
        var d = FOLLOW_MAX_NM / 2 / 60, k = Math.cos(boatPos.lat * Math.PI / 180) || 1;
        var box = L.latLngBounds([boatPos.lat - d, boatPos.lon - d / k], [boatPos.lat + d, boatPos.lon + d / k]);
        map.setView([boatPos.lat, boatPos.lon], map.getBoundsZoom(box), { animate: false });
      } else {
        map.panTo([boatPos.lat, boatPos.lon], { animate: false });
      }
    });
  }
  function recenter() {
    if (boatPos) { follow = true; centreOnBoat(true); }
    else fitRoute();
    showFollow();
  }

  // The boat (Batch 12a): the picture in two layers, so the turn and the flip never fight: the outer
  // .boat-rot turns to the heading, the inner .boat-flip flips (animated over .3 s) and carries the
  // status stripe the app draws on the foredeck. The marker is made once and then changed in place,
  // so the flip can animate. The status is a class on the marker (boat-live, boat-overdue,
  // boat-stale): only the stripe's colour changes; the picture keeps its colours in every status.
  var flipState = null;
  function boatHtml() {
    var sp = BoatMarker.stripe(opts.boatIcon);
    return '<div class="boat-rot boat-ico"><div class="boat-flip">' +
      '<img class="boat-img" src="' + BoatMarker.src(opts.boatIcon) + '" alt="" draggable="false">' +
      '<svg class="boat-stripe" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><line x1="' + sp.x1 + '" y1="50" x2="' + sp.x2 + '" y2="50" stroke-linecap="round" stroke-width="' + sp.w + '"/></svg>' +
      '</div></div>';
  }
  function drawBoat(headingDeg, status) {
    var el = boat && boat.getElement();
    if (!el) return;
    flipState = BoatMarker.flipped(flipState, headingDeg);
    var st = BoatMarker.status(status);
    ['live', 'overdue', 'stale'].forEach(function (k) { el.classList.toggle('boat-' + k, k === st); });
    el.setAttribute('data-heading', String(BoatMarker.norm(headingDeg)));
    el.querySelector('.boat-rot').style.transform = 'rotate(' + BoatMarker.rotateDeg(headingDeg) + 'deg)';
    el.querySelector('.boat-flip').style.transform = 'scaleY(' + (flipState ? -1 : 1) + ')';
  }
  function setBoat(pos, headingDeg, status) {
    var first = !boatPos;
    boatPos = { lat: pos.lat, lon: pos.lon };
    if (!boat) {
      var px = BoatMarker.px(opts.boatIcon);   // 44 x the type's scale, anchored at its centre
      var icon = L.divIcon({ className: 'boat-mk', html: boatHtml(), iconSize: [px, px], iconAnchor: [px / 2, px / 2] });
      boat = L.marker([pos.lat, pos.lon], { icon: icon, zIndexOffset: 1000, keyboard: false }).addTo(map);
    } else boat.setLatLng([pos.lat, pos.lon]);
    drawBoat(headingDeg, status);
    if (follow) centreOnBoat(first);
    showFollow();
  }
  function clearBoat() {
    if (boat) { map.removeLayer(boat); boat = null; flipState = null; }
    if (trail) { map.removeLayer(trail); trail = null; }
    boatPos = null; showFollow();
  }
  function setTrail(list) {
    var ll = (list || []).map(function (p) { return [p.lat, p.lon]; });
    if (trail) trail.setLatLngs(ll);
    else trail = L.polyline(ll, { color: '#2fbf71', weight: 3 }).addTo(map);
  }

  fitRoute();
  // No route (Just tracking): start on the given point, or the boat's area.
  if (!route.getLatLngs().length) {
    var c = opts.center && typeof opts.center.lat === 'number' ? opts.center : null;
    map.setView(c ? [c.lat, c.lon] : [26.75, -79.2], c ? 12 : 7);
  }
  showFollow();
  return {
    map: map, setBoat: setBoat, setTrail: setTrail, clearBoat: clearBoat, setRoute: setRoute,
    recenter: recenter, fitRoute: fitRoute, wholeRoute: wholeRoute,
    following: function () { return follow; },
    invalidate: function () { map.invalidateSize(); }
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { BoatMarker: BoatMarker, tripHeading: tripHeading };
