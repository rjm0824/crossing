// ---------- Radar with a time slider (Batch 10; RJ, Dec 17) ----------
// On every map that shows the trip (Plan, Live and the tracking page): a "Radar" button in the
// map's bottom-left corner, off until tapped (nothing is saved: it is off again next visit). On, a
// slim bar under the map holds a slider through RainViewer's radar pictures: the last ~2 hours in
// 10-minute steps, then any short look-ahead it offers, marked "forecast". It opens on the latest
// real picture (the "Now" tick). No Play button and no animation: the captain drags back or ahead,
// like The Weather Channel. The label gives the picture's time ("3:40 PM · 20 min ago": Eastern time
// on Plan, the phone's own time with its zone name on Live and the tracking page); the slider is a
// real range input with that time as its value text.
// Rule: the label's time is always the time of the radar picture on the map, or no picture shows
// ("not loaded"). When downloading is blocked (no signal, Data Saver, page hidden), the slider
// stays on the picture shown and the bar says why; it moves on once downloading is allowed.
// Downloads: the list of pictures, then only the picture shown and its two neighbours, nearest
// first; nothing while the page is hidden, offline, or on Data Saver / 2G; at most a few picture
// layers are kept on the map. The list is re-read every 10 minutes while radar is on and the page
// is in front.
// Radar pictures are RainViewer's free public tiles (personal and non-commercial use; licence to
// check or replace before selling, CLAUDE.md). RainViewer serves them up to zoom 7; closer in,
// the zoom-7 picture is enlarged, so radar never vanishes when the map is zoomed in.
// The radar sits in its own map layer ("pane") between the chart and the route, so the dark chart
// filter (Dark) never touches it and Night turns it red on its own (css/look.css).
// Rain ahead (Batch 11, js/rainahead.js): after the radar pictures the slider goes on an hour at a time
// for the next few hours with Open-Meteo's forecast rain around the route, drawn as soft shading and
// labelled "forecast, not radar" (label, value text, source and a legend). A forecast hour is drawn
// from memory, so the map and the label never disagree; the radar pictures are hidden meanwhile.
// Undo: remove this file's <script> lines and the CXRadar.attach calls in map.js and tripmap.js.
(function (root) {
  'use strict';
  var LIST_URL = 'https://api.rainviewer.com/public/weather-maps.json';
  var PAST_S = 2 * 3600;          // how far back the slider goes
  var KEEP = 3;                   // picture layers kept: the one shown and its two neighbours
  var REFRESH_MS = 10 * 60e3;
  var OPACITY = 0.75;
  var TZ = 'America/New_York';

  // The pictures RainViewer offers, oldest first; nowIdx is the latest real (past) one.
  function frames(j) {
    var ok = function (f) { return f && typeof f.path === 'string' && typeof f.time === 'number' && isFinite(f.time); };
    var r = j && j.radar, host = j && typeof j.host === 'string' ? j.host : '';
    var past = (r && Array.isArray(r.past) ? r.past : []).filter(ok).sort(function (a, b) { return a.time - b.time; });
    var cast = (r && Array.isArray(r.nowcast) ? r.nowcast : []).filter(ok).sort(function (a, b) { return a.time - b.time; });
    if (!host || !past.length) return { list: [], nowIdx: -1, tile: tile };
    var last = past[past.length - 1].time;
    var list = past.filter(function (f) { return f.time >= last - PAST_S; }).map(function (f) { return { time: f.time, path: f.path, forecast: false }; })
      .concat(cast.filter(function (f) { return f.time > last; }).map(function (f) { return { time: f.time, path: f.path, forecast: true }; }));
    var nowIdx = list.length - 1 - list.filter(function (f) { return f.forecast; }).length;
    function tile(f) { return host + f.path + '/256/{z}/{x}/{y}/2/1_1.png'; }
    return { list: list, nowIdx: nowIdx, tile: tile };
  }

  // Eastern time on Plan (as the rest of that page); with zone ('local': Live and the tracking page,
  // the phone's own zone), the time with its zone name.
  function clock(sec, zone) {
    var o = { hour: 'numeric', minute: '2-digit', timeZone: zone || TZ };
    if (zone !== undefined && zone !== null) o.timeZoneName = 'short';
    if (zone === 'local') { delete o.timeZone; }
    return new Date(sec * 1000).toLocaleTimeString('en-US', o).replace(/\s/g, ' ');
  }
  function ago(sec, nowMs) {
    var m = Math.max(0, Math.floor((nowMs / 1000 - sec) / 60));
    if (m < 1) return 'just now';
    var h = Math.floor(m / 60), r = m % 60;
    return (h ? h + ' hr' + (r ? ' ' + r + ' min' : '') : r + ' min') + ' ago';
  }
  // A rain-ahead step is the hour from its time to an hour later: "5\u20136 PM", "11 AM\u201312 PM",
  // with the zone name where clock() gives one ("5\u20136 PM EST"). sep: the en dash, or " to " for
  // the slider's value text.
  function hourRange(sec, zone, sep) {
    var o = { hour: 'numeric', minute: '2-digit', timeZone: zone || TZ };
    if (zone !== undefined && zone !== null) o.timeZoneName = 'short';
    if (zone === 'local') { delete o.timeZone; }
    var fmt = new Intl.DateTimeFormat('en-US', o);
    function parts(s) { var p = {}; fmt.formatToParts(new Date(s * 1000)).forEach(function (x) { p[x.type] = x.value; }); return p; }
    function hm(p) { return p.hour + (p.minute && p.minute !== '00' ? ':' + p.minute : ''); }
    var a = parts(sec), b = parts(sec + 3600);
    var r = a.dayPeriod === b.dayPeriod ? hm(a) + sep + hm(b) + ' ' + b.dayPeriod : hm(a) + ' ' + a.dayPeriod + sep + hm(b) + ' ' + b.dayPeriod;
    return b.timeZoneName ? r + ' ' + b.timeZoneName : r;
  }
  // "3:40 PM · 20 min ago", "3:50 PM · latest, 8 min ago", "4:10 PM · forecast";
  // a rain-ahead step (Batch 11, js/rainahead.js): "5\u20136 PM · forecast, not radar".
  function label(f, nowMs, latest, zone) {
    if (f.model) return hourRange(f.time, zone, '\u2013') + ' \u00b7 forecast, not radar';
    var t = clock(f.time, zone) + ' \u00b7 ';
    if (f.forecast) return t + 'forecast';
    return t + (latest ? 'latest, ' : '') + ago(f.time, nowMs);
  }
  // The slider's value text: the label, except a rain-ahead step reads "5 to 6 PM, forecast, not radar".
  function valueText(f, nowMs, latest, zone) {
    return f.model ? hourRange(f.time, zone, ' to ') + ', forecast, not radar' : label(f, nowMs, latest, zone);
  }
  // The radar pictures, then the rain-ahead hours (times in seconds): marked model and forecast.
  function addModel(f, times) {
    var m = (times || []).map(function (t) { return { time: t, path: null, forecast: true, model: true }; });
    return { list: f.list.concat(m), nowIdx: f.nowIdx, tile: f.tile };
  }
  // Which pictures to load, nearest the one shown first.
  function order(i, n, max) {
    var out = [i];
    for (var d = 1; out.length < max && d < n; d++) {
      if (i - d >= 0 && out.length < max) out.push(i - d);
      if (i + d < n && out.length < max) out.push(i + d);
    }
    return out;
  }
  // Layers to remove: all but the `max` nearest the picture shown.
  function drop(alive, i, max) {
    var keep = alive.slice().sort(function (a, b) { return Math.abs(a - i) - Math.abs(b - i) || a - b; }).slice(0, max);
    return alive.filter(function (a) { return keep.indexOf(a) < 0; });
  }
  // May radar download now? env: { hidden, onLine, conn (navigator.connection) }.
  function mayLoad(env) {
    if (env.hidden) return { ok: false, why: 'hidden' };
    if (env.onLine === false) return { ok: false, why: 'offline' };
    var c = env.conn;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return { ok: false, why: 'weak' };
    return { ok: true, why: '' };
  }
  // After the list is re-read: on the latest picture, go to the new latest; else stay on the same time.
  function keep(old, idx, fresh) {
    if (!old || idx === old.nowIdx || !old.list[idx]) return fresh.nowIdx;
    var t = old.list[idx].time;
    for (var i = 0; i < fresh.list.length; i++) if (fresh.list[i].time === t) return i;
    return fresh.nowIdx;
  }

  var WHY = {
    offline: 'No signal: radar needs signal.',
    weak: 'Radar is off on Data Saver or weak signal, to save data.',
    hidden: 'Radar waits while this page is in the background.',
    fail: 'Radar unavailable right now. Trying again in a minute.'
  };
  var BACKOFF = [60e3, 120e3, 300e3];   // list failures: try again in 1, then 2, then 5 minutes
  var BACKOFF_WORDS = ['in a minute', 'in 2 minutes', 'in 5 minutes'];

  // Adds the Radar button and the bar to a Leaflet map. opts.after: the element the bar goes after
  // (default: the map itself); opts.zone: 'local' shows times in the phone's own zone with its name
  // (Live and the tracking page), else Eastern time.
  function attach(map, opts) {
    opts = opts || {};
    var L = root.L, doc = root.document;
    var box = map.getContainer();
    var on = false, data = null, idx = -1, fetchedAt = 0, layers = {}, shownIdx = -1;
    var tick = null, retry = null, settle = null, wanted = -1, fails = 0, held = false, pending = null;
    // Rain ahead (Batch 11, js/rainahead.js): opts.rain = { line: route points (or a function giving
    // them), save: keep the answer for an hour on this phone (captain's pages only), known(t): the
    // route points' rain at hour t from a forecast the page already has (Plan), or null }.
    var RA = root.CXRain || null, rain = opts.rain && RA ? opts.rain : null;
    var radarData = null, grid = null, gridLine = null, gridAt = 0, gridBusy = false, knownUsed = false;
    var shade = rain ? RA.layer(map) : null;
    if (shade) shade.hide();

    var pane = map.createPane('cxRadar');
    pane.style.zIndex = 350;                  // over the chart and seamarks (200), under the route (400)
    pane.style.pointerEvents = 'none';

    // The button: bottom-left corner, so the top row of map buttons keeps one line on a phone.
    // The map credit line (bottom right) starts after the button's real width (large text too).
    var btn, wrapEl;
    var Ctl = L.Control.extend({
      options: { position: 'bottomleft' },
      onAdd: function () {
        var wrap = wrapEl = L.DomUtil.create('div', 'leaflet-control tm-rbtn');
        btn = L.DomUtil.create('button', 'tm-btn tm-radar', wrap);
        btn.type = 'button';
        btn.textContent = 'Radar';
        btn.setAttribute('aria-pressed', 'false');
        L.DomEvent.disableClickPropagation(wrap);
        L.DomEvent.disableScrollPropagation(wrap);
        L.DomEvent.on(btn, 'click', function (e) { L.DomEvent.stop(e); toggle(); });
        return wrap;
      }
    });
    map.addControl(new Ctl());
    box.classList.add('has-radar');
    function fitCredit() { if (wrapEl && wrapEl.offsetWidth) box.style.setProperty('--rbtn-w', (wrapEl.offsetLeft + wrapEl.offsetWidth) + 'px'); }
    fitCredit();

    // The bar under the map.
    var bar = doc.createElement('div');
    // opts.compact (Live and the tracking page, whose maps are small on a phone): one row, the
    // picture's time on the left ("4:10 PM EST" over "Radar · 18 min ago" or "forecast") and the
    // slider filling the rest; no "2 hr ago / Now / Forecast" row (the "Now" tick and the dashed
    // forecast part of the track stay). At large text it wraps to two rows.
    bar.className = 'rbar' + (opts.compact ? ' rbar-compact' : '');
    bar.hidden = true;
    bar.innerHTML =
      '<p class="rbar-msg" role="status"></p>' +
      '<div class="rbar-head"><span class="rbar-time" aria-hidden="true"></span><span class="rbar-src">Radar</span></div>' +
      '<div class="rbar-track"><input type="range" class="rbar-range" min="0" max="0" step="1" value="0" aria-label="Radar picture time">' +
      '<span class="rbar-now" aria-hidden="true"></span><span class="rbar-hr" aria-hidden="true" hidden></span></div>' +
      '<div class="rbar-scale" aria-hidden="true"><span class="rbar-old">2 hr ago</span><span class="rbar-nowlbl">Now</span><span class="rbar-fc">Forecast</span></div>' +
      '<div class="rbar-legend"><span class="rbar-sw" aria-hidden="true"></span><span class="rbar-lgw">Light to heavy rain</span><b class="rbar-lgn">Forecast, not radar</b></div>';
    var after = opts.after || box;
    after.parentNode.insertBefore(bar, after.nextSibling);
    var ro = null;
    if (root.ResizeObserver) { ro = new root.ResizeObserver(function () { fitCredit(); fitScale(); }); ro.observe(wrapEl); ro.observe(bar); }
    var q = function (c) { return bar.querySelector(c); };
    var timeEl = q('.rbar-time'), msgEl = q('.rbar-msg'), range = q('.rbar-range'), nowTick = q('.rbar-now'),
      track = q('.rbar-track'), scale = q('.rbar-scale'), nowLbl = q('.rbar-nowlbl'), fcLbl = q('.rbar-fc'), head = q('.rbar-head'),
      oldLbl = q('.rbar-old'), srcEl = q('.rbar-src'), swEl = q('.rbar-sw'), lgwEl = q('.rbar-lgw'), hrTick = q('.rbar-hr');
    if (rain) range.setAttribute('aria-label', 'Radar and rain forecast time');

    function env() {
      return { hidden: doc.hidden, onLine: root.navigator.onLine, conn: root.navigator.connection };
    }
    // A message line (above the time and slider). Once there are pictures, the time, slider and
    // scale stay: the picture on the map always has its time next to it.
    function message(text) {
      msgEl.textContent = text || '';
      msgEl.hidden = !text;
      var has = !!(data && data.list.length);
      head.hidden = track.hidden = scale.hidden = !has;
    }
    // Large text on a narrow map: when "2 hr ago", "Now" and "Forecast" do not fit in one line,
    // only "Now" stays (the label above gives each picture's time and says "forecast").
    function fitScale() {
      if (opts.compact || scale.hidden || !scale.clientWidth) return;
      scale.classList.remove('is-tight');
      var o = oldLbl.getBoundingClientRect(), n = nowLbl.getBoundingClientRect();
      if (scale.scrollWidth > scale.clientWidth + 1 || o.right > n.left - 4) scale.classList.add('is-tight');
    }
    function where(i) { return data.list.length > 1 ? i / (data.list.length - 1) : 0; }
    function setupSlider() {
      var n = data.list.length;
      range.max = String(n - 1);
      var f = where(data.nowIdx);
      // The thumb is 44 px wide: its centre runs from 22 px to (width - 22 px).
      var x = 'calc(22px + (100% - 44px) * ' + f + ')';
      nowTick.style.left = x;
      nowLbl.style.left = x;
      fcLbl.style.left = x;
      track.style.setProperty('--now', x);   // where the dashed forecast part of the track starts
      var fc = data.list.length - 1 - data.nowIdx;
      fcLbl.hidden = !fc;
      // Rain ahead: a small tick where the hourly forecast begins (the first forecast-hour step).
      var m0 = -1;
      data.list.forEach(function (fr, k) { if (m0 < 0 && fr.model) m0 = k; });
      hrTick.hidden = m0 < 0;
      if (m0 >= 0) hrTick.style.left = 'calc(22px + (100% - 44px) * ' + where(m0) + ')';
      bar.classList.toggle('has-fc', !!fc);
    }
    function showLabel() {
      if (!data || idx < 0) return;
      var now = Date.now(), f = data.list[idx], latest = idx === data.nowIdx, t = label(f, now, latest, opts.zone);
      // The label's words in parts, so the compact bar can put the clock time on its own line (the
      // separator and "latest, " are hidden there; the "Now" tick shows it). A rain-ahead hour
      // (Batch 11): "5\u20136 PM EST" over "Forecast, not radar".
      var clk = f.model ? hourRange(f.time, opts.zone, '\u2013') : clock(f.time, opts.zone);
      timeEl.textContent = '';
      [['rt-clock', clk], ['rt-sep', ' \u00b7 '], ['rt-latest', f.forecast || !latest ? '' : 'latest, '],
        ['rt-rest', f.model ? 'forecast, not radar' : f.forecast ? 'forecast' : ago(f.time, now)]].forEach(function (p) {
        if (!p[1]) return;
        var sp = doc.createElement('span'); sp.className = p[0]; sp.textContent = p[1]; timeEl.appendChild(sp);
      });
      if (timeEl.textContent !== t) timeEl.textContent = t;   // never other words than label()
      oldLbl.textContent = ago(data.list[0].time, now);
      fitScale();
      range.setAttribute('aria-valuetext', valueText(f, now, idx === data.nowIdx, opts.zone));
      range.value = String(idx);
      bar.classList.toggle('is-fc', !!f.forecast);
      // A rain-ahead hour never says "Radar": the source reads "Rain forecast" and the legend shows.
      bar.classList.toggle('is-model', !!f.model);
      srcEl.textContent = f.model ? 'Rain forecast' : 'Radar';
      if (f.model && swEl) { swEl.style.background = RA.swatch(map); bar.style.setProperty('--rsw', swEl.style.background); }
    }

    // ---- Picture layers ----
    function layerFor(i) {
      if (layers[i]) return layers[i];
      var f = data.list[i];
      var l = L.tileLayer(data.tile(f), {
        pane: 'cxRadar', opacity: 0, maxNativeZoom: 7, maxZoom: 18, tileSize: 256, detectRetina: false,
        updateWhenIdle: true, keepBuffer: 0, crossOrigin: false, attribution: 'Radar \u00a9\uFE0E RainViewer'
      });
      l._cxTime = f.time; l._cxReady = false; l._cxGood = 0; l._cxBad = 0;
      l.on('loading', function () { l._cxReady = false; l._cxGood = 0; l._cxBad = 0; });
      l.on('tileload', function () { l._cxGood++; });
      l.on('tileerror', function () { l._cxBad++; });
      l.on('load', function () { l._cxReady = true; if (layers[idx] === l) reveal(); });
      layers[i] = l;
      l.addTo(map);
      return l;
    }
    function reveal() {
      var l = layers[idx];
      if (!l) return;
      Object.keys(layers).forEach(function (k) { layers[k].setOpacity(layers[k] === l ? OPACITY : 0); });
      if (shade) shade.hide();
      shownIdx = idx;
      bar.classList.remove('is-wait', 'is-off');
      if (l._cxBad && !l._cxGood) bar.classList.add('is-bad');
      else bar.classList.remove('is-bad');
      prefetch();
    }
    function trim() {
      var alive = Object.keys(layers).map(Number);
      var gone = drop(alive.filter(function (k) { return k !== shownIdx; }), idx, KEEP);
      gone.forEach(function (k) { map.removeLayer(layers[k]); delete layers[k]; });
    }
    function prefetch() {
      if (!on || !mayLoad(env()).ok) return;
      order(idx, data.list.length, KEEP).forEach(function (i) { if (!data.list[i].model) layerFor(i); });
      trim();
    }
    // Show picture i: the old one stays until the new one has loaded, so the map never flashes empty.
    // Downloading blocked: the slider and label go back to the picture on the map (or, with none,
    // say "not loaded"); picture i is shown once downloading is allowed again.
    function show(i) {
      idx = i;
      if (!on || !data) { showLabel(); return; }
      if (data.list[i] && data.list[i].model) { showModel(i); return; }
      var gate = mayLoad(env());
      if (!gate.ok) {
        wanted = i === shownIdx ? -1 : i;
        if (shownIdx >= 0) idx = shownIdx;
        showLabel();
        bar.classList.remove('is-wait');
        bar.classList.toggle('is-off', shownIdx < 0);
        if (gate.why !== 'hidden') message(WHY[gate.why]);
        return;
      }
      wanted = -1;
      if (msgEl.textContent) message('');
      bar.classList.remove('is-off');
      showLabel();
      // From a forecast hour to a radar picture still loading: the shading goes at once, so the map
      // never shows forecast rain under a radar time (the bar says "loading" until the picture is in).
      if (shade && shade.shown()) shade.hide();
      var l = layerFor(i);
      trim();
      if (l._cxReady) reveal();
      else bar.classList.add('is-wait');
    }
    function clearLayers() {
      Object.keys(layers).forEach(function (k) { map.removeLayer(layers[k]); });
      layers = {}; shownIdx = -1;
      if (shade) shade.hide();
    }

    // ---- Rain ahead (Batch 11) ----
    // A forecast hour is drawn at once from what is in memory (nothing to download), so the map and
    // the label always agree: the radar pictures are hidden and the shading for that hour shows.
    function rainAt(t) {
      var v = RA.valuesAt(grid, t);
      if (knownUsed && rain.known) { var k = rain.known(t); if (k && k.length) v = v.concat(k); }
      return v;
    }
    function showModel(i) {
      wanted = -1;
      Object.keys(layers).forEach(function (k) { layers[k].setOpacity(0); });
      var v = rainAt(data.list[i].time);
      shade.show(v);
      // A dry hour all round: the legend says so, with no colour swatch.
      var wet = v.some(function (p) { return RA.level(p.mm, p.pp) > 0; });
      lgwEl.textContent = wet ? 'Light to heavy rain' : 'No rain forecast near the route';
      bar.classList.toggle('is-dry', !wet);   // the compact bar says "no rain" after the hour
      swEl.hidden = !wet;
      shownIdx = i;
      bar.classList.remove('is-wait', 'is-off', 'is-bad');
      showLabel();
    }
    // The radar pictures, then the forecast hours that have data (none until the forecast is in).
    function combine() {
      if (!radarData || !rain || !grid || !grid.length) return radarData;
      var last = radarData.list[radarData.list.length - 1].time;
      return addModel(radarData, RA.hours(last, Date.now() / 1000, RA.HOURS, function (t) { return RA.valuesAt(grid, t).length > 0; }));
    }
    // One small Open-Meteo call (js/rainahead.js says exactly what): only while Radar is on, the page
    // is in front and downloading is allowed; at most once an hour (after a failure, 10 minutes).
    function loadRain() {
      if (!rain || !on || gridBusy || !mayLoad(env()).ok) return;
      var line = typeof rain.line === 'function' ? rain.line() : rain.line;
      // The route itself (all its points) names the answer: once asked for a route, the same answer
      // is used for the hour even if the page's own forecast (Plan) comes in meanwhile, so tapping
      // Radar before that forecast loads never makes a second request.
      var key = RA.url(RA.points(line, false));
      if (!key) return;
      if (key === gridLine && Date.now() - gridAt < (grid ? RA.MAX_AGE_MS : 10 * 60e3)) return;
      var soon = Math.ceil(Date.now() / 3600e3) * 3600, k = rain.known ? rain.known(soon) : null;
      var known = !!(k && k.length), pts = RA.points(line, known);
      if (!RA.url(pts)) return;
      gridBusy = true; gridLine = key; gridAt = Date.now();
      RA.load(pts, !!rain.save).then(function (g) {
        gridBusy = false; grid = g; knownUsed = known;
        if (!on || !radarData) return;
        if (held) { pending = true; return; }
        apply(combine());
      }).catch(function () { gridBusy = false; });
    }

    // ---- The list of pictures ----
    function refresh() {
      clearTimeout(retry); retry = null;
      var gate = mayLoad(env());
      if (!gate.ok) {
        if (data) show(wanted >= 0 ? wanted : idx);   // keeps the label on the picture shown, says why
        else if (gate.why !== 'hidden') message(WHY[gate.why]);
        return;
      }
      if (!data) message('Loading radar\u2026');
      fetch(LIST_URL, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (j) {
        if (!on) return;
        var fresh = frames(j);
        if (!fresh.list.length) throw new Error('no pictures');
        fails = 0;
        radarData = fresh;
        // A finger on the slider: the new list waits until it lets go, so the thumb never jumps.
        if (held) { pending = true; return; }
        apply(combine());
      }).catch(function () {
        if (!on) return;
        var k = Math.min(fails, BACKOFF.length - 1); fails++;
        if (!data) message(root.navigator.onLine === false ? WHY.offline : WHY.fail.replace('in a minute', BACKOFF_WORDS[k]));
        retry = setTimeout(function () { retry = null; if (on) refresh(); }, BACKOFF[k]);
      });
    }
    function apply(fresh) {
      var next = keep(data, wanted >= 0 ? wanted : idx, fresh);
      // Pictures are named by time: layers whose time is still in the list are kept.
      var old = layers; layers = {};
      Object.keys(old).forEach(function (k) {
        var t = old[k]._cxTime, ni = -1;
        for (var n = 0; n < fresh.list.length; n++) if (fresh.list[n].time === t) ni = n;
        if (ni >= 0) layers[ni] = old[k]; else map.removeLayer(old[k]);
      });
      if (shownIdx >= 0 && data) {
        var sf = data.list[shownIdx]; shownIdx = -1;
        if (sf && sf.model) {
          fresh.list.forEach(function (f, n) { if (f.model && f.time === sf.time) shownIdx = n; });
          if (shownIdx < 0 && shade) shade.hide();
        } else if (sf) Object.keys(layers).forEach(function (k) { if (layers[k]._cxTime === sf.time) shownIdx = +k; });
      }
      data = fresh; fetchedAt = Date.now();
      api._last = data;
      message('');
      setupSlider();
      show(next);
    }
    function resume() {
      if (!on) return;
      loadRain();
      if (!data || Date.now() - fetchedAt >= REFRESH_MS) refresh();
      else {
        show(wanted >= 0 ? wanted : idx);   // blocked: show() keeps the picture shown and says why
      }
    }
    function toggle() {
      on = !on;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      bar.hidden = !on;
      clearInterval(tick); clearTimeout(retry); clearTimeout(settle);
      retry = null; fails = 0; pending = null; wanted = -1;
      bar.classList.remove('is-wait', 'is-off', 'is-bad');
      if (on) {
        if (data && Date.now() - fetchedAt < REFRESH_MS) { idx = data.nowIdx; message(''); show(idx); }   // back on: the latest picture
        else { data = null; radarData = null; idx = -1; refresh(); }
        loadRain();
        // Once a minute: the "min ago" words; every 10 minutes, a fresh list (only when allowed).
        // A retry already waiting (after a failed list) is left to run on its own.
        tick = setInterval(function () { showLabel(); loadRain(); if (!retry && Date.now() - fetchedAt >= REFRESH_MS) resume(); }, 60e3);
      } else {
        clearLayers();
      }
    }

    // The slider: the label follows the thumb at once; the picture follows when the thumb rests.
    // Downloading blocked: show() at once puts the thumb back on the picture shown.
    range.addEventListener('input', function () {
      var i = +range.value;
      clearTimeout(settle);
      if (on && data && !mayLoad(env()).ok) { show(i); return; }
      idx = i; showLabel();
      var toRadar = !(data && data.list[idx] && data.list[idx].model);
      bar.classList.toggle('is-wait', idx !== shownIdx && toRadar);
      // The label already says a radar time: no forecast shading meanwhile.
      if (toRadar && idx !== shownIdx && shade && shade.shown()) shade.hide();
      settle = setTimeout(function () { show(+range.value); }, 120);
    });
    range.addEventListener('change', function () {
      clearTimeout(settle);
      if (!(on && data && !mayLoad(env()).ok)) show(+range.value);   // blocked: input already did it
      letGo();
    });
    // While a finger (or mouse) is on the slider, a fresh list waits (refresh above).
    function letGo() {
      if (!held) return;
      held = false;
      if (pending && on) { pending = null; apply(combine()); }
    }
    range.addEventListener('pointerdown', function () { held = true; });
    root.addEventListener('pointerup', letGo);
    root.addEventListener('pointercancel', letGo);

    function onVis() { if (!doc.hidden) resume(); }
    function onNet() { resume(); }
    doc.addEventListener('visibilitychange', onVis);
    root.addEventListener('online', onNet);
    var conn = root.navigator.connection;
    if (conn && conn.addEventListener) conn.addEventListener('change', onNet);
    map.on('unload', function () {
      on = false;
      clearInterval(tick); clearTimeout(retry); clearTimeout(settle);
      if (ro) ro.disconnect();
      root.removeEventListener('pointerup', letGo);
      root.removeEventListener('pointercancel', letGo);
      doc.removeEventListener('visibilitychange', onVis);
      root.removeEventListener('online', onNet);
      if (conn && conn.removeEventListener) conn.removeEventListener('change', onNet);
      if (bar.parentNode) bar.parentNode.removeChild(bar);
      if (shade) shade.remove();
    });
    message('');
    return { button: function () { return btn; }, bar: bar, isOn: function () { return on; } };
  }

  var api = { frames: frames, label: label, valueText: valueText, addModel: addModel, order: order, drop: drop, mayLoad: mayLoad, keep: keep, attach: attach, _last: null };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') root.CXRadar = api;
})(typeof window !== 'undefined' ? window : this);
