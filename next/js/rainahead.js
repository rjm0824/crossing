// ---------- Rain ahead: forecast rain after the radar pictures (Batch 11; RJ, Dec 17-18) ----------
// The radar time slider (js/radar.js) goes on past "now" for the next HOURS hours, one step an hour,
// with Open-Meteo's forecast rain along and around the route, drawn as soft shading on the map. It is
// labelled "forecast, not radar" in the slider's label, its value text and a small legend: it is a
// weather model's forecast for a handful of points, not a picture of rain that is there.
// What is asked for: ONE Open-Meteo call, "precipitation" and "precipitation_probability" only, for a
// handful of points (up to 5 along the route and one ~20 nm each side of each, rounded to 2 decimals),
// for the next 9 hours. Only while Radar is on and the page is in front, never on Data Saver / 2G or
// with no signal, and at most once an hour for the same points. On the Plan page, the route points'
// rain comes from the forecast that page already loads (js/forecast.js), so only the side points are
// asked for. The captain's pages keep the last answer for an hour (cx:next:rainahead); the family
// tracking page keeps it in memory only and saves nothing on the follower's phone.
// Open-Meteo is never kept by the service worker (sw.js). Open-Meteo's free tier is non-commercial
// (CLAUDE.md): fine for the free version, to change before selling.
// The shading has its own map layer ("pane") over the chart and radar, under the route lines,
// points, boat and map buttons. STYLE picks one of two looks for RJ to choose from screenshots:
// 'smooth' (one soft, blended wash) or 'blobs' (a soft round patch per forecast point).
// Undo: remove this file's <script> lines; radar.js then shows the radar pictures only.
(function (root) {
  'use strict';
  var HOURS = 6;                  // how far past now the slider goes (RJ: 6 hours)
  var STYLES = ['smooth', 'blobs'];
  var STYLE = 'smooth';
  var SAMPLES = 5;                // points along the route
  var SIDE_NM = 20;               // how far each side of the route
  var MAX_AGE_MS = 3600e3;        // at most once an hour
  var SAVE_KEY = 'cx:next:rainahead';
  var API = 'https://api.open-meteo.com/v1/forecast';

  function r2(v) { return Math.round(v * 100) / 100; }
  // Flat nm coordinates around a latitude: good enough for a few dozen miles.
  function xy(p, lat0) { return { x: p.lon * 60 * Math.cos(lat0 * Math.PI / 180), y: p.lat * 60 }; }

  // Up to SAMPLES points evenly along the line (ends included), each with the line's direction there.
  function samples(line) {
    var lat0 = line[0].lat, P = line.map(function (p) { return xy(p, lat0); }), cum = [0];
    for (var i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
    var total = cum[cum.length - 1], n = Math.min(SAMPLES, line.length), out = [];
    for (var k = 0; k < n; k++) {
      var d = n > 1 ? total * k / (n - 1) : 0, j = 1;
      while (j < P.length - 1 && cum[j] < d) j++;
      var seg = cum[j] - cum[j - 1] || 1, f = Math.max(0, Math.min(1, (d - cum[j - 1]) / seg));
      var a = line[j - 1], b = line[j];
      out.push({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, dx: P[j].x - P[j - 1].x, dy: P[j].y - P[j - 1].y });
    }
    return out;
  }
  // The points to ask Open-Meteo for: along the route (unless known: the Plan page has them) and
  // SIDE_NM each side of it. Rounded to 2 decimals.
  function points(line, known) {
    line = (line || []).filter(function (p) { return p && isFinite(p.lat) && isFinite(p.lon); });
    if (!line.length) return [];
    if (line.length === 1) return known ? [] : [{ lat: r2(line[0].lat), lon: r2(line[0].lon) }];
    var s = samples(line), out = [];
    if (!known) s.forEach(function (p) { out.push({ lat: r2(p.lat), lon: r2(p.lon) }); });
    s.forEach(function (p) {
      var len = Math.hypot(p.dx, p.dy) || 1, nx = -p.dy / len, ny = p.dx / len;   // at right angles to the route
      var k = Math.cos(p.lat * Math.PI / 180) || 1;
      [1, -1].forEach(function (sg) { out.push({ lat: r2(p.lat + sg * ny * SIDE_NM / 60), lon: r2(p.lon + sg * nx * SIDE_NM / 60 / k) }); });
    });
    return out;
  }
  function url(pts) {
    if (!pts || !pts.length) return null;
    return API + '?latitude=' + pts.map(function (p) { return p.lat; }).join(',') +
      '&longitude=' + pts.map(function (p) { return p.lon; }).join(',') +
      '&hourly=precipitation,precipitation_probability&forecast_hours=' + (HOURS + 3) + '&timeformat=unixtime&timezone=GMT';
  }
  // Open-Meteo's answer (a list for several points, one object for one) as [{lat, lon, t, mm, pp}].
  function parse(json, pts) {
    var a = Array.isArray(json) ? json : json ? [json] : [], out = [];
    a.forEach(function (o, i) {
      var h = o && o.hourly, p = pts[i];
      if (!p || !h || !Array.isArray(h.time)) return;
      out.push({ lat: p.lat, lon: p.lon, t: h.time, mm: h.precipitation || [], pp: h.precipitation_probability || [] });
    });
    return out;
  }
  // The rain for the hour from t to t + 1 hour (t in seconds, on the hour). Open-Meteo's hourly rain
  // and rain chance are for the hour BEFORE each time, so this hour's values sit at t + 1 hour.
  function valuesAt(grid, t) {
    var out = [];
    (grid || []).forEach(function (g) {
      var i = g.t.indexOf(t + 3600); if (i < 0) return;
      var mm = g.mm[i], pp = g.pp[i];
      if (mm == null && pp == null) return;
      out.push({ lat: g.lat, lon: g.lon, mm: mm == null ? null : mm, pp: pp == null ? null : pp });
    });
    return out;
  }
  // Shading strength 0..1 from the hour's rain (mm) and its chance (%). Nothing under a 30 % chance,
  // whatever the amount. An older saved Plan forecast may have only the chance: then 40 % or more
  // shows faintly.
  var MIN_CHANCE = 30;
  function level(mm, pp) {
    var v;
    if (pp != null && pp < MIN_CHANCE) return 0;
    if (mm != null) {
      if (mm < 0.1) return 0;
      v = (0.25 + 0.75 * Math.min(1, mm / 4)) * (pp == null ? 1 : 0.35 + 0.65 * Math.min(100, pp) / 100);
    } else if (pp != null) {
      if (pp < 40) return 0;
      v = Math.min(100, pp) / 100 * 0.6;
    } else return 0;
    return Math.round(Math.min(1, v) * 1000) / 1000;
  }
  // The forecast steps for the slider: n whole hours, each meaning "t to t + 1 hour". The first starts
  // at the next whole hour from now, and never at or before the last radar picture (an hour the radar
  // already covers). Only steps that have data are kept.
  function hours(lastRadar, now, n, has) {
    var out = [], t0 = Math.max(Math.ceil(now / 3600) * 3600, Math.floor(lastRadar / 3600) * 3600 + 3600);
    for (var k = 0; k < n; k++) { var t = t0 + k * 3600; if (has(t)) out.push(t); }
    return out;
  }
  function fresh(c, u, nowMs) { return !!(c && c.url === u && nowMs >= c.at && nowMs - c.at < MAX_AGE_MS); }

  // ---- Fetching (memory first; the captain's pages also keep the last answer for an hour) ----
  var MEM = {};
  function load(pts, save) {
    var u = url(pts), now = Date.now();
    if (!u) return Promise.resolve([]);
    if (fresh(MEM[u], u, now)) return Promise.resolve(MEM[u].grid);
    if (save) {
      try { var sv = JSON.parse(root.localStorage.getItem(SAVE_KEY) || 'null'); if (fresh(sv, u, now) && Array.isArray(sv.grid)) { MEM[u] = sv; return Promise.resolve(sv.grid); } } catch (e) {}
    }
    return root.fetch(u, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      var grid = parse(j, pts), c = { at: Date.now(), url: u, grid: grid };
      MEM[u] = c;
      if (save) { try { root.localStorage.setItem(SAVE_KEY, JSON.stringify(c)); } catch (e) {} }
      return grid;
    });
  }

  // ---- Colours: Light, Dark (the captain's dark chart) and Night (red only) ----
  function colour(map) {
    var look = root.document.documentElement.getAttribute('data-look');
    var captain = map.getContainer().classList.contains('tm-captain');
    if (look === 'night') return { rgb: [255, 36, 24], max: 0.6 };
    // The pale shading is for a darkened chart only; with the plain chart in Dark (RJ, Dec 18)
    // the map looks as in Light, so the shading does too.
    var chart = map.getContainer().getAttribute('data-chart');
    if (look === 'dark' && captain && chart && chart !== 'plain') return { rgb: [176, 184, 255], max: 0.55 };
    return { rgb: [58, 66, 200], max: 0.45 };
  }
  function swatch(map) {
    var c = colour(map), s = c.rgb.join(',');
    return 'linear-gradient(90deg, rgba(' + s + ',' + (c.max * 0.2).toFixed(2) + '), rgba(' + s + ',' + c.max + '))';
  }

  // ---- The shading layer ----
  // layer(map) -> { show(values), hide(), shown(), remove() }; values: [{lat, lon, mm, pp}].
  function layer(map) {
    var L = root.L, doc = root.document;
    if (!map.getPane('cxRain')) {
      var pane = map.createPane('cxRain');
      pane.style.zIndex = 360;                 // over the chart (200) and radar (350), under the route (400)
      pane.style.pointerEvents = 'none';
    }
    var canvas = L.DomUtil.create('canvas', 'cx-rain leaflet-zoom-hide', map.getPane('cxRain'));
    canvas.setAttribute('aria-hidden', 'true');
    var vals = null, credit = 'Rain forecast: Open-Meteo', credited = false;
    function draw() {
      var size = map.getSize(), ctx = canvas.getContext('2d');
      canvas.width = size.x; canvas.height = size.y;
      canvas.style.width = size.x + 'px'; canvas.style.height = size.y + 'px';
      L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
      ctx.clearRect(0, 0, size.x, size.y);
      if (!vals || !vals.length) return;
      var c = colour(map), rgb = c.rgb.join(',');
      var pts = vals.map(function (v) {
        var p = map.latLngToContainerPoint([v.lat, v.lon]);
        return { x: p.x, y: p.y, l: level(v.mm, v.pp) };
      });
      // How many pixels SIDE_NM is here: the reach of one point's shading.
      var mid = map.getCenter(), a = map.latLngToContainerPoint(mid), b = map.latLngToContainerPoint([mid.lat + SIDE_NM / 60, mid.lng]);
      var R = Math.max(12, Math.abs(a.y - b.y) * 1.1);
      if (STYLE === 'blobs') {
        pts.forEach(function (p) {
          if (!p.l) return;
          var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
          g.addColorStop(0, 'rgba(' + rgb + ',' + (c.max * p.l).toFixed(3) + ')');
          g.addColorStop(0.55, 'rgba(' + rgb + ',' + (c.max * p.l * 0.6).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(' + rgb + ',0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 2 * Math.PI); ctx.fill();
        });
        return;
      }
      // 'smooth': a blended wash, worked out on a coarse grid and enlarged smoothly. Dry points pull
      // the wash down around them; it fades out away from every point.
      var cell = 6, gw = Math.ceil(size.x / cell) + 1, gh = Math.ceil(size.y / cell) + 1;
      var off = doc.createElement('canvas'); off.width = gw; off.height = gh;
      var oc = off.getContext('2d'), img = oc.createImageData(gw, gh), d = img.data, any = false;
      for (var gy = 0; gy < gh; gy++) for (var gx = 0; gx < gw; gx++) {
        var x = gx * cell, y = gy * cell, sw = 0, sl = 0;
        for (var i = 0; i < pts.length; i++) {
          var dx = (x - pts[i].x) / R, dy = (y - pts[i].y) / R, q = dx * dx + dy * dy;
          if (q > 4) continue;
          var w = Math.exp(-q * 1.6); sw += w; sl += w * pts[i].l;
        }
        var v = sw ? sl / Math.max(sw, 1) : 0;
        if (v <= 0.01) continue;
        var o = (gy * gw + gx) * 4; any = true;
        d[o] = c.rgb[0]; d[o + 1] = c.rgb[1]; d[o + 2] = c.rgb[2]; d[o + 3] = Math.round(255 * c.max * Math.min(1, v));
      }
      if (!any) return;
      oc.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, 0, 0, gw * cell, gh * cell);
    }
    // A drawing fault after a map move never breaks the map: the shading is just left as it was.
    function redraw() { if (!vals) return; try { draw(); } catch (e) { if (root.console) root.console.warn('rain shading', e); } }
    map.on('moveend zoomend resize viewreset', redraw);
    var mo = null;
    if (root.MutationObserver) { mo = new root.MutationObserver(redraw); mo.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-look'] }); }
    function setCredit(on) {
      if (!map.attributionControl || on === credited) return;
      credited = on;
      if (on) map.attributionControl.addAttribution(credit); else map.attributionControl.removeAttribution(credit);
    }
    return {
      show: function (v) { vals = v || []; canvas.style.display = ''; setCredit(true); draw(); },
      hide: function () { vals = null; canvas.style.display = 'none'; setCredit(false); },
      shown: function () { return !!vals; },
      remove: function () {
        map.off('moveend zoomend resize viewreset', redraw);
        if (mo) mo.disconnect();
        setCredit(false);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    };
  }

  var api = { HOURS: HOURS, STYLES: STYLES, STYLE: STYLE, MAX_AGE_MS: MAX_AGE_MS, SAVE_KEY: SAVE_KEY, MIN_CHANCE: MIN_CHANCE,
    points: points, url: url, parse: parse, valuesAt: valuesAt, level: level, hours: hours, fresh: fresh,
    load: load, layer: layer, swatch: swatch,
    setStyle: function (s) { if (STYLES.indexOf(s) >= 0) { STYLE = s; api.STYLE = s; } } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') root.CXRain = api;
})(typeof window !== 'undefined' ? window : this);
