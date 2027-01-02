// ---------- The "Where to" sheet (routes design, build step 4) ----------
// One bottom sheet, the same on Live, Setup and the Plan page: search, Recent,
// My routes, Ready-made routes, Load a route file and Draw a new route, then a
// preview with Use this route. The logic is in where-to-data.js (WhereTo).
// Needs: where-to-data.js, routes.js, route-line.js, my-routes.js, gpx-import.js.
// Leaflet is loaded when the preview first needs it. Planning aid, not for navigation.
//
// WhereToSheet.open({ from: 'live'|'setup'|'plan'|'trip', current: { id, dir },
//   onUse: function (id, dir) {}, onDraw: function (copyId|null) {} })
var WhereToSheet = (function () {
  'use strict';
  var W = WhereTo, esc = W.esc;
  var AID = 'Planning aid, not for navigation.';
  // Our own copy (beta/lib), found from this script's address so the test page one folder down works too.
  var LEAFLET = new URL('../lib/leaflet-1.9.4/leaflet', document.currentScript.src).href;
  var dlg = null, opts = null, opener = null, query = '', map = null, leafletLoading = null;

  function $(id) { return document.getElementById(id); }
  function store() { return localStorage; }
  function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function setup() { return readJSON('cx:beta:setup') || {}; }
  function homePort() { var h = readJSON('cx:beta:homeport'); return h && typeof h.lat === 'number' && typeof h.lon === 'number' ? h : null; }

  // ---- What the sheet lists ----
  function readyList() {
    var list = (typeof ROUTES !== 'undefined' ? ROUTES : []).filter(function (r) { return r.ready; });
    if (typeof testRouteOn === 'function' && testRouteOn() && typeof TEST_ROUTE !== 'undefined') list = list.concat([TEST_ROUTE]);
    return list;
  }
  function mineList() {
    if (typeof MyRoutes === 'undefined' || typeof routeFromMyRoutes !== 'function') return [];
    return MyRoutes.list().map(function (s) { return routeFromMyRoutes(s.id); }).filter(Boolean);
  }
  function resolve(id) {
    if (typeof findRoute !== 'function') return null;
    return findRoute(id, setup(), null);
  }

  // ---- The dialog ----
  function ensure() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'wt';
    dlg.id = 'whereSheet';
    dlg.setAttribute('aria-labelledby', 'wtTitle');
    dlg.innerHTML = '<div class="wt-in" id="wtIn"></div>' +
      '<input type="file" id="wtFile" hidden tabindex="-1" aria-hidden="true">';
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () {
      dropMap();
      if (opener && opener.focus && document.contains(opener)) opener.focus();
    });
    $('wtFile').addEventListener('change', onFile);
    return dlg;
  }
  function open(o) {
    opts = o || {};
    opener = document.activeElement;
    query = '';
    ensure();
    showList();
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    var s = $('wtSearch'); if (s) s.focus();
  }
  function close() { if (dlg && dlg.open) { if (dlg.close) dlg.close(); else { dlg.removeAttribute('open'); dlg.dispatchEvent(new Event('close')); } } }
  function head(title, back) {
    return '<div class="wt-head">' + (back ? '<button type="button" class="wt-link" id="wtBack">Back</button>' : '') +
      '<h2 id="wtTitle">' + esc(title) + '</h2><button type="button" class="wt-link" id="wtCancel">Cancel</button></div>';
  }
  function wireHead() {
    $('wtCancel').onclick = close;
    if ($('wtBack')) $('wtBack').onclick = function () { showList(); };
  }
  function body(html) {
    dropMap(); $('wtIn').innerHTML = html; wireHead(); $('wtIn').scrollTop = 0;
    var t = $('wtTitle'); if (t) { t.setAttribute('tabindex', '-1'); t.focus(); }
  }
  function msg(text) { var m = $('wtMsg'); if (m) { m.textContent = text || ''; m.hidden = !text; } }

  // ---- The list ----
  function showList() {
    body(head('Where to?') +
      '<input type="search" class="wt-search" id="wtSearch" placeholder="Search a place or route" aria-label="Search a place or route" autocomplete="off">' +
      (homePort() ? '<p class="wt-from">Ready-made routes from near your home port.</p>' : '') +
      '<p class="wt-msg" id="wtMsg" role="alert" hidden></p>' +
      '<div id="wtList"></div>' +
      '<div class="wt-btns"><button type="button" class="wt-btn" id="wtLoad">Load a route file</button>' +
      '<button type="button" class="wt-btn" id="wtDraw">Draw a new route</button></div>' +
      '<p class="wt-aid">' + AID + '</p>');
    var s = $('wtSearch');
    s.value = query;
    s.addEventListener('input', function () { query = s.value; drawList(); });
    $('wtLoad').onclick = function () { msg(''); $('wtFile').value = ''; $('wtFile').click(); };
    $('wtDraw').onclick = function () { draw(null); };
    drawList();
  }
  function row(route, dir, sub, sec) {
    return '<button type="button" class="wt-row" data-id="' + esc(route.id) + '" data-dir="' + dir + '" data-sec="' + sec + '">' +
      '<b>' + esc(dir === 'home' ? W.ends(route, 'home').from + ' to ' + W.ends(route, 'home').to : route.name) + '</b>' +
      '<small>' + esc(sub) + '</small></button>';
  }
  function dirFor(id) { return opts.current && opts.current.id === id && opts.current.dir === 'home' ? 'home' : 'over'; }
  function drawList() {
    var sec = W.sections({ query: query, homePort: homePort(), ready: readyList(), mine: mineList(), resolve: resolve, store: store() });
    var html = '';
    if (sec.recent.length) html += '<h3 class="wt-sec">Recent</h3>' + sec.recent.map(function (x) {
      return row(x.route, x.dir, W.summary(x.route, x.dir), 'recent');
    }).join('');
    if (sec.mine.length) html += '<h3 class="wt-sec">My routes</h3>' + sec.mine.map(function (r) {
      return row(r, dirFor(r.id), W.summary(r, 'over') + ' \u00b7 ' + W.sourceText(r), 'mine');
    }).join('');
    if (sec.ready.length) html += '<h3 class="wt-sec">Ready-made routes</h3>' + sec.ready.map(function (r) {
      return row(r, dirFor(r.id), W.summary(r, 'over') + ' \u00b7 ' + W.checkText(r), 'ready');
    }).join('');
    if (sec.empty) html += '<p class="wt-empty">' + esc(W.EMPTY_TEXT) + '</p>';
    $('wtList').innerHTML = html;
    Array.prototype.forEach.call($('wtList').querySelectorAll('.wt-row'), function (b) {
      b.onclick = function () {
        var r = resolve(b.getAttribute('data-id'));
        if (r) showPreview(r, b.getAttribute('data-dir'));
      };
    });
  }

  // ---- The preview ----
  function stats(route) {
    var nm = W.lengthNm(route), tf = W.timeFuel(nm, setup().boat);
    return [Math.round(nm) + ' nm', tf.time, tf.fuel].filter(Boolean).join(' \u00b7 ');
  }
  function dirChoice(route, dir) {
    var a = W.ends(route, 'over'), b = W.ends(route, 'home');
    return '<div class="wt-dir" role="group" aria-label="Which way">' +
      '<button type="button" class="wt-seg" id="wtOver" aria-pressed="' + (dir !== 'home') + '">' + esc(a.from + ' to ' + a.to) + '</button>' +
      '<button type="button" class="wt-seg" id="wtHome" aria-pressed="' + (dir === 'home') + '">' + esc(b.from + ' to ' + b.to) + ' (reversed)</button></div>';
  }
  function showPreview(route, dir, draft) {
    var mine = !!route.mine;
    body(head(draft ? 'New route' : route.name, true) +
      (draft && draft.note ? '<p class="wt-note">' + esc(draft.note) + '</p>' : '') +
      '<div class="wt-map" id="wtMap" aria-label="Map of ' + esc(route.name) + '" role="img"></div>' +
      '<p class="wt-key" id="wtKey"><span><i class="k-line"></i>Route</span>' +
        ((route.points || []).some(function (p) { return p.stream; }) ? '<span><i class="k-stream"></i>Gulf Stream</span>' : '') +
        '<span>Round mark: start. Square: finish. Dots: where the weather is checked.</span></p>' +
      '<p class="wt-stats" id="wtStats">' + esc(stats(route)) + '</p>' +
      '<p class="wt-check" id="wtCheck">' + esc(mine ? W.checkText(route) + ' ' + W.sourceText(route) + '.' : W.checkText(route)) + '</p>' +
      '<p class="wt-msg" id="wtMsg" role="alert" hidden></p>' +
      (draft
        ? '<label class="wt-label" for="wtName">Name</label><input class="wt-search" id="wtName" maxlength="30" value="' + esc(String(route.name).slice(0, 30)) + '">' +
          '<button type="button" class="wt-use" id="wtSave">Save to My routes</button>'
        : dirChoice(route, dir) + '<button type="button" class="wt-use" id="wtUse">Use this route</button>' +
          (mine
            ? '<div class="wt-btns">' + (route.source !== 'file' ? '<button type="button" class="wt-btn" id="wtChange">Change points</button>' : '') +
              '<button type="button" class="wt-btn" id="wtRename">Rename</button>' +
              '<button type="button" class="wt-btn" id="wtSaveCopy">Save a copy</button>' +
              '<button type="button" class="wt-btn wt-bad" id="wtDelete">Delete</button></div><div id="wtAsk"></div>'
            : '<div class="wt-btns"><button type="button" class="wt-btn" id="wtCopy">Make a copy to change</button></div>')) +
      '<p class="wt-aid">' + AID + '</p>');
    var d = dir === 'home' ? 'home' : 'over';
    if (draft) { $('wtSave').onclick = function () { saveDraft(route, draft); }; }
    else {
      $('wtOver').onclick = function () { d = 'over'; $('wtOver').setAttribute('aria-pressed', 'true'); $('wtHome').setAttribute('aria-pressed', 'false'); };
      $('wtHome').onclick = function () { d = 'home'; $('wtHome').setAttribute('aria-pressed', 'true'); $('wtOver').setAttribute('aria-pressed', 'false'); };
      $('wtUse').onclick = function () { use(route.id, d); };
      if (mine) {
        if ($('wtChange')) $('wtChange').onclick = function () { draw(route.id); };
        $('wtRename').onclick = function () { askRename(route); };
        $('wtDelete').onclick = function () { askDelete(route); };
        $('wtSaveCopy').onclick = function () { download(route); };
      } else $('wtCopy').onclick = function () { copy(route); };
    }
    drawMap(route);
  }
  function use(id, dir) {
    // In Setup the choice waits for Save my setup, like everything else there; elsewhere it is saved now.
    // During a trip (routes step 5) the new route is the trip's only: Setup and Recent stay as they are.
    var r = opts.from === 'setup' || opts.from === 'trip' ? { ok: true } : W.useRoute(id, dir, Date.now(), store());
    if (!r.ok) { msg(r.message); return; }
    var cb = opts.onUse;
    close();
    if (cb) cb(id, dir);
  }
  function askRename(route) {
    $('wtAsk').innerHTML = '<label class="wt-label" for="wtNewName">New name</label>' +
      '<input class="wt-search" id="wtNewName" maxlength="30" value="' + esc(route.name) + '">' +
      '<div class="wt-btns"><button type="button" class="wt-btn" id="wtRenameOk">Save name</button></div>';
    $('wtNewName').focus();
    $('wtRenameOk').onclick = function () {
      var n = $('wtNewName').value.trim();
      if (!n) return;
      if (!MyRoutes.rename(route.id, n)) { msg("Couldn't save the name. Your phone's storage for this app may be full."); return; }
      var r = resolve(route.id); if (r) showPreview(r, 'over');
    };
  }
  function askDelete(route) {
    var su = null; try { su = JSON.parse(store().getItem('cx:beta:setup') || 'null'); } catch (e) {}
    var c = typeof routeChoice === 'function' ? routeChoice(su) : null;
    var isSetup = !!(c && c.id === route.id);
    $('wtAsk').innerHTML = '<p class="wt-q" id="wtDelQ">Delete ' + esc(route.name) + '? ' +
      (isSetup ? 'This is your Setup route: Live and the Plan page will go back to Palm Beach to Green Turtle. ' : '') +
      'Trips that used it keep their own copy.</p>' +
      '<div class="wt-btns"><button type="button" class="wt-btn wt-bad" id="wtDelOk">Delete</button>' +
      '<button type="button" class="wt-btn" id="wtDelNo">Keep it</button></div>';
    $('wtDelNo').focus();
    $('wtDelNo').onclick = function () { $('wtAsk').innerHTML = ''; $('wtDelete').focus(); };
    $('wtDelOk').onclick = function () {
      if (!MyRoutes.remove(route.id)) { msg("Couldn't delete it. Your phone's storage for this app may be full."); return; }
      showList();
    };
  }
  function download(route) {
    var b = new Blob([W.gpxOf(route)], { type: 'application/gpx+xml' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = W.fileName(route.name);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function copy(route) {
    var res = MyRoutes.save({ name: 'To ' + W.ends(route, 'over').to, source: 'copy', copyOf: route.name,
      line: W.lineOf(route), points: route.points });
    if (!res.ok) { msg(res.message); return; }
    draw(res.id);
  }
  function draw(copyId) {
    var cb = opts.onDraw;
    close();
    if (cb) cb(copyId);
    else location.href = 'setup.html#draw' + (copyId ? '=' + encodeURIComponent(copyId) : '');
  }

  // ---- Load a route file ----
  function onFile() {
    var f = this.files && this.files[0];
    if (!f) return;
    if (f.size > GpxImport.MAX_BYTES) { showList(); msg('That file is too big to be a route.'); return; }
    var rd = new FileReader();
    rd.onload = function () { readFile(String(rd.result || ''), f.name); };
    rd.onerror = function () { showList(); msg("Couldn't open that file. Try saving it to Files first."); };
    rd.readAsText(f);
  }
  function readFile(text, name) {
    var r = GpxImport.read(text);
    if (!r.ok) { showList(); msg(r.message); return; }
    if (r.choices.length === 1) return fileChoice(r.choices[0], name);
    var rows = W.choiceRows(r.choices);
    body(head('Pick a route', true) +
      '<p class="wt-from">This file holds ' + rows.length + ' routes. Pick one.</p>' +
      rows.map(function (c, i) {
        return '<button type="button" class="wt-row" data-i="' + i + '"><b>' + esc(c.name) + '</b><small>' + esc(c.nm + ' nm \u00b7 ' + c.points + ' points') + '</small></button>';
      }).join('') + '<p class="wt-aid">' + AID + '</p>');
    Array.prototype.forEach.call($('wtIn').querySelectorAll('.wt-row'), function (b) {
      b.onclick = function () { fileChoice(r.choices[+b.getAttribute('data-i')], name); };
    });
  }
  function fileChoice(choice, fileName) {
    var t = GpxImport.toRoute(choice);
    var pts = t.points.map(function (p, i) { return { id: 'p' + (i + 1), name: p.name, lat: p.lat, lon: p.lon, stream: !!p.stream }; });
    var route = { id: '', name: t.name, mine: true, source: 'file', file: fileName || null, createdAt: Date.now(), points: pts,
      track: t.line.map(function (p) { return { lat: p[0], lon: p[1] }; }), home: { from: null, points: [] } };
    showPreview(route, 'over', { note: t.note, line: t.line, file: fileName });
  }
  function saveDraft(route, draft) {
    var name = ($('wtName').value || '').trim() || route.name;
    var res = MyRoutes.save({ name: name, source: 'file', file: draft.file || null, line: draft.line,
      points: route.points.map(function (p) { return { name: p.name, lat: p.lat, lon: p.lon, stream: p.stream }; }) });
    if (!res.ok) { msg(res.message); return; }
    var r = resolve(res.id);
    if (r) showPreview(r, 'over');
  }

  // ---- The map in the preview ----
  function loadLeaflet() {
    if (typeof L !== 'undefined') return Promise.resolve();
    if (leafletLoading) return leafletLoading;
    leafletLoading = new Promise(function (ok, fail) {
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = LEAFLET + '.css'; document.head.appendChild(css);
      var js = document.createElement('script'); js.src = LEAFLET + '.js';
      js.onload = ok; js.onerror = function () { leafletLoading = null; js.remove(); fail(); };
      document.head.appendChild(js);
    });
    return leafletLoading;
  }
  function dropMap() { if (map) { try { map.remove(); } catch (e) {} map = null; } }
  function drawMap(route) {
    var el = $('wtMap');
    loadLeaflet().then(function () {
      if (!el || !document.contains(el)) return;
      dropMap();
      map = L.map(el, { zoomControl: false, attributionControl: true });
      var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
      L.tileLayer(esri + 'Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}', { maxZoom: 13, attribution: 'Tiles \u00a9\uFE0E Esri, GEBCO, NOAA' }).addTo(map);
      var line = W.lineOf(route);
      var group = typeof RouteDraw !== 'undefined' ? RouteDraw.add(map, route) : plain(route, line);
      map.fitBounds(L.latLngBounds(line), { padding: [24, 24] });
      return group;
    }).catch(function () { if (el) el.textContent = 'The map needs a signal to load.'; });
  }
  // Until route-draw.js (step 4b): the line, a start and finish mark, a dot per check point.
  function plain(route, line) {
    var g = L.layerGroup().addTo(map);
    L.polyline(line, { className: 'wt-line', weight: 4, interactive: false }).addTo(g);
    (route.points || []).forEach(function (p, i, a) {
      var end = i === 0 || i === a.length - 1;
      L.circleMarker([p.lat, p.lon], { radius: end ? 7 : 4, className: end ? 'wt-end' : 'wt-dot', interactive: false }).addTo(g);
    });
    return g;
  }

  return { open: open, close: close, _readFile: readFile };
})();
