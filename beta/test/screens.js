// Screen checks for the Live page during a trip (local only, not run by GitHub Actions).
// Run:  LEAFLET_DIR=/path/to/leaflet/dist SHOTS=/some/folder node beta/test/screens.js
//  * serves this repo on a free port and opens beta/live.html in Playwright Chromium;
//  * Leaflet comes from LEAFLET_DIR when set (otherwise it is blocked and the map stays blank);
//    map tiles, radar, the tracker and address search are always blocked;
//  * seeds a practice trip that is under way (saved under cx:beta: only);
//  * prints PASS or FAIL for each check and exits 1 on any FAIL;
//  * saves screenshots to SHOTS when set;
//  * ONLY=some words runs just the separate-page and Plan scenarios whose names contain them (no per-size checks);
//  * then opens beta/index.html#captain with a made-up forecast, tides and no warnings
//    (Open-Meteo, NOAA and api.weather.gov are answered here) and checks the Plan order (F5).
//    ONLY_LIVE=1 skips the Plan checks.
//  * SHARD=1/4 (then 2/4, 3/4, 4/4, side by side) runs a quarter of everything; the four
//    together are a full run.
// To add checks (e.g. hand-over in Task 2.4): push { name, sizes, run } onto CHECKS.
// `sizes` lists size names from SIZES (or 'all'); `run(page, size, h)` throws to fail.
'use strict';
var http = require('http');
var fs = require('fs');
var path = require('path');

function loadPlaywright() {
  try { return require('playwright'); } catch (e) {}
  var roots = ['/opt/node22/lib/node_modules', process.env.NODE_PATH || ''];
  try { roots.push(require('child_process').execSync('npm root -g').toString().trim()); } catch (e) {}
  for (var i = 0; i < roots.length; i++) {
    try { if (roots[i]) return require(path.join(roots[i], 'playwright')); } catch (e) {}
  }
  console.error('Playwright not found. Install it (npm i -g playwright) and try again.');
  process.exit(2);
}
var chromium = loadPlaywright().chromium;

var ROOT = path.resolve(__dirname, '..', '..');
var LEAFLET_DIR = process.env.LEAFLET_DIR || '';
var SHOTS = process.env.SHOTS || '';

// ---- Sizes ----
// "text200" is 200 % zoom on a 390-wide phone: the page lays out at 195 x 422 CSS px,
// exactly as Safari's page zoom (aA, 200 %) does. The Live page sets its text in px,
// so this is how bigger text reaches it.
var SIZES = {
  phone: { w: 390, h: 844, scale: 2 },
  phoneToolbars: { w: 390, h: 664, scale: 2 },
  small: { w: 320, h: 568, scale: 2 },
  landscape: { w: 844, h: 390, scale: 2 },
  ipad: { w: 820, h: 1180, scale: 1 },
  text200: { w: 195, h: 422, scale: 4 }
};

// ---- Static server for the repo ----
var TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
function serve() {
  return new Promise(function (resolve) {
    var srv = http.createServer(function (req, res) {
      var p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
      // Pages use /crossing/... for icons (GitHub Pages); map that to the repo root.
      if (p.indexOf('/crossing/') === 0) p = p.slice('/crossing'.length);
      var f = path.join(ROOT, path.normalize(p));
      if (f.indexOf(ROOT) !== 0) { res.writeHead(403); res.end(); return; }
      fs.stat(f, function (err, st) {
        if (!err && st.isDirectory()) f = path.join(f, 'index.html');
        else if (err && !path.extname(f) && fs.existsSync(f + '.html')) f = f + '.html';   // /beta/family, as GitHub Pages serves it
        fs.readFile(f, function (err2, buf) {
          if (err2) { res.writeHead(404); res.end('not found'); return; }
          res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
          res.end(buf);
        });
      });
    });
    srv.listen(0, '127.0.0.1', function () { resolve(srv); });
  });
}

var ALL_TIPS = require('../js/tips.js').LIST.map(function (t) { return t.id; });


// ---- Stand-in map tiles and radar (Batch 10) ----
// Map tile servers and RainViewer are blocked from the test computer, so with opts.tiles the chart
// and satellite tiles are pictures made here (a made-up coast with depth lines), and with opts.radar
// RainViewer's list of radar pictures and its tiles are answered here too: 13 past pictures (2 hours,
// 10-minute steps) plus opts.radar.cast forecast ones (default 3), each with a rain patch that moves
// with the picture's time, so the slider visibly changes the map. Every radar request is logged in
// window-independent page._cxRadar (list and tile requests, in order).
var zlib = require('zlib');
var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function pngChunk(type, data) {
  var len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  var td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  var crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
// A 256 x 256 RGBA picture; fn(x, y) gives [r, g, b, a].
function makePng(fn) {
  var W = 256, raw = Buffer.alloc((W * 4 + 1) * W);
  for (var y = 0; y < W; y++) {
    raw[y * (W * 4 + 1)] = 0;
    for (var x = 0; x < W; x++) { var c = fn(x, y), o = y * (W * 4 + 1) + 1 + x * 4; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = c[3]; }
  }
  var hdr = Buffer.alloc(13); hdr.writeUInt32BE(W, 0); hdr.writeUInt32BE(W, 4); hdr[8] = 8; hdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', hdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}
var TILE_CACHE = {};
// A made-up chart in the colours of Esri's ocean map: pale water getting deeper away from a sandy coast, depth lines, a faint grid.
function chartTile(z, x, y, sat) {
  var key = (sat ? 's' : 'c') + z + '/' + x + '/' + y;
  if (TILE_CACHE[key]) return TILE_CACHE[key];
  var k = Math.pow(2, 8 - z);
  return (TILE_CACHE[key] = makePng(function (px, py) {
    var gx = (x * 256 + px) * k, gy = (y * 256 + py) * k;
    var f = Math.sin(gx / 2300) + Math.cos(gy / 1700) + 0.6 * Math.sin((gx + gy) / 900);
    if (f > 1.7) return sat ? [92 + (f * 40 % 30), 104, 70, 255] : [237, 230, 208, 255];               // land
    var d = Math.max(0, Math.min(1, (1.7 - f) / 2.6));
    if (!sat && Math.abs((f * 4) % 1) < 0.05) return [120, 165, 196, 255];                               // a depth line
    if (!sat && (px === 0 || py === 0)) return [200, 216, 228, 255];
    return sat ? [Math.round(30 - 20 * d), Math.round(80 - 40 * d), Math.round(110 - 30 * d), 255]
      : [Math.round(214 - 70 * d), Math.round(233 - 45 * d), Math.round(244 - 20 * d), 255];
  }));
}
// A rain patch for the radar picture taken at time t (seconds): it drifts east 12 px per 10 minutes.
function radarTile(t, z, x, y) {
  var key = 'r' + t + '/' + z + '/' + x + '/' + y;
  if (TILE_CACHE[key]) return TILE_CACHE[key];
  var k = Math.pow(2, 7 - z), step = Math.round(t / 600) % 30;
  return (TILE_CACHE[key] = makePng(function (px, py) {
    var gx = (x * 256 + px) * k, gy = (y * 256 + py) * k;
    var cx = 8960 + step * 12, cy = 13900;            // off South Florida at zoom 7
    var r = Math.hypot((gx - cx) / 1.6, gy - cy) + 6 * Math.sin(gx / 9) ;
    if (r > 60) return [0, 0, 0, 0];
    if (r > 40) return [110, 200, 240, 200];          // light rain
    if (r > 20) return [30, 110, 210, 220];
    return [250, 210, 40, 235];                       // heavy
  }));
}
var RV_HOST = 'https://tilecache.rainviewer.com';
function rvList(opts) {
  var cast = opts.radar.cast == null ? 3 : opts.radar.cast;
  var last = Math.floor((opts.radar.at || Date.now()) / 600e3) * 600 - 600;    // the latest picture: 10-20 min ago
  var past = [], nc = [];
  for (var i = 14; i >= 0; i--) past.push({ time: last - i * 600, path: '/v2/radar/' + (last - i * 600) });
  for (var j = 1; j <= cast; j++) nc.push({ time: last + j * 600, path: '/v2/radar/nc' + (last + j * 600) });
  return { version: '2.0', generated: last + 60, host: RV_HOST, radar: { past: past, nowcast: nc } };
}
function fakeRainMm(lat, lon, t) {
  var k = (t - Math.floor(Date.now() / 3600e3) * 3600) / 3600, c = -79.7 + 0.15 * k;
  return Math.round(Math.max(0, 3.5 - Math.abs(lon - c) * 4) * (lat > 26.85 ? 1 : 0.45) * 10) / 10;
}
// Rain ahead (Batch 11): Open-Meteo's hourly rain for the points asked, as unix times from this hour.
// A band of rain over the Gulf Stream drifts east an hour at a time, wetter on the north side.
// (Slowly enough that the last forecast hour still has rain on the Live map whatever the minute: when
// the radar's look-ahead runs past the next hour, the forecast hours start an hour later.)
function fakeRain(url, dry) {
  var u = new URL(url), la = u.searchParams.get('latitude').split(',').map(Number), lo = u.searchParams.get('longitude').split(',').map(Number);
  var h = +u.searchParams.get('forecast_hours') || 8, t0 = Math.floor(Date.now() / 3600e3) * 3600, out = [];
  for (var i = 0; i < la.length; i++) {
    var T = [], mm = [], pp = [];
    for (var k = 0; k < h; k++) {
      var v = dry ? 0 : fakeRainMm(la[i], lo[i], t0 + k * 3600);
      T.push(t0 + k * 3600); mm.push(v); pp.push(v > 0.1 ? 85 : 10);
    }
    out.push({ latitude: la[i], longitude: lo[i], hourly: { time: T, precipitation: mm, precipitation_probability: pp } });
  }
  return out.length > 1 ? out : out[0];
}
// Answers a map-tile or radar request when the check asks for it; null otherwise.
function stubMap(route, url, opts, log) {
  if (opts && opts.rain && /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?.*hourly=precipitation,precipitation_probability(&|$)/.test(url)) {
    log.push({ rain: url, t: Date.now() });
    if (opts.rain.fail) return route.abort();
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(fakeRain(url, opts.rain.dry)) });
  }
  if (opts && opts.radar && /^https:\/\/api\.rainviewer\.com\/public\/weather-maps\.json/.test(url)) {
    log.push({ list: true, t: Date.now() });
    if (opts.radar.fail) return route.abort();
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(rvList(opts)) });
  }
  var m = /^https:\/\/tilecache\.rainviewer\.com\/v2\/radar\/(?:nc)?(\d+)\/256\/(\d+)\/(\d+)\/(\d+)\//.exec(url);
  if (opts && opts.radar && m) {
    log.push({ tile: +m[1], z: +m[2], t: Date.now() });
    // opts.radar.slow.ms (set by a check while it runs): radar pictures take that long to arrive.
    var slowMs = opts.radar.slow && opts.radar.slow.ms;
    if (slowMs) return new Promise(function (z) { setTimeout(z, slowMs); }).then(function () { return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: radarTile(+m[1], +m[2], +m[3], +m[4]) }); }).catch(function () {});
    return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: radarTile(+m[1], +m[2], +m[3], +m[4]) });
  }
  var c = /arcgisonline\.com\/ArcGIS\/rest\/services\/(Ocean\/World_Ocean_Base|World_Imagery)\/MapServer\/tile\/(\d+)\/(\d+)\/(\d+)/.exec(url);
  if (opts && opts.tiles && c) return route.fulfill({ status: 200, contentType: 'image/png', body: chartTile(+c[2], +c[4], +c[3], c[1] === 'World_Imagery') });
  return null;
}

// ---- The seeded trip ----
// The fewest fields live.js needs to pick a trip up as under way (a practice run:
// a made-up boat moves along the route and nothing real is sent).
function seedScript(opts) {
  // When the page's clock is installed at another time (opts.clockAt), the trip is seeded on that clock, not the
  // real one: otherwise the practice boat's elapsed time is negative whenever the real time is later, and it
  // would sit at a made-up place far off the route (so Auto's sunset check looked at the wrong longitude).
  var now = opts.clockAt != null ? +opts.clockAt : Date.now();
  var trip = {
    tripKey: 'test-trip-key', familyKey: 'test-family-key', dir: 'over',
    startedAt: now - 60e3, clockOffsetMs: 0,
    plannedArrival: now + 4 * 3600e3, overdueAt: opts.overdueInMs != null ? now + opts.overdueInMs : now + 5 * 3600e3,
    hideStart: false, startPoint: null, gateOpened: false,
    status: 'underway', endedAt: null, endedHow: null, practice: true, overdueTest: false, lastRecordT: 0,
    endRule: { kind: 'route' }, passedLast: false, type: 'crossing', hideTrail: false,
    boat: 'Practice run', captain: 'Test', leftAt: null
  };
  var data = {
    'cx:beta:setup': JSON.stringify({ done: true }),
    'cx:beta:setupOffered': String(now),
    'cx:beta:trip': JSON.stringify(trip)
  };
  if (opts.noTrip) delete data['cx:beta:trip'];
  if (opts.blank) data = {};     // a fresh phone: nothing saved at all (the whole-first-session check)
  // One-time tips (Batch 6): every tip counts as seen, so the older checks see the
  // page as before; the tip checks open a fresh phone with freshTips. The family
  // tracking page gets nothing extra (it must save nothing).
  if (!opts.freshTips && !opts.family && !opts.blank) data['cx:beta:tipsSeen'] = JSON.stringify(ALL_TIPS);
  // The look (Batch 6b): Auto now goes by the time of day, so each check picks one: opts.look, else
  // the look that matches the phone setting it opens with (as before Night came). opts.look 'auto': nothing saved.
  var look = lookFor(opts);
  if (look && !opts.family) data['cx:beta:look'] = look;
  for (var xk in (opts.seed || {})) { if (opts.seed[xk] === null) delete data[xk]; else data[xk] = typeof opts.seed[xk] === 'string' ? opts.seed[xk] : JSON.stringify(opts.seed[xk]); }
  // The stay-awake request is held, as on a recent iPhone or iPad (headless
  // Chromium can't hold one); the lock note is then its calm form.
  // window.__cxWakeHeld says whether the page holds it now (Batch 15: Keep screen on).
  var wake = 'try{var fake={released:false,addEventListener:function(){},release:function(){this.released=true;window.__cxWakeHeld=false;return Promise.resolve();}};' +
    'Object.defineProperty(navigator,"wakeLock",{configurable:true,value:{request:function(){fake.released=false;window.__cxWakeHeld=true;return Promise.resolve(fake);}}});}catch(e){}';
  return wake + 'try{if(!sessionStorage.getItem("cx:test:seeded")){' +
    'var d=' + JSON.stringify(data) + ';for(var k in d)localStorage.setItem(k,d[k]);' +
    'sessionStorage.setItem("cx:test:seeded","1");}}catch(e){}';
}

function lookFor(opts) {
  if (opts.look === 'auto') return null;
  return opts.look || (opts.scheme === 'dark' ? 'dark' : 'light');
}

async function openLive(browser, base, sizeName, opts) {
  var s = SIZES[sizeName];
  var ctx = await browser.newContext({
    viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale, isMobile: s.w < 700 || sizeName === 'ipad', hasTouch: true,
    serviceWorkers: 'block', colorScheme: (opts && opts.scheme) || 'light',
    timezoneId: opts && opts.forecast ? 'America/New_York' : undefined
  });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  var codeGiven = false, familyReads = 0, radarLog = [];
  await ctx.route('**/*', function (route) {
    var url = route.request().url();
    var sm = stubMap(route, url, opts, radarLog); if (sm) return sm;
    // Self-update checks (F10): the site's version.json says what opts.su.v says.
    if (opts && opts.su && /\/beta\/version\.json(\?|$)/.test(url)) {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify({ version: opts.su.v }) });
    }
    if (url.indexOf(base) === 0) return route.continue();
    // A pick-up code (routes step 2 review): the tracker hands back opts.pickup as the trip's payload.
    if (opts && opts.pickup && /workers\.dev\/v1\/pickup/.test(url)) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ payload: opts.pickup }) });
    // The whole-first-session check also opens Plan: the same stand-in forecast as openPlan.
    if (opts && opts.forecast) {
      var fj = function (o) { return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(o) }); };
      if (/^https:\/\/(marine-api|api)\.open-meteo\.com\//.test(url)) return fj(fakeForecast(url));
      if (/^https:\/\/api\.weather\.gov\/alerts/.test(url)) return fj({ features: [] });
      if (/^https:\/\/api\.tidesandcurrents\.noaa\.gov\//.test(url)) return fj(fakeTides(url));
    }
    var m = /cdnjs\.cloudflare\.com\/.*\/(leaflet\.min\.(js|css))(\?|$)/.exec(url);
    if (m && LEAFLET_DIR) {
      var file = path.join(LEAFLET_DIR, m[1].replace('.min', ''));
      return route.fulfill({ path: file, contentType: m[2] === 'js' ? 'text/javascript' : 'text/css' });
    }
    // A stand-in tracker with good signal: every update is "stored" (nothing leaves this computer).
    if (/workers\.dev\/v1\/add/.test(url) && !(opts && opts.noSignal)) {
      var body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
      var results = (body.items || []).map(function (it) { return { id: it.id, r: 'stored' }; });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: results }) });
    }
    if (/workers\.dev\/v1\/read/.test(url) && opts && opts.family) {
      familyReads++;
      if (opts.familyOffline && familyReads > 1) return route.abort();   // her phone loses signal after the first read (Batch 13)
      var fb = {}; try { fb = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
      FAMILY_BODIES.push(fb);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(withLine(familyAnswer(opts, familyReads), opts, familyReads, fb)) });
    }
    if (/workers\.dev\/v1\/read/.test(url) && !(opts && opts.noSignal)) {
      if (opts && opts.pickupAfterCode && codeGiven) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'underway', items: [{ seq: 5, kind: 'waypoint', label: '#pickedup', t: Date.now() }] }) });
      }
      var ra = { status: 'underway', items: [] };
      if (opts && opts.readRoute) { ra.route = opts.readRoute; ra.routeV = opts.readRouteV || 1; }   // routes step 5
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ra) });
    }
    if (/workers\.dev\/v1\/handover-code/.test(url) && !(opts && opts.noSignal)) {
      codeGiven = true;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: '123456', expiresAt: Date.now() + 600e3 }) });
    }
    // A route change during a trip (routes step 5): recorded in ROUTE_CALLS, answered like the tracker.
    if (/workers\.dev\/v1\/route/.test(url)) {
      if (opts && opts.noSignal) return route.abort();
      var rb = {}; try { rb = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
      ROUTE_CALLS.push(rb);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'underway', routeV: ROUTE_CALLS.length + 1 }) });
    }
    if (/workers\.dev\/v1\/start/.test(url) && !(opts && opts.noSignal)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tripKey: 'test-trip-key-2', familyKey: 'test-family-key-2', startedAt: Date.now() }) });
    }
    return route.abort();      // tiles, radar, address search, anything else
  });
  if (opts && opts.radarInit) await ctx.addInitScript(opts.radarInit);
  await ctx.addInitScript(seedScript(opts || {}));
  // The page's clock (Batch 6b, Auto look): opts.clockAt (ms) installs a clock that starts then and runs on.
  if (opts && opts.clockAt != null) await ctx.clock.install({ time: opts.clockAt });
  // Self-update checks: short timers through the test hook (the app's own are 5 min and 60 s).
  if (opts && opts.su) await ctx.addInitScript('window.__selfUpdateTest={checkMs:500,idleMs:1500,tickMs:200,saveWaitMs:2000};');
  var page = await ctx.newPage();
  page._cxRadar = radarLog;
  page.setDefaultTimeout(4000);
  var errors = [];
  page.on('pageerror', function (e) { errors.push(e.message); });
  await page.goto(base + '/beta/' + ((opts && opts.file) || 'live.html') + ((opts && opts.query) || ''), { waitUntil: 'load' });
  if (!(opts && (opts.noTrip || opts.file))) await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
  await page.waitForSelector((opts && opts.waitFor) || 'nav.tabbar', { timeout: 10000 });
  await page.waitForTimeout(600);
  return { ctx: ctx, page: page, errors: errors };
}

// What the tracker tells the family page (opened with #k=test-family-key): a trip
// under way with a named route and a few positions along the first leg.
function familyAnswer(opts, familyReads) {
  var now = Date.now();
  var late = opts && opts.familyOverdue;     // past the overdue time: the overdue notice shows
  var pts = [{ name: 'Palm Beach Inlet', lat: 26.772, lon: -80.034 }, { name: 'Memory Rock', lat: 26.95, lon: -79.12 }, { name: 'Green Turtle Cay', lat: 26.77, lon: -77.33 }];
  var pos = [[26.80, -79.85], [26.84, -79.70], [26.87, -79.55]].map(function (p, i) { return { seq: i + 1, kind: 'pos', t: now - (3 - i) * 5 * 60e3, lat: p[0], lon: p[1], sog: 22 }; });
  var last = pos[pos.length - 1];
  if (opts && (opts.familyStopped || (opts.familyStopAfterFirst && familyReads > 1))) return { status: 'stopped', type: 'crossing', boat: 'Sea Note', captain: 'Nick', endedAt: now - 5 * 60e3, now: now, pollSeconds: 30 };
  // Batch 13 review: Nick's boat at the dock (never moved), stopped mid-trip, or quiet for 30 minutes.
  var nick = opts && (opts.familyNotMoved || opts.familyStoppedMid || opts.familyQuiet || opts.familyStopAfterFirst);
  if (opts && opts.familyNotMoved) pos = [[26.772, -80.034], [26.7721, -80.0341]].map(function (p, i) { return { seq: i + 1, kind: 'pos', t: now - (2 - i) * 5 * 60e3, lat: p[0], lon: p[1], sog: 0.4 }; });
  if (opts && opts.familyStoppedMid) pos.push({ seq: 4, kind: 'pos', t: now - 60e3, lat: 26.871, lon: -79.549, sog: 0.5 });
  if (opts && opts.familyQuiet) pos.forEach(function (p) { p.t -= 30 * 60e3; });
  last = pos[pos.length - 1];
  if (nick) return {
    status: 'underway', type: 'crossing', boat: 'Sea Note', captain: 'Nick',
    route: { name: 'Trip', points: pts, dest: 'Green Turtle Cay', cruiseKt: 30 },
    startedAt: now - 40 * 60e3, plannedArrival: now + 3 * 3600e3, overdueAt: now + 4 * 3600e3,
    last: { t: last.t, lat: last.lat, lon: last.lon, sog: last.sog }, items: pos, more: false, now: now, pollSeconds: 30
  };
  return {
    status: 'underway', type: 'crossing', boat: 'Practice run', captain: 'Test',
    route: { name: 'Trip', points: pts, dest: 'Green Turtle Cay', cruiseKt: 22 },
    startedAt: now - 20 * 60e3, plannedArrival: late ? now - 3600e3 : now + 3 * 3600e3, overdueAt: late ? now - 10 * 60e3 : now + 4 * 3600e3,
    last: { t: last.t, lat: last.lat, lon: last.lon, sog: 22 }, items: pos, more: false, now: now, pollSeconds: 30
  };
}

// ---- Map buttons (Task 4.1: F8, F13) ----
// The labelled buttons in the map's top-right corner, in order.
function mapButtons(page, mapSel) {
  return page.evaluate(function (mapSel) {
    var m = document.querySelector(mapSel);
    if (!m) return null;
    var mr = m.getBoundingClientRect();
    // (The folded map credit's "©" button is checked on its own: creditFold below.)
    var bs = Array.prototype.map.call(m.querySelectorAll('.leaflet-control-container button:not(.tm-credit-btn)'), function (b) {
      var r = b.getBoundingClientRect();
      return {
        text: b.textContent.replace(/\s+/g, ' ').trim(), name: b.getAttribute('aria-label') || b.textContent.trim(),
        pressed: b.hasAttribute('aria-pressed'), h: r.height, w: r.width, l: r.left, r: r.right, t: r.top, b: r.bottom,
        inside: r.top >= mr.top - 0.5 && r.bottom <= mr.bottom + 0.5 && r.left >= mr.left - 0.5 && r.right <= mr.right + 0.5,
        shown: r.height > 0 && getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden'
      };
    }).filter(function (b) { return b.shown; });
    return {
      zoom: !!m.querySelector('.leaflet-control-zoom'),
      oldLinks: m.querySelectorAll('.leaflet-control-container a[role=button]').length,
      pinch: m.classList.contains('leaflet-touch-zoom'),
      mapH: mr.height, buttons: bs
    };
  }, mapSel);
}
async function checkMapButtons(page, mapSel, want) {
  var r = await mapButtons(page, mapSel);
  ok(r, 'no map ' + mapSel);
  ok(!r.zoom, 'the + and \u2212 buttons are still there');
  ok(r.oldLinks === 0, r.oldLinks + ' old icon buttons still there');
  ok(r.pinch, 'pinch zoom is off');
  var got = r.buttons.map(function (b) { return b.text; });
  ok(JSON.stringify(got) === JSON.stringify(want), 'buttons: ' + got.join(' | ') + ' (want ' + want.join(' | ') + ')');
  r.buttons.forEach(function (b) {
    ok(b.h >= 44, b.text + ' is ' + px(b.h) + ' tall');
    ok(b.inside, b.text + ' is not fully inside the ' + px(r.mapH) + ' map');
    // The Chart | Satellite switch (RJ, Dec 18): its two sides carry aria-pressed; no other map button does.
    // Radar (Batch 10) is an on/off button: it carries aria-pressed too.
    if (b.text === 'Chart' || b.text === 'Satellite' || b.text === 'Radar') ok(b.pressed, b.text + ' (switch side or on/off) has no aria-pressed');
    else ok(!b.pressed, b.text + ' has aria-pressed');
  });
  // No button covers another (the Radar button in the bottom-left corner and a wrapped top row; Batch 10).
  r.buttons.forEach(function (a, i) { r.buttons.slice(i + 1).forEach(function (c) {
    ok(!(a.l < c.r - 0.5 && a.r > c.l + 0.5 && a.t < c.b - 0.5 && a.b > c.t + 0.5), a.text + ' and ' + c.text + ' overlap on the ' + px(r.mapH) + ' map');
  }); });
  if (want.indexOf('Chart') >= 0) {
    var g = await page.evaluate(function (mapSel) {
      var s = document.querySelector(mapSel + ' .tm-seg');
      return s && { role: s.getAttribute('role'), label: s.getAttribute('aria-label'), n: s.querySelectorAll('button').length };
    }, mapSel);
    ok(g && g.role === 'group' && g.label && g.n === 2, 'Chart | Satellite is not one labelled group of two buttons: ' + JSON.stringify(g));
  }
}
function mapBtn(mapSel, text) { return mapSel + ' .leaflet-control-container button:text-is("' + text + '")'; }
// The Chart | Satellite switch: which side is pressed, and is it filled (the selected colour, like Crossing / Just tracking).
async function btnState(page, mapSel) {
  return page.evaluate(function (mapSel) {
    var probe = document.createElement('div'); probe.style.background = 'var(--sel)'; document.body.appendChild(probe);
    var sel = getComputedStyle(probe).backgroundColor; probe.remove();
    var side = function (t) {
      var b = Array.prototype.filter.call(document.querySelectorAll(mapSel + ' .tm-seg button'), function (x) { return x.textContent.trim() === t; })[0];
      return b ? { pressed: b.getAttribute('aria-pressed'), filled: getComputedStyle(b).backgroundColor === sel } : null;
    };
    return { chart: side('Chart'), sat: side('Satellite'), saved: localStorage.getItem('cx:beta:mapSat') };
  }, mapSel);
}
function sideOn(s, which) {
  var on = which === 'sat' ? s.sat : s.chart, off = which === 'sat' ? s.chart : s.sat;
  return !!(on && off && on.pressed === 'true' && on.filled && off.pressed === 'false' && !off.filled);
}
// Chart | Satellite: Chart is on (filled) at first; tap Satellite: that side fills; tap Chart: back.
// remembered: whether cx:beta:mapSat is saved (captain's phone yes, family page no).
async function checkSatToggle(page, mapSel, remembered) {
  var a = await btnState(page, mapSel);
  ok(sideOn(a, 'chart'), 'before: Chart is not the filled, pressed side: ' + JSON.stringify(a));
  await page.click(mapBtn(mapSel, 'Satellite')); await page.waitForTimeout(100);
  var b = await btnState(page, mapSel);
  ok(sideOn(b, 'sat'), 'after tapping Satellite: ' + JSON.stringify(b));
  ok(remembered ? b.saved === '1' : b.saved === null, 'cx:beta:mapSat is ' + b.saved);
  await page.click(mapBtn(mapSel, 'Satellite')); await page.waitForTimeout(100);
  ok(sideOn(await btnState(page, mapSel), 'sat'), 'tapping Satellite again turned it off (a switch side stays on)');
  await page.click(mapBtn(mapSel, 'Chart')); await page.waitForTimeout(100);
  var c = await btnState(page, mapSel);
  ok(sideOn(c, 'chart'), 'after tapping Chart: ' + JSON.stringify(c));
  ok(remembered ? c.saved === '0' : c.saved === null, 'cx:beta:mapSat is ' + c.saved + ' after Chart');
}
// Whole route: the dashed route line is all inside the map.
async function checkWholeRoute(page, mapSel) {
  await page.click(mapBtn(mapSel, 'Whole route')); await page.waitForTimeout(400);
  var r = await page.evaluate(function (mapSel) {
    var m = document.querySelector(mapSel), mr = m.getBoundingClientRect();
    // The plain dashed route line, or (Plan, Batch 7) the route coloured by leg.
    var lines = m.querySelectorAll('path[stroke-dasharray="6 6"], path.leg');
    if (!lines.length) return null;
    var b = { top: 1e9, left: 1e9, bottom: -1e9, right: -1e9 };
    Array.prototype.forEach.call(lines, function (l) { var r = l.getBoundingClientRect(); if (!r.width && !r.height) return;
      b.top = Math.min(b.top, r.top); b.left = Math.min(b.left, r.left); b.bottom = Math.max(b.bottom, r.bottom); b.right = Math.max(b.right, r.right); });
    return { out: Math.max(mr.top - b.top, b.bottom - mr.bottom, mr.left - b.left, b.right - mr.right) };
  }, mapSel);
  ok(r, 'no route line');
  ok(r.out <= 2, 'route line runs ' + px(r.out) + ' outside the map');
}
// Find boat: the boat ends up in the middle of the map.
async function boatOffCentre(page, mapSel) {
  return page.evaluate(function (mapSel) {
    var m = document.querySelector(mapSel), mr = m.getBoundingClientRect();
    var b = m.querySelector('.boat-ico');
    if (!b) return null;
    var br = b.getBoundingClientRect();
    return Math.hypot((br.left + br.right) / 2 - (mr.left + mr.right) / 2, (br.top + br.bottom) / 2 - (mr.top + mr.bottom) / 2);
  }, mapSel);
}
async function checkFindBoat(page, mapSel) {
  await page.click(mapBtn(mapSel, 'Find boat')); await page.waitForTimeout(400);
  var d = await boatOffCentre(page, mapSel);
  ok(d !== null, 'no boat on the map');
  ok(d <= 4, 'boat is ' + px(d) + ' from the middle of the map');
}
var TRIP_BUTTONS = ['Chart', 'Satellite', 'Find boat', 'Whole route', 'Radar'];   // Radar: Batch 10, in the map's bottom-left corner

// ---- Helpers run in the page ----
function rect(page, sel) {
  return page.evaluate(function (sel) {
    var el = document.querySelector(sel);
    if (!el) return null;
    var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, shown: cs.display !== 'none' && r.height > 0 };
  }, sel);
}
function visibleButtons(page, sel) {
  return page.evaluate(function (sel) {
    return Array.prototype.map.call(document.querySelectorAll(sel), function (b) {
      var r = b.getBoundingClientRect();
      return { id: b.id, text: b.textContent.replace(/\s+/g, ' ').trim(), w: r.width, h: r.height, shown: !b.closest('[hidden]') && getComputedStyle(b).display !== 'none' && r.height > 0 };
    }).filter(function (b) { return b.shown; });
  }, sel);
}
function textLines(page, sel) {         // lines the button's words take
  return page.evaluate(function (sel) {
    var el = document.querySelector(sel), rg = document.createRange();
    rg.selectNodeContents(el);
    var tops = {};
    Array.prototype.forEach.call(rg.getClientRects(), function (r) { if (r.width > 1) tops[Math.round(r.top)] = 1; });
    return Object.keys(tops).length;
  }, sel);
}
async function bars(page) {
  return { thumb: await rect(page, '#thumbBar'), tab: await rect(page, 'nav.tabbar') };
}
// Scroll the page's content to its top or bottom. Framed pages scroll inside
// #scroller (Task 4.2, F9); anything else scrolls the window.
function scrollPage(page, where) {
  return page.evaluate(function (w) {
    var sc = document.getElementById('scroller') || document.scrollingElement;
    sc.scrollTop = w === 'bottom' ? sc.scrollHeight : 0;
  }, where);
}
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || "values differ") + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); }
function px(n) { return Math.round(n * 10) / 10 + ' px'; }

var FALLBACK = 'On your other device: open Crossing, go to Live, tap "Already tracking on another device? Pick it up", and type this code. Or point its camera at the square.';
var SHEET_ROWS = ['Send "All good" to family', 'I\'ve arrived', 'I\'m fine, add 1 hour', 'Change destination',
  'Send tracking link (text or email)', 'Continue on another device'];

// ---- Checks ----
var ALL = Object.keys(SIZES);
// One page opened is one unit; each unit belongs to exactly one shard.
var SHARD = (process.env.SHARD || '1/1').split('/').map(Number), unit = 0;
function mine() { return unit++ % SHARD[1] === SHARD[0] - 1; }
var CHECKS = [
  { name: 'thumb bar: exactly Stop sharing and Copy tracking link, equal width', sizes: ALL, run: async function (page) {
    var b = await visibleButtons(page, '#thumbBar button');
    ok(b.length === 2, 'want 2 buttons, got ' + b.length + ' (' + b.map(function (x) { return x.text; }).join(', ') + ')');
    ok(b[0].text === 'Stop sharing' && b[1].text === 'Copy tracking link', 'got ' + b[0].text + ' / ' + b[1].text);
    ok(Math.abs(b[0].w - b[1].w) <= 2, 'widths ' + px(b[0].w) + ' and ' + px(b[1].w));
    ok(b[0].h >= 44 && b[1].h >= 44, 'tap height ' + px(Math.min(b[0].h, b[1].h)));
  } },
  { name: 'thumb bar sits right above the tab bar, never over it', sizes: ALL, run: async function (page) {
    var r = await bars(page);
    ok(r.thumb && r.thumb.shown && r.tab && r.tab.shown, 'both bars must show');
    ok(Math.abs(r.thumb.bottom - r.tab.top) <= 1, 'gap between bars ' + px(r.tab.top - r.thumb.bottom));
  } },
  { name: '"Copy tracking link" fits on one line', sizes: ['phone', 'phoneToolbars'], run: async function (page) {
    var n = await textLines(page, '#copyBtn');
    ok(n === 1, 'takes ' + n + ' lines');
  } },
  { name: 'Trip tools button says only "Trip tools"', sizes: ALL, run: async function (page) {
    var b = await visibleButtons(page, '#toolsBtn');
    ok(b.length === 1, 'Trip tools button missing');
    ok(b[0].text === 'Trip tools', 'text is "' + b[0].text + '"');
    ok(b[0].h >= 44, 'tap height ' + px(b[0].h));
  } },
  { name: 'one status line above the map holds sharing, overdue time and where it stops', sizes: ['phone', 'ipad'], run: async function (page) {
    var s = await rect(page, '#tripStatus'), m = await rect(page, '#map');
    ok(s && s.shown, 'status line missing');
    ok(s.bottom <= m.top, 'status line is not above the map');
    var t = await page.evaluate(function () {
      var st = document.getElementById('tripStatus');
      return ['odLine', 'stopsAt', 'status', 'okResult', 'copyResult', 'destResult', 'shareResult'].filter(function (id) { return !st.contains(document.getElementById(id)); });
    });
    ok(t.length === 0, 'not inside the status line: ' + t.join(', '));
    var n = await page.$$eval('.tp #live .status, .tp #live .tripStatus', function (l) { return l.filter(function (e) { return !e.closest('#tripStatus') || e.id === 'tripStatus'; }).length; });
    ok(n === 1, 'want one status block on the page, got ' + n);
  } },
  { name: 'lock note: full for the first trip, one quiet line on later trips (F12)', sizes: ['phone', 'ipad'], run: async function (page) {
    var first = await page.evaluate(function () { return document.getElementById('awake').textContent; });
    ok(/Screen will stay awake/.test(first), 'first showing is not the full note: ' + first);
    var seen = await page.evaluate(function () { return localStorage.getItem('cx:beta:lockNoteSeen'); });
    ok(seen, 'cx:beta:lockNoteSeen not saved');
    await page.reload();
    await page.waitForTimeout(600);
    var same = await page.evaluate(function () { return document.getElementById('awake').textContent; });
    ok(/Screen will stay awake/.test(same), 'same trip lost the full note after a reload: ' + same);
    await page.evaluate(function () { localStorage.setItem('cx:beta:lockNoteSeen', JSON.stringify({ at: 1, trip: 'an-earlier-trip' })); });
    await page.reload();
    await page.waitForTimeout(600);
    var r = await page.evaluate(function () { var e = document.getElementById('awake'); var cs = getComputedStyle(e); return { text: e.textContent, h: e.getBoundingClientRect().height, lh: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3, bg: cs.backgroundColor }; });
    ok(r.text === 'Keep this page open in front while sharing.', 'second showing is "' + r.text + '"');
    ok(r.h < r.lh * 1.8 + 6, 'not a single line: ' + px(r.h) + ' tall');
    ok(r.bg === 'rgba(0, 0, 0, 0)', 'has a box colour ' + r.bg);
  } },
  { name: 'numbers and Trip tools fit above the bars without scrolling', sizes: ['phone', 'phoneToolbars', 'ipad'], run: async function (page) {
    await scrollPage(page, 'top');
    await page.waitForTimeout(150);
    var r = await bars(page), st = await rect(page, '#statsCard'), tb = await rect(page, '#toolsBtn');
    ok(st.bottom <= r.thumb.top, 'numbers end ' + px(st.bottom - r.thumb.top) + ' below the thumb bar');
    ok(tb.bottom <= r.thumb.top, 'Trip tools ends ' + px(tb.bottom - r.thumb.top) + ' below the thumb bar');
    var m = await rect(page, '#map');
    ok(m.height >= 120, 'map only ' + px(m.height) + ' tall');
  } },
  { name: 'Planning aid line scrolls fully above the bars', sizes: ALL, run: async function (page) {
    await scrollPage(page, 'bottom');
    await page.waitForTimeout(200);
    var r = await bars(page), n = await rect(page, '.nfn');
    ok(n.bottom <= r.thumb.top + 0.5, 'Planning aid line ends ' + px(n.bottom - r.thumb.top) + ' under the thumb bar');
    await scrollPage(page, 'top');
  } },
  { name: 'iPad: thumb bar at most 560 px wide and centred', sizes: ['ipad'], run: async function (page) {
    var w = await rect(page, '#thumbBar .tbIn'), vw = await page.evaluate(function () { return document.documentElement.clientWidth; });
    ok(w.width <= 560.5, 'width ' + px(w.width));
    ok(Math.abs(w.left - (vw - w.right)) <= 2, 'not centred: ' + px(w.left) + ' left, ' + px(vw - w.right) + ' right');
  } },
  { name: 'Trip tools sheet: heading, Close, rows in order, all the same weight', sizes: ALL, shot: 'sheet', run: async function (page) {
    await page.click('#toolsBtn');
    await page.waitForTimeout(250);
    var open = await page.evaluate(function () { var d = document.getElementById('toolsSheet'); return d.tagName === 'DIALOG' && d.open && d.matches(':modal'); });
    ok(open, 'sheet is not an open modal <dialog>');
    var h = await page.$eval('#toolsSheet h2', function (e) { return e.textContent.trim(); });
    ok(h === 'Trip tools', 'heading "' + h + '"');
    var c = await visibleButtons(page, '#toolsClose');
    ok(c.length === 1 && c[0].text === 'Close' && c[0].h >= 44 && c[0].w >= 44, 'Close button missing or under 44 px');
    var rows = await visibleButtons(page, '#toolsSheet .toolRows button');
    var got = rows.map(function (b) { return b.text; });
    ok(JSON.stringify(got) === JSON.stringify(SHEET_ROWS), 'rows: ' + got.join(' | '));
    ok(rows.every(function (b) { return b.h >= 44; }), 'a row is under 44 px');
    var looks = await page.$$eval('#toolsSheet .toolRows button', function (l) {
      return l.map(function (b) { var s = getComputedStyle(b); return [s.backgroundColor, s.color, s.fontWeight, s.fontSize, s.borderTopColor].join(); });
    });
    ok(looks.every(function (x) { return x === looks[0]; }), 'rows differ in look');
    var w = await rect(page, '#toolsSheet');
    ok(w.width <= 560.5, 'sheet ' + px(w.width) + ' wide');
    ok(w.bottom <= (await page.evaluate(function () { return innerHeight; })) + 0.5, 'sheet runs off the screen');
  } },
  { name: 'Escape closes the sheet and focus goes back to Trip tools', sizes: ['phone', 'ipad'], run: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(150);
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    var st = await page.evaluate(function () { return { open: document.getElementById('toolsSheet').open, focus: document.activeElement && document.activeElement.id }; });
    ok(!st.open, 'sheet still open');
    ok(st.focus === 'toolsBtn', 'focus on ' + st.focus);
    await page.click('#toolsBtn'); await page.waitForTimeout(150);
    await page.click('#toolsClose'); await page.waitForTimeout(150);
    st = await page.evaluate(function () { return { open: document.getElementById('toolsSheet').open, focus: document.activeElement && document.activeElement.id }; });
    ok(!st.open && st.focus === 'toolsBtn', 'Close: open=' + st.open + ', focus on ' + st.focus);
  } },
  { name: 'an action in the sheet closes it and its result shows in the status line', sizes: ['phone'], shot: 'after-add-hour', run: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(150);
    await page.click('#toolsSheet .odAdd');
    await page.waitForTimeout(150);
    ok(!(await page.$eval('#toolsSheet', function (d) { return d.open; })), 'sheet still open');
    await page.waitForFunction(function () { var r = document.querySelector('#tripStatus .odResult'); return r && r.textContent.trim(); }, null, { timeout: 8000 });
    var r = await rect(page, '#tripStatus .odResult');
    ok(r.shown, 'result not shown');
  } },
  { name: 'Copy tracking link confirms in the status line', sizes: ['phone'], run: async function (page) {
    await page.click('#copyBtn');
    await page.waitForFunction(function () { return document.getElementById('copyResult').textContent.trim(); }, null, { timeout: 5000 });
    var t = await page.$eval('#copyResult', function (e) { return e.textContent; });
    ok(/copied|press and hold|^Practice trip: the link only works for a real trip\.$/i.test(t), 'said "' + t + '"');
    var r = await rect(page, '#copyResult');
    ok(r.shown, 'not shown');
  } },
  { name: 'Copy tracking link in a practice run: copies nothing, says the link only works for a real trip', sizes: ['phone'], run: async function (page) {
    await page.evaluate(function () { document.getElementById('copyResult').textContent = ''; });
    await page.click('#copyBtn');
    await page.waitForFunction(function () { return document.getElementById('copyResult').textContent.trim(); }, null, { timeout: 5000 });
    var b = await page.$eval('#copyBtn', function (e) { return e.textContent.trim(); });
    var said = await page.$eval('#copyResult', function (e) { return e.textContent.trim(); });
    ok(b === 'Copy tracking link' && said === 'Practice trip: the link only works for a real trip.', b + ' | ' + said);
    ok(!(await page.$eval('#linkBox', function (e) { return e.checkVisibility(); })), 'the practice link was shown');
  } },
  { name: 'Trip tools sheet: a tap inside the sheet (not on a row) keeps it open; a tap on the dimmed page closes it', sizes: ['phone'], run: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(150);
    var r = await rect(page, '#toolsSheet');
    await page.mouse.click(r.left + 3, r.top + 3); await page.waitForTimeout(150);
    ok(await page.$eval('#toolsSheet', function (d) { return d.open; }), 'a tap on the sheet edge closed it');
    await page.mouse.click(r.left + r.width / 2, Math.max(2, r.top - 20)); await page.waitForTimeout(150);
    ok(!(await page.$eval('#toolsSheet', function (d) { return d.open; })), 'a tap above the sheet did not close it');
  } },
  { name: 'Stop sharing: I\'ve arrived, Stop sharing, Keep sharing', sizes: ['phone', 'ipad'], shot: 'stop-dialog', run: async function (page) {
    await page.click('#stopBtn'); await page.waitForTimeout(150);
    var b = await visibleButtons(page, '#stopDialog button');
    var got = b.map(function (x) { return x.text; });
    ok(JSON.stringify(got) === JSON.stringify(['I\'ve arrived', 'Stop sharing', 'Keep sharing']), 'buttons: ' + got.join(' | '));
    var q = await page.$eval('#stopQ', function (e) { return e.textContent; });
    ok(q === 'Stop sharing?', 'question "' + q + '"');
  }, after: async function (page) { await page.click('#stopNo'); } },
  { name: 'Stop sharing > I\'ve arrived opens the arrival question', sizes: ['phone'], run: async function (page) {
    await page.click('#stopBtn'); await page.waitForTimeout(100);
    await page.click('#stopArr'); await page.waitForTimeout(150);
    var st = await page.evaluate(function () { return { stop: document.getElementById('stopDialog').hidden, arr: document.getElementById('arrDialog').hidden }; });
    ok(st.stop && !st.arr, 'stop dialog hidden=' + st.stop + ', arrival question hidden=' + st.arr);
    await page.click('#arrNo');
  } },
  { name: 'hand-over box: code, QR, waiting line, two 44 px buttons apart, no long steps (F14)', sizes: ['phone', 'ipad'], shot: 'handover', run: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(200);
    await page.click('#contBtn');
    await page.waitForFunction(function () { return /\d{3} \d{3}/.test(document.getElementById('contCode').textContent); }, null, { timeout: 5000 });
    await page.waitForTimeout(700);
    var code = await page.$eval('#contCode', function (e) { return e.textContent.trim(); });
    ok(/^\d{3} \d{3}$/.test(code), 'code "' + code + '"');
    var qr = await rect(page, '#contQr svg');
    ok(qr && qr.shown, 'QR not shown');
    var w = await page.$eval('#contWatch', function (e) { return e.textContent.trim(); });
    ok(/^Waiting for your other device/.test(w), 'watch line "' + w + '"');
    var b = await visibleButtons(page, '#contBox button');
    var got = b.map(function (x) { return x.text; });
    ok(JSON.stringify(got) === JSON.stringify(['Get a new code', 'Stop this device now']), 'buttons: ' + got.join(' | '));
    ok(b.every(function (x) { return x.h >= 44; }), 'a button is under 44 px');
    var r1 = await rect(page, '#contNewCode'), r2 = await rect(page, '#contHand');
    ok(r2.top - r1.bottom >= 8, 'buttons only ' + px(r2.top - r1.bottom) + ' apart');
    var t = await page.$eval('#contBox', function (e) { return e.textContent.replace(/\s+/g, ' '); });
    ok(!/Step 1|Step 2/.test(t), 'old step text still there');
    ok(!/Stop sharing now/.test(t), 'says "Stop sharing now"');
    var note = await page.$eval('#contQrNote', function (e) { return { hidden: !!e.closest('[hidden]'), text: e.textContent.replace(/\s+/g, ' ').trim() }; });
    ok(!note.hidden, 'fallback line hidden');
    ok(note.text === FALLBACK, 'fallback line "' + note.text + '"');
    var looks = await page.$$eval('#contNewCode, #contHand', function (l) {
      return l.map(function (b) { var s = getComputedStyle(b); return [s.backgroundColor, s.color, s.borderTopColor].join(); });
    });
    ok(looks[0] === looks[1], 'Get a new code and Stop this device now look different: ' + looks.join(' / '));
  }, after: async function (page) { await page.evaluate(function () { document.getElementById('contBox').hidden = true; document.getElementById('contBtn').hidden = false; }); } },
  { name: 'Live map: no + and −; Satellite, Find boat, Whole route buttons (44 px, inside the map); pinch zoom on (F8, F13)', sizes: ['phone', 'ipad'], shot: 'map-buttons', run: async function (page) {
    await checkMapButtons(page, '#map', TRIP_BUTTONS);
  } },
  { name: 'Live map at its smallest (120 px tall): the Chart | Satellite switch and the buttons fit inside (one row from 360 px wide)', sizes: ['phone', 'small', 'text200'], run: async function (page, size) {
    if (size === 'text200') {
      // 200 % text: the buttons wrap, so the map keeps at least their height + 60 px (fix wave 5).
      if (SHOTS) {
        await page.evaluate(function () { var sc = document.getElementById('scroller'); sc.scrollTop += document.getElementById('map').getBoundingClientRect().top - 4; });
        await page.waitForTimeout(200);
        await page.screenshot({ path: path.join(SHOTS, 'live-map-text200.png') });
        await page.evaluate(function () { document.getElementById('scroller').scrollTop = 0; });
      }
      // A short window squeezes the map to its smallest.
      await page.setViewportSize({ width: 195, height: 260 }); await page.waitForTimeout(600);
      try {
        var r = await page.evaluate(function () { var m = document.getElementById('map'); return { mapH: m.getBoundingClientRect().height, barH: m.querySelector('.tm-btns').getBoundingClientRect().height }; });
        if (SHOTS) await page.locator('#map').screenshot({ path: path.join(SHOTS, 'live-map-smallest-text200.png') });
        ok(r.mapH >= Math.max(120, r.barH + 60) - 1, 'map ' + px(r.mapH) + ' tall with ' + px(r.barH) + ' of buttons');
        await checkMapButtons(page, '#map', TRIP_BUTTONS);
      } finally { await page.setViewportSize({ width: 195, height: 422 }); await page.waitForTimeout(400); }
      return;
    }
    if (page.viewportSize().width < 360) {
      var nat = await page.evaluate(function () { var m = document.getElementById('map'); return { mapH: m.getBoundingClientRect().height, barH: m.querySelector('.tm-btns').getBoundingClientRect().height }; });
      ok(nat.mapH >= nat.barH + 60 - 1, 'narrow phone: map ' + px(nat.mapH) + ' tall with ' + px(nat.barH) + ' of buttons');
    }
    await page.evaluate(function () { document.getElementById('map').style.height = '120px'; });
    await page.waitForTimeout(100);
    if (SHOTS) await page.locator('#map').screenshot({ path: path.join(SHOTS, 'live-map-120px-' + page.viewportSize().width + '.png') });
    var tops = await page.$$eval('#map .tm-btns .tm-btn', function (l) { return l.filter(function (b) { return !b.hidden; }).map(function (b) { return Math.round(b.getBoundingClientRect().top); }); });
    var widths = await page.$$eval('#map .tm-btns .tm-btn', function (l) { return l.map(function (b) { return Math.round(b.getBoundingClientRect().width); }).join('+') + ' in a ' + Math.round(document.getElementById('map').getBoundingClientRect().width) + ' px map'; });
    // One row on a phone 360 px wide or more. On a narrower phone (320 px) the Chart | Satellite switch,
    // Find boat and Whole route need about 330 px, so Whole route goes to a second row (still inside a
    // 120 px map; live.js keeps the map at least the buttons' height + 60 px). The switch never splits.
    var narrow = page.viewportSize().width < 360;
    if (!narrow) ok(tops.every(function (t) { return Math.abs(t - tops[0]) <= 1; }), 'buttons are not in one row on a 120 px map (tops ' + tops.join(', ') + '; widths ' + widths + ')');
    else ok(Math.abs(tops[0] - tops[1]) <= 1 && new Set(tops.map(function (t) { return Math.round(t / 10); })).size <= 2, 'the switch splits or the buttons take more than two rows (tops ' + tops.join(', ') + '; widths ' + widths + ')');
    try { await checkMapButtons(page, '#map', TRIP_BUTTONS); }
    finally { await page.evaluate(function () { document.getElementById('map').style.height = ''; window.dispatchEvent(new Event('resize')); }); await page.waitForTimeout(300); }
  } },
  { name: 'Live map: the button row does not move when Find boat comes and goes (fix wave 7)', sizes: ['phone'], run: async function (page) {
    var r = await page.evaluate(function () {
      var bs = Array.prototype.slice.call(document.querySelectorAll('#map .tm-btn'));
      var sat = bs.filter(function (b) { return b.textContent === 'Satellite'; })[0], fb = bs.filter(function (b) { return b.textContent === 'Find boat'; })[0];
      // With no boat yet, tripmap.js marks Find boat tm-wait (unseen, place kept).
      var a = sat.getBoundingClientRect().left; fb.classList.add('tm-wait');
      var b = sat.getBoundingClientRect().left, seen = getComputedStyle(fb).visibility; fb.classList.remove('tm-wait');
      return { a: a, b: b, seen: seen };
    });
    ok(Math.abs(r.a - r.b) < 0.5, 'Satellite moved ' + px(r.b - r.a) + ' when Find boat hid');
    ok(r.seen === 'hidden', 'Find boat still seen with no boat (' + r.seen + ')');
  } },
  { name: 'Live map: Chart | Satellite switch, the on side filled, remembered on this phone', sizes: ['phone'], run: async function (page) {
    await checkSatToggle(page, '#map', true);
  } },
  { name: 'Live map: Whole route shows the full route; Find boat puts the boat in the middle', sizes: ['phone'], run: async function (page) {
    await checkWholeRoute(page, '#map');
    await checkFindBoat(page, '#map');
  } },
  { name: 'no script errors on the page', sizes: ALL, run: async function (page, size, h) {
    ok(h.errors.length === 0, h.errors.join(' / '));
  } }
];

// A separate page load: the overdue time passes while the sheet is open.
// Headless Chromium has no real keyboard, so these check the focus behaviour:
// while a text field has focus the bottom bars hide; when focus leaves they return.
async function barsHidden(page) {
  return page.evaluate(function () {
    return ['nav.tabbar', '#thumbBar'].map(function (sel) {
      var e = document.querySelector(sel); if (!e) return null;
      var r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      return cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0;
    });
  });
}
var SCENARIOS = [
  { name: 'Menu > Look: Auto, Dark, Night, Light in that order; one tab stop, arrow keys move and choose (radio pattern), redrawn on pageshow', size: 'phone', opts: { noTrip: true, file: 'menu.html', waitFor: '#lookSeg', look: 'auto', clockAt: etAt(12) }, run: async function (page) {
    var st = function () { return page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#lookSeg button'), function (b) {
        return { look: b.getAttribute('data-look'), text: b.textContent.trim(), checked: b.getAttribute('aria-checked'), tab: b.getAttribute('tabindex') };
      }).concat([{ focus: document.activeElement && document.activeElement.getAttribute('data-look'), saved: localStorage.getItem('cx:beta:look'), attr: document.documentElement.getAttribute('data-look'),
        now: (document.getElementById('lookNow') || {}).textContent }]);
    }); };
    var s = await st();
    ok(s.slice(0, 4).map(function (b) { return b.text; }).join(' ') === 'Auto Dark Night Light', 'order: ' + JSON.stringify(s.slice(0, 4)));
    ok(s.slice(0, 4).map(function (b) { return b.look; }).join(' ') === 'auto dark night light', 'values: ' + JSON.stringify(s.slice(0, 4)));
    ok(s[0].checked === 'true' && s[0].tab === '0' && s[1].tab === '-1' && s[2].tab === '-1' && s[3].tab === '-1', 'a new phone starts on Auto, one tab stop: ' + JSON.stringify(s));
    ok(s[4].attr === 'dark' && s[4].now === 'Now: Dark.', 'Auto at noon is Dark: ' + JSON.stringify(s[4]));
    await page.focus('#lookSeg button[data-look=auto]');
    await page.keyboard.press('ArrowRight');
    s = await st();
    ok(s[4].focus === 'dark' && s[1].checked === 'true' && s[1].tab === '0' && s[0].tab === '-1' && s[4].saved === 'dark' && s[4].attr === 'dark' && s[4].now === '', 'ArrowRight: ' + JSON.stringify(s));
    await page.keyboard.press('ArrowDown');
    s = await st();
    ok(s[4].focus === 'night' && s[2].checked === 'true' && s[4].saved === 'night' && s[4].attr === 'night', 'ArrowDown: ' + JSON.stringify(s));
    await page.keyboard.press('ArrowRight');
    s = await st();
    ok(s[4].focus === 'light' && s[3].checked === 'true' && s[4].attr === 'light', 'ArrowRight to Light: ' + JSON.stringify(s));
    await page.keyboard.press('ArrowRight');
    s = await st();
    ok(s[4].focus === 'auto' && s[0].checked === 'true' && s[4].saved === 'auto' && s[4].attr === 'dark', 'ArrowRight wraps to Auto: ' + JSON.stringify(s));
    await page.keyboard.press('ArrowLeft');
    s = await st();
    ok(s[4].focus === 'light' && s[3].checked === 'true', 'ArrowLeft wraps to Light: ' + JSON.stringify(s));
    await page.keyboard.press('Home');
    s = await st();
    ok(s[4].focus === 'auto' && s[0].checked === 'true', 'Home: ' + JSON.stringify(s));
    await page.keyboard.press('End');
    s = await st();
    ok(s[4].focus === 'light' && s[3].checked === 'true', 'End: ' + JSON.stringify(s));
    // Back from another page (iPhone keeps the page in memory): the switch shows what was saved there.
    await page.evaluate(function () { localStorage.setItem('cx:beta:look', 'night'); window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
    s = await st();
    ok(s[2].checked === 'true' && s[2].tab === '0' && s[3].checked === 'false' && s[4].attr === 'night', 'after pageshow: ' + JSON.stringify(s));
  } },
  { name: 'typing on the Start screen hides the tab bar; leaving the field brings it back', size: 'phone', opts: { noTrip: true }, run: async function (page) {
    await page.waitForSelector('#capName', { state: 'visible' });
    ok((await barsHidden(page))[0] === false, 'tab bar not showing before focus');
    await page.focus('#capName');
    await page.waitForTimeout(100);
    ok((await barsHidden(page))[0] === true, 'tab bar still showing while typing in the first-name field');
    await page.evaluate(function () { document.activeElement.blur(); });
    await page.waitForTimeout(500);
    ok((await barsHidden(page))[0] === false, 'tab bar did not come back after leaving the field');
  } },
  { name: 'moving between two fields keeps the bars hidden (no flicker)', size: 'phone', opts: { noTrip: true }, run: async function (page) {
    var ids = ['capName', 'invite'];
    var vis = await page.evaluate(function (l) { return l.map(function (i) { var e = document.getElementById(i); return !!(e && e.offsetParent); }); }, ids);
    if (!vis[0] || !vis[1]) throw new Error('need the first-name and invite fields showing');
    await page.focus('#' + ids[0]); await page.waitForTimeout(50);
    await page.evaluate(function (id) { document.getElementById(id).focus(); }, ids[1]);
    await page.waitForTimeout(100);
    ok((await barsHidden(page))[0] === true, 'tab bar showed between fields');
  } },
  { name: 'typing in a text field on the Plan page hides the tab bar', size: 'phone', opts: { noTrip: true, file: 'index.html', query: '#captain' }, run: async function (page) {
    var id = await page.evaluate(function () { var e = Array.prototype.filter.call(document.querySelectorAll('input[type=text], input[type=search], input[type=number], input:not([type]), textarea'), function (x) { return x.offsetParent; })[0]; return e && e.id; });
    if (!id) { console.log('SKIP typing on the Plan page: no text field on that screen'); return; }
    await page.focus('#' + id); await page.waitForTimeout(100);
    ok((await barsHidden(page))[0] === true, 'tab bar still showing while typing');
    await page.evaluate(function () { document.activeElement.blur(); }); await page.waitForTimeout(500);
    ok((await barsHidden(page))[0] === false, 'tab bar did not come back');
  } },
  { name: 'typing in a field during a trip hides the thumb bar and tab bar', size: 'phone', run: async function (page) {
    var id = await page.evaluate(function () { var e = Array.prototype.filter.call(document.querySelectorAll('#live input[type=text], #live input[type=number], #live input[type=tel], #live textarea'), function (x) { return x.offsetParent; })[0]; return e && e.id; });
    if (!id) { console.log('SKIP a field during a trip: none reachable on the trip screen'); return; }
    await page.focus('#' + id); await page.waitForTimeout(100);
    var h = await barsHidden(page);
    ok(h[0] === true && h[1] === true, 'bars still showing: ' + JSON.stringify(h));
  } },
  { name: 'an overdue notice closes an open sheet', size: 'phone', opts: { overdueInMs: 4000 }, run: async function (page) {
    ok(await page.$eval('#odAlert', function (e) { return e.hidden; }), 'overdue notice already showing');
    await page.click('#toolsBtn'); await page.waitForTimeout(150);
    ok(await page.$eval('#toolsSheet', function (d) { return d.open; }), 'sheet did not open');
    await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 10000 });
    await page.waitForTimeout(150);
    ok(!(await page.$eval('#toolsSheet', function (d) { return d.open; })), 'sheet still open over the overdue notice');
    var r = await rect(page, '#odAlert');
    ok(r.top < (await rect(page, '#map')).top, 'overdue notice not above the map');
    var od = await page.$eval('#odLine', function (e) { return e.textContent.trim(); });
    ok(/^Overdue notice showing since .+\.$/.test(od), 'overdue line "' + od + '"');
  }, shot: 'overdue' },
  { name: 'Stop this device now before pick-up asks first; Keep tracking here keeps the trip', size: 'phone', shot: 'handover-ask', run: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(200);
    await page.click('#contBtn');
    await page.waitForFunction(function () { return /\d{3} \d{3}/.test(document.getElementById('contCode').textContent); }, null, { timeout: 5000 });
    await page.click('#contHand'); await page.waitForTimeout(200);
    var d = await page.evaluate(function () {
      var el = document.getElementById('handAskDialog');
      return el && { hidden: el.hidden, text: el.textContent.replace(/\s+/g, ' ').trim(), focus: document.activeElement && document.activeElement.id };
    });
    ok(d && !d.hidden, 'no question shown');
    ok(d.text.indexOf('Your other device hasn\'t picked up the trip yet. Stop this one anyway? Your followers would stop seeing the boat.') === 0, 'question "' + d.text + '"');
    var b = await visibleButtons(page, '#handAskDialog button');
    var got = b.map(function (x) { return x.text; });
    ok(JSON.stringify(got) === JSON.stringify(['Keep tracking here', 'Stop this device']), 'buttons: ' + got.join(' | '));
    ok(b.every(function (x) { return x.h >= 44; }), 'a button is under 44 px');
    ok(d.focus === 'handAskKeep', 'focus on ' + d.focus);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-handover-question.png') });
    await page.click('#handAskKeep'); await page.waitForTimeout(300);
    var st = await page.evaluate(function () {
      var t = JSON.parse(localStorage.getItem('cx:beta:trip') || 'null');
      return { ask: document.getElementById('handAskDialog').hidden, live: !document.getElementById('live').hidden, trip: t && t.status };
    });
    ok(st.ask && st.live && st.trip === 'underway', 'after Keep: question hidden=' + st.ask + ', live=' + st.live + ', trip=' + st.trip);
  } },
  { name: 'after pick-up, Stop this device now stops without asking', size: 'phone', opts: { pickupAfterCode: true }, run: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(200);
    await page.click('#contBtn');
    await page.waitForSelector('#tookDialog:not([hidden])', { timeout: 10000 });
    await page.click('#tookKeep'); await page.waitForTimeout(150);
    await page.click('#contHand');
    await page.waitForSelector('#ready:not([hidden])', { timeout: 25000 });
    ok(await page.$eval('#handAskDialog', function (e) { return e.hidden; }), 'asked anyway');
  } },
  { name: 'same page: hand-over box open, Stop sharing, then a new practice trip starts clean (6 rows, no hand-over box)', size: 'phone', opts: { query: '?practice=1' }, shot: 'new-trip', run: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(200);
    await page.click('#contBtn');
    await page.waitForFunction(function () { return /\d{3} \d{3}/.test(document.getElementById('contCode').textContent); }, null, { timeout: 5000 });
    ok(!(await page.$eval('#contBox', function (e) { return e.hidden; })), 'hand-over box did not open');
    await page.click('#stopBtn'); await page.waitForTimeout(150);
    await page.click('#stopYes');
    await page.waitForSelector('#ended:not([hidden])', { timeout: 5000 });
    await page.waitForSelector('#newBtn:not([hidden])', { timeout: 10000 });
    await page.click('#newBtn');
    await page.waitForSelector('#ready:not([hidden])', { timeout: 5000 });
    await page.evaluate(function () {
      var n = document.getElementById('capName'); if (n && !n.value) n.value = 'Test';
      var i = document.getElementById('invite'); if (i) i.value = 'test-invite';
    });
    await page.click('#startBtn');
    await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
    await page.waitForTimeout(300);
    var box = await page.$eval('#contBox', function (e) { return e.hidden; });
    ok(box, 'hand-over box from the old trip still showing');
    await page.click('#toolsBtn'); await page.waitForTimeout(200);
    var rows = await visibleButtons(page, '#toolsSheet .toolRows button');
    var got = rows.map(function (b) { return b.text; });
    ok(JSON.stringify(got) === JSON.stringify(SHEET_ROWS), rows.length + ' rows: ' + got.join(' | '));
  } },
  { name: 'family page map: no + and −; Chart | Satellite (not saved), Find boat, Whole route', size: 'phone', shot: 'family-map',
    opts: { file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
    await page.waitForSelector('#map .boat-ico', { timeout: 5000 });
    await checkMapButtons(page, '#map', TRIP_BUTTONS);
    await checkSatToggle(page, '#map', false);
    await checkWholeRoute(page, '#map');
    await checkFindBoat(page, '#map');
  } },
  { name: 'family page map on iPad: the three buttons', size: 'ipad', shot: 'family-map',
    opts: { file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
    await page.waitForSelector('#map .boat-ico', { timeout: 5000 });
    await checkMapButtons(page, '#map', TRIP_BUTTONS);
  } },
  { name: 'Plan map: no + and −; Satellite and Whole route; one finger scrolls the page, two fingers move the map', size: 'phone', shot: 'plan-map',
    opts: { noTrip: true, file: 'index.html', query: '#captain', waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
    await page.locator('#map').scrollIntoViewIfNeeded();
    await checkMapButtons(page, '#map', ['Chart', 'Satellite', 'Whole route', 'Radar']);
    await checkSatToggle(page, '#map', true);
    await checkWholeRoute(page, '#map');
    var d = await page.evaluate(function () { return { drag: map.dragging.enabled(), pinch: map.touchZoom.enabled(), ta: getComputedStyle(document.getElementById('map')).touchAction }; });
    ok(!d.drag, 'one-finger drag moves the map (the page cannot scroll past it)');
    ok(d.pinch, 'two-finger pinch is off');
    ok(d.ta !== 'none', 'touch-action is none: the page cannot scroll over the map');
    var hint = await page.evaluate(function () { var e = document.querySelector('#map .mapgest'); return e && e.textContent.trim(); });
    ok(hint === 'Use two fingers to move the map', 'cover words "' + hint + '"');
    await page.click('#map button[aria-label="View full screen"]'); await page.waitForTimeout(300);
    ok(await page.evaluate(function () { return map.dragging.enabled(); }), 'full screen: one finger does not move the map');
    await page.click('#map button[aria-label="Exit full screen"]'); await page.waitForTimeout(300);
    ok(!(await page.evaluate(function () { return map.dragging.enabled(); })), 'after full screen: one finger moves the map again');
  } }
];

// ---- The bottom bar never moves (Task 4.2, F9) ----
// Framed pages scroll inside their own area (#scroller), so the page itself
// never scrolls: Safari's toolbar stays put and the bar has nothing to jump with.
// A one-finger swipe (raw touch events, as a finger on glass) moves the content.
async function swipe(page, x, y, dy) {
  var cdp = await page.context().newCDPSession(page), n = 12;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x, y: y }] });
  for (var i = 1; i <= n; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x, y: y + dy * i / n }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(250);
}
function frameState(page) {
  return page.evaluate(function () {
    var se = document.scrollingElement, sc = document.getElementById('scroller');
    var tab = document.querySelector('nav.tabbar'), thumb = document.getElementById('thumbBar');
    var tr = tab.getBoundingClientRect();
    var barTop = tr.top;
    if (thumb && getComputedStyle(thumb).display !== 'none' && thumb.offsetHeight) barTop = Math.min(barTop, thumb.getBoundingClientRect().top);
    var last = null;
    if (sc) {
      var kids = sc.querySelectorAll('*');
      for (var i = kids.length - 1; i >= 0; i--) {
        var r = kids[i].getBoundingClientRect();
        if (r.height > 0 && getComputedStyle(kids[i]).position !== 'fixed' && !kids[i].closest('.leaflet-container, dialog, [hidden]')) { last = { tag: kids[i].tagName + (kids[i].className ? '.' + String(kids[i].className).split(' ')[0] : ''), bottom: r.bottom }; break; }
      }
    }
    return {
      docH: se.scrollHeight, ih: window.innerHeight, winY: window.scrollY,
      sc: !!sc, scTop: sc ? sc.scrollTop : 0, scH: sc ? sc.scrollHeight : 0, scCH: sc ? sc.clientHeight : 0,
      scW: sc ? sc.scrollWidth - sc.clientWidth : 0,
      tabTop: tr.top, barTop: barTop, last: last
    };
  });
}
async function checkBarStill(page, at) {
  var a = await frameState(page);
  ok(a.docH <= a.ih + 1, 'the page itself scrolls: ' + px(a.docH) + ' tall in a ' + px(a.ih) + ' window');
  ok(a.sc, 'no scroll area (#scroller)');
  if (a.scH <= a.scCH + 20) {   // short page: nothing to scroll, but still nothing may sit under the bar
    ok(at.short, 'content fits without scrolling (' + px(a.scH) + ' in ' + px(a.scCH) + '): pick a smaller size');
    ok(a.last && a.last.bottom <= a.barTop + 0.5, 'the last thing on the page (' + (a.last && a.last.tag) + ') sits under the bars');
    return;
  }
  ok(a.scW <= 1, 'content scrolls sideways by ' + px(a.scW));
  ok(a.scTop === 0, 'not at the top to begin with (' + px(a.scTop) + ')');
  await swipe(page, at.x, at.y, -260);                    // finger moves up: content scrolls down
  var b = await frameState(page);
  ok(b.scTop > Math.min(40, a.scH - a.scCH - 2), 'a swipe on ' + at.what + ' did not scroll the content (' + px(b.scTop) + ')');
  ok(b.winY === 0 && b.docH <= b.ih + 1, 'the page itself scrolled (' + px(b.winY) + ')');
  ok(Math.abs(b.tabTop - a.tabTop) < 0.5, 'tab bar moved ' + px(b.tabTop - a.tabTop) + ' while scrolling down');
  await scrollPage(page, 'bottom'); await page.waitForTimeout(150);
  var c = await frameState(page);
  ok(Math.abs(c.tabTop - a.tabTop) < 0.5, 'tab bar moved ' + px(c.tabTop - a.tabTop) + ' at the bottom');
  ok(c.last && c.last.bottom <= c.barTop + 0.5, 'the last thing on the page (' + (c.last && c.last.tag) + ') ends ' + px(c.last ? c.last.bottom - c.barTop : 0) + ' under the bars');
  await swipe(page, at.x, Math.min(at.y, a.ih * 0.4), 300);   // and back up
  await scrollPage(page, 'top'); await page.waitForTimeout(150);
  var d = await frameState(page);
  ok(Math.abs(d.tabTop - a.tabTop) < 0.5, 'tab bar moved ' + px(d.tabTop - a.tabTop) + ' after scrolling back up');
  ok(Math.abs(a.tabTop + (await rect(page, 'nav.tabbar')).height - a.ih) < 1, 'tab bar is not on the bottom edge');
}
var F9_PAGES = [
  { what: 'Plan', opts: { noTrip: true, file: 'index.html', query: '#captain', waitFor: '#map .leaflet-control-container button' }, at: { x: 195, y: 300 }, sizes: ['phone', 'landscape', 'ipad'] },
  { what: 'Live Start screen', opts: { noTrip: true }, at: { x: 195, y: 300 }, sizes: ['phone', 'landscape'] },
  { what: 'Live trip screen', opts: {}, at: { x: 195, y: 150 }, sizes: ['phone', 'landscape'] },
  { what: 'Menu', opts: { noTrip: true, file: 'menu.html' }, at: { x: 160, y: 250 }, sizes: ['small', 'landscape'] },
  { what: 'My Trips', opts: { noTrip: true, file: 'mytrips.html' }, at: { x: 160, y: 250 }, sizes: ['small', 'landscape'], short: true },
  { what: 'My Boat', opts: { noTrip: true, file: 'boat.html' }, at: { x: 160, y: 250 }, sizes: ['phone'] }
].concat(['customs', 'log', 'float-plan', 'family-tab', 'share', 'safety', 'settings'].map(function (f) {
  return { what: 'Menu page ' + f, opts: { noTrip: true, file: f + '.html', query: f === 'float-plan' ? '#captain' : '' }, at: { x: 160, y: 250 }, sizes: ['small'], short: true };
}));
F9_PAGES.forEach(function (p) {
  p.sizes.forEach(function (size) {
    SCENARIOS.push({ name: p.what + ': the page itself never scrolls, its content does, and the tab bar stays put (F9)', size: size, opts: p.opts,
      shot: 'f9-' + p.what.toLowerCase().replace(/\W+/g, '-'), run: function (page) { return checkBarStill(page, { x: Math.min(p.at.x, SIZES[size].w / 2), y: Math.min(p.at.y, SIZES[size].h / 2), what: p.what, short: p.short }); } });
  });
});
SCENARIOS.push({ name: 'Plan full-screen map covers the screen; the page does not scroll behind it (F9)', size: 'phone', shot: 'f9-plan-mapfull',
  opts: { noTrip: true, file: 'index.html', query: '#captain', waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
  await page.locator('#map').scrollIntoViewIfNeeded();
  await page.click('#map button[aria-label="View full screen"]'); await page.waitForTimeout(400);
  var r = await rect(page, '#mapwrap'), m = await rect(page, '#map');
  var vp = await page.evaluate(function () { return { w: innerWidth, h: innerHeight, se: document.scrollingElement.scrollHeight }; });
  ok(Math.abs(r.top) < 1 && Math.abs(r.bottom - vp.h) < 1 && Math.abs(r.left) < 1 && Math.abs(r.right - vp.w) < 1, 'full-screen map box is ' + JSON.stringify(r));
  ok(m.height > vp.h * 0.7, 'map only ' + px(m.height) + ' tall');
  ok(vp.se <= vp.h + 1, 'the page itself scrolls under the full-screen map');
  ok((await barsHidden(page))[0] === true, 'tab bar shows over the full-screen map');
} });   // left in full screen for the screenshot
SCENARIOS.push({ name: 'Plan: one finger on the map scrolls the content past it (F13 with F9)', size: 'phone',
  opts: { noTrip: true, file: 'index.html', query: '#captain', waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
  var m0 = await page.evaluate(function () {
    var m = document.getElementById('map'), sc = document.getElementById('scroller') || document.scrollingElement;
    sc.scrollTop += m.getBoundingClientRect().top - 120;   // the map near the top of the screen
    return { top: m.getBoundingClientRect().top, st: sc.scrollTop, c: map.getCenter() };
  });
  await swipe(page, 195, m0.top + 100, -200);
  var m1 = await page.evaluate(function () { var sc = document.getElementById('scroller') || document.scrollingElement; return { st: sc.scrollTop, c: map.getCenter(), winY: scrollY }; });
  ok(m1.st > m0.st + 40, 'content did not scroll (' + px(m1.st - m0.st) + ')');
  ok(m1.winY === 0, 'the page itself scrolled');
  ok(Math.abs(m1.c.lat - m0.c.lat) < 1e-6 && Math.abs(m1.c.lng - m0.c.lng) < 1e-6, 'the map moved under one finger');
} });
SCENARIOS.push({ name: 'Plan: pulling down from the top reloads the page (its "Pull to refresh" line); a short pull does not (F9)', size: 'phone',
  opts: { noTrip: true, file: 'index.html', query: '#captain', waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
  await scrollPage(page, 'top');
  await page.evaluate(function () { window.__notReloaded = 1; });
  await swipe(page, 195, 250, 50);
  ok(await page.evaluate(function () { return window.__notReloaded === 1; }), 'a short pull reloaded the page');
  await Promise.all([page.waitForEvent('load', { timeout: 8000 }), swipe(page, 195, 250, 180)]);
  ok(await page.evaluate(function () { return window.__notReloaded === undefined; }), 'a long pull did not reload the page');
} });
SCENARIOS.push({ name: 'Live: pulling down never reloads the trip (F9)', size: 'phone', run: async function (page) {
  await scrollPage(page, 'top');
  await page.evaluate(function () { window.__notReloaded = 1; });
  await swipe(page, 195, 250, 200); await page.waitForTimeout(800);
  ok(await page.evaluate(function () { return window.__notReloaded === 1; }), 'the Live page reloaded');
} });
SCENARIOS.push({ name: 'Live: the Menu panel over the trip still scrolls inside its frame (F9)', size: 'small', shot: 'f9-live-menu-panel', run: async function (page) {
  await page.click('nav.tabbar a[href*="menu.html"]');
  await page.waitForSelector('.lp.lp-on iframe', { timeout: 5000 });
  var f = await (await page.$('.lp iframe')).contentFrame();
  await f.waitForLoadState('load'); await page.waitForTimeout(300);
  var r = await f.evaluate(function () {
    var se = document.scrollingElement, out = { inPanel: document.documentElement.classList.contains('in-panel'), scroller: !!document.getElementById('scroller'), h: se.scrollHeight, ih: innerHeight };
    se.scrollTop = se.scrollHeight; out.top = se.scrollTop;
    var l = document.querySelector('#menuList li:last-child').getBoundingClientRect(); out.lastBottom = l.bottom;
    return out;
  });
  ok(r.inPanel && !r.scroller, 'panel page set up as a full page: ' + JSON.stringify(r));
  ok(r.h > r.ih, 'menu fits in the small panel, nothing to scroll (' + px(r.h) + ' in ' + px(r.ih) + ')');
  ok(r.top > 0, 'the panel did not scroll');
  ok(r.lastBottom <= r.ih + 0.5, 'last Menu row ends ' + px(r.lastBottom - r.ih) + ' below the panel');
} });
SCENARIOS.push({ name: 'Float plan prints the whole page, not one screenful (F9)', size: 'small', opts: { noTrip: true, file: 'float-plan.html', query: '#captain' }, run: async function (page) {
  await page.emulateMedia({ media: 'print' });
  var r = await page.evaluate(function () {
    var sc = document.getElementById('scroller'), cs = sc && getComputedStyle(sc);
    return { sc: !!sc, ov: cs && cs.overflowY, h: sc && sc.getBoundingClientRect().height, sh: sc && sc.scrollHeight, doc: document.scrollingElement.scrollHeight };
  });
  await page.emulateMedia({ media: 'screen' });
  ok(r.sc, 'no scroll area on the float plan');
  ok(r.ov === 'visible' && r.h >= r.sh - 1, 'printing would cut the page to one screen: ' + JSON.stringify(r));
} });
SCENARIOS.push({ name: 'Live Start: with "Adjust this trip" open, everything still scrolls clear of the bar (F9)', size: 'phone', shot: 'f9-live-adjust', opts: { noTrip: true }, run: async function (page) {
  await page.locator('#adjBtn').scrollIntoViewIfNeeded();
  await page.click('#adjBtn'); await page.waitForSelector('#adjPanel:not([hidden])');
  await scrollPage(page, 'top'); await page.waitForTimeout(100);
  await checkBarStill(page, { x: 195, y: 300, what: 'Live Start with Adjust open' });
  await scrollPage(page, 'bottom'); await page.waitForTimeout(150);
  var c = await frameState(page);
  ok(c.last && c.last.bottom <= c.barTop + 0.5, 'the last thing (' + (c.last && c.last.tag) + ') ends ' + px(c.last ? c.last.bottom - c.barTop : 0) + ' under the bar');
  var p = await rect(page, '#adjPanel');
  ok(p.bottom <= c.barTop + 0.5, 'Adjust panel ends ' + px(p.bottom - c.barTop) + ' under the bar');
} });
SCENARIOS.push({ name: 'a text field low on the page is brought into view when it gets focus (F9)', size: 'small', shot: 'f9-boat-focus',
  opts: { noTrip: true, file: 'boat.html', waitFor: '#boatForm input' }, run: async function (page) {
  var id = await page.evaluate(function () { var l = document.querySelectorAll('#boatForm input'); var e = l[l.length - 1]; return e && e.id; });
  ok(id, 'no field on My Boat');
  await scrollPage(page, 'top'); await page.waitForTimeout(100);
  var before = await rect(page, '#' + id), ih = SIZES.small.h;
  ok(before.top > ih, 'the last field already shows at the top (' + px(before.top) + '): test needs it lower');
  await page.evaluate(function (id) { document.getElementById(id).focus({ preventScroll: true }); }, id);
  await page.waitForTimeout(600);
  var after = await rect(page, '#' + id);
  ok(after.top >= 0 && after.bottom <= ih, 'focused field is at ' + px(after.top) + '-' + px(after.bottom) + ', outside the ' + px(ih) + ' screen');
  ok((await barsHidden(page))[0] === true, 'tab bar still showing while typing');
  var w = await page.evaluate(function () { return { se: document.scrollingElement.scrollHeight, ih: innerHeight, y: scrollY }; });
  ok(w.se <= w.ih + 1 && w.y === 0, 'the page itself scrolled');
} });

// ---- Open pages pick up new versions by themselves (Task 4.3, F10) ----
// opts.su.v is what version.json says; the test changes it to "publish" a new
// version. Timers are shortened through window.__selfUpdateTest (see openLive).
function suOpts(extra) { var o = { su: { v: 'test-old' } }; for (var k in extra) o[k] = extra[k]; return o; }
async function markPage(page) { await page.evaluate(function () { window.__notReloaded = 1; }); }
async function reloaded(page) { return page.evaluate(function () { return window.__notReloaded === undefined; }); }
async function publish(page, opts) {
  await page.waitForFunction(function () { return window.SelfUpdate && SelfUpdate._state && SelfUpdate._state().base === 'test-old'; }, null, { timeout: 5000 });
  opts.su.v = 'test-new';
}
var SU_PLAN = suOpts({ noTrip: true, file: 'index.html', query: '#captain', waitFor: '#map .leaflet-control-container button' });
SCENARIOS.push({ name: 'new version: the Plan page reloads by itself once idle, at the same scroll position (F10)', size: 'phone', opts: SU_PLAN, run: async function (page) {
  await page.evaluate(function () { document.getElementById('scroller').scrollTop = 700; });
  var y0 = await page.evaluate(function () { return document.getElementById('scroller').scrollTop; });
  ok(y0 > 300, 'Plan page too short to scroll (' + y0 + ')');
  await markPage(page);
  await publish(page, SU_PLAN);
  await page.waitForEvent('load', { timeout: 10000 });
  await page.waitForTimeout(1500);
  ok(await reloaded(page), 'did not reload');
  var y1 = await page.evaluate(function () { return document.getElementById('scroller').scrollTop; });
  ok(Math.abs(y1 - y0) <= 2, 'scroll was ' + y0 + ', after the reload ' + y1);
  var again = await page.evaluate(function () { return SelfUpdate._state(); });
  ok(again.base === 'test-new' && !again.newVer, 'after the reload: ' + JSON.stringify(again));
} });
var SU_HIDDEN = suOpts({ noTrip: true, file: 'menu.html' });
SCENARIOS.push({ name: 'new version: a page sent to the background reloads even just after a tap; a visible one waits (F10)', size: 'phone', opts: SU_HIDDEN, run: async function (page) {
  await markPage(page);
  await publish(page, SU_HIDDEN);
  // Keep tapping: it waits.
  for (var i = 0; i < 6; i++) { await page.mouse.click(5, 300); await page.waitForTimeout(400); }
  ok(!(await reloaded(page)), 'reloaded while being tapped');
  await page.mouse.click(5, 300);
  await Promise.all([page.waitForEvent('load', { timeout: 5000 }), page.evaluate(function () {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'hidden'; } });
    document.dispatchEvent(new Event('visibilitychange'));
  })]);
  ok(await reloaded(page), 'did not reload once in the background');
} });
SCENARIOS.push({ name: 'new version: Live during a practice trip shows one line and does not reload; it reloads after the trip ends (F10)', size: 'phone', shot: 'f10-live-after-trip',
  opts: suOpts({}), run: async function (page) {
  var opts = this.opts;
  await markPage(page);
  await publish(page, opts);
  await page.waitForSelector('#suNote:not([hidden])', { timeout: 5000 });
  var line = await page.$eval('#suNote', function (e) { return e.textContent.trim(); });
  ok(line === 'A new version is ready. It loads after this trip.', 'line "' + line + '"');
  ok(await page.evaluate(function () { return document.getElementById('tripStatus').contains(document.getElementById('suNote')); }), 'line not in the status area');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-f10-live-line-during-trip.png') });
  await page.waitForTimeout(3000);
  ok(!(await reloaded(page)), 'the Live page reloaded during the trip');
  await page.click('#stopBtn'); await page.waitForTimeout(150);
  await Promise.all([page.waitForEvent('load', { timeout: 10000 }), page.click('#stopYes')]);
  ok(await reloaded(page), 'did not reload after the trip');
  await page.waitForSelector('#ended:not([hidden])', { timeout: 5000 });
  ok(!(await page.$('#suNote')), 'the line still shows after the new version loaded');
} });
var SU_OD = suOpts({ file: 'family.html', query: '#k=test-family-key', family: true, familyOverdue: true, noTrip: true, waitFor: '#odAlert:not([hidden])' });
SCENARIOS.push({ name: 'new version: the tracking page does not reload while the overdue notice shows (F10)', size: 'phone', opts: SU_OD, run: async function (page) {
  await markPage(page);
  await publish(page, SU_OD);
  await page.waitForFunction(function () { return SelfUpdate._state().newVer === 'test-new'; }, null, { timeout: 5000 });
  await page.waitForTimeout(3000);
  ok(!(await page.$eval('#odAlert', function (e) { return e.hidden; })), 'overdue notice not showing');
  ok(!(await reloaded(page)), 'reloaded over the overdue notice');
} });
var SU_FAM = suOpts({ file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .boat-ico' });
SCENARIOS.push({ name: 'new version: the tracking page with no overdue notice reloads by itself (F10)', size: 'phone', opts: SU_FAM, run: async function (page) {
  await markPage(page);
  await publish(page, SU_FAM);
  await page.waitForEvent('load', { timeout: 10000 });
  ok(await reloaded(page), 'did not reload');
  ok(await page.evaluate(function () { return localStorage.length === 0 || Object.keys(localStorage).every(function (k) { return k.indexOf('cx:test') === 0 || k.indexOf('cx:beta:setup') === 0 || k === 'cx:beta:setupOffered'; }); }), 'the tracking page saved something on the phone');
} });
var SU_TYPE = suOpts({ noTrip: true, file: 'log.html', waitFor: '#noteText' });
SCENARIOS.push({ name: 'new version: no reload while a text field has focus; it reloads once the field is left (F10)', size: 'phone', opts: SU_TYPE, run: async function (page) {
  await page.focus('#noteText');
  await markPage(page);
  await publish(page, SU_TYPE);
  await page.waitForFunction(function () { return SelfUpdate._state().newVer === 'test-new'; }, null, { timeout: 5000 });
  await page.waitForTimeout(3000);
  ok(!(await reloaded(page)), 'reloaded while typing');
  await Promise.all([page.waitForEvent('load', { timeout: 10000 }), page.evaluate(function () { document.activeElement.blur(); })]);
  ok(await reloaded(page), 'did not reload after the field was left');
} });

// ---- Batch 4 fix wave ----
function setVisible(page, vis) {
  return page.evaluate(function (vis) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return vis; } });
    document.dispatchEvent(new Event('visibilitychange'));
  }, vis);
}
var SU_EXP = suOpts({ noTrip: true, file: 'index.html', query: '#captain', waitFor: '#map .leaflet-control-container button' });
SCENARIOS.push({ name: 'new version: no reload while an expander is open; it reloads once it is closed (fix wave 1)', size: 'phone', opts: SU_EXP, run: async function (page) {
  await page.evaluate(function () { document.querySelector('details.mdrow').open = true; });
  await markPage(page);
  await publish(page, SU_EXP);
  await page.waitForFunction(function () { return SelfUpdate._state().newVer === 'test-new'; }, null, { timeout: 5000 });
  await page.waitForTimeout(3000);
  ok(!(await reloaded(page)), 'reloaded with an expander open');
  // A "Show all" button that is open (as Departure times' once the forecast is in).
  await page.evaluate(function () { document.querySelector('details.mdrow').open = false; var b = document.createElement('button'); b.id = 'testShowAll'; b.textContent = 'Show fewer'; b.setAttribute('aria-expanded', 'true'); document.getElementById('scroller').prepend(b); });
  await page.waitForTimeout(3000);
  ok(!(await reloaded(page)), 'reloaded with "Show all" open');
  await Promise.all([page.waitForEvent('load', { timeout: 10000 }), page.evaluate(function () { document.getElementById('testShowAll').setAttribute('aria-expanded', 'false'); })]);
  ok(await reloaded(page), 'did not reload once closed');
} });
var SU_EDIT = suOpts({ noTrip: true, file: 'log.html', waitFor: '#noteText' });
SCENARIOS.push({ name: 'new version: typed and not saved never reloads, even in the background; after Add it does (fix wave 2)', size: 'phone', opts: SU_EDIT, run: async function (page) {
  await page.click('#noteText');
  await page.keyboard.type('Stream 4 ft');
  await page.evaluate(function () { document.activeElement.blur(); });
  await markPage(page);
  await publish(page, SU_EDIT);
  await page.waitForFunction(function () { return SelfUpdate._state().newVer === 'test-new'; }, null, { timeout: 5000 });
  await page.waitForTimeout(3000);
  ok(!(await reloaded(page)), 'reloaded with unsaved typing (idle)');
  await setVisible(page, 'hidden'); await page.waitForTimeout(1500);
  ok(!(await reloaded(page)), 'reloaded with unsaved typing (in the background)');
  ok(await page.$eval('#noteText', function (e) { return e.value; }) === 'Stream 4 ft', 'the typing is gone');
  await Promise.all([page.waitForEvent('load', { timeout: 10000 }), page.click('#noteAdd')]);
  ok(await reloaded(page), 'did not reload after Add');
} });
var SU_BACK = suOpts({ noTrip: true, file: 'log.html', waitFor: '#noteText' });
SCENARIOS.push({ name: 'new version: back at the front it waits 60 s (here 1.5 s) before reloading (fix wave 3)', size: 'phone', opts: SU_BACK, run: async function (page) {
  await page.focus('#noteText');                    // holds it off while idle time passes
  await markPage(page);
  await publish(page, SU_BACK);
  await page.waitForFunction(function () { return SelfUpdate._state().newVer === 'test-new'; }, null, { timeout: 5000 });
  await page.waitForTimeout(2500);
  ok(!(await reloaded(page)), 'reloaded while the field had focus');
  await setVisible(page, 'hidden'); await page.waitForTimeout(300);
  await setVisible(page, 'visible');
  await page.evaluate(function () { document.activeElement.blur(); });
  await page.waitForTimeout(900);
  ok(!(await reloaded(page)), 'reloaded within a second of coming back to the front');
  await page.waitForEvent('load', { timeout: 10000 });
  ok(await reloaded(page), 'did not reload after the wait');
} });
async function swipeXY(page, x, y, dx, dy) {
  var cdp = await page.context().newCDPSession(page), n = 12;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x, y: y }] });
  for (var i = 1; i <= n; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / n, y: y + dy * i / n }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(400);
}
SCENARIOS.push({ name: 'pull to refresh: not from a text field, not a sideways swipe, not while typing (fix wave 4)', size: 'phone', opts: { noTrip: true, file: 'log.html', waitFor: '#noteText' }, run: async function (page) {
  await scrollPage(page, 'top');
  await page.evaluate(function () { window.__notReloaded = 1; });
  var f = await rect(page, '#noteText');
  await swipeXY(page, f.left + 20, f.top + f.height / 2, 0, 180);
  ok(await page.evaluate(function () { return window.__notReloaded === 1; }), 'a pull that started on the text field reloaded the page');
  await swipeXY(page, 60, 200, 250, 120);
  ok(await page.evaluate(function () { return window.__notReloaded === 1; }), 'a sideways swipe reloaded the page');
  await page.evaluate(function () { var e = document.getElementById('noteText'); e.value = 'x'; e.dispatchEvent(new Event('input', { bubbles: true })); e.blur(); });
  await swipe(page, 195, 200, 180);
  ok(await page.evaluate(function () { return window.__notReloaded === 1; }), 'a pull with unsaved typing reloaded the page');
  ok(await page.evaluate(function () { return getComputedStyle(document.documentElement).overscrollBehaviorY === 'none' && getComputedStyle(document.body).overscrollBehaviorY === 'none'; }), 'html.inscroll or its body lets Safari pull (fix wave 10)');
} });
SCENARIOS.push({ name: 'home-port picker map: Satellite only (no Whole route), no + and \u2212 (fix wave 7)', size: 'phone', opts: { noTrip: true }, run: async function (page) {
  await page.click('#adjBtn'); await page.waitForTimeout(200);
  await page.locator('#hpBtn').scrollIntoViewIfNeeded();
  await page.click('#hpBtn'); await page.waitForSelector('#hpMap.leaflet-container', { timeout: 5000 }); await page.waitForTimeout(300);
  await checkMapButtons(page, '#hpMap', ['Chart', 'Satellite']);
} });
var PAST = { 'cx:beta:pasttrips': [{ id: 'p1', startedAt: Date.now() - 86400e3, endedAt: Date.now() - 80000e3, durationMin: 160, distanceNm: 60, positions: 4,
  track: [[26.77, -80.03], [26.85, -79.6], [26.9, -79.1], [26.77, -77.33]], route: 'abaco', home: false, endedHow: 'arrived' }] };
SCENARIOS.push({ name: 'My Trips past-trip map: no + and \u2212; Satellite and Whole route (fix wave 6)', size: 'phone', shot: 'fixwave-mytrips-map',
  opts: { noTrip: true, file: 'mytrips.html', seed: PAST, waitFor: '.pasttrip' }, run: async function (page) {
  await page.click('.pasttrip button:text-is("View track")');
  await page.waitForSelector('.pmap.leaflet-container', { timeout: 5000 }); await page.waitForTimeout(400);
  await page.locator('.pmap').scrollIntoViewIfNeeded();
  if (SHOTS) await page.locator('.pmap').screenshot({ path: path.join(SHOTS, 'mytrips-past-map.png') });
  await checkMapButtons(page, '.pmap', ['Chart', 'Satellite', 'Whole route']);
  await page.click(mapBtn('.pmap', 'Whole route')); await page.waitForTimeout(300);
} });
var MYROUTE = { 'cx:beta:setup': { prefilled: 'friend', agreedAt: Date.now(), boat: { name: 'My boat', type: 'Center console', length: '30', engines: 'twin outboards', cruiseKt: 26, tankGal: 300, burnGph: 30 },
  limits: { seasFt: 4, windKt: 15, noNorthInStream: true }, route: { id: 'abaco' }, followers: [],
  myRoute: { name: 'My route', points: [{ name: 'Start', lat: 26.77, lon: -80.03 }, { name: 'Mid', lat: 26.9, lon: -79.1 }, { name: 'End', lat: 26.77, lon: -77.33 }] } } };
SCENARIOS.push({ name: 'onboarding route map: no + and \u2212; Satellite and Whole route (fix wave 6)', size: 'phone', shot: 'fixwave-onboard-map',
  opts: { noTrip: true, file: 'setup.html', seed: MYROUTE, waitFor: '#obStart' }, run: async function (page) {
  // Setup as one page (Batch 7b): the route card opens the map straight from the page.
  await page.click('#obStart');
  await page.waitForSelector('#rtWhere');
  // Routes step 4: the drawn route is in My routes; Change points opens it on the map.
  await page.click('#rtWhere'); await page.click('#whereSheet .wt-row[data-id="mine"]'); await page.click('#wtChange');
  await page.waitForSelector('#obMap.leaflet-container', { timeout: 5000 }); await page.waitForTimeout(400);
  if (SHOTS) await page.locator('#obMap').screenshot({ path: path.join(SHOTS, 'onboard-route-map.png') });
  await checkMapButtons(page, '#obMap', ['Chart', 'Satellite', 'Whole route']);
  await checkWholeRoute(page, '#obMap');
} });

// ======================= Setup as one page (Batch 7b, RJ Dec 18) =======================
// Welcome, then one page: Your boat, Your limits, Your route, Who follows you; one Save.
// RJ's bugs: the page jumped to the bottom after each answer; "31 feet, 215 gallons" landed in one box.
async function scrollYNow(page) { return page.evaluate(function () { return window.scrollY; }); }
// Do one thing and check the page did not move by itself.
// Routes step 4: Setup's route is one Where to row; Draw a new route is in the sheet.
async function obDraw(page) {
  await page.click('#rtWhere'); await page.waitForSelector('#whereSheet[open] #wtDraw');
  await page.click('#wtDraw'); await page.waitForSelector('#obMap');
}
async function still(page, what, sel, act) {
  // In the middle of the screen, so the sticky Save bar never covers it (the test tool would scroll to reach it).
  await page.locator(sel).first().evaluate(function (e) { e.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(120);
  var y0 = await scrollYNow(page);
  await act(); await page.waitForTimeout(350);
  var y1 = await scrollYNow(page);
  ok(Math.abs(y1 - y0) <= 2, what + ': the page moved by itself from ' + y0 + ' to ' + y1);
}
// Type into a box without the test itself scrolling (as a thumb does once the box is on screen).
async function typeIn(page, id, text) {
  await page.evaluate(function (id) { var e = document.getElementById(id); e.focus({ preventScroll: true }); e.select(); }, id);
  await page.keyboard.type(text);
}
async function savedSetup(page) { return page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:setup') || 'null'); }); }

[['phone', 'light'], ['text200', 'light']].forEach(function (v) {
  SCENARIOS.push({ name: 'Setup page: a fresh phone fills the one page and Saves; values reach My Boat, Plan, Live and the float plan (' + v[0] + ')', size: v[0],
    opts: { blank: true, file: 'live.html', waitFor: '#obStart', scheme: v[1] }, run: async function (page) {
    // First open from Live: Setup, with a way back to Live.
    ok(/^setup\.html\?first=1&from=live/.test(pathOf(page)), 'a fresh phone did not open Setup first: ' + pathOf(page));
    await page.click('#obStart');
    await page.waitForSelector('#f_name');
    ok(await page.locator('#secBoat h2').textContent() === 'Your boat', 'no Your boat section');
    for (var sec of ['#secLimits', '#secRoute', '#secFollow']) ok(await page.$(sec), 'missing ' + sec);
    ok(await page.locator('.ob-step, .msgs, #obType').count() === 0, 'the old questions are still there');
    ok(await page.locator('.ftag.need').count() === 2, 'only name and cruise are marked Needed');
    await still(page, 'typing the boat name', '#f_name', function () { return typeIn(page, 'f_name', 'Goof n Off'); });
    await still(page, 'typing the length', '#f_length', function () { return typeIn(page, 'f_length', '31'); });
    await still(page, 'typing the cruise speed', '#f_cruise', function () { return typeIn(page, 'f_cruise', '26 kt'); });
    await still(page, 'typing the tank', '#f_tank', function () { return typeIn(page, 'f_tank', '215'); });
    await still(page, 'tapping Estimate', '#obEstimate', function () { return page.click('#obEstimate'); });
    ok(await page.inputValue('#f_burn') === '17', 'estimate from 31 ft: ' + await page.inputValue('#f_burn'));
    await still(page, 'typing the burn', '#f_burn', function () { return typeIn(page, 'f_burn', '28'); });
    await still(page, 'tapping Cautious', '#pre_cautious', function () { return page.click('#pre_cautious'); });
    await still(page, 'tapping More seas', '#more_seasFt', function () { return page.click('#more_seasFt'); });
    ok((await page.textContent('#v_seasFt')).trim() === '4 ft', 'stepper: ' + await page.textContent('#v_seasFt'));
    await still(page, 'tapping the north-wind switch', '#obNorth', function () { return page.click('#obNorth'); });
    await still(page, 'picking a route', '#rtWhere', async function () {
      await page.click('#rtWhere'); await page.click('#whereSheet .wt-row[data-id="abaco"]'); await page.click('#wtUse');
    });
    await still(page, 'adding a follower', '#obAdd', function () { return page.click('#obAdd'); });
    var f1 = await page.evaluate(function () { return document.activeElement.id; });
    ok(/^fn_/.test(f1), 'the new follower box is not ready to type in: ' + f1);
    await page.keyboard.type('Haile');
    await still(page, 'adding a second follower', '#obAdd', function () { return page.click('#obAdd'); });
    await page.keyboard.type('Mom');
    await still(page, 'adding a third follower', '#obAdd', function () { return page.click('#obAdd'); });
    await page.keyboard.type('Raul');
    await still(page, 'removing a follower', '.follower:last-child .rm', function () { return page.click('.follower:last-child .rm'); });
    await still(page, 'typing my first name', '#f_captain', function () { return typeIn(page, 'f_captain', 'Nick'); });
    // Save sits at the bottom of the screen the whole time.
    var sv = await page.locator('#obSave').boundingBox(), vh = await page.evaluate(function () { return window.innerHeight; });
    ok(sv && sv.y + sv.height <= vh + 1 && sv.y > vh * 0.5 && sv.height >= 44, 'Save is not kept at the bottom: ' + JSON.stringify(sv) + ' of ' + vh);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'setup7b-filled-' + v[0] + '.png') });
    await page.click('#obSave');
    await page.waitForSelector('#obOpen', { timeout: 5000 });
    var s = await savedSetup(page);
    ok(s.boat.name === 'Goof n Off' && s.boat.length === '31' && s.boat.cruiseKt === 26 && s.boat.tankGal === 215 && s.boat.burnGph === 28 && s.boat.burnEstimate === false && s.boat.captain === 'Nick', 'boat: ' + JSON.stringify(s.boat));
    ok(s.limits.seasFt === 4 && s.limits.windKt === 12 && s.limits.noNorthInStream === false && s.limits.preset === 'custom', 'limits: ' + JSON.stringify(s.limits));
    ok(s.route.id === 'abaco', 'route: ' + JSON.stringify(s.route));
    ok(s.followers.map(function (f) { return f.name; }).join(',') === 'Haile,Mom', 'followers: ' + JSON.stringify(s.followers));
    ok(s.doneAt && s.agreedAt, 'not marked done');
    // My Boat
    await page.goto(page.url().replace(/[^\/]*$/, 'boat.html'), { waitUntil: 'load' }); await page.waitForTimeout(300);
    ok(await page.inputValue('#b_name') === 'Goof n Off' && await page.inputValue('#b_length') === '31' && await page.inputValue('#b_captain') === 'Nick', 'My Boat: ' + await page.inputValue('#b_length'));
    // Plan: boat name, cruise and limits
    await page.goto(page.url().replace(/[^\/]*$/, 'index.html#captain'), { waitUntil: 'load' }); await page.waitForTimeout(500);
    ok((await page.textContent('#boatTitle')).trim() === 'Goof n Off', 'Plan title: ' + await page.textContent('#boatTitle'));
    var how = await page.textContent('#callHow');
    ok(/cruise 26 kt/.test(how) && /seas over 4 ft/.test(how) && /wind over 12 kt/.test(how) && !/north wind/.test(how), 'Plan limits: ' + how);
    // Float plan: followers and cruise
    await page.goto(page.url().replace(/[^\/]*$/, 'float-plan.html#captain'), { waitUntil: 'load' }); await page.waitForTimeout(400);
    ok((await page.textContent('#fpWho')).trim() === 'Haile, Mom', 'float plan followers: ' + await page.textContent('#fpWho'));
    // Live: the captain's first name is filled in
    await page.goto(page.url().replace(/[^\/]*$/, 'live.html'), { waitUntil: 'load' }); await page.waitForTimeout(600);
    ok(/live\.html$/.test(pathOf(page)), 'Live sent back to Setup: ' + pathOf(page));
    ok(await page.inputValue('#capName') === 'Nick', 'Live first name: ' + await page.inputValue('#capName'));
  } });
});

SCENARIOS.push({ name: 'Setup page: problems show beside their boxes; the page scrolls only to the first one', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: { 'cx:beta:setup': { v: 1, boat: {} } } }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  await typeIn(page, 'f_length', '31 feet, 215 gallons');
  await typeIn(page, 'f_tank', '5000');
  await page.evaluate(function () { window.scrollTo(0, document.body.scrollHeight); });
  await page.click('#obSave'); await page.waitForTimeout(400);
  var e = await page.evaluate(function () {
    function t(id) { var x = document.getElementById(id); return x && x.offsetParent ? x.textContent : ''; }
    var f = document.getElementById('f_name').getBoundingClientRect();
    return { name: t('e_name'), length: t('e_length'), cruise: t('e_cruise'), tank: t('e_tank'), burn: t('e_burn'), active: document.activeElement.id,
      top: f.top, bottom: f.bottom, vh: innerHeight, inWrap: document.getElementById('e_length').parentNode.id, msg: document.getElementById('obMsg').textContent };
  });
  ok(e.name && e.cruise && /one number/i.test(e.length) && /10 to 2000/.test(e.tank) && !e.burn, 'errors: ' + JSON.stringify(e));
  ok(e.inWrap === 'w_length', 'the length problem is not beside the length box');
  ok(e.active === 'f_name' && e.top >= 0 && e.bottom <= e.vh, 'did not go to the first problem (boat name): ' + JSON.stringify(e));
  ok(/4 boxes/.test(e.msg), 'summary by Save: ' + e.msg);
  ok(await page.getAttribute('#f_length', 'aria-invalid') === 'true', 'length not marked for screen readers');
  var s = await savedSetup(page);
  ok(!s.doneAt && !s.boat.length && !s.boat.tankGal, 'saved with problems: ' + JSON.stringify(s));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'setup7b-errors.png') });
  // Fixing a box clears its problem in place, with no jump.
  await still(page, 'fixing the name', '#f_name', function () { return typeIn(page, 'f_name', 'Sea Breeze'); });
  ok(!(await page.isVisible('#e_name')), 'name problem still shown after typing');
  ok(await page.isVisible('#e_cruise'), 'other problems cleared too early');
} });

SCENARIOS.push({ name: 'Setup page: Skip for now goes to the plan, or to Live when Setup was opened from Live', size: 'phone',
  opts: { blank: true, file: 'index.html', query: '#captain', waitFor: '#obSkip', forecast: true }, run: async function (page) {
  ok(/^setup\.html\?first=1$/.test(pathOf(page)), 'Plan did not offer Setup first: ' + pathOf(page));
  ok(/index\.html#captain$/.test(await page.getAttribute('#obSkip', 'href')), 'skip from Plan');
  await page.click('#obSkip'); await page.waitForTimeout(600);
  ok(/^index\.html#captain$/.test(pathOf(page)), 'skip did not open the plan: ' + pathOf(page));
  await page.goto(page.url().replace(/[^\/]*$/, 'setup.html?first=1&from=live'), { waitUntil: 'load' });
  ok(/^live\.html$/.test(await page.getAttribute('#obSkip', 'href')), 'skip from Live');
  ok(/Live/.test(await page.textContent('#obSkip')), 'skip words');
  await page.click('#obSkip'); await page.waitForTimeout(700);
  ok(/^live\.html$/.test(pathOf(page)), 'skip did not open Live (or Live sent it back): ' + pathOf(page));
} });

SCENARIOS.push({ name: 'Setup page: a friend\u2019s setup is pre-filled and marked; a backup fills the page; the map round trip keeps what was typed', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', seed: MYROUTE, waitFor: '#obStart' }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  ok(await page.isVisible('#obFriend'), 'no friend note');
  ok(await page.inputValue('#f_length') === '30' && await page.inputValue('#f_cruise') === '26' && await page.inputValue('#f_tank') === '300' && await page.inputValue('#f_burn') === '30', 'friend values not filled');
  ok(await page.locator('#w_length .ftag.friend, #w_cruise .ftag.friend').count() === 2, 'friend values not marked');
  ok(await page.locator('#hLimits .ftag.friend').count() === 1 && await page.locator('#hRoute .ftag.friend').count() === 1, 'limits and route not marked');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'setup7b-friend.png') });
  await typeIn(page, 'f_name', 'Keep me');
  await page.locator('#rtWhere').scrollIntoViewIfNeeded();
  var y0 = await scrollYNow(page);
  await obDraw(page);
  await page.click('.ob-back'); await page.waitForSelector('#f_name');
  ok(await page.inputValue('#f_name') === 'Keep me', 'the map lost the boat name');
  ok(Math.abs(await scrollYNow(page) - y0) <= 2, 'did not come back to the same place');
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  var s = await savedSetup(page);
  ok(s.boat.name === 'Keep me' && s.prefilled == null && s.boat.type === 'Center console' && s.boat.engines === 'twin outboards', 'after save: ' + JSON.stringify(s));
  // A restored backup (share.js #b=) is what the page shows next time.
  await page.evaluate(function () {
    localStorage.setItem('cx:beta:setup', JSON.stringify({ v: 1, boat: { name: 'Backup boat', cruiseKt: 30, tankGal: 400 }, limits: { preset: 'experienced', seasFt: 5, windKt: 18, noNorthInStream: true }, followers: [{ name: 'Sam', phone: '' }] }));
  });
  await page.goto(page.url().replace(/[^\/]*$/, 'setup.html'), { waitUntil: 'load' });
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  ok(await page.inputValue('#f_name') === 'Backup boat' && await page.inputValue('#f_cruise') === '30' && (await page.textContent('#v_seasFt')).trim() === '5 ft' && await page.inputValue('.follower input') === 'Sam', 'backup not shown');
  ok(await page.locator('.ftag.friend').count() === 0, 'a backup is marked as a friend\u2019s');
} });

// Review fixes (Dec 18): the Save bar never hides the box being typed in.
SCENARIOS.push({ name: 'Setup page: a focused box never sits behind the Save bar (390x450 and 390x844; Enter, Tab and a tap)', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: { 'cx:beta:setup': { v: 1, boat: {}, followers: [{ name: 'Haile', phone: '' }, { name: 'Mom', phone: '' }] } } }, run: async function (page) {
  async function where(page) {
    return page.evaluate(function () {
      var a = document.activeElement, r = a.getBoundingClientRect(), f = document.querySelector('.ob-foot').getBoundingClientRect();
      return { id: a.id, bottom: Math.round(r.bottom), top: Math.round(r.top), foot: Math.round(f.top) };
    });
  }
  for (var hgt of [450, 844]) {
    await page.setViewportSize({ width: 390, height: hgt });
    await page.goto(page.url().replace(/[^\/]*$/, 'setup.html'), { waitUntil: 'load' });
    await page.click('#obStart'); await page.waitForSelector('#f_name');
    // Boxes on show (the boat type box is hidden until Something else, Batch 12b).
    var ids = await page.evaluate(function () { return Array.prototype.filter.call(document.querySelectorAll('.obform main input[type=text]'), function (e) { return !e.hidden; }).map(function (e) { return e.id; }); });
    ok(ids.length >= 8, 'boxes: ' + ids.join(','));
    // Enter moves to the next box, which comes out from behind the bar.
    await page.focus('#f_name');
    for (var i = 1; i < ids.length; i++) {
      await page.keyboard.press('Enter'); await page.waitForTimeout(80);
      var w = await where(page);
      ok(w.id === ids[i], hgt + ': Enter went to ' + w.id + ', not ' + ids[i]);
      ok(w.bottom <= w.foot && w.top >= 0, hgt + ': ' + w.id + ' is behind the Save bar after Enter: ' + JSON.stringify(w));
    }
    // Tab, the same.
    await page.evaluate(function () { window.scrollTo(0, 0); });
    await page.focus('#f_name');
    for (var t = 0; t < 12; t++) {
      await page.keyboard.press('Tab'); await page.waitForTimeout(80);
      var x = await where(page);
      if (!x.id || /^ob(Save)$/.test(x.id)) continue;
      ok(x.bottom <= x.foot, hgt + ': ' + x.id + ' is behind the Save bar after Tab: ' + JSON.stringify(x));
    }
    // A tap on a box half under the bar: it moves up above the bar.
    await page.evaluate(function () {
      var e = document.getElementById('f_tank'), f = document.querySelector('.ob-foot').getBoundingClientRect();
      if (document.activeElement) document.activeElement.blur();   // (the Tab walk above may have ended on it)
      window.scrollBy(0, e.getBoundingClientRect().top - (f.top - 20));
      e.focus({ preventScroll: true });
    });
    await page.waitForTimeout(150);
    var tp = await where(page);
    ok(tp.id === 'f_tank' && tp.bottom <= tp.foot, hgt + ': the tapped box stayed behind the Save bar: ' + JSON.stringify(tp));
  }
} });

// Review fixes (Dec 18): typing is kept on Back and a reload; leaving asks only when something changed;
// a renamed follower's saved phone number is dropped; the first agreement time is kept.
var SAVED7 = { 'cx:beta:setup': { v: 1, boat: { name: 'Goof n Off', cruiseKt: 26 }, limits: { preset: 'standard', seasFt: 4, windKt: 15, noNorthInStream: true },
  route: { id: 'abaco' }, followers: [{ name: 'Haile', phone: '5550100' }, { name: 'Mom', phone: '5550111' }], agreedAt: 1700000000000, doneAt: 1700000000001, savedAt: 1700000000002 } };
SCENARIOS.push({ name: 'Setup page: unsaved typing survives Back and a reload; leaving asks only when something changed; a renamed follower loses the saved number', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: SAVED7 }, run: async function (page) {
  var asked = 0, answer = 'dismiss';
  page.on('dialog', function (d) { asked++; ok(/Leave without saving\?/.test(d.message()), 'dialog: ' + d.message()); d[answer](); });
  var setupUrl = page.url().replace(/[^\/]*$/, 'setup.html');
  // Nothing changed: Back, then Menu leaves without asking.
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  await page.click('.ob-back'); await page.click('.welcome .exit'); await page.waitForTimeout(400);
  ok(asked === 0 && /menu\.html$/.test(pathOf(page)), 'asked with nothing changed, or did not leave: ' + asked + ' ' + pathOf(page));
  // Back keeps what was typed.
  await page.goto(setupUrl, { waitUntil: 'load' });
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  await typeIn(page, 'f_name', 'Typed');
  await page.click('.ob-back'); await page.click('#obStart');
  ok(await page.inputValue('#f_name') === 'Typed', 'Back lost the typing: ' + await page.inputValue('#f_name'));
  // A reload (iOS can reload a tab in the background) keeps it too, with a note.
  await page.reload({ waitUntil: 'load' });
  ok(/Carry on/.test(await page.textContent('#obStart')), 'welcome button after reload: ' + await page.textContent('#obStart'));
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  ok(await page.inputValue('#f_name') === 'Typed' && await page.isVisible('#obDraft'), 'the reload lost the typing');
  // Leaving now asks; Cancel stays.
  await page.click('.ob-back'); await page.click('.welcome .exit'); await page.waitForTimeout(300);
  ok(asked === 1 && /setup\.html$/.test(pathOf(page)), 'did not ask, or left on Cancel: ' + asked + ' ' + pathOf(page));
  // OK leaves and drops the typing.
  answer = 'accept';
  await page.click('.welcome .exit'); await page.waitForTimeout(400);
  ok(asked === 2 && /menu\.html$/.test(pathOf(page)), 'did not leave on OK: ' + pathOf(page));
  await page.goto(setupUrl, { waitUntil: 'load' });
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  ok(await page.inputValue('#f_name') === 'Goof n Off' && !(await page.isVisible('#obDraft')), 'typing came back after leaving without saving');
  // Rename Haile: her saved number is dropped; Mom's stays.
  await typeIn(page, 'fn_0', 'Sam');
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  var s = await savedSetup(page);
  ok(JSON.stringify(s.followers) === JSON.stringify([{ name: 'Sam', phone: '' }, { name: 'Mom', phone: '5550111' }]), 'followers: ' + JSON.stringify(s.followers));
  ok(s.agreedAt === 1700000000000, 'the first agreement time changed: ' + s.agreedAt);
  ok(await page.evaluate(function () { return sessionStorage.getItem('cx:beta:setupDraft'); }) === null, 'the draft was not cleared on Save');
} });

// Review fixes (Dec 18): only what a friend's link carried is marked; half-foot limits; Use my route waits for Save.
SCENARIOS.push({ name: 'Setup page: a friend\u2019s link marks only what it carried; 4.5 ft stays 4.5; Use my route waits for Save', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: { 'cx:beta:setup': { v: 1, prefilled: 'friend', prefilledKeys: ['cruise', 'limits'],
    boat: { length: '30', cruiseKt: 26, tankGal: 300 }, limits: { seasFt: 4.5, windKt: 15, noNorthInStream: true }, route: { id: 'abaco' },
    myRoute: { name: 'My route', points: [{ name: 'Start', lat: 26.77, lon: -80.03 }, { name: 'End', lat: 26.77, lon: -77.33 }] } } } }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  ok(await page.locator('#w_cruise .ftag.friend').count() === 1, 'cruise not marked');
  ok(await page.locator('#w_length .ftag.friend, #w_tank .ftag.friend').count() === 0, 'boxes the link did not carry are marked');
  ok(await page.locator('#hLimits .ftag.friend').count() === 1 && await page.locator('#hRoute .ftag.friend').count() === 0, 'limits or route marks');
  ok((await page.textContent('#v_seasFt')).trim() === '4.5 ft', 'seas: ' + await page.textContent('#v_seasFt'));
  ok(await page.getAttribute('#pre_standard', 'aria-pressed') === 'false', 'a preset is shown for 4.5 ft');
  // Error lines: the "!" is not read out.
  await page.click('#obSave'); await page.waitForTimeout(300);
  ok(await page.locator('#e_name .bang[aria-hidden=true]').count() === 1, 'the ! is read aloud');
  await typeIn(page, 'f_name', 'Friend boat');
  // Routes step 4: the friend's route is in My routes (moved there as "mine"); picking it waits for Save.
  await page.click('#rtWhere'); await page.click('#whereSheet .wt-row[data-id="mine"]'); await page.click('#wtUse');
  await page.waitForFunction(function () { return /My route/.test(document.getElementById('rtWhere').textContent); });
  var s = await savedSetup(page);
  ok(s.route.id === 'abaco', 'Use my route saved before Save: ' + JSON.stringify(s.route));
  ok(await page.inputValue('#f_name') === 'Friend boat', 'the map lost the name');
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  s = await savedSetup(page);
  ok(s.route.id === 'mine' && s.myRoute.points.length === 2 && s.limits.seasFt === 4.5 && s.prefilled == null && s.prefilledKeys == null, 'after Save: ' + JSON.stringify({ r: s.route, l: s.limits, p: s.prefilledKeys }));
} });

SCENARIOS.push({ name: 'Setup page: opening a friend\u2019s link records what it carried (share.js), and Setup marks only those', size: 'phone',
  opts: { noTrip: true, file: 'share.html', waitFor: '#shareBtn' }, run: async function (page) {
  var link = await page.evaluate(function () {
    return location.pathname + '#s=' + window.CXShare.encode({ v: 1, k: 's', boat: { cruiseKt: 24, tankGal: 250 }, limits: { preset: 'custom', seasFt: 4.5, windKt: 16, noNorthInStream: true } });
  });
  await page.goto(page.url().replace(/\/beta\/.*$/, '') + link, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.click('#openUse'); await page.waitForTimeout(300);
  var s = await savedSetup(page);
  ok(JSON.stringify(s.prefilledKeys) === JSON.stringify(['cruise', 'tank', 'limits']) && s.prefilled === 'friend', 'recorded: ' + JSON.stringify(s));
  await page.goto(page.url().replace(/[^\/]*$/, 'setup.html'), { waitUntil: 'load' });
  await page.click('#obStart'); await page.waitForSelector('#f_name');
  ok(await page.locator('#w_cruise .ftag.friend, #w_tank .ftag.friend').count() === 2 && await page.locator('#w_length .ftag.friend, #w_burn .ftag.friend, #hRoute .ftag.friend').count() === 0, 'marks');
  ok((await page.textContent('#v_seasFt')).trim() === '4.5 ft', 'seas: ' + await page.textContent('#v_seasFt'));
} });

// Screenshots for RJ: the page in each look, and at 200 % text.
[['phone', 'light'], ['phone', 'dark'], ['phone', 'night'], ['text200', 'light']].forEach(function (v) {
  SCENARIOS.push({ name: 'Setup page: shots (' + v[0] + ', ' + v[1] + ')', size: v[0],
    opts: { noTrip: true, file: 'setup.html', seed: MYROUTE, waitFor: '#obStart', look: v[1], scheme: v[1] === 'light' ? 'light' : 'dark' }, run: async function (page) {
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'setup7b-welcome-' + v[0] + '-' + v[1] + '.png') });
    await page.click('#obStart'); await page.waitForSelector('#f_name'); await page.waitForTimeout(300);
    var small = await page.evaluate(function () {
      return Array.prototype.filter.call(document.querySelectorAll('.obform button, .obform input, .obform a'), function (b) {
        var r = b.getBoundingClientRect(); return r.width && r.height < 43.5 && !b.closest('.ob-card.ob-help, .nfn, .ob-help') && b.type !== 'file';
      }).map(function (b) { return (b.id || b.className || b.tagName) + ':' + Math.round(b.getBoundingClientRect().height); });
    });
    ok(!small.length, 'tap targets under 44 px: ' + small.join(', '));
    var over = await page.evaluate(function () { return document.documentElement.scrollWidth - innerWidth; });
    ok(over <= 1, 'the page is wider than the screen by ' + over + ' px');
    if (SHOTS) {
      await page.screenshot({ path: path.join(SHOTS, 'setup7b-page-' + v[0] + '-' + v[1] + '.png') });
      await page.screenshot({ path: path.join(SHOTS, 'setup7b-page-' + v[0] + '-' + v[1] + '-full.png'), fullPage: true });
    }
  } });
});

// ======================= Describe your boat (Batch 14) =======================
// One typed line fills the EMPTY boat boxes on the one-page Setup (describe-boat.js, no AI, no network),
// marks each "Check this", leaves what the captain typed, and is kept on Back and a reload until Save.
var DESCRIBE = '31 ft Contender, twin 300s, 215 gal, cruise 30 kt';
async function describeState(page) {
  return page.evaluate(function () {
    function val(k) { return document.getElementById('f_' + k).value; }
    function marked(k) { var c = document.getElementById('c_' + k); return !!(c && !c.hidden && c.offsetParent); }
    var o = { msg: document.getElementById('obFillMsg').textContent, text: document.getElementById('obDescribe').value, est: !!document.getElementById('obFillEst') };
    ['name', 'length', 'cruise', 'tank', 'burn'].forEach(function (k) { o[k] = val(k); o['m_' + k] = marked(k); });
    return o;
  });
}
SCENARIOS.push({ name: 'Describe your boat: Fill fills only the empty boxes and marks them; a typed box is left alone; Back and a reload keep it; Save keeps engines', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: { 'cx:beta:setup': { v: 1, boat: {} } } }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#obDescribe');
  // The card is at the top of Your boat, above the Boat name box.
  ok(await page.evaluate(function () {
    var c = document.getElementById('obDescribeCard'), n = document.getElementById('w_name');
    return c.closest('#secBoat') && (c.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING);
  }), 'the card is not at the top of Your boat');
  ok(await page.getAttribute('#obDescribe', 'maxlength') === '300', 'max 300 characters');
  await typeIn(page, 'f_tank', '300');                       // the captain typed this one
  await typeIn(page, 'obDescribe', DESCRIBE);
  await still(page, 'tapping Fill my boxes', '#obFill', function () { return page.click('#obFill'); });
  var d = await describeState(page);
  ok(d.length === '31' && d.cruise === '30' && d.name === '' && d.burn === '', 'filled: ' + JSON.stringify(d));
  ok(d.tank === '300', 'overwrote the tank the captain typed: ' + d.tank);
  ok(d.m_length && d.m_cruise && !d.m_tank && !d.m_name && !d.m_burn, 'marks: ' + JSON.stringify(d));
  ok(/Filled: Length 31 ft, Cruise speed 30 kt\./.test(d.msg), 'filled line: ' + d.msg);
  ok(/I left Fuel tank as you typed it/.test(d.msg) && /engines \u201ctwin 300s\u201d/.test(d.msg) && /Contender \(the make\?/.test(d.msg), 'line: ' + d.msg);
  ok(d.est && await page.isVisible('#obFillEst'), 'no estimate offer with the burn empty');
  var nothing = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:setup')); });
  ok(!nothing.boat.length && !nothing.doneAt, 'Fill saved something: ' + JSON.stringify(nothing));
  // Back, then a reload: boxes, marks and the typed line come back.
  await page.click('.ob-back'); await page.click('#obStart'); await page.waitForSelector('#obDescribe');
  d = await describeState(page);
  ok(d.length === '31' && d.cruise === '30' && d.tank === '300' && d.m_length && d.m_cruise && d.text === DESCRIBE, 'Back lost it: ' + JSON.stringify(d));
  await page.reload({ waitUntil: 'load' }); await page.click('#obStart'); await page.waitForSelector('#obDescribe');
  d = await describeState(page);
  ok(d.length === '31' && d.cruise === '30' && d.tank === '300' && d.m_length && d.m_cruise && !d.m_tank && d.text === DESCRIBE, 'the reload lost it: ' + JSON.stringify(d));
  // Editing a filled box clears its mark.
  await still(page, 'changing the cruise speed', '#f_cruise', function () { return typeIn(page, 'f_cruise', '28'); });
  ok(!(await describeState(page)).m_cruise, 'the mark stayed after an edit');
  // Fill again: the edited box stays as typed.
  await page.click('#obFill');
  d = await describeState(page);
  ok(d.cruise === '28' && /I left .*Cruise speed/.test(d.msg), 'a second Fill changed a typed box: ' + JSON.stringify(d));
  await still(page, 'tapping the estimate offer', '#obFillEst', function () { return page.click('#obFillEst'); });
  ok(await page.inputValue('#f_burn') === '17' && !(await page.$('#obFillEst')), 'estimate: ' + await page.inputValue('#f_burn'));
  await typeIn(page, 'f_name', 'Reel Time');
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  var s = await savedSetup(page);
  ok(s.boat.name === 'Reel Time' && s.boat.length === '31' && s.boat.cruiseKt === 28 && s.boat.tankGal === 300 && s.boat.burnGph === 17 && s.boat.burnEstimate === true, 'saved boat: ' + JSON.stringify(s.boat));
  ok(s.boat.engines === 'twin 300s' && s.boat.type === undefined, 'engines/type: ' + JSON.stringify(s.boat));
  ok(await page.evaluate(function () { return sessionStorage.getItem('cx:beta:setupDraft'); }) === null, 'the draft was not cleared on Save');
} });
SCENARIOS.push({ name: 'Describe your boat: a line with nothing to copy fills nothing and says why; Enter in the box fills', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: { 'cx:beta:setup': { v: 1, boat: {} } } }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#obDescribe');
  await typeIn(page, 'obDescribe', 'a big boat, lots of gas, cruise 30');
  await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  var d = await describeState(page);
  ok(!d.length && !d.cruise && !d.tank && !d.name && !d.burn, 'filled something: ' + JSON.stringify(d));
  ok(/couldn\u2019t find anything/.test(d.msg) && /cruise 30 \(no unit \u2014 knots or mph\?\)/.test(d.msg), 'line: ' + d.msg);
  ok(!d.est, 'offered an estimate with no length');
  ok(d.text.indexOf('\n') < 0, 'Enter added a new line');
} });
// Phone and iPad, each look: tap targets, no sideways scroll; shots of the card before and after (phone, Dark for RJ).
[['phone', 'dark'], ['phone', 'night'], ['phone', 'light'], ['ipad', 'dark'], ['text200', 'light']].forEach(function (v) {
  SCENARIOS.push({ name: 'Describe your boat: layout and shots (' + v[0] + ', ' + v[1] + ')', size: v[0],
    opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', look: v[1], scheme: v[1] === 'light' ? 'light' : 'dark', seed: { 'cx:beta:setup': { v: 1, boat: {} } } }, run: async function (page) {
    ok(/friend\u2019s setup link\? Open it to fill everything at once\./.test(await page.textContent('#obFriendTip')), 'welcome friend line');
    await page.click('#obStart'); await page.waitForSelector('#obDescribe');
    async function shot(name) {
      if (!SHOTS) return;
      await page.$eval('#obDescribeCard', function (e) { e.scrollIntoView({ block: 'start' }); }); await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOTS, 'describe-' + name + '-' + v[0] + '-' + v[1] + '.png') });
    }
    await shot('before');
    await page.fill('#obDescribe', DESCRIBE);
    await page.click('#obFill'); await page.waitForSelector('#obFillEst');
    await shot('after');
    var small = await page.evaluate(function () {
      return ['obFill', 'obFillEst', 'obEstimate', 'obDescribe'].map(function (id) { var r = document.getElementById(id).getBoundingClientRect(); return { id: id, h: r.height, w: r.width }; })
        .filter(function (x) { return x.h < 44; });
    });
    ok(!small.length, 'under 44 px: ' + JSON.stringify(small));
    var over = await page.evaluate(function () { return document.documentElement.scrollWidth - innerWidth; });
    ok(over <= 1, 'wider than the screen by ' + over + ' px');
  } });
});

// ======================= Show me around (Batch 6) =======================
// tour.html: 5 cards, opened only from Menu > Show me around; Done and Skip go back to Menu;
// it saves nothing and never opens by itself (not after Setup); the family page never loads it.
function pathOf(page) { var u = new URL(page.url()); return u.pathname.replace(/^.*\/beta\//, '') + u.search + u.hash; }
async function tourCard(page) {
  return page.evaluate(function () {
    var h = document.querySelector('#tourCard h1');
    return { title: h ? h.textContent : null, count: document.getElementById('tourCount').textContent,
      next: document.getElementById('tourNext').textContent, back: !document.getElementById('tourBack').hidden };
  });
}
var TOUR_TITLES = ['Plan: should you go?', 'Best day and more detail', 'Live: start a trip', 'During a trip', 'Family follow along'];
SCENARIOS.push({ name: 'Tour: Menu → Show me around opens it; swipe moves; Done and Skip go back to Menu', size: 'phone',
  opts: { noTrip: true, file: 'menu.html', waitFor: '#menuTour' }, run: async function (page) {
  var r = await page.evaluate(function () { var a = document.getElementById('menuTour'); return { h: a.getBoundingClientRect().height, t: a.textContent }; });
  ok(r.h >= 44 && /Show me around/.test(r.t), 'Menu row: ' + JSON.stringify(r));
  await page.click('#menuTour');
  await page.waitForSelector('#tourCard h1', { timeout: 5000 });
  ok(pathOf(page) === 'tour.html', 'went to ' + pathOf(page));
  // A swipe to the left moves to the next card.
  await page.evaluate(function () {
    var el = document.getElementById('tour');
    function t(type, x) { var tp = new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 });
      el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [tp], changedTouches: [tp], bubbles: true })); }
    t('touchstart', 300); t('touchend', 120);
  });
  ok((await tourCard(page)).title === TOUR_TITLES[1], 'swipe left did not move on');
  await page.click('#tourSkip');
  await page.waitForURL(/\/menu\.html$/, { timeout: 5000 });
  // Back, not a second Menu: the Back arrow then leaves the app's Menu, not Menu → Menu.
  var idx = function () { return page.evaluate(function () { return navigation.currentEntry.index; }); };
  ok(await idx() === 0, 'Skip left a Menu → Menu history (entry ' + await idx() + ')');
  await page.click('#menuTour');
  await page.waitForSelector('#tourCard h1');
  for (var i = 0; i < 5; i++) await page.click('#tourNext');
  await page.waitForURL(/\/menu\.html$/, { timeout: 5000 });
  ok(await idx() === 0, 'Done left a Menu → Menu history (entry ' + await idx() + ')');
} });
SCENARIOS.push({ name: 'Tour: opened straight from a link (not from Menu), Done goes to Menu in place', size: 'phone',
  opts: { noTrip: true, file: 'tour.html', waitFor: '#tourCard h1' }, run: async function (page) {
  await page.click('#tourSkip');
  await page.waitForURL(/\/menu\.html$/, { timeout: 5000 });
  ok(await page.evaluate(function () { return navigation.currentEntry.index; }) === 0, 'tour left in the history');
} });
SCENARIOS.push({ name: 'Tour: all 5 cards in order with Next and Back; the last has the Planning aid line; nothing saved on the phone', size: 'phone',
  opts: { noTrip: true, file: 'tour.html', waitFor: '#tourCard h1' }, run: async function (page) {
  var before = await page.evaluate(function () { return Object.keys(localStorage).sort().join(','); });
  for (var i = 0; i < 5; i++) {
    var c = await tourCard(page);
    ok(c.title === TOUR_TITLES[i], 'card ' + (i + 1) + ': ' + c.title);
    ok(c.count === 'Step ' + (i + 1) + ' of 5', c.count);
    ok(c.back === (i > 0), 'card ' + (i + 1) + ' Back shown: ' + c.back);
    ok(c.next === (i === 4 ? 'Done' : 'Next'), 'card ' + (i + 1) + ' button: ' + c.next);
    if (i < 4) { await page.click('#tourNext'); await page.waitForTimeout(80); }
  }
  ok(/Planning aid, not for navigation\. The captain decides\./.test(await page.textContent('#tourCard')), 'card 5 has no Planning aid line');
  await page.click('#tourBack'); await page.waitForTimeout(80);
  ok((await tourCard(page)).title === TOUR_TITLES[3], 'Back did not go to card 4');
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(60);
  ok((await tourCard(page)).title === TOUR_TITLES[2], 'ArrowLeft did not go back');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60);
  ok((await tourCard(page)).title === TOUR_TITLES[3], 'ArrowRight did not move on');
  var after = await page.evaluate(function () { return Object.keys(localStorage).sort().join(','); });
  ok(before === after, 'saved on the phone: ' + after + ' (before: ' + before + ')');
  ok(!/tour/i.test(after), 'a tour key was saved: ' + after);
} });
SCENARIOS.push({ name: 'Tour: never opens by itself (Setup and Plan do not link to it); the family page never loads it', size: 'phone',
  opts: { noTrip: true, file: 'menu.html', waitFor: '#menuTour' }, run: async function (page) {
  ['setup.html', 'js/onboard.js', 'js/first-open.js', 'js/plan.js', 'js/boot.js', 'family.html', 'js/family.js'].forEach(function (f) {
    ok(!/tour\.(html|js)|Show me around|tourSeen|tourNote/.test(fs.readFileSync(path.join(ROOT, 'beta', f), 'utf8')), f + ' mentions the tour');
  });
} });
// Every card fits: heading, Skip, Back and Next on screen and 44 px or taller, no sideways scroll,
// text 14 px or more; light and dark; 390 x 844 shots of each card.
[['phone', 'light'], ['phone', 'dark'], ['phoneToolbars', 'light'], ['phoneToolbars', 'dark'], ['text200', 'light'], ['text200', 'dark'], ['small', 'light'], ['ipad', 'light']].forEach(function (v) {
  SCENARIOS.push({ name: 'Tour: every card fits with its buttons showing (' + v[1] + ')', size: v[0],
    opts: { noTrip: true, file: 'tour.html', waitFor: '#tourCard h1', scheme: v[1] }, run: async function (page) {
    for (var i = 0; i < 5; i++) {
      var r = await page.evaluate(function () {
        var vw = innerWidth, vh = innerHeight, out = { sideways: document.documentElement.scrollWidth > vw + 1, small: [] };
        ['#tourCard h1', '#tourSkip', '#tourBack', '#tourNext', '.tnfn'].forEach(function (sel) {
          var e = document.querySelector(sel);
          if (!e || e.hidden) return;
          var b = e.getBoundingClientRect();
          out[sel] = { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height, inView: b.top >= -0.5 && b.bottom <= vh + 0.5 && b.left >= -0.5 && b.right <= vw + 0.5 };
        });
        document.querySelectorAll('#tour *').forEach(function (e) {
          if (!e.childNodes.length || !Array.prototype.some.call(e.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); })) return;
          var fs = parseFloat(getComputedStyle(e).fontSize);
          if (fs < 14 && !e.closest('.preview')) out.small.push(e.tagName + ' ' + fs);
        });
        out.focusRing = getComputedStyle(document.getElementById('tourNext')).minHeight;
        return out;
      });
      ok(!r.sideways, 'card ' + (i + 1) + ' scrolls sideways');
      ok(!r.small.length, 'card ' + (i + 1) + ' text under 14 px: ' + r.small.join(', '));
      ['#tourCard h1', '#tourSkip', '#tourNext', '.tnfn'].concat(i ? ['#tourBack'] : []).forEach(function (sel) {
        ok(r[sel] && r[sel].inView, 'card ' + (i + 1) + ': ' + sel + ' not fully on screen ' + JSON.stringify(r[sel]));
        if (sel !== '#tourCard h1' && sel !== '.tnfn') ok(r[sel].h >= 44, 'card ' + (i + 1) + ': ' + sel + ' is ' + px(r[sel].h) + ' tall');
      });
      if (SHOTS && this.size === 'phone') await page.screenshot({ path: path.join(SHOTS, 'tour-card' + (i + 1) + '-' + v[1] + '.png') });
      if (SHOTS && this.size !== 'phone') await page.screenshot({ path: path.join(SHOTS, 'tour-' + this.size + '-card' + (i + 1) + '-' + v[1] + '.png') });
      if (i < 4) { await page.click('#tourNext'); await page.waitForTimeout(300); }
    }
  } });
});
// When the words scroll inside the card, a "More below" cue shows until the end of the scroll.
SCENARIOS.push({ name: 'Tour: 200 % text: "More below" cue shows while the card scrolls, hides at the end, and is absent when nothing scrolls', size: 'text200',
  opts: { noTrip: true, file: 'tour.html', waitFor: '#tourCard h1' }, run: async function (page) {
  var sawScroll = false;
  for (var i = 0; i < 5; i++) {
    var r = await page.evaluate(function () {
      var c = document.getElementById('tourCard'), m = document.getElementById('tourMore');
      var vis = function () { return !!m && !m.hidden && getComputedStyle(m).display !== 'none' && m.getClientRects().length > 0; };
      var out = { scrolls: c.scrollHeight > c.clientHeight + 1, top: vis(), h: m ? m.getBoundingClientRect().height : 0, txt: m ? m.textContent : '' };
      var cs = getComputedStyle(c), cr = c.getBoundingClientRect(), mr = m.getBoundingClientRect(), art = c.querySelector('.tart');
      out.pill = { textBottom: cr.bottom - parseFloat(cs.borderBottomWidth) - parseFloat(cs.paddingBottom), cardRight: cr.right, top: mr.top, right: mr.right, h: mr.height,
        art: !!art && getComputedStyle(art).display !== 'none' };
      c.scrollTop = c.scrollHeight; c.dispatchEvent(new Event('scroll'));
      out.end = vis();
      return out;
    });
    await page.waitForTimeout(60);
    var pill = r.pill;
    ok(!pill.art, 'card ' + (i + 1) + ': the drawing shows at 200 % text');
    if (r.top) {
      ok(pill.top >= pill.textBottom - 0.5, 'card ' + (i + 1) + ': "More below" sits on the words ' + JSON.stringify(pill));
      ok(pill.h <= 26 && pill.right >= pill.cardRight - 24, 'card ' + (i + 1) + ': "More below" too big or not at the edge ' + JSON.stringify(pill));
    }
    if (r.scrolls) {
      sawScroll = true;
      ok(r.top, 'card ' + (i + 1) + ': scrolls but no "More below" cue');
      ok(/More below/.test(r.txt), 'cue wording: ' + r.txt);
      ok(!r.end, 'card ' + (i + 1) + ': cue still showing at the end of the scroll');
    } else ok(!r.top, 'card ' + (i + 1) + ': cue shows though nothing scrolls');
    if (i < 4) { await page.click('#tourNext'); await page.waitForTimeout(100); }
  }
  ok(sawScroll, 'no card scrolled at 200 % text, so the cue was never checked');
} });
SCENARIOS.push({ name: 'Tour: reduced motion: cards change with no slide', size: 'phone',
  opts: { noTrip: true, file: 'tour.html', waitFor: '#tourCard h1' }, run: async function (page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#tourCard h1');
  await page.click('#tourNext');
  var a = await page.evaluate(function () { return getComputedStyle(document.getElementById('tourCard')).animationName; });
  ok(a === 'none', 'animation: ' + a);
  var live = await page.getAttribute('#tourCard', 'aria-live');
  ok(live === 'polite', 'card aria-live: ' + live);
} });

// ======================= One-at-a-time tips (Batch 6) =======================
// tips.js: one tip with an arrow at the real button the first time on each place,
// "Got it", never two in one visit, never during an overdue notice, never on the
// tracking page or in a panel over Live. These open a fresh phone (freshTips).
var TIP_TEXT = {};
require('../js/tips.js').LIST.forEach(function (t) { TIP_TEXT[t.id] = t.text; });
// The seeded trips are practice trips: the Family tip points at the practice message (Batch 15).
var TIP_PRACTICE = require('../js/tips.js').LIST.filter(function (t) { return t.id === 'family-link'; })[0].practice.text;
function tipInfo(page, targetSel) {
  return page.evaluate(function (targetSel) {
    var tips = document.querySelectorAll('.cxtip');
    var out = { n: tips.length, saved: localStorage.getItem('cx:beta:tipsSeen') };
    if (!tips.length) return out;
    var t = tips[0], r = t.getBoundingClientRect(), a = t.querySelector('.cxarrow').getBoundingClientRect();
    var g = t.querySelector('.cxgot'), gr = g.getBoundingClientRect();
    var tg = targetSel ? document.querySelector(targetSel) : null, tr = tg ? tg.getBoundingClientRect() : null;
    var tab = document.querySelector('nav.tabbar'), tabTop = tab ? tab.getBoundingClientRect().top : innerHeight;
    var tb = document.getElementById('thumbBar'), tbr = tb && tb.getClientRects().length ? tb.getBoundingClientRect() : null;
    out.id = t.getAttribute('data-tip'); out.text = t.querySelector('p').textContent; out.role = t.getAttribute('role');
    out.up = t.classList.contains('up');
    out.tip = { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    out.arrowX = a.left + a.width / 2; out.arrowY = a.top + a.height / 2;
    out.target = tr && { top: tr.top, bottom: tr.bottom, left: tr.left, right: tr.right };
    out.gotH = gr.height; out.gotW = gr.width; out.gotText = g.textContent;
    out.focusGot = document.activeElement === g;
    out.font = Math.min(parseFloat(getComputedStyle(t.querySelector('p')).fontSize), parseFloat(getComputedStyle(g).fontSize));
    out.vw = innerWidth; out.vh = innerHeight; out.tabTop = tabTop;
    out.thumb = tbr && { top: tbr.top, bottom: tbr.bottom };
    out.sideways = document.documentElement.scrollWidth > innerWidth + 1;
    return out;
  }, targetSel);
}
async function waitTip(page, ms) {
  await page.waitForSelector('.cxtip', { timeout: ms || 5000 });
  await page.waitForTimeout(150);
}
// The tip is on screen, above the bars, its arrow at the target, Got it 44 px, text 14 px+.
function tipPlaced(t, id, opts) {
  opts = opts || {};
  ok(t.n === 1, t.n + ' tips showing');
  ok(t.id === id, 'tip ' + t.id + ', wanted ' + id);
  ok(t.text === (opts.text || TIP_TEXT[id]), 'text: ' + t.text);
  ok(t.role === 'dialog', 'role ' + t.role);
  ok(t.gotText === 'Got it' && t.gotH >= 44 && t.gotW >= 44, 'Got it ' + px(t.gotW) + ' x ' + px(t.gotH));
  ok(t.font >= 14, 'text ' + t.font + ' px');
  ok(!t.sideways, 'page scrolls sideways');
  ok(t.tip.left >= -0.5 && t.tip.right <= t.vw + 0.5 && t.tip.top >= -0.5, 'tip off screen ' + JSON.stringify(t.tip));
  ok(t.tip.bottom <= t.tabTop + 0.5, 'tip over the tab bar ' + JSON.stringify(t.tip) + ' tab ' + t.tabTop);
  ok(t.target, 'no target');
  ok(t.arrowX >= t.target.left - 1 && t.arrowX <= t.target.right + 1, 'arrow at x ' + px(t.arrowX) + ', target ' + px(t.target.left) + '-' + px(t.target.right));
  if (t.up) ok(t.tip.bottom <= t.target.top + 0.5 && t.arrowY >= t.tip.bottom - 8, 'tip above but overlaps its target ' + JSON.stringify([t.tip, t.target]));
  else ok(t.tip.top >= t.target.bottom - 0.5 && t.arrowY <= t.tip.top + 8, 'tip below but overlaps its target ' + JSON.stringify([t.tip, t.target]));
  if (opts.above) ok(t.up, 'tip is not above its target');
}
// The bar tip leaves Trip tools in sight when there is room above it (fix round 2).
async function barTipClearOfTools(page, t) {
  var tb = await page.evaluate(function () { var r = document.getElementById('toolsBtn').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
  var room = tb.top - 12 - (t.tip.bottom - t.tip.top) >= 8 && t.thumb && tb.bottom <= t.thumb.top;   // Trip tools shows above the bar, with room over it
  if (room) ok(!(t.tip.bottom > tb.top + 0.5 && t.tip.top < tb.bottom - 0.5), 'the bar tip covers Trip tools ' + JSON.stringify([t.tip, tb]));
}
async function tipShot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }

['light', 'dark'].forEach(function (scheme) {
  SCENARIOS.push({ name: 'Tips: Live Start, fresh phone: one tip at Start trip, focus on Got it; Got it hides it for good (' + scheme + ')', size: 'phone',
    opts: { noTrip: true, freshTips: true, scheme: scheme }, run: async function (page) {
    await waitTip(page);
    var t = await tipInfo(page, '#startBtn');
    tipPlaced(t, 'live-start');
    ok(t.focusGot, 'focus is not on Got it');
    ok(!/live-start/.test(t.saved || ''), 'saved as seen before it was dismissed: ' + t.saved);
    await tipShot(page, 'tip-live-start-' + scheme);
    await page.click('.cxtip .cxgot');
    var gone = await tipInfo(page);
    ok(gone.n === 0, 'Got it did not close the tip');
    ok(/live-start/.test(gone.saved || ''), 'Got it did not save it as seen: ' + gone.saved);
    await page.reload({ waitUntil: 'load' }); await page.waitForSelector('nav.tabbar'); await page.waitForTimeout(1500);
    ok((await tipInfo(page)).n === 0, 'the tip came back after Got it');
  } });
  SCENARIOS.push({ name: 'Tips: Live during a trip, fresh phone: the bar tip sits above the thumb bar (' + scheme + ')', size: 'phone',
    opts: { freshTips: true, scheme: scheme }, run: async function (page) {
    await waitTip(page);
    var t = await tipInfo(page, '#thumbBar .tbIn');
    tipPlaced(t, 'live-bar', { above: true });
    ok(t.thumb && t.tip.bottom <= t.thumb.top + 0.5, 'tip covers the thumb bar ' + JSON.stringify([t.tip, t.thumb]));
    await barTipClearOfTools(page, t);
    await tipShot(page, 'tip-live-bar-' + scheme);
  } });
  SCENARIOS.push({ name: 'Tips: Family tab during a trip, fresh phone: one tip at Share again (' + scheme + ')', size: 'phone',
    opts: { freshTips: true, file: 'family-tab.html', waitFor: 'nav.tabbar', scheme: scheme }, run: async function (page) {
    await waitTip(page);
    tipPlaced(await tipInfo(page, '#famLinkHead'), 'family-link', { text: TIP_PRACTICE });
    await tipShot(page, 'tip-family-' + scheme);
  } });
});
// Every size: the tip fits, points at its button and stays clear of the bars.
['phoneToolbars', 'small', 'landscape', 'ipad', 'text200'].forEach(function (size) {
  SCENARIOS.push({ name: 'Tips: Live Start tip placed right at ' + size, size: size, opts: { noTrip: true, freshTips: true }, run: async function (page) {
    await waitTip(page);
    tipPlaced(await tipInfo(page, '#startBtn'), 'live-start');
    if (SHOTS) await tipShot(page, 'tip-' + size + '-live-start');
    // It never covers "Adjust this trip" (big text: it goes above Start trip).
    var adj = await page.evaluate(function () { var r = document.getElementById('adjBtn').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    var t = await tipInfo(page);
    ok(!(t.tip.bottom > adj.top + 0.5 && t.tip.top < adj.bottom - 0.5), 'the Start tip covers Adjust this trip ' + JSON.stringify([t.tip, adj]));
  } });
  SCENARIOS.push({ name: 'Tips: Live bar tip placed right at ' + size, size: size, opts: { freshTips: true }, run: async function (page) {
    await waitTip(page);
    var t = await tipInfo(page, '#thumbBar .tbIn');
    tipPlaced(t, 'live-bar', { above: true });
    ok(t.thumb && t.tip.bottom <= t.thumb.top + 0.5, 'tip covers the thumb bar');
    await barTipClearOfTools(page, t);
    if (SHOTS) await tipShot(page, 'tip-' + size + '-live-bar');
  } });
  SCENARIOS.push({ name: 'Tips: Family tab tip placed right at ' + size, size: size, opts: { freshTips: true, file: 'family-tab.html', waitFor: 'nav.tabbar' }, run: async function (page) {
    await waitTip(page);
    tipPlaced(await tipInfo(page, '#famLinkHead'), 'family-link', { text: TIP_PRACTICE });
    if (SHOTS) await tipShot(page, 'tip-' + size + '-family');
  } });
});
SCENARIOS.push({ name: 'Tips: the bar tip never blocks the bar: a tap on Copy tracking link closes it and copies', size: 'phone',
  opts: { freshTips: true }, run: async function (page) {
  await waitTip(page);
  await page.click('#copyBtn');
  await page.waitForTimeout(300);
  ok((await tipInfo(page)).n === 0, 'tip still open after a tap on the bar');
  var said = await page.evaluate(function () { return document.getElementById('copyBtn').textContent + ' | ' + document.getElementById('copyResult').textContent; });
  ok(/Copied|Practice trip: the link only works/.test(said), 'the tap did not reach Copy tracking link: ' + said);
} });
SCENARIOS.push({ name: 'Tips: Escape closes a tip; a tap outside closes it too; the page scrolls and it follows', size: 'small',
  opts: { noTrip: true, freshTips: true }, run: async function (page) {
  await waitTip(page);
  var a = await tipInfo(page, '#startBtn');
  await page.evaluate(function () { document.getElementById('scroller').scrollTop -= 30; });
  await page.waitForTimeout(200);
  var b = await tipInfo(page, '#startBtn');
  if (b.n) ok(Math.abs((b.tip.top - a.tip.top) - (b.target.top - a.target.top)) < 2, 'tip did not follow its button: ' + JSON.stringify([a.tip, b.tip, a.target, b.target]));
  await page.keyboard.press('Escape');
  var e1 = await tipInfo(page);
  ok(e1.n === 0, 'Escape did not close the tip');
  ok(/live-start/.test(e1.saved || ''), 'Escape did not save it as seen: ' + e1.saved);
  await page.evaluate(function () { localStorage.removeItem('cx:beta:tipsSeen'); });
  await page.reload({ waitUntil: 'load' }); await waitTip(page);
  await page.mouse.click(5, 120);
  await page.waitForTimeout(150);
  var e2 = await tipInfo(page);
  ok(e2.n === 0, 'a tap outside did not close the tip');
  ok(/live-start/.test(e2.saved || ''), 'a tap outside did not save it as seen: ' + e2.saved);
} });
SCENARIOS.push({ name: 'Tips: a tip counts as seen only when dismissed: page closed with it open, it shows again', size: 'phone',
  opts: { noTrip: true, freshTips: true }, run: async function (page) {
  await waitTip(page);
  ok(!/live-start/.test((await tipInfo(page)).saved || ''), 'saved while still open');
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('nav.tabbar');
  await waitTip(page);
  ok((await tipInfo(page)).id === 'live-start', 'the tip did not show again after the page was closed with it open');
} });
SCENARIOS.push({ name: 'Tips: Escape pressed with focus outside the tip is not swallowed', size: 'phone',
  opts: { noTrip: true, freshTips: true }, run: async function (page) {
  await waitTip(page);
  var r = await page.evaluate(function () {
    document.activeElement.blur();
    var got = false; window.addEventListener('keydown', function (e) { if (e.key === 'Escape') got = true; });
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    return { got: got, open: !!document.querySelector('.cxtip') };
  });
  ok(r.got, 'the page never saw Escape while focus was outside the tip');
  ok(r.open, 'Escape closed the tip though focus was outside it (it belongs to the page)');
  ok(!/live-start/.test((await tipInfo(page)).saved || ''), 'Escape outside the tip marked it seen');
} });
SCENARIOS.push({ name: 'Tips: Start tip, Got it, then the captain\'s own Start: the trip screen is a new place and shows the bar tip (one at a time)', size: 'phone',
  opts: { noTrip: true, freshTips: true, query: '?practice=1' }, run: async function (page) {
  await waitTip(page);
  ok((await tipInfo(page)).id === 'live-start', 'first tip is not Start trip');
  await page.click('.cxtip .cxgot');
  await page.evaluate(function () {
    var n = document.getElementById('capName'); if (n && !n.value) n.value = 'Test';
    var i = document.getElementById('invite'); if (i) i.value = 'test-invite';
  });
  await page.click('#startBtn');
  await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
  await waitTip(page, 6000);
  var t = await tipInfo(page);
  ok(t.n === 1 && t.id === 'live-bar', 'no bar tip after Start: ' + JSON.stringify({ n: t.n, id: t.id }));
} });
SCENARIOS.push({ name: 'Tips: a trip already under way when Live opens is one visit: no bar tip in the same visit as another tip', size: 'phone',
  opts: { freshTips: true }, run: async function (page) {
  await waitTip(page);
  ok((await tipInfo(page)).id === 'live-bar', 'bar tip did not show');
  await page.click('.cxtip .cxgot');
  await page.waitForTimeout(1200);
  ok((await tipInfo(page)).n === 0, 'another tip showed');
} });
SCENARIOS.push({ name: 'Tips: no tip while a text field has focus', size: 'phone',
  opts: { noTrip: true, freshTips: true }, run: async function (page) {
  await page.evaluate(function () { localStorage.removeItem('cx:beta:tipsSeen'); });
  await page.context().addInitScript('document.addEventListener("DOMContentLoaded",function(){var n=document.getElementById("capName");if(n){n.closest("[hidden]")&&(n.closest("[hidden]").hidden=false);n.focus();}});');
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1800);
  var r = await page.evaluate(function () { return { focus: document.activeElement && document.activeElement.id, n: document.querySelectorAll('.cxtip').length }; });
  ok(r.focus === 'capName', 'the field lost focus: ' + r.focus);
  ok(r.n === 0, 'a tip showed while typing');
} });
SCENARIOS.push({ name: 'Tips: a sheet that opens over a tip closes it, not counted as seen', size: 'phone',
  opts: { freshTips: true }, run: async function (page) {
  await waitTip(page);
  await page.evaluate(function () { document.getElementById('toolsSheet').showModal(); });
  await page.waitForTimeout(300);
  var t = await tipInfo(page);
  ok(t.n === 0, 'the tip stayed open over Trip tools');
  ok(!/live-bar/.test(t.saved || ''), 'saved as seen though the sheet closed it: ' + t.saved);
} });
SCENARIOS.push({ name: 'Tips: a text field that takes focus over a tip closes it, not counted as seen', size: 'phone',
  opts: { noTrip: true, freshTips: true }, run: async function (page) {
  await waitTip(page);
  await page.evaluate(function () { var n = document.getElementById('capName'); var h = n.closest('[hidden]'); if (h) h.hidden = false; n.focus(); });
  await page.waitForTimeout(300);
  var t = await tipInfo(page);
  ok(t.n === 0, 'the tip stayed open while typing');
  ok(!/live-start/.test(t.saved || ''), 'saved as seen: ' + t.saved);
} });
SCENARIOS.push({ name: 'Tips: no bar tip while an overdue notice shows', size: 'phone',
  opts: { freshTips: true, overdueInMs: -60e3 }, run: async function (page) {
  await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 10000 });
  await page.waitForTimeout(1500);
  var t = await tipInfo(page);
  ok(t.n === 0, 'a tip shows over the overdue notice');
  ok(!/live-bar/.test(t.saved || ''), 'saved as seen though it never showed');
} });
SCENARIOS.push({ name: 'Tips: an overdue notice that comes while the bar tip is open closes it', size: 'phone',
  opts: { freshTips: true, overdueInMs: 4000 }, run: async function (page) {
  await waitTip(page);
  await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 15000 });
  await page.waitForTimeout(200);
  var od = await tipInfo(page);
  ok(od.n === 0, 'tip still open over the overdue notice');
  ok(!/live-bar/.test(od.saved || ''), 'the bar tip was saved as seen though the notice closed it: ' + od.saved);
} });
SCENARIOS.push({ name: 'Tips: in a panel over Live only the Family tip shows (Plan panel: none; Family panel: Share again)', size: 'phone',
  opts: { freshTips: true, seed: { 'cx:beta:tipsSeen': ['live-bar'] } }, run: async function (page) {
  await page.waitForTimeout(1200);
  ok((await tipInfo(page)).n === 0, 'a tip showed on Live though seen');
  await page.click('nav.tabbar a[href*="index.html"]');
  await page.waitForSelector('.lp iframe', { timeout: 5000 });
  await page.waitForTimeout(2500);
  ok(await page.frameLocator('.lp iframe').locator('.cxtip').count() === 0, 'a tip showed in the Plan panel');
  await page.click('nav.tabbar a[href*="family-tab"]');
  await page.waitForFunction(function () { var f = document.querySelector('.lp iframe'); return f && /family-tab/.test(f.src); }, null, { timeout: 5000 });
  var f = page.frameLocator('.lp iframe');
  await f.locator('.cxtip').waitFor({ timeout: 5000 });
  var t = await page.frames().find(function (x) { return /family-tab/.test(x.url()); }).evaluate(function () {
    var tip = document.querySelector('.cxtip'), r = tip.getBoundingClientRect(), s = document.getElementById('famLinkHead').getBoundingClientRect();
    return { n: document.querySelectorAll('.cxtip').length, id: tip.getAttribute('data-tip'), text: tip.querySelector('p').textContent, below: r.top >= s.bottom - 0.5 || r.bottom <= s.top + 0.5 };
  });
  ok(t.n === 1 && t.id === 'family-link', 'no Family tip in the panel: ' + JSON.stringify(t));
  ok(t.text === TIP_PRACTICE, 'text: ' + t.text);
  ok(t.below, 'the tip covers the Tracking link heading');
  ok((await tipInfo(page)).n === 0, 'a tip showed on Live under the panel');
  await f.locator('.cxtip .cxgot').click();
  var saved = await page.evaluate(function () { return localStorage.getItem('cx:beta:tipsSeen'); });
  ok(/family-link/.test(saved), 'Got it in the panel did not save the Family tip as seen: ' + saved);
} });
SCENARIOS.push({ name: 'Tips: Family tab after the trip ended (link still open) or with no trip: no tip', size: 'phone',
  opts: { freshTips: true, file: 'family-tab.html', waitFor: 'nav.tabbar', seed: { 'cx:beta:trip': { tripKey: 'old-trip', familyKey: 'old-family-key', dir: 'over', startedAt: Date.now() - 5 * 3600e3, plannedArrival: Date.now() - 3600e3, overdueAt: Date.now(), status: 'ended', endedAt: Date.now() - 30 * 60e3, endedHow: 'arrived', boat: 'My boat' } } }, run: async function (page) {
  await page.waitForTimeout(1500);
  ok(await page.evaluate(function () { return !document.getElementById('famTrip').hidden && document.getElementById('famShare').hidden; }), 'not the ended-trip view');
  var t = await tipInfo(page);
  ok(t.n === 0 && !/family-link/.test(t.saved || ''), 'a tip after the trip ended: ' + JSON.stringify({ n: t.n, saved: t.saved }));
  await page.evaluate(function () { localStorage.removeItem('cx:beta:trip'); });
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
  ok((await tipInfo(page)).n === 0, 'a tip with no trip');
} });
SCENARIOS.push({ name: 'Tips: the tracking page never loads tips and saves nothing', size: 'phone',
  opts: { file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, freshTips: true, waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
  await page.waitForTimeout(1500);
  ok(!/tips\.js/.test(fs.readFileSync(path.join(ROOT, 'beta', 'family.html'), 'utf8')), 'family.html loads tips.js');
  var t = await tipInfo(page);
  ok(t.n === 0 && t.saved === null, 'tip or saved list on the tracking page: ' + JSON.stringify(t));
} });
SCENARIOS.push({ name: 'Tips: Menu → Show tips again clears the list; the Live Start tip then shows again', size: 'phone',
  opts: { noTrip: true, file: 'menu.html', waitFor: '#menuTipsAgain' }, run: async function (page) {
  var h = await page.evaluate(function () { return document.getElementById('menuTipsAgain').getBoundingClientRect().height; });
  ok(h >= 44, 'row is ' + px(h) + ' tall');
  var sub = await page.textContent('#tipsAgainSay');
  ok(sub === 'One tip on Plan, Live, a first trip and Family', 'Menu subtitle: ' + sub);
  ok((await tipInfo(page)).saved, 'nothing seeded');
  await page.click('#menuTipsAgain');
  ok((await tipInfo(page)).saved === null, 'list not cleared');
  ok(/Done/.test(await page.textContent('#tipsAgainSay')), 'no confirmation');
  ok(/a first trip/.test(await page.textContent('#tipsAgainSay')), 'confirmation does not name all four: ' + await page.textContent('#tipsAgainSay'));
  await page.goto(page.url().replace('menu.html', 'live.html'), { waitUntil: 'load' });
  await waitTip(page);
  ok((await tipInfo(page)).id === 'live-start', 'Start trip tip did not come back');
} });
var SU_TIP = suOpts({ freshTips: true, file: 'family-tab.html', waitFor: '.cxtip' });
SCENARIOS.push({ name: 'new version: no reload while a tip is open; it reloads after Got it (Batch 6)', size: 'phone', opts: SU_TIP, run: async function (page) {
  await markPage(page);
  await publish(page, SU_TIP);
  await page.waitForFunction(function () { return SelfUpdate._state().newVer === 'test-new'; }, null, { timeout: 5000 });
  await page.waitForTimeout(3000);
  ok(!(await reloaded(page)), 'reloaded with a tip open');
  await Promise.all([page.waitForEvent('load', { timeout: 10000 }), page.click('.cxtip .cxgot')]);
  ok(await reloaded(page), 'did not reload after Got it');
} });

// ---- The whole first session on a fresh phone (fix round 2) ----
// Nothing saved: Setup (skip) → Plan tip → Live Start tip → a practice trip →
// bar tip → Family panel during the trip → Family tip → Menu → Show me around → Done.
// Practice runs open with ?practice=1 (there is no practice button in the app yet),
// so the Live step opens live.html?practice=1 after the Live tab showed the Start tip.
[['phoneToolbars', 'light'], ['phoneToolbars', 'dark'], ['text200', 'light'], ['text200', 'dark']].forEach(function (v) {
  SCENARIOS.push({ name: 'Tips: whole first session on a fresh phone, one tip at a time (' + v[0] + ', ' + v[1] + ')', size: v[0],
    opts: { blank: true, forecast: true, scheme: v[1], file: 'index.html', query: '#captain', waitFor: 'a.linkbtn' }, run: async function (page) {
    var tag = 'session-' + v[0] + '-' + v[1] + '-', step = 0;
    var snap = async function (name, p) { step++; if (SHOTS) await (p || page).screenshot({ path: path.join(SHOTS, tag + step + '-' + name + '.png') }); };
    var oneTip = async function (id, sel) {
      await waitTip(page, 10000);
      var t = await tipInfo(page, sel);
      tipPlaced(t, id);
      return t;
    };
    // 1. Setup, skipped.
    ok(/^setup\.html/.test(pathOf(page)), 'a fresh phone did not open Setup first: ' + pathOf(page));
    ok(await page.locator('.cxtip').count() === 0, 'a tip on Setup');
    await snap('setup');
    await page.click('a.linkbtn');
    // 2. Plan: the call tip.
    await page.waitForFunction(function () { return document.querySelectorAll('#days button').length > 1; }, null, { timeout: 10000 });
    await page.waitForTimeout(800);
    if (await page.evaluate(function () { return !document.querySelector('#call .badge:not(.na)'); })) {
      await page.evaluate(function () { document.querySelector('#days button:nth-child(2)').click(); });
    }
    await oneTip('plan-call', '#call .badge');
    await snap('plan-tip');
    await page.click('.cxtip .cxgot');
    // 3. Live (the tab): the Start tip.
    await page.click('nav.tabbar a[href*="live.html"]');
    await page.waitForSelector('#ready:not([hidden])', { timeout: 10000 });
    await oneTip('live-start', '#startBtn');
    await snap('live-start-tip');
    // A practice trip (?practice=1). The Start tip was not dismissed yet, so it shows again there.
    await page.goto(page.url().replace(/live\.html.*$/, 'live.html?practice=1'), { waitUntil: 'load' });
    await oneTip('live-start', '#startBtn');
    await page.click('.cxtip .cxgot');
    await page.evaluate(function () {
      var n = document.getElementById('capName'); if (n && !n.value) n.value = 'Test';
      var i = document.getElementById('invite'); if (i) i.value = 'test-invite';
    });
    await page.click('#startBtn');
    await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
    // 4. The trip screen: the bar tip.
    var bar = await oneTip('live-bar', '#thumbBar .tbIn');
    ok(bar.up, 'bar tip is not above the bar');
    await snap('live-bar-tip');
    await page.click('.cxtip .cxgot');
    // 5. Family panel during the trip: the Family tip at Share again.
    await page.click('nav.tabbar a[href*="family-tab"]');
    await page.waitForSelector('.lp iframe', { timeout: 5000 });
    var f = page.frameLocator('.lp iframe');
    await f.locator('.cxtip').waitFor({ timeout: 8000 });
    var ft = await f.locator('.cxtip').getAttribute('data-tip');
    ok(ft === 'family-link', 'Family panel tip: ' + ft);
    var fb = await f.locator('.cxtip').boundingBox(), sb = await f.locator('#famLinkHead').boundingBox();   // a practice trip (Batch 15)
    ok(fb.y >= sb.y + sb.height - 0.5 || fb.y + fb.height <= sb.y + 0.5, 'the Family tip covers Share again ' + JSON.stringify([fb, sb]));
    ok(await f.locator('.cxtip').count() === 1 && (await tipInfo(page)).n === 0, 'more than one tip');
    await page.waitForTimeout(250);
    await snap('family-panel-tip');
    await f.locator('.cxtip .cxgot').click();
    var saved = JSON.parse(await page.evaluate(function () { return localStorage.getItem('cx:beta:tipsSeen'); }) || '[]');
    ok(saved.sort().join(',') === ALL_TIPS.slice().sort().join(','), 'not all four tips seen: ' + saved.join(','));
    // 6. Menu → Show me around → Done, back to Menu.
    await page.click('nav.tabbar a[href*="menu.html"]');
    await page.waitForFunction(function () { var x = document.querySelector('.lp iframe'); return x && /menu\.html/.test(x.src); }, null, { timeout: 5000 });
    await f.locator('#menuTour').click();
    await f.locator('#tourCard h1').waitFor({ timeout: 5000 });
    await snap('tour');
    for (var i = 0; i < 5; i++) { await f.locator('#tourNext').click(); await page.waitForTimeout(120); }
    await f.locator('#menuTour').waitFor({ timeout: 5000 });
    ok(await f.locator('.cxtip').count() === 0 && (await tipInfo(page)).n === 0, 'a tip after the tour');
    await snap('menu-after-tour');
    var after = await page.evaluate(function () { return localStorage.getItem('cx:beta:tipsSeen'); });
    ok(!/tour/i.test(await page.evaluate(function () { return Object.keys(localStorage).join(','); })), 'the tour saved something');
    ok(after && JSON.parse(after).length === 4, 'seen list changed: ' + after);
  } });
});

// ======================= Plan page (index.html#captain, F5) =======================
// A made-up forecast (calm, gentle east wind, 5 days, hourly), with hour labels in
// Eastern time so they match the page's day keys whatever this computer's clock zone.
function etToday() {
  var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p;   // YYYY-MM-DD
}
function fakeHours() {
  var d = etToday().split('-').map(Number), base = Date.UTC(d[0], d[1] - 1, d[2]), out = [];
  for (var i = 0; i < 120; i++) out.push(new Date(base + i * 3600e3).toISOString().slice(0, 16));
  return out;
}
function fakeOne(kind, models, add, extra, per) {
  var T = fakeHours(), w = function (i) { return Math.sin(i / 7); };
  var wave = T.map(function (_, i) { return +(1.4 + (add || 0) + (extra ? extra(i) : 0) + 0.4 * w(i)).toFixed(1); });
  if (models) {   // the three wave models: the US one runs 1.5 ft higher, so they differ by more than 1 ft
    return { utc_offset_seconds: -18000, hourly: { time: T, wave_height_ecmwf_wam025: wave,
      wave_height_ncep_gfswave016: wave.map(function (v) { return +(v + 1.5).toFixed(1); }),
      wave_height_meteofrance_wave: wave.map(function (v) { return +(v + 0.2).toFixed(1); }) } };
  }
  if (kind === 'marine') return { utc_offset_seconds: -18000, hourly: { time: T,
    wave_height: wave, wave_period: T.map(function () { return per || 6; }), wave_direction: T.map(function () { return 95; }),
    swell_wave_height: T.map(function () { return 1; }), swell_wave_direction: T.map(function () { return 90; }),
    sea_level_height_msl: T.map(function (_, i) { return +(1.2 * Math.sin(i * 2 * Math.PI / 12.4)).toFixed(2); }),
    sea_surface_temperature: T.map(function () { return 77; }) } };
  var days = T.map(function (t) { return t.slice(0, 10); }).filter(function (d, i, a) { return a.indexOf(d) === i; });
  return { utc_offset_seconds: -18000, hourly: { time: T, wind_speed_10m: T.map(function (_, i) { return Math.round(8 + 3 * w(i)); }),
    wind_direction_10m: T.map(function () { return 100; }), wind_gusts_10m: T.map(function (_, i) { return Math.round(12 + 3 * w(i)); }),
    precipitation_probability: T.map(function () { return 10; }), weather_code: T.map(function () { return 1; }), temperature_2m: T.map(function () { return 76; }) },
    daily: { time: days, sunrise: days.map(function (d) { return d + 'T07:05'; }), sunset: days.map(function (d) { return d + 'T17:32'; }) } };
}
// pointWave(point, hour) (Batch 7): extra feet of seas at one forecast point and hour, for a route
// whose legs differ.
// per (Batch 8): wave period in seconds at every point.
function fakeForecast(url, add, pointWave, per) {
  var u = new URL(url), kind = u.hostname.indexOf('marine') === 0 ? 'marine' : 'wind';
  var n = (u.searchParams.get('latitude') || '').split(',').length, models = !!u.searchParams.get('models');
  var arr = []; for (var i = 0; i < n; i++) arr.push(fakeOne(kind, models, add, pointWave ? pointWave.bind(null, i) : null, per));
  // Rain ahead (Batch 11): the Plan forecast's hourly rain (mm) at each route point, the same stand-in
  // rain as fakeRain (the hour strings are Eastern Standard Time).
  if (kind === 'wind' && !models && /precipitation/.test(u.searchParams.get('hourly') || '')) {
    var la = u.searchParams.get('latitude').split(',').map(Number), lo = u.searchParams.get('longitude').split(',').map(Number);
    arr.forEach(function (o, i) { o.hourly.precipitation = o.hourly.time.map(function (t) { return fakeRainMm(la[i], lo[i], Date.parse(t + ':00Z') / 1000 + 18000); }); });
  }
  return n > 1 ? arr : arr[0];
}
// NOAA high and low tides every ~6 h 12 min from the day asked for, for 3 days.
function fakeTides(url) {
  var b = new URL(url).searchParams.get('begin_date'), t0 = Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8), 4, 0), out = [];
  for (var i = 0; i < 12; i++) {
    var t = new Date(t0 + i * 372 * 60e3).toISOString();
    out.push({ t: t.slice(0, 10) + ' ' + t.slice(11, 16), v: i % 2 ? '0.2' : '2.6', type: i % 2 ? 'L' : 'H' });
  }
  return { predictions: out };
}
// A time today in Eastern time (hours as decimals), for the page clock.
function etAt(hours) {
  var d = etToday().split('-').map(Number), noon = new Date(Date.UTC(d[0], d[1] - 1, d[2], 17));
  var h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(noon) % 24;
  return new Date(Date.UTC(d[0], d[1] - 1, d[2]) + (hours + 17 - h) * 3600e3);
}
function planSeed(opts) {
  var now = Date.now();
  var data = {
    'cx:beta:setup': JSON.stringify({ boat: { name: 'My boat', cruiseKt: 26, tankGal: 300, burnGph: 30 },
      limits: opts.limits || { seasFt: 4, windKt: 15, noNorthInStream: true }, route: { id: 'abaco' }, followers: [] }),
    'cx:beta:setupOffered': String(now)
  };
  if (opts.seedExtra) for (var sk in opts.seedExtra) data[sk] = JSON.stringify(opts.seedExtra[sk]);   // routes step 2
  if (opts.noSetup) delete data['cx:beta:setup'];   // a phone with no saved setup: the plain link stays plain (Batch 13)
  if (!opts.freshTips) data['cx:beta:tipsSeen'] = JSON.stringify(ALL_TIPS);
  if (opts.prefs) data['cx:beta:prefs'] = JSON.stringify(opts.prefs);
  var look = lookFor(opts);
  if (look) data['cx:beta:look'] = look;
  if (opts.trip === 'ended') data['cx:beta:trip'] = JSON.stringify({ tripKey: 'old-trip', familyKey: 'old-family', dir: 'over',
    startedAt: now - 8 * 3600e3, status: 'ended', endedAt: now - 2 * 3600e3, endedHow: 'arrived', boat: 'My boat' });
  return 'try{if(!sessionStorage.getItem("cx:test:seeded")){var d=' + JSON.stringify(data) +
    ';for(var k in d)localStorage.setItem(k,d[k]);sessionStorage.setItem("cx:test:seeded","1");}}catch(e){}';
}
async function openPlan(browser, base, sizeName, opts) {
  opts = opts || {};
  var s = SIZES[sizeName], state = { fail: !!opts.failForecast }, radarLog = [];
  var ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale,
    isMobile: s.w < 700 || sizeName === 'ipad', hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/New_York',
    colorScheme: opts.scheme || 'light' });
  if (opts.radarInit) await ctx.addInitScript(opts.radarInit);
  await ctx.route('**/*', function (route) {
    var url = route.request().url();
    if (url.indexOf(base) === 0) return route.continue();
    var sm = stubMap(route, url, opts, radarLog); if (sm) return sm;
    var m = /cdnjs\.cloudflare\.com\/.*\/(leaflet\.min\.(js|css))(\?|$)/.exec(url);
    if (m && LEAFLET_DIR) return route.fulfill({ path: path.join(LEAFLET_DIR, m[1].replace('.min', '')), contentType: m[2] === 'js' ? 'text/javascript' : 'text/css' });
    var json = function (o) { return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(o) }); };
    if (/^https:\/\/(marine-api|api)\.open-meteo\.com\//.test(url)) return state.fail ? route.abort() : json(fakeForecast(url, opts.waveAdd, opts.pointWave, opts.wavePeriod));
    if (/^https:\/\/api\.weather\.gov\/alerts/.test(url)) return json({ features: opts.alerts || [] });
    if (/^https:\/\/api\.tidesandcurrents\.noaa\.gov\//.test(url)) return json(opts.noTides ? { predictions: [] } : fakeTides(url));
    return route.abort();      // tiles, radar, anything else
  });
  await ctx.addInitScript(planSeed(opts));
  if (opts.clockEt != null) await ctx.clock.setFixedTime(etAt(opts.clockEt));   // the page's clock, Eastern time today
  var page = await ctx.newPage();
  page._cxRadar = radarLog;
  page.setDefaultTimeout(4000);
  var errors = [];
  page.on('pageerror', function (e) { errors.push(e.message); });
  await page.goto(base + '/beta/index.html' + (opts.hash != null ? opts.hash : '#captain'), { waitUntil: 'load' });
  await page.waitForSelector(opts.hash === '' ? '#days button' : 'nav.tabbar', { timeout: 10000 });
  if (!state.fail) {
    await page.waitForFunction(function () { return document.querySelectorAll('#days button').length > 1 && /^Updated/.test(document.getElementById('upd').textContent); }, null, { timeout: 10000 });
    await page.click('#days button:nth-child(2)');   // tomorrow (today may have no departures left)
    await page.waitForFunction(function () { return document.querySelector('#call .badge:not(.na)'); }, null, { timeout: 10000 });
    try { await page.waitForFunction(function () { var e = document.getElementById('tidePBTxt'); return e && /High|Low/.test(e.textContent); }, null, { timeout: 10000 }); }
    catch (e) { console.log('(the Palm Beach tide line never filled in; the Tides check will say more)'); }
  } else {
    await page.waitForFunction(function () { return /fail|Saved/.test(document.getElementById('upd').textContent); }, null, { timeout: 10000 });
  }
  await page.waitForTimeout(400);
  return { ctx: ctx, page: page, errors: errors, state: state };
}
function depList(page) {
  return page.evaluate(function () {
    var m = document.getElementById('depsAll');
    return { cards: Array.prototype.map.call(document.querySelectorAll('#deps .dep'), function (e) {
        return { tag: e.tagName, pressed: e.getAttribute('aria-pressed'), h: e.getBoundingClientRect().height, time: e.querySelector('b').textContent,
          best: /BEST/.test(e.textContent), dark: /arrives after dark/.test(e.textContent) };
      }),
      more: m && m.checkVisibility() ? { text: m.textContent.trim(), exp: m.getAttribute('aria-expanded'), h: m.getBoundingClientRect().height } : null,
      call: document.getElementById('call').textContent };
  });
}
function legList(page) {
  return page.evaluate(function () {
    var m = document.getElementById('legsAll');
    return { rows: document.querySelectorAll('#legs tr').length - 1,
      more: m && m.checkVisibility() ? { text: m.textContent.trim(), exp: m.getAttribute('aria-expanded'), h: m.getBoundingClientRect().height } : null };
  });
}
// "2:30 PM" -> 14.5
function clockHours(t) { var m = /(\d+):(\d+) (AM|PM)/.exec(t); return (+m[1] % 12 + (m[3] === 'PM' ? 12 : 0)) + +m[2] / 60; }
function shownTop(page, sel) {
  return page.evaluate(function (sel) {
    var e = document.querySelector(sel); if (!e) return { missing: true };
    var r = e.getBoundingClientRect();
    return { top: r.top + scrollY, bottom: r.bottom + scrollY, h: r.height, shown: e.checkVisibility() && r.height > 0 };
  }, sel);
}

var PLAN_ORDER = [['#days', 'day chips'], ['#call', 'the call'], ['#tiles', 'three numbers'], ['#howCall', 'How the call works'],
  ['#depCard', 'Departure times'], ['#bestCard', 'Best day this week'], ['#mapCard', 'Route map'], ['#tideCard', 'Tides'],
  ['#legsCard', 'Hour by hour'], ['#moreDetail', 'More detail'], ['#liveBtn', 'Start the trip on Live']];
var MD_TITLES = ['Get ready', 'Inside water', 'Fuel and arrival', 'Check the sources'];
var PLAN_CHECKS = [
  { name: 'Plan order: call with day chips, Departure times, Best day, Route map, Tides, Hour by hour, More detail, Live button', run: async function (page) {
    var last = -1, lastName = 'top';
    for (var i = 0; i < PLAN_ORDER.length; i++) {
      var r = await shownTop(page, PLAN_ORDER[i][0]);
      ok(!r.missing, PLAN_ORDER[i][1] + ' (' + PLAN_ORDER[i][0] + ') is missing');
      ok(r.shown, PLAN_ORDER[i][1] + ' is not showing');
      ok(r.top >= last, PLAN_ORDER[i][1] + ' sits above ' + lastName);
      last = r.top; lastName = PLAN_ORDER[i][1];
    }
    var heads = await page.$$eval('#depCard h2, #bestCard h2, #mapCard h2, #tideCard h2, #legsCard h2, #moreDetail h2', function (l) { return l.map(function (e) { return e.textContent.trim(); }); });
    ok(heads.join('|') === 'Departure times|Best day this week|Route map|Tides|Hour by hour along the route|More detail', 'headings: ' + heads.join(' | '));
  } },
  { name: 'the call shows three numbers: Seas, Wind, Arrive', run: async function (page) {
    var t = await page.$$eval('#tiles > div > span', function (l) { return l.map(function (e) { return e.textContent.trim(); }); });
    ok(t.join(',') === 'Seas,Wind,Arrive', 'tiles: ' + t.join(', '));
  } },
  { name: 'no grey note shows above Departure times (only the warnings line)', run: async function (page) {
    var bad = await page.evaluate(function () {
      var top = document.getElementById('depCard').getBoundingClientRect().top;
      return Array.prototype.filter.call(document.querySelectorAll('.note, #models, #depHow, #depFrom, #callHow, #tideNote'), function (e) {
        return !e.closest('#warnings') && !e.closest('#tripCard') && e.checkVisibility() && e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().top < top;
      }).map(function (e) { return (e.id || e.className) + ': ' + e.textContent.trim().slice(0, 50); });
    });
    ok(!bad.length, 'showing: ' + bad.join(' / '));
  } },
  { name: '"How the call works" is closed, 44 px tall and holds the explanations', run: async function (page) {
    var d = await page.evaluate(function () {
      var h = document.getElementById('howCall'), s = h && h.querySelector('summary');
      return h && { tag: h.tagName, open: h.open, text: s.textContent.trim(), h: s.getBoundingClientRect().height,
        holds: ['depHow', 'depFrom', 'callHow', 'models', 'tideNote'].filter(function (id) { return !h.contains(document.getElementById(id)); }) };
    });
    ok(d && d.tag === 'DETAILS', 'no <details id="howCall">');
    ok(!d.open, 'open at the start');
    ok(d.text === 'How the call works', 'says "' + d.text + '"');
    ok(d.h >= 44, 'tap height ' + px(d.h));
    ok(!d.holds.length, 'not inside it: ' + d.holds.join(', '));
    await page.click('#howCall summary');
    var shown = await page.evaluate(function () { return document.getElementById('callHow').checkVisibility(); });
    ok(shown, 'opening it does not show the explanation');
    await page.click('#howCall summary');
  } },
  { name: 'models differ by more than 1 ft: one line under the call says so', run: async function (page) {
    var r = await page.evaluate(function () {
      var e = document.getElementById('modelsDiffer'), dep = document.getElementById('depCard').getBoundingClientRect().top;
      return e && { text: e.textContent.trim(), shown: e.checkVisibility(), above: e.getBoundingClientRect().bottom <= dep,
        below: e.getBoundingClientRect().top >= document.getElementById('call').getBoundingClientRect().bottom };
    });
    ok(r, 'no #modelsDiffer');
    ok(r.shown && /differ by 1\.5 ft/.test(r.text), 'says "' + (r && r.text) + '"');
    ok(r.above && r.below, 'not between the call and Departure times');
  } },
  { name: 'day chips are at least 44 px tall', run: async function (page) {
    var b = await visibleButtons(page, '#days button');
    ok(b.length >= 2, 'chips: ' + b.length);
    ok(b.every(function (x) { return x.h >= 44; }), 'a chip is ' + px(Math.min.apply(null, b.map(function (x) { return x.h; }))));
  } },
  { name: 'Radar is a button on the map (Batch 10), off, with no bar or old Radar row under the map; Whole route and full screen are on the map', run: async function (page) {
    var m = await rect(page, '#map');
    ok(!(await page.$('#radarBtn')) && !(await page.$('#radarTime')), 'the old Radar on / Radar time row under the map is still there');
    var bar = await rect(page, '#mapwrap .rbar');
    ok(!bar || !bar.shown, 'the radar bar shows while Radar is off');
    if (LEAFLET_DIR) {
      var rb = await page.$eval('#map .tm-radar', function (b) { return b.getAttribute('aria-pressed'); }).catch(function () { return null; });
      ok(rb === 'false', 'Radar button on the map is not there and off: ' + rb);
    }
    ok(!(await page.$('#fullBtn')), 'the old Full screen button under the map is still there');
    ok(!(await page.$('#fitBtn')), 'the old Fit route button is still there');
    if (LEAFLET_DIR) {
      var w = await page.locator(mapBtn('#map', 'Whole route')).boundingBox();
      ok(w && w.y >= m.top && w.y + w.height <= m.bottom, 'Whole route not inside the map');
    }
  } },
  { name: 'Tides: open under the map, each chart with a text line of highs and lows', run: async function (page) {
    var r = await page.evaluate(function () {
      var t = function (id) { var e = document.getElementById(id); return e ? { text: e.textContent.trim(), shown: e.checkVisibility() } : null; };
      return { pb: t('tidePBTxt'), gt: t('tideGTTxt'), chart: document.getElementById('tidePB').childNodes.length };
    });
    ok(r.chart > 0, 'Palm Beach chart is empty');
    ok(r.pb && r.pb.shown && /^Palm Beach: (High|Low) \d/.test(r.pb.text), 'Palm Beach line: ' + JSON.stringify(r.pb));
    ok(r.gt && r.gt.shown && /^Green Turtle \(model\): (High|Low) ~\d/.test(r.gt.text), 'Green Turtle line: ' + JSON.stringify(r.gt));
  } },
  { name: 'More detail: 4 rows with a one-line summary, each 44 px or taller', run: async function (page) {
    var rows = await page.$$eval('#moreDetail details.mdrow', function (l) {
      return l.filter(function (d) { return d.checkVisibility(); }).map(function (d) {
        var s = d.querySelector('summary');
        return { id: d.id, open: d.open, title: s.querySelector('b').textContent.trim(), sum: s.querySelector('small').textContent.trim(), h: s.getBoundingClientRect().height };
      });
    });
    ok(rows.map(function (r) { return r.title; }).join('|') === MD_TITLES.join('|'), 'rows: ' + rows.map(function (r) { return r.title; }).join(', '));
    ok(rows.every(function (r) { return !r.open; }), 'a row starts open');
    ok(rows.every(function (r) { return r.h >= 44; }), 'a row is under 44 px');
    ok(/^\d+ of 11 done$/.test(rows[0].sum), 'Get ready: ' + rows[0].sum);
    ok(/^\d+ kt [NESW]+ · chop under 1 ft · Whale Cay looks passable$/.test(rows[1].sum), 'Inside water: ' + rows[1].sum);
    ok(/^\d+ nm · \d+ h \d+ min · reserve \d+–\d+ gal$/.test(rows[2].sum), 'Fuel: ' + rows[2].sum);
    ok(rows[3].sum === 'NWS, NHC, Windy, buoys · route file (GPX)', 'Sources: ' + rows[3].sum);
  } },
  { name: 'More detail rows open their content in place (Fuel table, checklist, source links and GPX)', run: async function (page) {
    await page.click('#fuelRow summary');
    ok(await page.evaluate(function () { var e = document.getElementById('tff'); return e.checkVisibility() && /Fuel needed/.test(e.textContent); }), 'Fuel and arrival did not open');
    await page.click('#fuelRow summary');
    await page.click('#goday summary');
    ok(await page.evaluate(function () { return document.getElementById('chkList').checkVisibility() && document.querySelectorAll('#chkList li').length === 11; }), 'checklist did not open');
    await page.click('#chkList li input');
    var sum = await page.$eval('#sumReady', function (e) { return e.textContent.trim(); });
    ok(sum === '1 of 11 done', 'after a tick the row says "' + sum + '"');
    await page.click('#chkReset');
    await page.click('#goday summary');
    await page.click('#sourcesRow summary');
    ok(await page.evaluate(function () { return document.getElementById('gpxBtn').checkVisibility() && document.querySelectorAll('#sourcesRow .links a').length >= 8; }), 'sources did not open');
    await page.click('#sourcesRow summary');
  } },
  { name: 'one button at the end: "Ready? Start the trip on Live" to live.html, 44 px or taller', run: async function (page) {
    var b = await page.evaluate(function () {
      var e = document.getElementById('liveBtn'), box = e.parentElement, r = e.getBoundingClientRect();
      return { text: e.textContent.trim(), href: e.getAttribute('href'), h: r.height, others: Array.prototype.filter.call(box.querySelectorAll('a,button'), function (x) { return x !== e && x.checkVisibility(); }).length };
    });
    ok(b.text === 'Ready? Start the trip on Live', 'says "' + b.text + '"');
    ok(b.href === 'live.html', 'goes to ' + b.href);
    ok(b.h >= 44, 'tap height ' + px(b.h));
    ok(b.others === 0, b.others + ' other buttons beside it');
  } },
  { name: 'Departure times: 3 buttons (aria-pressed) and "Show all 12 times" that reveals 12', run: async function (page) {
    var d = await depList(page);
    ok(d.cards.length === 3, d.cards.length + ' cards: ' + d.cards.map(function (c) { return c.time; }).join(', '));
    ok(d.cards.every(function (c) { return c.tag === 'BUTTON' && (c.pressed === 'true' || c.pressed === 'false') && c.h >= 44; }), 'cards are not 44 px buttons with aria-pressed');
    ok(d.cards.filter(function (c) { return c.pressed === 'true'; }).length === 1, 'not exactly one pressed');
    ok(d.more && d.more.text === 'Show all 12 times' && d.more.exp === 'false' && d.more.h >= 44, 'button: ' + JSON.stringify(d.more));
    await page.click('#depsAll');
    d = await depList(page);
    ok(d.cards.length === 12, 'after Show all: ' + d.cards.length);
    ok(d.more.exp === 'true' && d.more.text === 'Show fewer times', 'after Show all the button says ' + JSON.stringify(d.more));
    ok(d.cards.filter(function (c) { return c.pressed === 'true'; }).length === 1, 'the pick is lost');
    await page.click('#depsAll');
    ok((await depList(page)).cards.length === 3, 'Show fewer does not go back to 3');
  } },
  { name: 'Hour by hour: 3 rows and "Show all 7 points"', run: async function (page) {
    var l = await legList(page);
    ok(l.rows === 3, l.rows + ' rows');
    ok(l.more && l.more.text === 'Show all 7 points' && l.more.exp === 'false' && l.more.h >= 44, 'button: ' + JSON.stringify(l.more));
    await page.click('#legsAll');
    l = await legList(page);
    ok(l.rows === 7 && l.more.exp === 'true', 'after Show all: ' + l.rows + ' rows, ' + JSON.stringify(l.more));
    await page.click('#legsAll');
    ok((await legList(page)).rows === 3, 'Show fewer does not go back to 3');
  } },
  { name: 'under the Start button: "Sharing stops when you arrive." shows once', run: async function (page) {
    var r = await page.evaluate(function () {
      var box = document.getElementById('startCard'), hits = Array.prototype.filter.call(box.querySelectorAll('p'), function (p) { return p.checkVisibility() && /Sharing stops when you arrive\./.test(p.textContent); });
      var b = document.getElementById('liveBtn').getBoundingClientRect(), p = hits[0] && hits[0].getBoundingClientRect();
      return { n: hits.length, text: hits[0] && hits[0].textContent.trim(), below: !!p && p.top >= b.bottom - 1 };
    });
    ok(r.n === 1 && r.text === 'Sharing stops when you arrive.', 'visible lines: ' + JSON.stringify(r));
    ok(r.below, 'the line is not under the button');
  } },
  { name: 'Departure times: a short hint "Tap a time to compare." right under the heading', run: async function (page) {
    var r = await page.evaluate(function () {
      var h = document.querySelector('#depCard h2'), e = document.getElementById('depHint');
      if (!e) return null;
      var a = h.getBoundingClientRect(), b = e.getBoundingClientRect(), d = document.getElementById('deps').getBoundingClientRect();
      return { text: e.textContent.trim(), shown: e.checkVisibility(), order: a.bottom <= b.top + 1 && b.bottom <= d.top + 1 };
    });
    ok(r && r.shown && r.text === 'Tap a time to compare.' && r.order, 'hint: ' + JSON.stringify(r));
  } },
  { name: 'Planning aid line still shows', run: async function (page) {
    var t = await page.$eval('.nfn', function (e) { return e.checkVisibility() ? e.textContent.trim() : ''; });
    ok(t === 'Planning aid, not for navigation. The captain decides.', t);
  } },
  { name: 'Route points table fits without sideways scrolling, or shows a scroll cue', run: async function (page) {
    await legsFit(page);
  } },
  { name: 'no script errors on the Plan page', run: async function (page, size, h) {
    ok(!h.errors.length, h.errors.join(' | '));
  } }
];
async function legsFit(page) {   // fix wave b5 item 3: no sideways scroll without a cue
  var r = await page.evaluate(function () {
    var t = document.getElementById('legs'), box = t && t.parentElement;
    if (!t || !box || !t.rows.length) return null;
    var cue = document.querySelector('#legsCard .scrollcue');
    return { sw: box.scrollWidth, cw: box.clientWidth, cue: !!(cue && cue.checkVisibility()) };
  });
  ok(r, 'no route-point table');
  ok(r.sw <= r.cw + 1 || r.cue, 'route-point table is ' + r.sw + ' px wide in a ' + r.cw + ' px box, with no scroll cue');
}
async function tideNoOverlap(h) {   // fix wave b5 item 2: today selected, the chart's words never overlap
  await h.page.click('#days button:nth-child(1)');
  await h.page.waitForFunction(function () { return /now|Now/.test(document.getElementById('tideCard').textContent); }, null, { timeout: 10000 });
  await h.page.waitForTimeout(300);
  var r = await h.page.evaluate(function () {
    var out = { charts: [], nowShown: false };
    ['tidePB', 'tideGT'].forEach(function (id) {
      var svg = document.getElementById(id); if (!svg || !svg.childNodes.length) return;
      var ts = Array.prototype.filter.call(svg.querySelectorAll('text'), function (t) { return getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().width > 0; })
        .map(function (t) { var b = t.getBoundingClientRect(); return { text: t.textContent, cls: t.getAttribute('class') || '', l: b.left, r: b.right, t: b.top, b: b.bottom }; });
      out.charts.push({ id: id, texts: ts, hl: svg.querySelectorAll('text.tl').length });
    });
    out.nowShown = Array.prototype.some.call(document.querySelectorAll('#tideCard text, #tideCard .tideline'), function (e) {
      return /(^|\n)[Nn]ow \d/m.test(e.textContent + "\n" + (e.innerText || "")) && e.getBoundingClientRect().width > 0;
    });
    return out;
  });
  ok(r.charts.length === 2, r.charts.length + ' tide charts drawn');
  ok(r.nowShown, 'no "now" reading shows with today selected');
  r.charts.forEach(function (c) {
    ok(c.texts.some(function (t) { return /TIDE/.test(t.text); }), c.id + ': no title');
    ok(c.texts.some(function (t) { return /^[HL] /.test(t.text); }), c.id + ': no high or low label shows');
    for (var i = 0; i < c.texts.length; i++) for (var j = i + 1; j < c.texts.length; j++) {
      var a = c.texts[i], b = c.texts[j], gap = 2;
      var apart = a.r + gap <= b.l || b.r + gap <= a.l || a.b <= b.t || b.b <= a.t;
      ok(apart, c.id + ': "' + a.text + '" and "' + b.text + '" overlap or touch');
    }
  });
}
var PLAN_SCENARIOS = [
  { name: 'Plan: no tide highs or lows for the day leaves no "Palm Beach:" label hanging', size: 'phone', opts: { noTides: true }, run: async function (h) {
    var r = await h.page.evaluate(function () {
      return Array.prototype.filter.call(document.querySelectorAll('.tideline'), function (e) { return e.checkVisibility(); }).map(function (e) { return e.textContent.trim(); });
    });
    ok(r.every(function (t) { return !/:\s*$/.test(t) && t !== ''; }), 'tide lines: ' + JSON.stringify(r));
    ok(!r.some(function (t) { return /^Palm Beach/.test(t); }), 'Palm Beach line shows with nothing to say: ' + JSON.stringify(r));
    var row = await h.page.evaluate(function () { return Array.prototype.some.call(document.querySelectorAll('#tff div'), function (d) { return /Palm Beach tides/.test(d.textContent); }); });
    ok(!row, 'the Fuel table still has an empty "Palm Beach tides" cell');
  } },
  { name: 'Plan: on the plain link (no Get ready row) the first visible More detail row has no top border, later rows do', size: 'phone', opts: { hash: '', noSetup: true }, run: async function (h) {
    var r = await h.page.$$eval('#moreDetail details.mdrow', function (l) {
      return l.filter(function (d) { return d.checkVisibility(); }).map(function (d) { return parseFloat(getComputedStyle(d).borderTopWidth); });
    });
    ok(r.length >= 2 && r[0] === 0 && r.slice(1).every(function (w) { return w > 0; }), 'top borders: ' + r.join(','));
  } },
  { name: 'Plan: today at 2:10 PM offers afternoon times up to an hour before sunset, all tagged "arrives after dark", none starred', size: 'phone', opts: { clockEt: 14 + 10 / 60 }, shot: 'plan-afternoon', run: async function (h) {
    await h.page.click('#days button:nth-child(1)');
    await h.page.waitForTimeout(300);
    var d = await depList(h.page);
    ok(d.cards.length === 3 && d.more && d.more.text === 'Show all 5 times', d.cards.length + ' cards, button ' + JSON.stringify(d.more));
    await h.page.click('#depsAll');
    d = await depList(h.page);
    var dts = await h.page.$$eval('#deps .darktag', function (l) { return l.map(function (e) { return parseFloat(getComputedStyle(e).fontSize); }); });
    ok(dts.length && dts.every(function (n) { return n >= 14; }), 'after-dark tag sizes: ' + dts.join(','));
    var hrs = d.cards.map(function (c) { return clockHours(c.time); });
    ok(hrs.join(',') === '14.5,15,15.5,16,16.5', 'times: ' + d.cards.map(function (c) { return c.time; }).join(', '));
    ok(d.cards.every(function (c) { return c.dark && !c.best; }), 'a card is not tagged or is starred');
    ok(/Arrives after dark \(sunset 5:32 PM\)\./.test(d.call), 'call line: ' + d.call);
    ok(/Go, but arrives after dark/.test(d.call), 'headline: ' + d.call);
    var today = await h.page.$eval('#bestDays button', function (e) { return e.textContent; });
    ok(/arrive after dark/.test(today), 'Best day, today: ' + today);
    await h.page.click('#depsAll');
  } },
  { name: 'Plan: today at 4:00 AM runs 5:30 AM to 4:30 PM; after-dark times tagged, the ★ Best never one of them', size: 'phone', opts: { clockEt: 4 }, shot: 'plan-early', run: async function (h) {
    await h.page.click('#days button:nth-child(1)');
    await h.page.waitForTimeout(300);
    var d = await depList(h.page);
    ok(d.more && d.more.text === 'Show all 23 times', 'button ' + JSON.stringify(d.more));
    ok(d.cards.some(function (c) { return c.best && !c.dark; }), 'no daylight ★ Best in the short list');
    ok(!/Arrives after dark/.test(d.call), 'the Best call says after dark: ' + d.call);
    ok(/Looks like a go/.test(d.call), 'daylight headline: ' + d.call);
    await h.page.click('#depsAll');
    d = await depList(h.page);
    var dark = d.cards.filter(function (c) { return c.dark; }), hrs = d.cards.map(function (c) { return clockHours(c.time); });
    ok(hrs[0] === 5.5 && hrs[hrs.length - 1] === 16.5, 'from ' + d.cards[0].time + ' to ' + d.cards[d.cards.length - 1].time);
    ok(dark.length && dark.every(function (c) { return !c.best && clockHours(c.time) >= 12; }), 'after-dark tags: ' + dark.map(function (c) { return c.time; }).join(', '));
    ok(d.cards.filter(function (c) { return c.best; }).length === 1, 'not exactly one ★ Best');
    // Tapping an after-dark time: the call line says so plainly.
    await h.page.click('#deps .dep:last-child');
    var call = await h.page.$eval('#call', function (e) { return e.textContent; });
    ok(/Arrives after dark \(sunset 5:32 PM\)\./.test(call), 'call line after tapping 4:30 PM: ' + call);
    if (SHOTS) await h.page.screenshot({ path: path.join(SHOTS, 'phone-plan-early-all.png'), fullPage: true });
  } },
  { name: 'Plan: saved forecast banner stays on top of the call', size: 'phone', shot: 'plan-saved', run: async function (h) {
    h.state.fail = true;
    await h.page.reload({ waitUntil: 'load' });
    await h.page.waitForFunction(function () { return /Saved/.test(document.getElementById('upd').textContent); }, null, { timeout: 10000 });
    var st = await shownTop(h.page, '#stale'), call = await shownTop(h.page, '#call'), dep = await shownTop(h.page, '#depCard');
    ok(st.shown, 'no saved-forecast banner');
    ok(st.bottom <= call.top && call.bottom <= dep.top, 'banner or call not on top');
  } },
  { name: 'Plan: "Forecast failed" stays on top; empty sections hide; summaries fall back', size: 'phone', opts: { failForecast: true }, shot: 'plan-failed', run: async function (h) {
    var call = await shownTop(h.page, '#call');
    ok(call.shown && /Couldn.t reach the forecast/.test(await h.page.$eval('#call', function (e) { return e.textContent; })), 'no failed message');
    for (var id of ['#depCard', '#bestCard', '#tideCard', '#legsCard']) ok(!(await shownTop(h.page, id)).shown, id + ' shows while empty');
    var md = await shownTop(h.page, '#moreDetail');
    ok(md.shown && call.bottom <= md.top, 'More detail (with the sources) should show under the call');
    var ins = await h.page.$eval('#sumInside', function (e) { return e.textContent.trim(); });
    ok(ins === 'Forecast not loaded', 'Inside water says "' + ins + '"');
    var fuel = await h.page.$eval('#sumFuel', function (e) { return e.textContent.trim(); });
    ok(fuel === 'Forecast not loaded', 'Fuel and arrival says "' + fuel + '"');
    var src = await h.page.$eval('#sourcesRow', function (e) { return e.checkVisibility(); });
    ok(src, 'Check the sources row is not showing');
  } },
  { name: 'Plan, today selected: tide title, "now" reading and high/low labels never overlap', size: 'phone', opts: { clockEt: 10 }, shot: 'tide-today', run: tideNoOverlap },
  { name: 'Plan, today selected: tide title, "now" reading and high/low labels never overlap', size: 'small', opts: { clockEt: 10 }, shot: 'tide-today', run: tideNoOverlap },
  { name: 'Plan: route points table fits at 320 px, or shows a scroll cue', size: 'small', opts: {}, run: async function (h) { await legsFit(h.page); } }
];
// One-time tips (Batch 6) on the Plan page: openPlan taps a day chip, which may close a
// tip that was already up, so each check starts the phone afresh and taps tomorrow again.
async function planTipFresh(page) {
  await page.evaluate(function () { localStorage.removeItem('cx:beta:tipsSeen'); });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(function () { return document.querySelectorAll('#days button').length > 1; }, null, { timeout: 10000 });
  await page.evaluate(function () { document.querySelector('#days button:nth-child(2)').click(); });
  await waitTip(page);
}
['light', 'dark'].forEach(function (scheme) {
  PLAN_SCENARIOS.push({ name: 'Tips: Plan, fresh phone: one tip at the call; Got it hides it for good (' + scheme + ')', size: 'phone', opts: { freshTips: true, scheme: scheme }, run: async function (h) {
    var page = h.page;
    await planTipFresh(page);
    var t = await tipInfo(page, '#call .badge');
    tipPlaced(t, 'plan-call');
    ok(t.focusGot, 'focus is not on Got it');
    await tipShot(page, 'tip-plan-' + scheme);
    await page.click('.cxtip .cxgot');
    ok((await tipInfo(page)).n === 0, 'Got it did not close it');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(function () { return document.querySelector('#call .badge:not(.na)'); }, null, { timeout: 10000 }).catch(function () {});
    await page.waitForTimeout(1500);
    ok((await tipInfo(page)).n === 0, 'the tip came back');
  } });
});
['phoneToolbars', 'small', 'ipad', 'text200'].forEach(function (size) {
  PLAN_SCENARIOS.push({ name: 'Tips: Plan tip placed right at ' + size, size: size, opts: { freshTips: true }, run: async function (h) {
    await planTipFresh(h.page);
    tipPlaced(await tipInfo(h.page, '#call .badge'), 'plan-call');
    if (SHOTS) await tipShot(h.page, 'tip-' + size + '-plan');
  } });
});
PLAN_SCENARIOS.push({ name: 'Tips: Plan, captain scrolled away from the call: no tip this visit and the page is not scrolled back', size: 'phone', opts: { freshTips: true }, run: async function (h) {
  var page = h.page;
  await page.evaluate(function () { localStorage.removeItem('cx:beta:tipsSeen'); });
  await page.reload({ waitUntil: 'load' });
  // Scroll away as soon as the page has its days (before the tip's half-second wait), and note any tip that ever shows.
  await page.waitForFunction(function () {
    if (document.querySelectorAll('#days button').length < 2) return false;
    var sc = document.getElementById('scroller'); sc.scrollTop = 900;
    new MutationObserver(function () { if (document.querySelector('.cxtip')) window.__sawTip = true; }).observe(document.body, { childList: true });
    return true;
  }, null, { timeout: 10000, polling: 'raf' });
  var y = await page.evaluate(function () { return document.getElementById('scroller').scrollTop; });
  ok(y > 300, 'the page did not scroll (' + y + ')');
  await page.evaluate(function () { document.querySelector('#days button:nth-child(2)').click(); });
  await page.waitForFunction(function () { return document.querySelector('#call .badge:not(.na)'); }, null, { timeout: 10000 });
  await page.waitForTimeout(1500);
  var r = await page.evaluate(function () { return { n: document.querySelectorAll('.cxtip').length, y: document.getElementById('scroller').scrollTop }; });
  ok(r.n === 0 && !(await page.evaluate(function () { return window.__sawTip; })), 'a tip showed though the captain had scrolled away');
  ok(Math.abs(r.y - y) < 2, 'the page was scrolled back: ' + y + ' -> ' + r.y);
  await page.evaluate(function () { document.getElementById('scroller').scrollTop = 0; document.querySelector('#days button:nth-child(3)').click(); });
  await page.waitForTimeout(1500);
  ok(await page.evaluate(function () { return document.querySelectorAll('.cxtip').length; }) === 0, 'the tip came later in the same visit');
} });
PLAN_SCENARIOS.push({ name: 'Tips: Plan on the plain link (not captain mode): no tip', size: 'phone', opts: { freshTips: true, hash: '', noSetup: true }, run: async function (h) {
  await h.page.waitForTimeout(1500);
  var t = await tipInfo(h.page);
  ok(t.n === 0 && t.saved === null, 'tip on the plain link: ' + JSON.stringify(t));
} });

// ---- Night look and Auto (Batch 6b) ----
// Night: every colour that shows (text, borders, backgrounds, drawings, the bits drawn with
// ::before and ::after) is near-black or a red (hue 335-25 degrees, not washed out to pink or white).
// The QR square in the hand-over box is the one exception: a pale red panel, only while the box is open.
function nightScan(page, only) {
  return page.evaluate(function (only) {
    function parse(c) {
      var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null;
      var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat);
      return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
    }
    function red(c) {
      if (!c || c[3] < 0.05) return true;
      var r = c[0], g = c[1], b = c[2], M = Math.max(r, g, b), m = Math.min(r, g, b);
      if (M <= 48) return true;                                   // near-black
      if (r < M) return false;
      var h = 60 * ((g - b) / ((M - m) || 1)); if (h < 0) h += 360;
      return (h <= 25 || h >= 335) && (M - m) / M >= 0.45;
    }
    var root = only ? document.querySelector(only) : document.body, out = [], seen = {};
    if (!root) return [{ what: 'missing ' + only }];
    var els = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
    if (!only) els.unshift(document.documentElement);
    function note(el, prop, val, pseudo) {
      var key = (el.id || el.tagName) + prop + val;
      if (seen[key]) return; seen[key] = 1;
      var cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
      out.push({ what: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls.trim().split(/\s+/).join('.') : '') + (pseudo || ''), prop: prop, value: val,
        text: (el.textContent || '').trim().slice(0, 30) });
    }
    function look(el, cs, pseudo) {
      var hasText = !pseudo && Array.prototype.some.call(el.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); });
      if (pseudo && cs.content && cs.content !== 'none' && cs.content !== '""' && cs.content !== 'normal') hasText = true;
      if (hasText && !red(parse(cs.color))) note(el, 'color', cs.color, pseudo);
      if (!red(parse(cs.backgroundColor))) note(el, 'background', cs.backgroundColor, pseudo);
      ['Top', 'Right', 'Bottom', 'Left'].forEach(function (side) {
        if (parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Style'] !== 'none' && !red(parse(cs['border' + side + 'Color']))) note(el, 'border', cs['border' + side + 'Color'], pseudo);
      });
      // Typing fields (fix round): the words typed, the caret (iOS draws it blue unless told) and the
      // grey hint text all count, though a field has no text of its own in the page.
      if (!pseudo && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|range|hidden|button|submit|color)$/.test(el.type)) {
        if (!red(parse(cs.color))) note(el, 'color', cs.color);
        if (!/^rgb/.test(cs.caretColor) || !red(parse(cs.caretColor))) note(el, 'caret', cs.caretColor);
        if (el.placeholder) { var ph = getComputedStyle(el, '::placeholder').color; if (!red(parse(ph))) note(el, 'placeholder', ph); }
      }
      if (el instanceof SVGElement && !pseudo) {
        if (cs.fill && cs.fill !== 'none' && !/url\(/.test(cs.fill) && !red(parse(cs.fill))) note(el, 'fill', cs.fill);
        if (cs.stroke && cs.stroke !== 'none' && !red(parse(cs.stroke))) note(el, 'stroke', cs.stroke);
      }
    }
    els.forEach(function (el) {
      if (el.closest('#contQr,script,style,head') || (el.closest('.leaflet-tile-pane'))) return;
      if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !(el instanceof SVGElement && el.closest('svg') && el.closest('svg').checkVisibility())) return;
      look(el, getComputedStyle(el));
      ['::before', '::after'].forEach(function (p) {
        var ps = getComputedStyle(el, p);
        if (ps.content && ps.content !== 'none' && ps.display !== 'none') look(el, ps, p);
      });
    });
    return out;
  }, only || null);
}
// Symbols a phone may draw as a colour emoji (an anchor, a warning sign, a heart, an arrow, ©):
// each must be a drawn icon (SVG in the text colour) or carry U+FE0E (draw as text).
function emojiScan(page, only) {
  return page.evaluate(function (only) {
    var root = only ? document.querySelector(only) : document.body, out = [];
    if (!root) return out;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      if (n.parentElement && n.parentElement.closest('script,style,noscript,template')) continue;
      var t = n.textContent, chars = Array.from(t), i = 0;
      chars.forEach(function (c, k) {
        if (/\p{Emoji}/u.test(c) && !/[0-9#*\uFE0E\uFE0F\u200D]/.test(c) && chars[k + 1] !== '\uFE0E') out.push(c + ' U+' + c.codePointAt(0).toString(16).toUpperCase() + ' in "' + t.trim().slice(0, 30) + '"');
      });
    }
    return out;
  }, only || null);
}
async function nightOk(page, where, only) {
  var bad = await nightScan(page, only);
  ok(!bad.length, where + ': ' + bad.length + ' colours out of Night: ' + bad.slice(0, 6).map(function (b) { return b.what + ' ' + b.prop + ' ' + b.value + (b.text ? ' "' + b.text + '"' : ''); }).join(' | '));
  var em = await emojiScan(page, only);
  ok(!em.length, where + ': ' + em.length + ' symbols that may draw as colour emoji: ' + em.slice(0, 6).join(' | '));
}
async function lookNow(page) {
  return page.evaluate(function () {
    return { attr: document.documentElement.getAttribute('data-look'), bg: getComputedStyle(document.body).backgroundColor,
      theme: document.querySelector('meta[name=theme-color]').content, scheme: getComputedStyle(document.documentElement).colorScheme };
  });
}
async function nshot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }

SCENARIOS.push({ name: 'Auto look: Dark at 12:00 and Night at 22:00 (Eastern, West Palm); switches by itself while the page is open', size: 'phone',
  opts: { noTrip: true, look: 'auto', clockAt: etAt(12) }, run: async function (page) {
  var l = await lookNow(page);
  ok(l.attr === 'dark' && l.theme === '#0B1A26' && l.scheme === 'dark', 'at noon: ' + JSON.stringify(l));
  await page.clock.setSystemTime(etAt(22));
  await page.clock.runFor(5 * 60e3 + 1000);        // the 5-minute check
  l = await lookNow(page);
  ok(l.attr === 'night' && l.theme === '#000000' && l.bg === 'rgb(0, 0, 0)' && l.scheme === 'dark', 'at 22:00, without a reload: ' + JSON.stringify(l));
  // Back to the front in the morning: it checks at once.
  await page.clock.setSystemTime(etAt(12) + 86400e3);
  await page.evaluate(function () { document.dispatchEvent(new Event('visibilitychange')); });
  l = await lookNow(page);
  ok(l.attr === 'dark', 'next noon, page back at the front: ' + JSON.stringify(l));
} });
SCENARIOS.push({ name: 'Auto look: a page opened at 22:00 is Night from the start; Menu says "Now: Night."', size: 'phone',
  opts: { noTrip: true, file: 'menu.html', waitFor: '#lookSeg', look: 'auto', clockAt: etAt(22) }, run: async function (page) {
  var l = await lookNow(page);
  ok(l.attr === 'night' && l.theme === '#000000', 'Menu at 22:00: ' + JSON.stringify(l));
  var now = await page.$eval('#lookNow', function (e) { return e.textContent; });
  ok(now === 'Now: Night.', 'note: ' + now);
} });
SCENARIOS.push({ name: 'Auto look: an old saved "auto" means the new Auto (Night at 22:00, not the phone\'s light setting)', size: 'phone',
  opts: { noTrip: true, file: 'menu.html', waitFor: '#lookSeg', look: 'auto', seed: { 'cx:beta:look': 'auto' }, clockAt: etAt(22), scheme: 'light' }, run: async function (page) {
  var l = await lookNow(page);
  ok(l.attr === 'night', JSON.stringify(l));
} });
SCENARIOS.push({ name: 'Night: Menu (the switch) shows only reds on black', size: 'phone',
  opts: { noTrip: true, file: 'menu.html', waitFor: '#lookSeg', look: 'night' }, run: async function (page) {
  var l = await lookNow(page);
  ok(l.attr === 'night' && l.bg === 'rgb(0, 0, 0)' && l.theme === '#000000', JSON.stringify(l));
  await nightOk(page, 'Menu');
  await page.$eval('#lookBox', function (e) { e.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(200);
  await nshot(page, 'night-menu');
} });
['dark', 'light'].forEach(function (lk) {
  SCENARIOS.push({ name: 'Menu in ' + lk + ' (screenshot of the switch)', size: 'phone', opts: { noTrip: true, file: 'menu.html', waitFor: '#lookSeg', look: lk, scheme: lk }, run: async function (page) {
    var l = await lookNow(page);
    ok(l.attr === lk, JSON.stringify(l));
    await page.$eval('#lookBox', function (e) { e.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(200);
    await nshot(page, lk + '-menu');
  } });
});
SCENARIOS.push({ name: 'Night: Live Start shows only reds on black (Adjust this trip open)', size: 'phone',
  opts: { noTrip: true, look: 'night' }, run: async function (page) {
  await nshot(page, 'night-live-start');
  await page.click('#adjBtn').catch(function () {}); await page.waitForTimeout(150);
  await nightOk(page, 'Live Start');
} });
SCENARIOS.push({ name: 'Night: Live trip, Trip tools sheet, stop dialog and hand-over box show only reds (QR on its pale panel only while open)', size: 'phone',
  opts: { look: 'night' }, run: async function (page) {
  await page.waitForTimeout(400);
  await nshot(page, 'night-live-trip');
  await nightOk(page, 'Live trip');
  await page.click('#toolsBtn'); await page.waitForTimeout(300);
  await nshot(page, 'night-trip-tools');
  await nightOk(page, 'Trip tools sheet', '#toolsSheet');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.click('#stopBtn'); await page.waitForTimeout(250);
  await nshot(page, 'night-stop-dialog');
  await nightOk(page, 'stop dialog', '#stopDialog');
  await page.evaluate(function () { var d = document.getElementById('stopDialog'); d.hidden = true; if (d.open && d.close) d.close(); });
  await page.click('#toolsBtn'); await page.waitForTimeout(200);
  await page.click('#contBtn');
  await page.waitForFunction(function () { return /\d{3} \d{3}/.test(document.getElementById('contCode').textContent); }, null, { timeout: 5000 });
  await page.waitForTimeout(500);
  var q = await page.evaluate(function () {
    var box = document.getElementById('contQr'), br = document.getElementById('contQrBright');
    return { bg: getComputedStyle(box).backgroundColor, shown: !box.hidden, bright: br && br.checkVisibility() ? br.textContent.trim() : null };
  });
  ok(q.shown && q.bg !== 'rgb(255, 255, 255)', 'QR panel: ' + JSON.stringify(q));
  ok(q.bright === 'Raise your screen brightness if the other camera can\'t read it.', 'brightness line: ' + q.bright);
  await page.$eval('#contBox', function (e) { e.scrollIntoView({ block: 'start' }); }); await page.waitForTimeout(300);
  await nshot(page, 'night-handover-qr');
  await nightOk(page, 'hand-over box', '#contBox');
} });
SCENARIOS.push({ name: 'Night: the overdue notice is still plainly an alert (bold, edged, in words) in reds', size: 'phone',
  opts: { look: 'night', overdueInMs: -60e3 }, run: async function (page) {
  await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  var a = await page.evaluate(function () {
    var e = document.getElementById('odAlert'), cs = getComputedStyle(e), b = e.querySelector('#odAlertText');
    return { border: parseFloat(cs.borderTopWidth), bold: b ? +getComputedStyle(b).fontWeight : 0, text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) };
  });
  ok(a.border >= 2 && a.bold >= 700 && /overdue|not in|hasn't/i.test(a.text), 'overdue notice: ' + JSON.stringify(a));
  await nshot(page, 'night-overdue');
  await nightOk(page, 'overdue');
} });
SCENARIOS.push({ name: 'Night: a tip shows only reds', size: 'phone',
  opts: { look: 'night', freshTips: true }, run: async function (page) {
  await waitTip(page, 6000); await page.waitForTimeout(300);
  await nshot(page, 'night-tip');
  await nightOk(page, 'tip', '.cxtip');
  await nightOk(page, 'Live trip with a tip');
} });
SCENARIOS.push({ name: 'Night: the tour shows only reds on every card', size: 'phone',
  opts: { noTrip: true, file: 'tour.html', waitFor: '#tourCard h1', look: 'night' }, run: async function (page) {
  for (var i = 0; i < 5; i++) {
    if (i === 1) await nshot(page, 'night-tour');
    await nightOk(page, 'tour card ' + (i + 1));
    if (i < 4) { await page.click('#tourNext'); await page.waitForTimeout(350); }
  }
} });
SCENARIOS.push({ name: 'Night: Setup welcome shows only reds', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '.ob', look: 'night', seed: { 'cx:beta:setup': { done: false } } }, run: async function (page) {
  await nshot(page, 'night-setup');
  await nightOk(page, 'Setup welcome');
} });
SCENARIOS.push({ name: 'Night: My Trips, Family tab, Boat, Log and Share show only reds', size: 'phone',
  opts: { noTrip: true, file: 'mytrips.html', look: 'night' }, run: async function (page) {
  for (var f of ['mytrips.html', 'family-tab.html', 'boat.html', 'log.html', 'share.html', 'safety.html', 'customs.html', 'float-plan.html#captain']) {
    await page.goto(page.url().replace(/[^\/]*$/, f), { waitUntil: 'load' }); await page.waitForTimeout(500);
    await nightOk(page, f);
  }
} });
SCENARIOS.push({ name: 'Night: the tracking page (family) is not changed: it follows the follower\'s phone', size: 'phone',
  opts: { file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, scheme: 'dark', waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
  var l = await page.evaluate(function () { return { attr: document.documentElement.getAttribute('data-look'), bg: getComputedStyle(document.body).backgroundColor, looksJs: !!window.CXLook }; });
  ok(l.attr === null && l.bg === 'rgb(11, 26, 38)' && !l.looksJs, JSON.stringify(l));
} });
PLAN_SCENARIOS.push({ name: 'Night: Plan shows only reds on black (map included)', size: 'phone', opts: { look: 'night' }, run: async function (h) {
  await nshot(h.page, 'night-plan');
  await nightOk(h.page, 'Plan');
} });

// ---- The route coloured by leg (Batch 7) ----
// A stand-in forecast with mixed legs: seas always over the 4 ft limit at the fourth route point
// (Mangrove Cay), and at Crab Cay 3 ft or more (within a foot) on even hours only, so departures
// an hour apart colour the last legs differently.
var MIXED = function (pt, hr) { return pt === 3 ? 3.4 : pt === 5 ? (hr % 2 ? 0 : 2.1) : 0; };
// What the map shows, and what the picked departure's scored rows say it should show.
function legState(page) {
  return page.evaluate(function () {
    var sel = document.querySelector('#deps .dep.sel');
    var o = sel && sel._o;
    var want = o ? TripMath.legLevels(o.rows) : null;
    var got = Array.prototype.map.call(document.querySelectorAll('#map path.leg'), function (p) {
      var cs = getComputedStyle(p), lv = /leg-(\w+)/.exec(p.getAttribute('class'))[1];
      return { lv: lv, stroke: cs.stroke, dash: cs.strokeDasharray, width: parseFloat(cs.strokeWidth), cap: cs.strokeLinecap };
    });
    var lg = document.getElementById('legLegend'), r = lg.getBoundingClientRect();
    var probe = function (v) { var d = document.createElement('div'); d.style.color = 'var(' + v + ')'; document.body.appendChild(d); var c = getComputedStyle(d).color; d.remove(); return c; };
    // The dark casing under each leg (fix round): one per leg, wider than its leg.
    var cases = Array.prototype.map.call(document.querySelectorAll('#map path.leg-case'), function (p) {
      var cs = getComputedStyle(p); return { stroke: cs.stroke, op: parseFloat(cs.strokeOpacity), width: parseFloat(cs.strokeWidth), dash: cs.strokeDasharray };
    });
    // The route-point dots (circle markers): their fill and edge.
    var dots = Array.prototype.map.call(document.querySelectorAll('#map .leaflet-overlay-pane path.leaflet-interactive'), function (p) {
      var cs = getComputedStyle(p); return { fill: cs.fill, stroke: cs.stroke };
    });
    return { want: want, got: got, cases: cases, dots: dots, maybeCol: probe('--maybe'), dep: o ? o.dep.getTime() : null, plain: !!document.querySelector('#map path[stroke-dasharray="6 6"]'),
      legend: { shown: lg.checkVisibility() && r.height > 0, text: lg.innerText.replace(/\s+/g, ' ').trim(),
        sizes: Array.prototype.map.call(lg.querySelectorAll('li span, p'), function (e) { return e.checkVisibility() ? parseFloat(getComputedStyle(e).fontSize) : 99; }) },
      colours: { go: probe('--go'), maybe: probe('--maybefill'), no: probe('--no') } };
  });
}
function legsMatch(st, where) {
  ok(st.want && st.want.length, where + ': no departure picked');
  var got = st.got.map(function (g) { return g.lv; }).join(',');
  ok(got === st.want.join(','), where + ': map legs ' + got + ', the departure says ' + st.want.join(','));
  ok(!st.plain, where + ': the plain dashed route still shows under the legs');
}
// Contrast of a casing (colour at an opacity) laid over a map colour, against that map colour.
function rgbOf(c) { var m = /rgba?\(([^)]+)\)/.exec(c); var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return v.slice(0, 3); }
function lumOf(v) { return v.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce(function (a, x, i) { return a + x * [0.2126, 0.7152, 0.0722][i]; }, 0); }
function casingContrast(cs, mapRgb) {
  var c = rgbOf(cs.stroke), a = isNaN(cs.op) ? 1 : cs.op;
  var mix = c.map(function (x, i) { return x * a + mapRgb[i] * (1 - a); });
  var l1 = lumOf(mix), l2 = lumOf(mapRgb);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
// Light and Dark: a casing under every leg, 2 px or so wider, at least 3:1 against the pale chart
// sea (Esri ocean, about #D4E6F1), the paler shallows (#E8F1F6) and land (white).
function casingsOk(st, where) {
  ok(st.cases.length === st.got.length, where + ': ' + st.cases.length + ' casings for ' + st.got.length + ' legs');
  st.cases.forEach(function (c, i) {
    var g = st.got[i];
    ok(g && c.width >= g.width + 1.5, where + ': casing ' + c.width + ' px under a ' + (g && g.width) + ' px leg');
    ok(c.dash === 'none', where + ': casing is dashed');
    [[212, 230, 241], [232, 241, 246], [255, 255, 255]].forEach(function (m) {
      var k = casingContrast(c, m);
      ok(k >= 3, where + ': casing ' + c.stroke + ' at ' + c.op + ' is ' + k.toFixed(2) + ':1 on rgb(' + m.join(',') + ')');
    });
  });
}
// The route-point dots never take a leg colour (green, amber, red).
function dotsOk(st, where) {
  ok(st.dots.length >= 2, where + ': no route-point dots');
  var legCols = [st.colours.go, st.colours.maybe, st.colours.no, st.maybeCol, 'rgb(242, 179, 61)'];
  st.dots.forEach(function (d) {
    ok(legCols.indexOf(d.fill) < 0, where + ': a route-point dot is filled ' + d.fill + ' (a leg colour)');
  });
}
async function toMap(page) { await page.$eval('#mapCard', function (e) { e.scrollIntoView({ block: 'start' }); }); await page.waitForTimeout(300); }
// Tap other departure times (Show all) until the legs change; the map follows each tap.
async function tapUntilLegsChange(page, first) {
  if (await page.$('#depsAll:not([hidden])')) { var t = await page.$eval('#depsAll', function (b) { return b.textContent; }); if (/Show all/.test(t)) await page.click('#depsAll'); }
  var n = await page.$$eval('#deps .dep', function (l) { return l.length; });
  for (var i = 0; i < n; i++) {
    var cards = await page.$$('#deps .dep');
    var pressed = await cards[i].getAttribute('aria-pressed'); if (pressed === 'true') continue;
    await cards[i].click(); await page.waitForTimeout(80);
    var st = await legState(page);
    legsMatch(st, 'after tapping departure ' + (i + 1));
    if (st.want.join() !== first.want.join()) return st;
  }
  throw new Error('no departure time changed the legs (' + n + ' tried)');
}
['light', 'dark'].forEach(function (lk) {
  PLAN_SCENARIOS.push({ name: 'Route by leg (' + lk + '): solid green, amber and red legs on a dark casing, the legend in words, recoloured with the departure and the day', size: 'phone',
    opts: { look: lk, scheme: lk, pointWave: MIXED }, run: async function (h) {
    var page = h.page;
    if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: route-by-leg check skipped)'); return; }
    var st = await legState(page);
    legsMatch(st, 'first view');
    var lvs = st.got.map(function (g) { return g.lv; });
    ok(lvs.indexOf('no') >= 0 && lvs.indexOf('go') >= 0, 'want a mix of legs, got ' + lvs.join(','));
    // All three solid (RJ, Dec 18: colour plus the legend words); dotted is kept for no forecast.
    st.got.forEach(function (g) {
      ok(g.lv !== 'none', 'a no-forecast leg on a departure with a full forecast');
      ok(g.stroke === st.colours[g.lv], g.lv + ' leg is ' + g.stroke + ', want ' + st.colours[g.lv]);
      ok(g.dash === 'none', g.lv + ' leg is not solid: ' + g.dash);
    });
    ok(st.legend.shown, 'no legend under the map');
    ['Green: within your limits', 'Amber: crossable, not comfortable', 'Red: over your limits', 'Dotted white: no forecast', 'For the departure you picked.'].forEach(function (w) {
      ok(st.legend.text.indexOf(w) >= 0, 'legend lacks "' + w + '": ' + st.legend.text);
    });
    ok(st.legend.sizes.every(function (z) { return z >= 14; }), 'legend text under 14 px: ' + st.legend.sizes.join(','));
    casingsOk(st, lk);
    dotsOk(st, lk);
    var shotNow = async function () { await toMap(page); await nshot(page, 'b7-legs-' + lk); };
    if (lvs.indexOf('maybe') >= 0) await shotNow();
    var after = await tapUntilLegsChange(page, st);
    ok(after.dep !== st.dep, 'the picked departure did not change');
    if (lvs.indexOf('maybe') < 0) await shotNow();     // the screenshot shows all three kinds of leg
    // Another day: the legs follow its departure.
    await page.click('#days button:nth-child(3)');
    await page.waitForFunction(function () { return document.querySelector('#call .badge:not(.na)'); }, null, { timeout: 5000 });
    await page.waitForTimeout(200);
    legsMatch(await legState(page), 'another day');
  } });
});
PLAN_SCENARIOS.push({ name: 'Route by leg (night): all red, told apart by line (thin, dashed, thick); legend says so; Night scan passes', size: 'phone',
  opts: { look: 'night', pointWave: MIXED }, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: route-by-leg check skipped)'); return; }
  var st = await legState(page);
  legsMatch(st, 'Night');
  var by = {}; st.got.forEach(function (g) { by[g.lv] = g; });
  ok(by.go && by.no, 'want go and no legs in Night: ' + Object.keys(by).join(','));
  ok(by.go.dash === 'none', 'Night go leg is not solid: ' + by.go.dash);
  ok(by.no.dash === 'none' && by.no.width >= by.go.width + 3, 'Night no leg is not solid and thick: ' + by.no.dash + ' ' + by.no.width + ' (thin ' + by.go.width + ')');
  var after = by.maybe ? st : await tapUntilLegsChange(page, st);
  after.got.forEach(function (g) { by[g.lv] = by[g.lv] || g; });
  ok(by.maybe && by.maybe.dash !== 'none' && !/^0\.1/.test(by.maybe.dash) && by.maybe.cap === 'butt', 'Night crossable leg is not dashed: ' + JSON.stringify(by.maybe));
  ['Thin: within your limits', 'Dashed: crossable, not comfortable', 'Thick: over your limits', 'Dotted: no forecast', 'For the departure you picked.'].forEach(function (w) {
    ok(st.legend.text.indexOf(w) >= 0, 'Night legend lacks "' + w + '": ' + st.legend.text);
  });
  ok(!/Green|Amber|Red|white/.test(st.legend.text), 'Night legend names colours: ' + st.legend.text);
  ok(st.cases.length === st.got.length, 'Night: ' + st.cases.length + ' casings for ' + st.got.length + ' legs');
  st.cases.forEach(function (c) { var v = rgbOf(c.stroke); ok(Math.max.apply(null, v) <= 48, 'Night casing is not near-black: ' + c.stroke); });
  await toMap(page); await nshot(page, 'b7-legs-night');     // the departure with a dotted leg
  await nightOk(page, 'Plan with coloured legs');
} });

// A departure the forecast does not fully cover (the call says No data): the whole route dotted white
// (Night: faint red dots), no coloured legs, even where some route points have a forecast (fix round,
// item 1; RJ, Dec 18). The legend shows, with its "no forecast" line.
['light', 'night'].forEach(function (lk) {
PLAN_SCENARIOS.push({ name: 'Route by leg (' + lk + '): a departure past the forecast shows the whole route dotted, no coloured legs', size: 'phone',
  opts: { look: lk, scheme: lk === 'night' ? 'dark' : lk, pointWave: MIXED }, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: route-by-leg check skipped)'); return; }
  ok((await legState(page)).got.length > 0, 'no legs before the test');
  // The forecast runs out at the last route point (Green Turtle) from noon tomorrow (the day shown):
  // no seas and no wind there, so later departures say No data while their first legs have a forecast.
  await page.evaluate(function () {
    var pt = FC.route[FC.route.length - 1], cut = function (v, i) { return i >= 36 ? null : v; };
    pt.m.hourly.wave_height = pt.m.hourly.wave_height.map(cut);
    pt.w.hourly.wind_speed_10m = pt.w.hourly.wind_speed_10m.map(cut);
    render();
  });
  await page.waitForTimeout(200);
  if (await page.$('#depsAll:not([hidden])')) { var t = await page.$eval('#depsAll', function (b) { return b.textContent; }); if (/Show all/.test(t)) await page.click('#depsAll'); await page.waitForTimeout(100); }
  var nd = page.locator('#deps .dep', { hasText: 'no data' }).first();
  ok(await nd.count(), 'no departure says no data');
  await nd.click(); await page.waitForTimeout(150);
  var st = await legState(page);
  ok(/No data/.test(await page.$eval('#call', function (e) { return e.textContent; })), 'the call does not say No data');
  var lvs = st.got.map(function (g) { return g.lv; });
  ok(lvs.length === st.want.length && lvs.every(function (l) { return l === 'none'; }), 'coloured legs shown with no forecast for the whole route: ' + lvs.join(','));
  ok(!st.plain, 'the plain dashed route still shows');
  st.got.forEach(function (g) {
    ok(/^0\.1/.test(g.dash) && g.cap === 'round', 'a no-forecast leg is not dotted: ' + g.dash + ' ' + g.cap);
    if (lk === 'light') ok(g.stroke === 'rgb(255, 255, 255)', 'a no-forecast leg is not white: ' + g.stroke);
  });
  ok(st.cases.length === st.got.length, st.cases.length + ' casings for ' + st.got.length + ' dotted legs');
  ok(st.legend.shown && st.legend.text.indexOf(lk === 'night' ? 'Dotted: no forecast' : 'Dotted white: no forecast') >= 0, 'legend lacks the no-forecast line: ' + st.legend.text);
  if (lk === 'light') casingsOk(st, 'no forecast');
  await toMap(page); await nshot(page, 'b7-noforecast-' + lk);
  if (lk === 'night') await nightOk(page, 'Plan with no forecast');
} });
});

// ---- Night fix round (Batch 6b review) ----
// The anchor in the page heading and on the Plan tab: a drawn icon (SVG) or a text-style symbol (U+FE0E).
function anchorOk(page, sel) {
  return page.evaluate(function (sel) {
    var e = document.querySelector(sel); if (!e) return 'missing ' + sel;
    var svg = e.querySelector('svg');
    if (svg) { var st = getComputedStyle(svg).stroke, f = getComputedStyle(svg).fill; return /currentcolor/i.test(svg.getAttribute('stroke') || svg.getAttribute('fill') || '') ? '' : 'svg not in the text colour: ' + st + ' ' + f; }
    var t = e.textContent;
    return t.indexOf('\u2693') < 0 ? 'no anchor in ' + JSON.stringify(t) : t.indexOf('\u2693\uFE0E') >= 0 ? '' : 'anchor without U+FE0E: ' + JSON.stringify(t);
  }, sel);
}
SCENARIOS.push({ name: 'Night fixes: the anchor in the Live heading and on the Plan tab is a drawn icon or text-style, never a colour emoji', size: 'phone',
  opts: { noTrip: true, look: 'night' }, run: async function (page) {
  var a = await anchorOk(page, 'header h1'); ok(!a, 'Live heading: ' + a);
  a = await anchorOk(page, 'nav.tabbar a[href*="index.html"] .ic'); ok(!a, 'Plan tab: ' + a);
  var em = await emojiScan(page, 'nav.tabbar'); ok(!em.length, 'tab bar: ' + em.join(' | '));
} });
SCENARIOS.push({ name: 'Night fixes: the tracking page heading anchor is a drawn icon or text-style too', size: 'phone',
  opts: { file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .leaflet-control-container button' }, run: async function (page) {
  await page.waitForTimeout(500);
  var a = await anchorOk(page, 'h1#title'); ok(!a, 'tracking page heading: ' + a);
  ok(/Practice run/.test(await page.$eval('h1#title', function (e) { return e.textContent; })), 'the boat name is not in the heading');
  var em = await emojiScan(page); ok(!em.length, 'tracking page: ' + em.join(' | '));
} });
SCENARIOS.push({ name: 'Night fixes: Menu says to turn the screen brightness down, in Night only', size: 'phone',
  opts: { noTrip: true, file: 'menu.html', waitFor: '#lookSeg', look: 'night' }, run: async function (page) {
  var r = await page.evaluate(function () { var e = document.getElementById('lookDim'); return e && e.checkVisibility() ? e.textContent.trim() : null; });
  ok(r === 'At night, also turn your screen brightness down: the app can\'t do that for you.', 'Night: ' + r);
  await page.click('#lookSeg button[data-look="dark"]'); await page.waitForTimeout(100);
  r = await page.evaluate(function () { var e = document.getElementById('lookDim'); return e && e.checkVisibility(); });
  ok(r === false, 'still shown in Dark');
  await page.click('#lookSeg button[data-look="night"]'); await page.waitForTimeout(100);
  await page.$eval('#lookBox', function (e) { e.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(200);
  await nshot(page, 'night-menu');
  await nightOk(page, 'Menu with the brightness note');
} });
async function panelFrame(page, tab) {
  await page.click('nav.tabbar a[href*="' + tab + '"]');
  await page.waitForSelector('.lp.lp-on iframe', { timeout: 5000 });
  var f = await (await page.$('.lp iframe')).contentFrame();
  await f.waitForLoadState('load'); await page.waitForTimeout(300);
  return f;
}
function attrOf(p) { return p.evaluate(function () { return document.documentElement.getAttribute('data-look'); }); }
SCENARIOS.push({ name: 'Night fixes: Live and a panel over it never disagree (opening the panel, either one re-checking, a choice in the panel)', size: 'phone',
  opts: { look: 'auto', clockAt: etAt(12) }, run: async function (page) {
  ok(await attrOf(page) === 'dark', 'Live at noon: ' + await attrOf(page));
  // The sun sets while nothing has re-checked yet; then the captain opens Menu over the trip.
  await page.clock.setSystemTime(etAt(22));
  var f = await panelFrame(page, 'menu.html');
  var l = [await attrOf(page), await attrOf(f)];
  ok(l[0] === 'night' && l[1] === 'night', 'after opening the panel at 22:00 (Live, panel): ' + l);
  // Morning: only the panel re-checks (its own timer came first).
  await page.clock.setSystemTime(etAt(12) + 86400e3);
  await f.evaluate(function () { window.CXLook.refresh(); });
  l = [await attrOf(page), await attrOf(f)];
  ok(l[0] === 'dark' && l[1] === 'dark', 'panel re-checked next noon (Live, panel): ' + l);
  // Night again: only Live re-checks.
  await page.clock.setSystemTime(etAt(22) + 86400e3);
  await page.evaluate(function () { window.CXLook.refresh(); });
  l = [await attrOf(page), await attrOf(f)];
  ok(l[0] === 'night' && l[1] === 'night', 'Live re-checked next 22:00 (Live, panel): ' + l);
  // A choice in the Menu panel: Live follows at once.
  await f.click('#lookSeg button[data-look="light"]'); await page.waitForTimeout(200);
  l = [await attrOf(page), await attrOf(f)];
  ok(l[0] === 'light' && l[1] === 'light', 'Light chosen in the panel (Live, panel): ' + l);
} });
SCENARIOS.push({ name: 'Night coverage: the Menu panel over Live shows only reds', size: 'phone',
  opts: { look: 'night' }, run: async function (page) {
  var f = await panelFrame(page, 'menu.html');
  await nightOk(f, 'Menu panel (inside)');
  await nightOk(page, 'Live with the Menu panel open');
} });
SCENARIOS.push({ name: 'Night coverage: the Live home-port picker shows only reds (map, fields)', size: 'phone',
  opts: { noTrip: true, look: 'night' }, run: async function (page) {
  await page.click('#adjBtn'); await page.waitForTimeout(200);
  await page.locator('#hpBtn').scrollIntoViewIfNeeded();
  await page.click('#hpBtn'); await page.waitForSelector('#hpMap.leaflet-container', { timeout: 5000 }); await page.waitForTimeout(300);
  await nightOk(page, 'home-port picker');
} });
SCENARIOS.push({ name: 'Night coverage: My Trips past-trip map shows only reds', size: 'phone',
  opts: { noTrip: true, file: 'mytrips.html', seed: PAST, waitFor: '.pasttrip', look: 'night' }, run: async function (page) {
  await page.click('.pasttrip button:text-is("View track")');
  await page.waitForSelector('.pmap.leaflet-container', { timeout: 5000 }); await page.waitForTimeout(400);
  await nightOk(page, 'My Trips with a past-trip map');
} });
SCENARIOS.push({ name: 'Night coverage: the one Setup page shows only reds (fields, problems, friend marks, route map)', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', seed: MYROUTE, waitFor: '#obStart', look: 'night' }, run: async function (page) {
  // Batch 7b: the question steps are gone; the one page, its problems and the map are scanned instead.
  await page.click('#obStart'); await page.waitForSelector('#f_name'); await page.waitForTimeout(250);
  await nightOk(page, 'Setup page');
  await page.click('#obEstimate'); await page.click('#obAdd');
  await nightOk(page, 'Setup page with an estimate and a new follower');
  await page.click('#rtWhere'); await page.waitForSelector('#whereSheet[open]'); await page.waitForTimeout(200);
  await nightOk(page, 'the Where to sheet');
  await page.keyboard.press('Escape');
  await typeIn(page, 'f_name', ' '); await page.keyboard.press('Backspace');
  await typeIn(page, 'f_length', '31 feet, 215 gallons');
  await page.click('#obSave'); await page.waitForTimeout(300);
  ok(await page.isVisible('#e_name') && await page.isVisible('#e_length'), 'no problems shown');
  await nshot(page, 'night-setup-errors');
  await nightOk(page, 'Setup page with problems shown');
  await obDraw(page);
  await page.waitForSelector('#obMap.leaflet-container', { timeout: 5000 }); await page.waitForTimeout(300);
  await nightOk(page, 'Setup route map');
} });
SCENARIOS.push({ name: 'Night coverage: Live trip at iPad size shows only reds', size: 'ipad',
  opts: { look: 'night' }, run: async function (page) {
  await page.waitForTimeout(400);
  await nightOk(page, 'Live trip (iPad)');
} });
PLAN_SCENARIOS.push({ name: 'Night coverage: Plan at iPad size shows only reds', size: 'ipad', opts: { look: 'night' }, run: async function (h) {
  await nightOk(h.page, 'Plan (iPad)');
  var a = await anchorOk(h.page, 'header h1'); ok(!a, 'Plan heading: ' + a);
} });
PLAN_SCENARIOS.push({ name: 'Night coverage: Plan with a marine warning in force shows only reds (no colour warning sign)', size: 'phone',
  opts: { look: 'night', alerts: [{ properties: { event: 'Small Craft Advisory', onset: new Date(Date.now() - 3600e3).toISOString(), ends: new Date(Date.now() + 4 * 86400e3).toISOString(), areaDesc: 'Jupiter Inlet to Deerfield Beach' } }] }, run: async function (h) {
  var page = h.page;
  await page.waitForFunction(function () { return document.querySelector('#warnings li.warn'); }, null, { timeout: 8000 });
  await page.$eval('#warnings', function (e) { e.scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(200);
  await nightOk(page, 'Plan with a warning');
  var w = await page.$eval('#warnings li.warn', function (e) { return { svg: !!e.querySelector('svg'), text: e.textContent }; });
  ok(w.svg || /\u26a0\ufe0e/.test(w.text), 'warning sign: ' + JSON.stringify(w));
  ok(/Small Craft Advisory/.test(w.text), 'warning words: ' + w.text);
} });
PLAN_SCENARIOS.push({ name: 'Night fixes: a map pop-up (close button included) shows only reds', size: 'phone', opts: { look: 'night' }, run: async function (h) {
  var page = h.page;
  var made = await page.evaluate(function () {
    if (typeof L === 'undefined' || typeof map === 'undefined') return false;
    L.popup().setLatLng(map.getCenter()).setContent('Test pop-up').openOn(map); return true;
  });
  if (!made) { console.log('(no Leaflet: map pop-up check skipped)'); return; }
  await page.waitForSelector('.leaflet-popup', { timeout: 3000 });
  await nightOk(page, 'map pop-up', '.leaflet-popup');
} });

// ---- Swipe between Live and Route weather (Batch 9) ----
async function views(page) {
  return page.evaluate(function () {
    function r(id) { var e = document.getElementById(id); if (!e) return null; var b = e.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height,
        shown: b.width > 0 && e.checkVisibility({ visibilityProperty: true }) }; }
    var tl = document.querySelector('#views [role=tablist]');
    var tabs = Array.prototype.map.call(document.querySelectorAll('#views [role=tab]'), function (t) {
      var b = t.getBoundingClientRect(), cs = getComputedStyle(t);
      return { id: t.id, text: t.textContent.trim(), sel: t.getAttribute('aria-selected'), tab: t.getAttribute('tabindex'),
        controls: t.getAttribute('aria-controls'), h: b.height, w: b.width, px: parseFloat(cs.fontSize), focus: document.activeElement === t };
    });
    return { tablist: tl ? tl.checkVisibility() : false, tabs: tabs, live: r('vpLive'), wx: r('vpWx'), vw: document.documentElement.clientWidth,
      thumb: r('thumbBar'), stats: r('statsCard'), tools: r('toolsBtn') };
  });
}
function selTab(v) { var t = v.tabs.filter(function (x) { return x.sel === 'true'; }); return t.length === 1 ? t[0].id : 'none (' + t.length + ')'; }
async function wxRows(page) {
  return page.evaluate(function () {
    return { from: (document.getElementById('rwFrom') || {}).textContent || '', head: (document.getElementById('rwHead') || {}).textContent || '',
      rows: Array.prototype.map.call(document.querySelectorAll('#rwList li'), function (li) {
        return { name: li.querySelector('.rwName').textContent.trim(), t: +li.dataset.t, nm: +li.dataset.nm, lv: (li.querySelector('.lv') || {}).textContent || '', text: li.textContent.replace(/\s+/g, ' ').trim() };
      }), wp: WP.map(function (p) { return p.name; }) };
  });
}
SCENARIOS.push({ name: 'Views: Live and Route weather tabs by the dots; Live chosen first; 44 px, 14 px and up (Batch 9)', size: 'phone', opts: { forecast: true }, run: async function (page) {
  var v = await views(page);
  ok(v.tablist, 'no tab row');
  ok(v.tabs.map(function (t) { return t.text; }).join(' / ') === 'Live / Route weather', 'tabs: ' + JSON.stringify(v.tabs));
  ok(selTab(v) === 'vtLive', 'chosen first: ' + selTab(v));
  ok(v.tabs[0].controls === 'vpLive' && v.tabs[1].controls === 'vpWx', 'aria-controls: ' + JSON.stringify(v.tabs));
  ok(v.tabs[0].tab === '0' && v.tabs[1].tab === '-1', 'one tab stop: ' + JSON.stringify(v.tabs));
  v.tabs.forEach(function (t) { ok(t.h >= 44 && t.w >= 44 && t.px >= 14, t.text + ': ' + px(t.w) + ' x ' + px(t.h) + ', ' + t.px + ' px text'); });
  ok(await page.$$eval('#views .vDots i', function (l) { return l.length; }) === 2, 'two dots');
  ok(v.live.shown && !v.wx.shown, 'Live showing, Route weather hidden: ' + JSON.stringify([v.live.shown, v.wx.shown]));
  ok(v.live.left >= -1 && v.live.right <= v.vw + 1, 'Live pane on screen');
} });
SCENARIOS.push({ name: 'Views: a swipe left shows Route weather, a swipe right brings Live back; the thumb bar stays put and nothing covers it', size: 'phone', shot: 'b9-swipe-wx', opts: { forecast: true }, run: async function (page) {
  var before = await views(page);
  var y = before.stats.top + before.stats.h / 2;
  await swipeXY(page, 330, y, -220, 6);
  var v = await views(page);
  ok(selTab(v) === 'vtWx', 'after a swipe left: ' + selTab(v));
  ok(v.wx.shown && !v.live.shown, 'Route weather shown: ' + JSON.stringify([v.live.shown, v.wx.shown]));
  ok(v.wx.left >= -1 && v.wx.right <= v.vw + 1, 'Route weather on screen: ' + JSON.stringify(v.wx));
  ok(Math.abs(v.thumb.top - before.thumb.top) < 1 && Math.abs(v.thumb.h - before.thumb.h) < 1, 'thumb bar moved: ' + JSON.stringify([before.thumb, v.thumb]));
  var top = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#thumbBar button'), function (b) {
      var r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return e && (e === b || b.contains(e));
    });
  });
  ok(top.length === 2 && top[0] && top[1], 'something covers the thumb bar: ' + JSON.stringify(top));
  await swipeXY(page, 60, y, 220, 6);
  v = await views(page);
  ok(selTab(v) === 'vtLive', 'after a swipe right: ' + selTab(v));
} });
SCENARIOS.push({ name: 'Views: a sideways swipe that starts on the map moves the map, not the views', size: 'phone', opts: { forecast: true }, run: async function (page) {
  var m = await rect(page, '#map');
  await swipeXY(page, m.left + m.width * 0.8, m.top + m.height / 2, -200, 4);
  var v = await views(page);
  ok(selTab(v) === 'vtLive', 'views switched from a swipe on the map: ' + selTab(v));
} });
SCENARIOS.push({ name: 'Views: the two tab buttons switch views; arrow keys move between them (tabs pattern)', size: 'phone', opts: { forecast: true }, run: async function (page) {
  await page.click('#vtWx'); await page.waitForTimeout(400);
  var v = await views(page);
  ok(selTab(v) === 'vtWx' && v.wx.shown, 'Route weather button: ' + selTab(v));
  await page.click('#vtLive'); await page.waitForTimeout(400);
  v = await views(page);
  ok(selTab(v) === 'vtLive' && v.live.shown, 'Live button: ' + selTab(v));
  await page.focus('#vtLive'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400);
  v = await views(page);
  ok(selTab(v) === 'vtWx' && v.tabs[1].focus && v.tabs[1].tab === '0', 'ArrowRight: ' + JSON.stringify(v.tabs));
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(400);
  v = await views(page);
  ok(selTab(v) === 'vtLive' && v.tabs[0].focus, 'ArrowLeft: ' + JSON.stringify(v.tabs));
  // Not remembered between trips: nothing saved for it, and a reload opens on Live.
  await page.click('#vtWx'); await page.waitForTimeout(300);
  var keys = await page.evaluate(function () { return Object.keys(localStorage).filter(function (k) { return /view/i.test(k); }); });
  ok(!keys.length, 'saved: ' + keys);
} });
SCENARIOS.push({ name: 'Route weather: the rest of the route from the boat, next point first, with pass times, seas, period, wind and the Plan words; "Forecast from" time', size: 'phone', shot: 'b9-route-weather', opts: { forecast: true }, run: async function (page) {
  await page.click('#vtWx');
  await page.waitForFunction(function () { return document.querySelectorAll('#rwList li').length > 0; }, null, { timeout: 8000 });
  var w = await wxRows(page);
  var names = w.rows.map(function (r) { return r.name; });
  ok(names.length >= 1 && names.length < w.wp.length, 'rows: ' + names.join(' | '));
  ok(names.join('|') === w.wp.slice(w.wp.length - names.length).join('|'), 'not the rest of the route in order: ' + names.join(' | '));
  ok(names[names.length - 1] === w.wp[w.wp.length - 1], 'does not end at the destination');
  for (var i = 1; i < w.rows.length; i++) ok(w.rows[i].t > w.rows[i - 1].t && w.rows[i].nm > w.rows[i - 1].nm, 'times or distances out of order at ' + names[i]);
  w.rows.forEach(function (r) {
    ok(/Pass about \d{1,2}:\d\d [AP]M/.test(r.text), 'pass time: ' + r.text);
    ok(/Seas \d+\.\d ft, \d+ s/.test(r.text) && /Wind \d+ kt/.test(r.text), 'seas, period, wind: ' + r.text);
    ok(/^(Within|Near|Over) your limits$/.test(r.lv), 'level words: ' + r.lv);
  });
  ok(!/\bGO\b|NO-GO|CROSSABLE/.test(w.rows.map(function (r) { return r.text; }).join(' ')), 'Plan words on Live: ' + w.rows[0].text);
  ok(/For the rest of the route, at your current speed/.test(w.head), 'heading: ' + w.head);
  ok(/^Forecast from \d{1,2}:\d\d [AP]M ET\.$/.test(w.from), 'from line: ' + w.from);
  // Rounded so the list is not rebuilt every 10 seconds (a screen reader keeps its place).
  w.rows.forEach(function (r) { ok(r.t % 60e3 === 0 && Math.abs(r.nm * 10 - Math.round(r.nm * 10)) < 1e-9, 'data-t / data-nm not rounded: ' + r.t + ' ' + r.nm); });
  await page.waitForTimeout(300);     // the slide has finished (screenshot)
  ok(!new RegExp('\\bsa' + 'fe', 'i').test(await page.$eval('#vpWx', function (e) { return e.textContent; })), 'house word rule');
} });
SCENARIOS.push({ name: 'Route weather: no signal and nothing saved says so plainly; a saved forecast is marked as saved', size: 'phone', shot: 'b9-route-weather-none', run: async function (page) {
  await page.click('#vtWx');
  await page.waitForFunction(function () { return /No forecast/.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 8000 });
  var w = await wxRows(page);
  ok(/^No forecast on this phone yet/.test(w.from), 'from line: ' + w.from);
  ok(w.rows.length === 0 || w.rows.every(function (r) { return !/Seas \d/.test(r.text); }), 'made-up numbers with no forecast');
  var b = await rect(page, '#rwAgain');
  ok(b && b.shown && b.height >= 44, 'Try again button: ' + JSON.stringify(b));
} });
SCENARIOS.push({ name: 'Route weather: with no signal later, the forecast saved on this phone shows and says so', size: 'phone', opts: { forecast: true }, run: async function (page) {
  await page.click('#vtWx');
  await page.waitForFunction(function () { return /^Forecast from/.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 8000 });
  await page.context().route(/open-meteo\.com/, function (r) { return r.abort(); });
  await page.click('#rwAgain');
  await page.waitForFunction(function () { return /saved on this phone/.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 8000 });
  var w = await wxRows(page);
  ok(w.rows.length && w.rows.every(function (r) { return /Seas \d/.test(r.text); }), 'rows from the saved forecast: ' + JSON.stringify(w.rows.slice(0, 1)));
} });
SCENARIOS.push({ name: 'Views: iPad shows Live and Route weather side by side, no tabs and no swipe', size: 'ipad', shot: 'b9-ipad-both', opts: { forecast: true }, run: async function (page) {
  await page.waitForFunction(function () { return document.querySelectorAll('#rwList li').length > 0; }, null, { timeout: 12000 });
  var v = await views(page);
  ok(!v.tablist, 'tab row shows on iPad');
  ok(v.live.shown && v.wx.shown, 'both panes: ' + JSON.stringify([v.live.shown, v.wx.shown]));
  ok(v.live.right <= v.wx.left + 1 && Math.abs(v.live.top - v.wx.top) < 2, 'not side by side: ' + JSON.stringify([v.live, v.wx]));
  ok(v.wx.right <= v.vw + 1, 'Route weather off screen');
  await swipeXY(page, 600, v.wx.top + 40, -300, 4);
  var v2 = await views(page);
  ok(Math.abs(v2.wx.left - v.wx.left) < 1 && v2.live.shown, 'a swipe moved the panes');
} });
SCENARIOS.push({ name: 'Views: reduced motion: the views change with no slide', size: 'phone', opts: { forecast: true }, run: async function (page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  var d = await page.$eval('#viewTrack', function (e) { return getComputedStyle(e).transitionDuration; });
  ok(/^0s(, 0s)*$/.test(d), 'transition ' + d);
} });
SCENARIOS.push({ name: 'Night: Route weather shows only reds', size: 'phone', shot: 'b9-night-wx', opts: { forecast: true, look: 'night', seed: { 'cx:beta:setup': { done: true, limits: { seasFt: 2, windKt: 10, noNorthInStream: true } } } }, run: async function (page) {
  await page.click('#vtWx');
  await page.waitForFunction(function () { return document.querySelectorAll('#rwList li').length > 0; }, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  await nightOk(page, 'Route weather');
} });

// ---- Batch 9 review fixes ----
SCENARIOS.push({ name: 'Views review: a fault in Route weather never stops the overdue notice', size: 'phone', opts: { forecast: true, overdueInMs: 4000 }, run: async function (page) {
  ok(await page.$eval('#odAlert', function (e) { return e.hidden; }), 'overdue notice already showing');
  await page.click('#vtWx'); await page.waitForTimeout(300);
  await page.evaluate(function () { window.CXViews.update = function () { throw new Error('route weather fault'); }; });
  await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 10000 });
  var od = await page.$eval('#odLine', function (e) { return e.textContent.trim(); });
  ok(/^Overdue notice showing since .+\.$/.test(od), 'overdue line "' + od + '"');
  var st = await page.$eval('#status', function (e) { return e.textContent.trim(); });
  ok(st.length > 0, 'status line empty');
} });
SCENARIOS.push({ name: 'Views review: a fault in the views is caught and does not stop the trip screen', size: 'phone', opts: { forecast: true }, run: async function (page) {
  var r = await page.evaluate(function () {
    window.CXViews.reset = function () { throw new Error('reset fault'); };
    window.CXViews.update = function () { throw new Error('update fault'); };
    window.__errs = []; window.addEventListener('error', function (e) { window.__errs.push(e.message); });
  });
  await page.waitForTimeout(2500);   // practice runs render every second
  var t = await page.$eval('#sUnder', function (e) { return e.textContent; });
  ok(t && t !== '–', 'underway not shown: ' + t);
  r = await page.evaluate(function () { return window.__errs; });
  ok(!r.length, 'errors: ' + r.join(' / '));
} });
SCENARIOS.push({ name: 'Views review: a resize while Route weather shows keeps the map its proper height, and back on Live too', size: 'phoneToolbars', opts: { forecast: true }, run: async function (page) {
  var h0 = (await rect(page, '#map')).height;
  await page.click('#vtWx');
  await page.waitForFunction(function () { return document.querySelectorAll('#rwList li').length > 0; }, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  var hWx = (await rect(page, '#map')).height;
  ok(Math.abs(hWx - h0) < 2, 'choosing Route weather changed the map: ' + h0 + ' then ' + hWx);
  await page.setViewportSize({ width: 390, height: 760 }); await page.waitForTimeout(600);
  var h1 = (await rect(page, '#map')).height;
  await page.click('#vtLive'); await page.waitForTimeout(600);
  var h2 = (await rect(page, '#map')).height;
  await page.evaluate(function () { window.dispatchEvent(new Event('resize')); }); await page.waitForTimeout(600);
  var h3 = (await rect(page, '#map')).height;
  ok(h1 > 120 && Math.abs(h1 - h3) < 2, 'map while Route weather shows: ' + h1 + ', on Live: ' + h3);
  ok(Math.abs(h2 - h3) < 2, 'map after switching back: ' + h2 + ', on Live: ' + h3);
  ok(h3 >= h0, 'a taller screen made the map shorter: ' + h0 + ' then ' + h3);
  var v = await views(page);
  ok(v.tools.bottom <= v.thumb.top + 1, 'Trip tools under the thumb bar: ' + JSON.stringify([v.tools, v.thumb]));
} });
SCENARIOS.push({ name: 'Views review: no forecast is fetched on an iPad with no trip', size: 'ipad', opts: { forecast: true, noTrip: true }, run: async function (page) {
  var asked = 0;
  page.on('request', function (r) { if (/open-meteo\.com/.test(r.url())) asked++; });
  await page.evaluate(function () { window.dispatchEvent(new Event('resize')); });
  await page.waitForTimeout(2500);
  var before = await page.evaluate(function () { return performance.getEntriesByType('resource').filter(function (e) { return /open-meteo/.test(e.name); }).length; });
  ok(asked === 0 && before === 0, 'forecast asked for with no trip: ' + asked + ' + ' + before);
} });
SCENARIOS.push({ name: 'Route weather review: a forecast service that never answers stops waiting and shows the saved copy, with the button', size: 'phone', opts: { forecast: true }, run: async function (page) {
  await page.click('#vtWx');
  await page.waitForFunction(function () { return /^Forecast from/.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 8000 });
  // A fresh page with the saved copy and a service that hangs.
  await page.context().route(/open-meteo\.com/, function () { return new Promise(function () {}); });
  await page.evaluate(function () { sessionStorage.setItem('cx:test:seeded', '1'); });
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
  await page.evaluate(function () { window.__viewsTest = { waitMs: 1500 }; });
  await page.click('#vtWx');
  ok(/Getting the forecast/.test(await page.$eval('#rwFrom', function (e) { return e.textContent; })), 'not waiting first');
  await page.waitForFunction(function () { return /saved on this phone/.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 6000 });
  var w = await wxRows(page);
  ok(/couldn.t get a newer one/.test(w.from), 'from line: ' + w.from);
  ok(w.rows.length && w.rows.every(function (r) { return /Seas \d/.test(r.text); }), 'rows from the saved copy: ' + JSON.stringify(w.rows.slice(0, 1)));
  var b = await rect(page, '#rwAgain');
  ok(b && b.shown && b.height >= 44, 'Get the forecast again: ' + JSON.stringify(b));
} });
SCENARIOS.push({ name: 'Route weather review: a service that never answers and nothing saved says it could not get it', size: 'phone', opts: { forecast: true }, run: async function (page) {
  await page.context().route(/open-meteo\.com/, function () { return new Promise(function () {}); });
  await page.evaluate(function () { window.__viewsTest = { waitMs: 1500 }; });
  await page.click('#vtWx');
  await page.waitForFunction(function () { return /Couldn.t get the forecast right now\./.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 6000 });
  var b = await rect(page, '#rwAgain');
  ok(b && b.shown && b.height >= 44, 'Get the forecast again: ' + JSON.stringify(b));
} });
SCENARIOS.push({ name: 'Route weather review: a busy forecast service (429) with nothing saved is not called "no signal"', size: 'phone', opts: { forecast: true }, run: async function (page) {
  await page.context().route(/open-meteo\.com/, function (r) { return r.fulfill({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'busy' }); });
  await page.click('#vtWx');
  await page.waitForFunction(function () { return /Couldn.t get the forecast right now\./.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 6000 });
  ok(!/signal/.test(await page.$eval('#rwFrom', function (e) { return e.textContent; })), 'says no signal');
} });
SCENARIOS.push({ name: 'Route weather review: times use the captain\'s saved cruise speed when stopped', size: 'phone', opts: { forecast: true, seed: { 'cx:beta:setup': { done: true, boat: { cruiseKt: 18 } } } }, run: async function (page) {
  await page.click('#vtWx'); await page.waitForTimeout(300);
  var head = await page.evaluate(function () {
    window.CXViews.update({ pos: { lat: 26.9, lon: -79.3 }, sog: 1, cruise: 26, trip: { status: 'underway', type: 'crossing' } });
    var a = document.getElementById('rwHead').textContent;
    window.CXViews.update({ pos: { lat: 26.9, lon: -79.3 }, sog: null, cruise: 26, trip: { status: 'underway', type: 'crossing' } });
    return [a, document.getElementById('rwHead').textContent];
  });
  ok(head[0] === 'You\'re stopped right now (under 3 kt), so times use your cruise speed (18 kt).', 'stopped: ' + head[0]);
  ok(head[1] === 'No speed yet, so times use your cruise speed (18 kt).', 'no speed: ' + head[1]);
} });
SCENARIOS.push({ name: 'Views review: a swipe from the screen edge is left to the phone (Back gesture); an up-and-down scroll does not switch', size: 'phone', opts: { forecast: true }, run: async function (page) {
  var s = await rect(page, '#statsCard');
  await swipeXY(page, 385, s.top + s.height / 2, -250, 4);
  var v = await views(page);
  ok(selTab(v) === 'vtLive', 'an edge swipe switched views: ' + selTab(v));
  await swipeXY(page, 200, s.top + 20, 20, -200);
  v = await views(page);
  ok(selTab(v) === 'vtLive', 'a scroll switched views: ' + selTab(v));
  var t = await page.$eval('#viewWin', function (e) { return getComputedStyle(e).touchAction; });
  ok(/pan-y/.test(t) && /pinch-zoom/.test(t), 'touch-action ' + t);
} });
SCENARIOS.push({ name: 'Views review: after a swipe, focus left in the hidden view moves to the chosen tab', size: 'phone', opts: { forecast: true }, run: async function (page) {
  await page.focus('#toolsBtn');
  var s = await rect(page, '#statsCard');
  await swipeXY(page, 330, s.top + s.height / 2, -220, 6);
  var a = await page.evaluate(function () { return document.activeElement && document.activeElement.id; });
  ok(a === 'vtWx', 'focus on ' + a);
} });

// ---- Wave period in the GO call (Batch 8): Settings switch, off by default ----
// Short-period seas: 5 s apart, 2.0 to 2.8 ft (under the 3 ft "within a foot of 4 ft"), light east wind: GO with it off.
var SHORT_SEAS = { waveAdd: 1, wavePeriod: 5 };
async function planAgain(page) {   // reload Plan and pick tomorrow again, as openPlan does
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(function () { return document.querySelectorAll('#days button').length > 1 && /^Updated/.test(document.getElementById('upd').textContent); }, null, { timeout: 10000 });
  await page.click('#days button:nth-child(2)');
  await page.waitForFunction(function () { return document.querySelector('#call .badge:not(.na)'); }, null, { timeout: 10000 });
  await page.waitForTimeout(300);
}
function periodState(page) {
  return page.evaluate(function () {
    var b = document.querySelector('#call .badge'), pw = document.querySelector('#call .pwhy');
    return { badge: b.className, why: pw ? pw.textContent : '', how: document.getElementById('periodHow').textContent,
      flags: Array.prototype.map.call(document.querySelectorAll('#flags li'), function (l) { return l.textContent; }) };
  });
}
function setPeriod(page, on) {
  return page.evaluate(function (on) { var p = JSON.parse(localStorage.getItem('cx:beta:prefs') || '{}'); p.wavePeriod = on; localStorage.setItem('cx:beta:prefs', JSON.stringify(p)); }, on);
}
PLAN_SCENARIOS.push({ name: 'Wave period: off by default; on lowers GO to Crossable and says why; off again restores', size: 'phone', opts: SHORT_SEAS, shot: 'wave-period-on', run: async function (h) {
  var page = h.page, st = await periodState(page);
  ok(/\bgo\b/.test(st.badge), 'off by default: the call is "' + st.badge + '", want GO');
  ok(!st.why, 'off: no wave period line in the call: ' + st.why);
  ok(!st.flags.some(function (f) { return /Short, steep seas/.test(f); }), 'off: no wave period flag');
  ok(/is off/.test(st.how) && /Settings/.test(st.how), 'How the call works, off: ' + st.how);
  await setPeriod(page, true); await planAgain(page);
  st = await periodState(page);
  ok(/\bmaybe\b/.test(st.badge), 'on: the call is "' + st.badge + '", want Crossable');
  ok(/^Lowered one step: short, steep seas at .+: 5 s apart|^Lowered one step: short, steep seas at .+, 5 s apart/.test(st.why), 'on: call line says why: "' + st.why + '"');
  ok(st.flags.some(function (f) { return /^Short, steep seas at the Gulf Stream: 5 s apart \(\d\.\d ft\)$/.test(f); }), 'on: flag at the Gulf Stream: ' + st.flags.join(' | '));
  ok(/is on/.test(st.how), 'How the call works, on: ' + st.how);
  ok(!new RegExp('\\bsa' + 'fe', 'i').test(st.why + st.flags.join(' ') + st.how), 'no house-banned wording');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-wave-period-on-top.png') });
  await setPeriod(page, false); await planAgain(page);
  st = await periodState(page);
  ok(/\bgo\b/.test(st.badge) && !st.why && !st.flags.some(function (f) { return /Short, steep/.test(f); }), 'off again: back to GO with no period words (' + st.badge + ')');
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
// Merge of Batch 7 and Batch 8: the route legs follow the wave period rule, as the call does.
// Seas 5 s apart everywhere, but 2 ft or more only at the third forecast point: off, all GO; on, that
// point is lowered one step, so the legs either side of it turn amber and the legend says period counts.
var PERIOD_LEGS = { wavePeriod: 5, pointWave: function (pt) { return pt === 2 ? 1 : 0; } };
PLAN_SCENARIOS.push({ name: 'Wave period and the route legs: off, all green; on, the legs at the short seas turn amber and the legend says period counts', size: 'phone', opts: PERIOD_LEGS, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: period legs check skipped)'); return; }
  var st = await legState(page);
  legsMatch(st, 'off');
  ok(st.got.every(function (g) { return g.lv === 'go'; }), 'off: every leg green, got ' + st.got.map(function (g) { return g.lv; }).join(','));
  ok(!/Wave period is counted/.test(st.legend.text), 'off: legend says period counts: ' + st.legend.text);
  await setPeriod(page, true); await planAgain(page);
  st = await legState(page);
  legsMatch(st, 'on');
  var lvs = st.got.map(function (g) { return g.lv; });
  ok(lvs.indexOf('maybe') >= 0 && lvs.indexOf('go') >= 0, 'on: want amber legs at the short seas and green elsewhere, got ' + lvs.join(','));
  ok(/\bmaybe\b/.test((await periodState(page)).badge), 'on: the call is Crossable');
  ok(/Wave period is counted/.test(st.legend.text), 'on: legend lacks the period line: ' + st.legend.text);
  if (SHOTS) { await toMap(page); await page.screenshot({ path: path.join(SHOTS, 'merged-legs-period.png') }); }
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
PLAN_SCENARIOS.push({ name: 'Wave period: on, Crossable seas with short period become No-go', size: 'phone', opts: { waveAdd: 2.2, wavePeriod: 5, prefs: { wavePeriod: true } }, run: async function (h) {
  var st = await periodState(h.page);
  ok(/\bno\b/.test(st.badge), 'the call is "' + st.badge + '", want No-go');
  ok(/short, steep seas/.test(st.why), 'says why: ' + st.why);
} });
PLAN_SCENARIOS.push({ name: 'Wave period: on, seas 6 s apart (not short) leave the call alone', size: 'phone', opts: { waveAdd: 1, wavePeriod: 6, prefs: { wavePeriod: true } }, run: async function (h) {
  var st = await periodState(h.page);
  ok(/\bgo\b/.test(st.badge) && !st.why, 'the call is "' + st.badge + '" ' + st.why);
} });
PLAN_SCENARIOS.push({ name: 'Night: Plan with the wave period line in the call shows only reds', size: 'phone', opts: { look: 'night', waveAdd: 1, wavePeriod: 5, prefs: { wavePeriod: true } }, run: async function (h) {
  ok(await h.page.$('#call .pwhy'), 'the wave period line is not showing');
  await nightOk(h.page, 'Plan, wave period on');
} });

function periodSwitch(page) {
  return page.evaluate(function () {
    var b = document.getElementById('wavePeriodSw'); if (!b) return null;
    var r = b.getBoundingClientRect(), lbl = document.getElementById(b.getAttribute('aria-labelledby'));
    var p = null; try { p = JSON.parse(localStorage.getItem('cx:beta:prefs') || 'null'); } catch (e) {}
    return { role: b.getAttribute('role'), checked: b.getAttribute('aria-checked'), h: r.height, w: r.width, name: lbl ? lbl.textContent : '',
      state: document.getElementById('wavePeriodState').textContent, help: document.getElementById(b.getAttribute('aria-describedby')).textContent, prefs: p };
  });
}
SCENARIOS.push({ name: 'Settings: "Count wave period in the GO call" switch, off by default, 44 px, labelled; saves with the other settings', size: 'phone',
  opts: { noTrip: true, file: 'settings.html', waitFor: '#wavePeriodSw', seed: { 'cx:beta:prefs': { intervalMin: 10, overdueMin: 60, keepAwake: false } } }, shot: 'settings-wave-period', run: async function (page) {
  var s = await periodSwitch(page);
  ok(s, 'no switch on Settings');
  eq(s.role, 'switch', 'role'); eq(s.checked, 'false', 'off by default'); eq(s.state, 'Off', 'shows the word Off');
  eq(s.name, 'Count wave period in the GO call', 'label');
  ok(s.h >= 44 && s.w >= 44, 'tap target ' + s.w + 'x' + s.h);
  ok(/6 s/.test(s.help) && /2 ft/.test(s.help), 'help says the limits: ' + s.help);
  var named = await page.getByRole('switch', { name: 'Count wave period in the GO call' }).count();
  eq(named, 1, 'found by its role and name');
  await page.click('#wavePeriodSw'); s = await periodSwitch(page);
  eq(s.checked, 'true', 'on after a tap'); eq(s.state, 'On', 'shows the word On');
  ok(s.prefs && s.prefs.wavePeriod === true && s.prefs.intervalMin === 10 && s.prefs.overdueMin === 60 && s.prefs.keepAwake === false, 'saved with the others: ' + JSON.stringify(s.prefs));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-settings-wave-period-on.png') });
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#wavePeriodSw');
  eq((await periodSwitch(page)).checked, 'true', 'still on after reopening');
  await page.focus('#wavePeriodSw'); await page.keyboard.press('Space'); s = await periodSwitch(page);
  eq(s.checked, 'false', 'off again with the keyboard'); eq(s.prefs.wavePeriod, false, 'saved off');
  // Choosing an overdue time keeps the switch as it is (the interval group is hidden since Batch 15).
  await page.click('#wavePeriodSw');
  await page.click('#prefsBox .seg button:first-child');
  eq((await periodSwitch(page)).prefs.wavePeriod, true, 'overdue choice kept the switch on');
} });
SCENARIOS.push({ name: 'Night: Settings with the wave period switch on shows only reds', size: 'phone',
  opts: { noTrip: true, file: 'settings.html', waitFor: '#wavePeriodSw', look: 'night', seed: { 'cx:beta:prefs': { wavePeriod: true } } }, run: async function (page) {
  eq((await periodSwitch(page)).checked, 'true', 'seeded on');
  await nightOk(page, 'Settings');
} });

// ---- Batch 8 review fixes ----
// Hour-by-hour table: periods read as the call does (5.96 s is 5.9 s), and with the switch on a
// point the rule lowers shows its Seas colour one step worse; the call line counts the other points.
function legsSeas(page) {
  return page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#legs tr td:nth-child(3)'), function (td) { return { cls: td.className, txt: td.textContent }; });
  });
}
PLAN_SCENARIOS.push({ name: 'Wave period: hour table shows 5.96 s as 5.9s; off: green seas cells', size: 'phone', opts: { waveAdd: 1, wavePeriod: 5.96 }, run: async function (h) {
  var cells = await legsSeas(h.page);
  ok(cells.length >= 3, 'table rows: ' + cells.length);
  ok(cells.every(function (c) { return /5\.9s/.test(c.txt) && !/\b6s/.test(c.txt); }), 'period text: ' + cells.map(function (c) { return c.txt; }).join(' | '));
  ok(cells.every(function (c) { return c.cls === 'g'; }), 'off: seas colours ' + cells.map(function (c) { return c.cls; }).join(','));
} });
['dark', 'night'].forEach(function (look) {
  PLAN_SCENARIOS.push({ name: 'Wave period on (' + look + '): seas cells one step worse, call line counts the other points', size: 'phone',
    opts: { look: look, waveAdd: 1, wavePeriod: 5.96, prefs: { wavePeriod: true } }, run: async function (h) {
    var cells = await legsSeas(h.page), st = await periodState(h.page);
    ok(cells.every(function (c) { return c.cls === 'm'; }), 'on: seas colours ' + cells.map(function (c) { return c.cls; }).join(','));
    ok(/5\.9 s apart/.test(st.why) && /, and \d+ more points? \(see the notes\)\.$/.test(st.why), 'call line: ' + st.why);
    var n = st.flags.filter(function (f) { return /^Short, steep seas at /.test(f); }).length;
    ok(n >= 2, 'several notes: ' + n);
    if (SHOTS) {
      await h.page.evaluate(function () { document.getElementById('legsCard').scrollIntoView({ block: 'start' }); });
      await h.page.waitForTimeout(200);
      await h.page.screenshot({ path: path.join(SHOTS, 'phone-wave-period-table-' + look + '.png') });
    }
    if (look === 'night') await nightOk(h.page, 'Plan hour table, wave period on');
  } });
});
// Menu → Settings (the only way in from the app).
['dark', 'night'].forEach(function (look) {
  SCENARIOS.push({ name: 'Menu (' + look + '): a Settings row opens Settings; the Tracking card says how often the position is sent (no "not connected" warning since Batch 15)', size: 'phone',
    opts: { noTrip: true, file: 'menu.html', waitFor: '#menuSettings', look: look }, run: async function (page) {
    var r = await page.evaluate(function () { var a = document.getElementById('menuSettings'); return { h: a.getBoundingClientRect().height, t: a.textContent }; });
    ok(r.h >= 44 && /Settings/.test(r.t) && /the GO call/.test(r.t), 'Menu row: ' + JSON.stringify(r));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-menu-settings-' + look + '.png') });
    if (look === 'night') await nightOk(page, 'Menu');
    await page.click('#menuSettings');
    await page.waitForURL(/\/settings\.html/, { timeout: 5000 });
    await page.waitForSelector('#wavePeriodSw');
    var w = await page.evaluate(function () { var c = document.querySelector('section.card[aria-labelledby="trackTitle"]'); return { warn: !!document.querySelector('.fwarn'), t: c.textContent }; });
    ok(!w.warn && /every minute while moving/.test(w.t), 'Tracking card: ' + JSON.stringify(w));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-settings-' + look + '.png'), fullPage: true });
    if (look === 'night') await nightOk(page, 'Settings from Menu');
  } });
});
// Backup link keeps the wave period choice.
SCENARIOS.push({ name: 'Share: a backup link carries "Wave period counted in the GO call" and restores it', size: 'phone',
  opts: { noTrip: true, file: 'share.html', waitFor: '#backupBtn', seed: { 'cx:beta:prefs': { intervalMin: 10, overdueMin: 60, keepAwake: false, wavePeriod: true } } }, run: async function (page) {
  await page.click('#backupBtn');
  var link = await page.inputValue('#linkText'), list = await page.textContent('#linkList');
  ok(/Wave period counted in the GO call/.test(list), 'review list: ' + list);
  await page.evaluate(function () { localStorage.setItem('cx:beta:prefs', JSON.stringify({ intervalMin: 5, wavePeriod: false })); });
  await page.goto('about:blank'); await page.goto(link, { waitUntil: 'load' });
  await page.waitForSelector('#openUse');
  ok(/Wave period counted in the GO call/.test(await page.textContent('#openList')), 'opened list says it');
  await page.click('#openUse');
  var pr = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:prefs')); });
  ok(pr.wavePeriod === true && pr.intervalMin === 10 && pr.overdueMin === 60 && pr.keepAwake === false, 'restored: ' + JSON.stringify(pr));
} });

// ---- Plan map gestures like Google Maps (RJ, Dec 18) ----
// One finger on the map scrolls the page; while it drags, a dim cover over the map says "Use two
// fingers to move the map" and goes about 1 s after the finger lifts. Two fingers move and zoom the
// map with no cover. Nothing shows otherwise. A square full-screen button in the map's top-right
// corner; in full screen one finger moves the map. A mouse wheel over the map scrolls the page and
// says "Use ctrl + scroll to zoom the map"; ctrl + wheel zooms.
var GEST = '#map .mapgest';
async function gestWatch(page) {   // counts every time the cover is shown (class "show" added)
  await page.evaluate(function () {
    var g = document.querySelector('#map .mapgest'); window.__gestShown = 0;
    if (!g) return;
    new MutationObserver(function () { if (g.classList.contains('show')) window.__gestShown++; }).observe(g, { attributes: true, attributeFilter: ['class'] });
  });
}
function gestState(page) {
  return page.evaluate(function () {
    var g = document.querySelector('#map .mapgest'), sc = document.getElementById('scroller') || document.scrollingElement;
    return { here: !!g, show: !!(g && g.classList.contains('show')), op: g ? +getComputedStyle(g).opacity : 0, text: g ? g.textContent.trim() : '',
      shown: window.__gestShown, st: sc.scrollTop, c: map.getCenter(), z: map.getZoom(), full: document.body.classList.contains('mapfull') };
  });
}
// Raw touches (as fingers on glass): pts is a list of [x, y] per finger; each moves by (dx, dy), and
// spread (px) pushes two fingers apart. lift=false leaves the fingers down (the caller lifts them).
async function fingers(page, pts, dx, dy, spread, lift) {
  var cdp = await page.context().newCDPSession(page), n = 12;
  var at = function (k) { return pts.map(function (p, i) { var s = pts.length > 1 ? (i ? 1 : -1) * (spread || 0) * k / n / 2 : 0; return { x: p[0] + dx * k / n + s, y: p[1] + dy * k / n, id: i }; }); };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (var k = 1; k <= n; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(k) }); await page.waitForTimeout(16); }
  var end = async function () { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); };
  if (lift === false) return end;
  await end(); return null;
}
async function flick(page, x, y, dy) {   // a quick flick: about 100 ms from touch to lift
  var cdp = await page.context().newCDPSession(page), n = 6;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x, y: y, id: 0 }] });
  for (var k = 1; k <= n; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x, y: y + dy * k / n, id: 0 }] }); await page.waitForTimeout(8); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
}
async function mapMid(page) {
  var m = await rect(page, '#map'), vh = await page.evaluate(function () { return innerHeight; });
  return [Math.round((m.left + m.right) / 2), Math.round(Math.max(m.top, 0) + (Math.min(m.bottom, vh) - Math.max(m.top, 0)) / 2)];
}
async function mapNearTop(page) {
  await page.evaluate(function () { var m = document.getElementById('map'), sc = document.getElementById('scroller') || document.scrollingElement; sc.scrollTop += m.getBoundingClientRect().top - 120; });
  await page.waitForTimeout(200);
}
function moved(a, b) { return Math.abs(a.c.lat - b.c.lat) > 1e-6 || Math.abs(a.c.lng - b.c.lng) > 1e-6 || a.z !== b.z; }
async function gshot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'gest-' + name + '.png') }); }

PLAN_SCENARIOS.push({ name: 'Plan map gestures: nothing on load; a page scroll from outside the map shows nothing; the old hint and Full screen button are gone', size: 'phone', run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: gesture check skipped)'); return; }
  await gestWatch(page);
  var s0 = await gestState(page);
  ok(s0.here, 'no gesture cover on the Plan map');
  ok(!s0.show && s0.op === 0, 'the cover shows on load: ' + JSON.stringify(s0));
  ok(s0.text === 'Use two fingers to move the map', 'cover words: "' + s0.text + '"');
  var old = await page.evaluate(function () {
    var vis = Array.prototype.filter.call(document.querySelectorAll('body *'), function (e) {
      return !e.closest('.mapgest') && e.children.length === 0 && /two fingers/i.test(e.textContent) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    }).map(function (e) { return e.tagName + '.' + e.className; });
    return { hint: !!document.querySelector('.tm-hint'), full: !!document.getElementById('fullBtn'), words: vis,
      fullWords: Array.prototype.some.call(document.querySelectorAll('#mapwrap .maprow button'), function (b) { return /Full screen/.test(b.textContent); }) };
  });
  ok(!old.hint && !old.full && !old.fullWords, 'old hint or Full screen button still there: ' + JSON.stringify(old));
  ok(!old.words.length, 'two-finger words show outside the cover: ' + JSON.stringify(old.words));
  ok(await page.$('#map .tm-radar'), 'no Radar button on the map');
  // A page scroll that starts above the map (the finger never starts on the map).
  await mapNearTop(page);
  var b0 = await gestState(page);
  await fingers(page, [[195, 60]], 0, -300);
  await page.waitForTimeout(300);
  var b1 = await gestState(page);
  ok(b1.st > b0.st + 40, 'the page did not scroll (' + px(b1.st - b0.st) + ')');
  ok(b1.shown === 0, 'the cover showed for a page scroll that started outside the map');
  // A tap on the map (no drag) shows nothing either.
  var mid = await mapMid(page);
  await page.touchscreen.tap(mid[0], mid[1]); await page.waitForTimeout(300);
  ok((await gestState(page)).shown === 0, 'the cover showed for a tap');
} });
['light', 'dark', 'night'].forEach(function (lk) {
PLAN_SCENARIOS.push({ name: 'Plan map gestures (' + lk + '): one finger scrolls the page and shows the cover until about 1 s after lifting', size: 'phone',
  opts: { look: lk, scheme: lk === 'light' ? 'light' : 'dark' }, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: gesture check skipped)'); return; }
  await mapNearTop(page); await gestWatch(page);
  var s0 = await gestState(page), mid = await mapMid(page);
  var lift = await fingers(page, [[mid[0], mid[1] + 120]], 0, -150, 0, false);
  await page.waitForTimeout(350);
  var s1 = await gestState(page);
  ok(s1.show && s1.op > 0.9, 'the cover did not show during a one-finger drag: ' + JSON.stringify(s1));
  ok(s1.st > s0.st + 40, 'one finger did not scroll the page (' + px(s1.st - s0.st) + ')');
  ok(!moved(s0, s1), 'one finger moved the map');
  var look = await page.$eval(GEST, function (g) { var cs = getComputedStyle(g); return { bg: cs.backgroundColor, color: cs.color, fs: parseFloat(cs.fontSize), ta: cs.textAlign, ai: cs.alignItems, jc: cs.justifyContent }; });
  ok(look.fs >= 16 && look.fs <= 20 && look.ai === 'center' && look.jc === 'center', 'cover words not centred, 16-20 px: ' + JSON.stringify(look));
  if (lk === 'night') await nightOk(page, 'Plan map with the cover showing');
  else ok(look.color === 'rgb(255, 255, 255)', lk + ': cover words not white: ' + look.color);
  await gshot(page, 'overlay-' + lk);
  await lift();
  await page.waitForTimeout(400);
  ok((await gestState(page)).show, 'the cover went at once when the finger lifted (Google keeps it about 1 s)');
  await page.waitForTimeout(1300);
  var s2 = await gestState(page);
  ok(!s2.show && s2.op === 0, 'the cover still shows 1.7 s after lifting: ' + JSON.stringify(s2));
} });
});
PLAN_SCENARIOS.push({ name: 'Plan map gestures: quiet period: two quick flicks on the map within 3 s show the cover once; an up/down scroll stays quiet, a sideways drag brings it back; the cover is hidden from screen readers', size: 'phone', run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: gesture check skipped)'); return; }
  await mapNearTop(page); await gestWatch(page);
  ok(await page.$eval(GEST, function (g) { return g.getAttribute('aria-hidden') === 'true'; }), 'the cover is not aria-hidden');
  var mid = await mapMid(page);
  await flick(page, mid[0], mid[1] + 120, -60);   // flick one
  await page.waitForTimeout(1500);                          // cover hidden (about 1 s after lifting)
  ok(!(await gestState(page)).show, 'cover still showing 1.5 s after flick one');
  await mapNearTop(page); mid = await mapMid(page);
  await flick(page, mid[0], mid[1] + 120, -60);   // flick two, well inside 3 s of the hide
  await page.waitForTimeout(300);
  var s1 = await gestState(page);
  ok(s1.shown === 1, 'two quick flicks showed the cover ' + s1.shown + ' times (want 1)');
  ok(!s1.show, 'the cover showed again inside the quiet period');
  // An ordinary up/down page scroll (about 0.7 s) inside the quiet period still shows nothing.
  await mapNearTop(page); mid = await mapMid(page);
  var cdp = await page.context().newCDPSession(page);
  var drag = async function (dx, dy, steps) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: mid[0], y: mid[1] + 60, id: 0 }] });
    for (var k = 1; k <= steps; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: mid[0] + k * dx, y: mid[1] + 60 + k * dy, id: 0 }] }); await page.waitForTimeout(50); }
    var st = await gestState(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return st;
  };
  var s2 = await drag(0, -6, 14);
  ok(!s2.show && s2.shown === 1, 'a normal up/down scroll brought the cover back inside the quiet period: ' + JSON.stringify({ show: s2.show, shown: s2.shown }));
  // A mostly sideways drag (trying to move the map) brings it back at once.
  await page.waitForTimeout(200);
  var s3 = await drag(8, 2, 6);
  await cdp.detach();
  ok(s3.show && s3.shown === 2, 'a sideways drag did not bring the cover back inside the quiet period: ' + JSON.stringify({ show: s3.show, shown: s3.shown }));
} });
PLAN_SCENARIOS.push({ name: 'Plan map gestures: two fingers move and zoom the map, with no cover', size: 'phone', run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: gesture check skipped)'); return; }
  await mapNearTop(page); await gestWatch(page);
  var mid = await mapMid(page), s0 = await gestState(page);
  await fingers(page, [[mid[0] - 40, mid[1]], [mid[0] + 40, mid[1]]], 60, 40, 0);   // pan
  await page.waitForTimeout(500);
  var s1 = await gestState(page);
  ok(moved(s0, s1), 'two fingers did not move the map');
  await fingers(page, [[mid[0] - 30, mid[1]], [mid[0] + 30, mid[1]]], 0, 0, 160);   // pinch out
  await page.waitForTimeout(600);
  var s2 = await gestState(page);
  ok(s2.z > s1.z, 'two fingers spreading did not zoom in: ' + s1.z + ' to ' + s2.z);
  ok(Math.abs(s2.st - s0.st) < 2, 'two fingers scrolled the page');
  ok(s2.shown === 0, 'the cover showed for a two-finger gesture');
} });
PLAN_SCENARIOS.push({ name: 'Plan map gestures: full-screen button in the top-right corner; full screen lets one finger move the map; Exit full screen', size: 'phone', run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: gesture check skipped)'); return; }
  await mapNearTop(page); await gestWatch(page);
  var b = await page.evaluate(function () {
    var m = document.getElementById('map').getBoundingClientRect(), f = document.querySelector('#map button[aria-label="View full screen"]');
    if (!f) return null;
    var r = f.getBoundingClientRect();
    var others = Array.prototype.map.call(document.querySelectorAll('#map .tm-btns button'), function (x) { var q = x.getBoundingClientRect(); return { t: x.textContent.trim(), l: q.left, r: q.right, tp: q.top, b: q.bottom }; });
    return { top: r.top - m.top, right: m.right - r.right, w: r.width, h: r.height, text: f.textContent.trim(), svg: !!f.querySelector('svg'),
      overlap: others.filter(function (o) { return o.l < r.right && o.r > r.left && o.tp < r.bottom && o.b > r.top; }).map(function (o) { return o.t; }) };
  });
  ok(b, 'no "View full screen" button on the map');
  ok(b.top >= 0 && b.top <= 12 && b.right >= 0 && b.right <= 12, 'full-screen button not in the top-right corner: ' + JSON.stringify(b));
  ok(b.w >= 44 && b.h >= 44 && Math.abs(b.w - b.h) < 1, 'full-screen button not a 44 px square: ' + JSON.stringify(b));
  ok(b.svg && !b.text, 'full-screen button is not an icon: ' + JSON.stringify(b));
  ok(!b.overlap.length, 'buttons overlap the full-screen button: ' + b.overlap.join(', '));
  await checkMapButtons(page, '#map', ['Chart', 'Satellite', 'Whole route', 'Radar']);
  await gshot(page, 'fullscreen-button');
  await page.click('#map button[aria-label="View full screen"]'); await page.waitForTimeout(400);
  var s0 = await gestState(page);
  ok(s0.full, 'full screen did not open');
  ok(await page.$('#map button[aria-label="Exit full screen"]'), 'no "Exit full screen" button in full screen');
  var e = await rect(page, '#map button[aria-label="Exit full screen"]'), m = await rect(page, '#map');
  ok(e && m.right - e.right <= 12 && e.top - m.top <= 12, 'Exit full screen not in the top-right corner');
  var mid = await mapMid(page);
  await fingers(page, [[mid[0], mid[1]]], 40, 120);
  await page.waitForTimeout(500);
  var s1 = await gestState(page);
  ok(moved(s0, s1), 'in full screen one finger did not move the map');
  ok(s1.shown === 0, 'the cover showed in full screen');
  var fsa = await page.evaluate(function () {
    var f = document.querySelector('#map .mapfs'), sib = [];
    for (var n = document.getElementById('mapwrap'); n && n !== document.body; n = n.parentElement)
      Array.prototype.forEach.call(n.parentElement.children, function (x) { if (x !== n && !/^(SCRIPT|STYLE|LINK)$/.test(x.tagName) && !x.hasAttribute('inert')) sib.push(x.tagName + '.' + x.className); });
    return { pressed: f.getAttribute('aria-pressed'), notInert: sib, wrapInert: !!document.getElementById('mapwrap').closest('[inert]') };
  });
  ok(fsa.pressed === 'true' && !fsa.notInert.length && !fsa.wrapInert, 'full screen: aria-pressed or inert wrong: ' + JSON.stringify(fsa));
  await gshot(page, 'fullscreen-open');
  await page.click('#map button[aria-label="Exit full screen"]'); await page.waitForTimeout(400);
  var s2 = await gestState(page);
  ok(!s2.full && await page.$('#map button[aria-label="View full screen"]'), 'Exit full screen did not close it');
  var after = await page.evaluate(function () { return { pressed: document.querySelector('#map .mapfs').getAttribute('aria-pressed'), inert: document.querySelectorAll('[inert]').length }; });
  ok(after.pressed === 'false' && after.inert === 0, 'after closing: ' + JSON.stringify(after));
  ok(!(await page.evaluate(function () { return map.dragging.enabled(); })), 'after full screen one finger still moves the map');
} });
PLAN_SCENARIOS.push({ name: 'Plan map gestures: a mouse wheel over the map scrolls the page and says "Use ctrl + scroll to zoom the map"; ctrl + wheel zooms', size: 'ipad', run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: gesture check skipped)'); return; }
  await mapNearTop(page); await gestWatch(page);
  var mid = await mapMid(page), s0 = await gestState(page);
  await page.mouse.move(mid[0], mid[1]);
  await page.mouse.wheel(0, 100); await page.waitForTimeout(300);
  var s1 = await gestState(page);
  ok(s1.show && /^Use (ctrl|\u2318) \+ scroll to zoom the map$/.test(s1.text), 'wheel: cover ' + JSON.stringify(s1));
  ok(s1.z === s0.z, 'a plain wheel zoomed the map');
  ok(s1.st > s0.st, 'a plain wheel did not scroll the page');
  await page.waitForTimeout(1500);
  ok(!(await gestState(page)).show, 'wheel cover still shows 1.5 s later');
  mid = await mapMid(page); await page.mouse.move(mid[0], mid[1]);   // the page scrolled: aim at the map again
  await page.keyboard.down('Control'); await page.mouse.wheel(0, -300); await page.keyboard.up('Control');
  await page.waitForTimeout(600);
  var s2 = await gestState(page);
  ok(s2.z > s1.z, 'ctrl + wheel did not zoom: ' + s1.z + ' to ' + s2.z);
  ok(!s2.show, 'ctrl + wheel showed the cover');
  // Touch again: the cover is back to the two-finger words.
  var lift = await fingers(page, [[mid[0], mid[1] + 100]], 0, -120, 0, false); await page.waitForTimeout(300);
  ok((await gestState(page)).text === 'Use two fingers to move the map', 'touch cover words after a wheel: ' + (await gestState(page)).text);
  await lift();
} });


// ---- Batch 13: walkthrough fixes ----
async function b13shot(page, name, full) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b13-' + name + '.png'), fullPage: !!full }); }
function etDay(ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); }
SCENARIOS.push({ name: 'B13 Live Start: the invite code says to ask the person who invited you; "Try a practice trip" sits under Start', size: 'phone', opts: { noTrip: true }, run: async function (page) {
  var st = await page.evaluate(function () {
    var a = document.getElementById('practiceLink');
    return { label: document.querySelector('label[for=invite]').textContent, inv: !document.getElementById('inviteBox').hidden,
      link: a && a.checkVisibility() ? a.textContent.trim() : null, href: a && a.getAttribute('href'),
      below: a ? a.getBoundingClientRect().top > document.getElementById('startBtn').getBoundingClientRect().bottom : false, h: a ? a.getBoundingClientRect().height : 0 };
  });
  ok(st.inv && /ask the person who invited you/.test(st.label) && !/password manager/.test(st.label), 'invite label: ' + st.label);
  ok(st.link === 'Try a practice trip' && /practice=1/.test(st.href) && st.below && st.h >= 44, 'practice link: ' + JSON.stringify(st));
  await page.evaluate(function () { document.getElementById('capName').value = 'Nick'; });
  await page.click('#startBtn'); await page.waitForTimeout(200);
  var msg = await page.$eval('#startResult', function (e) { return e.textContent; });
  ok(/invite code first\. Ask the person who invited you/.test(msg), 'no-code message: ' + msg);
} });
SCENARIOS.push({ name: 'B13 practice trip: no invite code, nothing at all sent to the tracker; "Practice: nothing is sent"; the link is never handed out; New trip keeps no prevTrip', size: 'phone', shot: 'b13-practice-trip',
  opts: { noTrip: true, query: '?practice=1' }, run: async function (page) {
  var sent = [];
  page.on('request', function (r) { if (/workers\.dev/.test(r.url())) sent.push(r.url()); });
  var st = await page.evaluate(function () { return { inv: document.getElementById('inviteBox').hidden, tag: !document.getElementById('practiceTag').hidden, link: document.getElementById('practiceLink').textContent }; });
  ok(st.inv && st.tag && /Leave practice/.test(st.link), 'practice Start: ' + JSON.stringify(st));
  await page.evaluate(function () { var n = document.getElementById('capName'); if (!n.value) n.value = 'Nick'; });
  await page.click('#startBtn');
  await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(7000);          // practice records every 5 s: positions go to the queue
  var t = await page.evaluate(function () { var t = JSON.parse(localStorage.getItem('cx:beta:trip')); return { key: t.tripKey, practice: t.practice, invite: localStorage.getItem('cx:beta:invite'), line: document.getElementById('linkLine').checkVisibility() && document.getElementById('linkLine').textContent, status: document.getElementById('status').textContent }; });
  ok(/^practice-/.test(t.key) && t.practice === true && t.invite === null, 'practice trip: ' + JSON.stringify(t));
  ok(t.line === false, 'link line in a practice run: ' + JSON.stringify(t));
  ok(/Practice: nothing is sent\./.test(t.status) && !/All sent|Tracker last received/.test(t.status), 'status: ' + t.status);
  ok(sent.length === 0, 'sent to the tracker: ' + sent.join(', '));
  await page.click('#copyBtn'); await page.waitForTimeout(300);
  var c = await page.$eval('#copyResult', function (e) { return e.textContent; });
  ok(c === 'Practice trip: the link only works for a real trip.', 'copy: ' + c);
  await page.click('#toolsBtn'); await page.waitForTimeout(150); await page.click('#shareBtn'); await page.waitForTimeout(300);
  var sh = await page.$eval('#shareResult', function (e) { return e.textContent; });
  ok(sh === 'Practice trip: the link only works for a real trip.' && !(await page.$eval('#shareBox', function (e) { return e.checkVisibility(); })), 'send: ' + sh);
  await page.click('#stopBtn'); await page.waitForTimeout(150); await page.click('#stopYes');
  await page.waitForSelector('#ended:not([hidden])'); await page.waitForTimeout(500);
  ok(sent.length === 0, 'sent to the tracker on stop: ' + sent.join(', '));
  await page.waitForSelector('#newBtn:not([hidden])', { timeout: 10000 });
  await page.click('#newBtn'); await page.waitForSelector('#ready:not([hidden])');
  var pt = await page.evaluate(function () { return localStorage.getItem('cx:beta:prevTrip'); });
  ok(pt === null, 'New trip after a practice trip saved prevTrip: ' + pt);
} });
SCENARIOS.push({ name: 'B13 Menu: a "Try a practice trip" row opens Live in practice', size: 'phone', opts: { noTrip: true, file: 'menu.html', waitFor: '#menuTour' }, run: async function (page) {
  var a = await page.evaluate(function () { var e = document.getElementById('menuPractice'); return e && { t: e.textContent, href: e.getAttribute('href'), h: e.getBoundingClientRect().height }; });
  ok(a && /Try a practice trip/.test(a.t) && /live\.html\?practice=1/.test(a.href) && a.h >= 44, 'row: ' + JSON.stringify(a));
} });
SCENARIOS.push({ name: 'B13 Live Start: Plan\'s pick tomorrow at 5:30 AM shows "This starts the trip now, not at ... 5:30 AM." above Start; a pick within the hour does not', size: 'phone',
  opts: { noTrip: true, forecast: true, seed: { 'cx:beta:crossDep': { day: etDay(etAt(24 + 5.5).getTime()), ms: etAt(24 + 5.5).getTime(), home: false, actual: false } } }, run: async function (page) {
  var n = await page.evaluate(function () { var e = document.getElementById('startNowNote'); return { on: e.checkVisibility(), t: e.textContent, above: e.getBoundingClientRect().bottom <= document.getElementById('startBtn').getBoundingClientRect().top + 1 }; });
  ok(n.on && /^This starts the trip now, not at \w{3} 5:30 AM\.$/.test(n.t) && n.above, 'line: ' + JSON.stringify(n));
  await b13shot(page, page.viewportSize().width > 700 ? 'ipad-live-start-now-and-practice' : 'phone-live-start-now-and-practice');
  await page.evaluate(function () { localStorage.setItem('cx:beta:crossDep', JSON.stringify({ ms: Date.now() + 20 * 60e3, home: false })); });
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(500);
  ok(!(await page.$eval('#startNowNote', function (e) { return e.checkVisibility(); })), 'line shows for a departure 20 min away');
} });
SCENARIOS.push(Object.assign({}, SCENARIOS[SCENARIOS.length - 1], { size: 'ipad' }));
SCENARIOS.push({ name: 'B13 Live Start uses the boat\'s saved cruise speed (35 kt), not the old fixed 26 kt', size: 'phone',
  opts: { noTrip: true, seed: { 'cx:beta:setup': { done: true, boat: { cruiseKt: 35 } } } }, run: async function (page) {
  var r = await page.evaluate(function () {
    var h = TripMath.lineLength(WP) / 35, f = function (ms) { return new Date(Math.ceil(ms / 60e3) * 60e3).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
    return { shown: document.getElementById('rPlanned').textContent, want: [f(Date.now() + h * 3600e3), f(Date.now() + h * 3600e3 + 60e3)] };
  });
  ok(r.want.some(function (w) { return r.shown.indexOf(w) >= 0; }), 'planned arrival ' + r.shown + ', want about ' + r.want[0]);
} });
SCENARIOS.push({ name: 'B13 real trip just started: "Not moving yet" and the estimate at cruise; a GPS jump over 80 kt is ignored', size: 'phone', shot: 'b13-just-started',
  opts: { noTrip: true, seed: { 'cx:beta:setup': { done: true, boat: { cruiseKt: 30 } } } }, run: async function (page) {
  var ctx = page.context();
  await ctx.grantPermissions(['geolocation'], { origin: new URL(page.url()).origin });
  await ctx.setGeolocation({ latitude: 26.78, longitude: -80.02, accuracy: 10 });
  await page.evaluate(function () {
    var now = Date.now();
    localStorage.setItem('cx:beta:trip', JSON.stringify({ tripKey: 'test-trip-key', familyKey: 'test-family-key', dir: 'over', startedAt: now - 30e3, clockOffsetMs: 0,
      plannedArrival: now + 4 * 3600e3, overdueAt: now + 5 * 3600e3, hideStart: false, startPoint: null, gateOpened: false, status: 'underway', practice: false,
      lastRecordT: 0, endRule: { kind: 'route' }, type: 'crossing', boat: 'My boat', captain: 'Nick' }));
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(function () { return /nm/.test(document.getElementById('sLeft').textContent); }, null, { timeout: 10000 });
  var st = await page.evaluate(function () { return { m: document.getElementById('sMotion').textContent, mh: document.getElementById('sMotion').hidden, l: document.getElementById('lEta').textContent, e: document.getElementById('sEta').textContent, left: document.getElementById('sLeft').textContent }; });
  ok(!st.mh && st.m === 'Not moving yet', 'motion: ' + JSON.stringify(st));
  ok(st.l === 'Arrival at your 30 kt cruise' && /^about \d/.test(st.e), 'estimate: ' + JSON.stringify(st));
  await ctx.setGeolocation({ latitude: 27.6, longitude: -79.0, accuracy: 10 });     // 70 nm in a few seconds
  await page.waitForTimeout(2500);
  var left2 = await page.$eval('#sLeft', function (e) { return e.textContent; });
  ok(left2 === st.left, 'the jump moved the boat: ' + st.left + ' -> ' + left2);
} });
SCENARIOS.push({ name: 'B13 Live after last week\'s trip: "Trip ended" carries the date', size: 'phone',
  opts: { noTrip: true, waitFor: '#ended:not([hidden])', seed: { 'cx:beta:trip': { tripKey: 'old-trip', familyKey: 'old-family', dir: 'over', startedAt: Date.now() - 7 * 86400e3 - 5 * 3600e3, status: 'ended', endedAt: Date.now() - 7 * 86400e3, endedHow: 'arrived', endRule: { kind: 'route' }, boat: 'My boat' } } }, run: async function (page) {
  var t = await page.$eval('#eHow', function (e) { return e.textContent; });
  ok(/Arrived at Green Turtle Cay \w{3}, \w{3} \d{1,2}, \d{1,2}:\d\d [AP]M/.test(t), 'ended line: ' + t);
} });
SCENARIOS.push({ name: 'B13 the plain /beta/ link on a set-up phone opens with the tab bar (captain mode)', size: 'phone', opts: { noTrip: true, file: 'index.html' }, run: async function (page) {
  var st = await page.evaluate(function () { var n = document.querySelector('nav.tabbar'); return { hash: location.hash, bar: !!n && n.checkVisibility() }; });
  ok(st.hash === '#captain' && st.bar, JSON.stringify(st));
} });
// ---- Batch 13 review fixes ----
function realTrip(extra) {
  var now = Date.now(), t = { tripKey: 'test-trip-key', familyKey: 'test-family-key', dir: 'over', startedAt: now - 30e3, clockOffsetMs: 0,
    plannedArrival: now + 4 * 3600e3, overdueAt: now + 5 * 3600e3, hideStart: false, startPoint: null, gateOpened: false, status: 'underway', practice: false,
    lastRecordT: 0, endRule: { kind: 'route' }, type: 'crossing', boat: 'My boat', captain: 'Nick' };
  for (var k in (extra || {})) t[k] = extra[k];
  return t;
}
SCENARIOS.push({ name: 'B13 review: a real trip started here says "Tracking link not sent yet" until Copy; Copy says "Copied \u2713" for 2 seconds', size: 'phone', shot: 'b13-real-copied',
  opts: { noTrip: true, seed: { 'cx:beta:trip': realTrip({ linkSent: false }) }, waitFor: '#live:not([hidden])' }, run: async function (page) {
  ok(await page.$eval('#linkLine', function (e) { return e.checkVisibility(); }), 'no "not sent yet" line');
  await page.click('#copyBtn');
  await page.waitForFunction(function () { return document.getElementById('copyResult').textContent.trim(); }, null, { timeout: 5000 });
  var b = await page.$eval('#copyBtn', function (e) { return e.textContent.trim(); });
  var said = await page.$eval('#copyResult', function (e) { return e.textContent.trim(); });
  ok(b === 'Copied \u2713', 'button says "' + b + '" (status line: ' + said + ')');
  if (SHOTS) { await page.locator('#thumbBar').screenshot({ path: path.join(SHOTS, 'phone-390x844-copied-bar.png') }); await page.screenshot({ path: path.join(SHOTS, 'phone-390x844-copied.png') }); }
  ok(await textLines(page, '#copyBtn') === 1, 'takes more than one line');
  ok(!(await page.$eval('#linkLine', function (e) { return e.checkVisibility(); })), 'link line still showing after Copy');
  await page.waitForTimeout(2300);
  b = await page.$eval('#copyBtn', function (e) { return e.textContent.trim(); });
  ok(b === 'Copy tracking link', 'button did not come back: "' + b + '"');
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#live:not([hidden])'); await page.waitForTimeout(500);
  ok(!(await page.$eval('#linkLine', function (e) { return e.checkVisibility(); })), 'link line came back after a reload');
} });
SCENARIOS.push({ name: 'B13 review: a trip picked up from another device, or one under way from before this update, never says "not sent yet"', size: 'phone',
  opts: { noTrip: true, seed: { 'cx:beta:trip': realTrip({ continued: true, linkSent: false }) }, waitFor: '#live:not([hidden])' }, run: async function (page) {
  ok(!(await page.$eval('#linkLine', function (e) { return e.checkVisibility(); })), 'picked-up trip says not sent yet');
  await page.evaluate(function (t) { localStorage.setItem('cx:beta:trip', JSON.stringify(t)); }, realTrip({}));
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#live:not([hidden])'); await page.waitForTimeout(500);
  ok(!(await page.$eval('#linkLine', function (e) { return e.checkVisibility(); })), 'a trip from before the update says not sent yet');
} });
SCENARIOS.push({ name: 'B13 review: Family tab in a practice run shows no link, no Copy, Open or Share again (Batch 15)', size: 'phone', shot: 'b13-family-tab-practice',
  opts: { file: 'family-tab.html', waitFor: 'nav.tabbar' }, run: async function (page) {
  var st = await page.evaluate(function () { var v = function (id) { return document.getElementById(id).checkVisibility(); }; return { link: document.getElementById('famLink').textContent, copy: v('famCopy'), open: v('famOpen'), share: v('famShare') }; });
  ok(st.link === 'Practice trip: the link only works for a real trip.' && !st.copy && !st.open && !st.share, JSON.stringify(st));   // Share again hidden since Batch 15
  ok(await page.evaluate(function () { return localStorage.getItem('cx:beta:linkSent'); }) === null, 'practice share marked the link as sent');
} });
SCENARIOS.push({ name: 'B13 review: a practice family link never asks the tracker', size: 'phone', shot: 'b13-family-practice-link',
  opts: { file: 'family.html', query: '#k=practice-abcdefgh1234', family: true, noTrip: true, waitFor: '#line1' }, run: async function (page) {
  var asked = [];
  page.on('request', function (r) { if (/workers\.dev/.test(r.url())) asked.push(r.url()); });
  await page.evaluate(function () { document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(800);
  var st = await page.evaluate(function () { return { l1: document.getElementById('line1').textContent, map: document.getElementById('map').hidden }; });
  ok(st.l1 === 'Practice trip: the link only works for a real trip.' && st.map, JSON.stringify(st));
  ok(asked.length === 0, 'asked the tracker: ' + asked.join(', '));
} });
var B13_FAM = { file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .boat-ico' };
SCENARIOS.push({ name: 'B13 family page under way: miles and mph, "This page updates by itself.", reminder says overdue time', size: 'phone', shot: 'b13-family-underway', opts: B13_FAM, run: async function (page) {
  var st = await page.evaluate(function () { return { l1: document.getElementById('line1').textContent, l4: document.getElementById('line4').textContent, u: document.getElementById('selfUpd').textContent, r: document.getElementById('remindBtn').textContent, beta: document.querySelector('.preview').textContent }; });
  ok(/ miles from /.test(st.l1) && !/ nm/.test(st.l1), 'distance: ' + st.l1);
  ok(/^\d+ mph · /.test(st.l4), 'speed: ' + st.l4);
  ok(st.u === 'This page updates by itself.', 'self-update line: ' + st.u);
  ok(/^Remind me at .+ \(overdue time\)$/.test(st.r), 'reminder: ' + st.r);
  ok(/Test version/.test(st.beta), 'beta bar: ' + st.beta);
} });
SCENARIOS.push({ name: 'B13 family page, her phone offline: the boat and "Last seen" stay; says it is her phone, not the boat', size: 'phone', shot: 'b13-family-offline',
  opts: Object.assign({ familyOffline: true }, B13_FAM), run: async function (page) {
  await page.evaluate(function () { document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(function () { return !document.getElementById('unavail').hidden; }, null, { timeout: 10000 });
  var st = await page.evaluate(function () { return { u: document.getElementById('unavail').textContent, l3: document.getElementById('line3').textContent, boat: !!document.querySelector('#map .boat-ico'), map: !document.getElementById('map').hidden }; });
  ok(/^Your phone can't reach the tracker right now; trying again\. That's this phone's connection or the service, not the boat\./.test(st.u), 'note: ' + st.u);
  ok(/^Last seen \d{1,2}:\d\d [AP]M, [\d.]+ miles from Green Turtle Cay$/.test(st.l3), 'last seen: ' + st.l3);
  ok(st.boat && st.map, 'the boat left the map');
} });
// Batch 15: "turned sharing off ... This is not an alarm." (the coverage words moved to the quiet state).
SCENARIOS.push({ name: 'B13 family page, captain stopped sharing: by name, never "RJ"', size: 'phone', shot: 'b13-family-stopped',
  opts: Object.assign({}, B13_FAM, { familyStopped: true, waitFor: '#line1' }), run: async function (page) {
  await page.waitForFunction(function () { return /sharing off/.test(document.getElementById('line1').textContent); }, null, { timeout: 10000 });
  var t = await page.$eval('#statusCard', function (e) { return e.textContent; });
  ok(/Nick turned sharing off at .+\. This is not an alarm\./.test(t) && !/\bRJ\b/.test(t), 'text: ' + t);
} });
SCENARIOS.push({ name: 'B13 family page overdue: "Try calling <name> first", then the Coast Guard; the "If ... isn\'t in by" line is gone', size: 'phone', shot: 'b13-family-overdue',
  opts: Object.assign({ familyOverdue: true }, B13_FAM, { waitFor: '#odAlert:not([hidden])' }), run: async function (page) {
  var st = await page.evaluate(function () { return { s: Array.prototype.map.call(document.querySelectorAll('#odAlert li'), function (l) { return l.textContent; }), ex: document.getElementById('explain').hidden, w: document.getElementById('odWhere').textContent }; });
  ok(st.s.length === 2 && st.s[0] === 'Try calling Test first.' && /Coast Guard/.test(st.s[1]), 'steps: ' + JSON.stringify(st.s));
  ok(st.ex, 'the "If Test isn\'t in by" line still shows');
  ok(/read this to the Coast Guard/.test(st.w), 'position line: ' + st.w);
} });
SCENARIOS.push(Object.assign({}, SCENARIOS[SCENARIOS.length - 1], { size: 'ipad', shot: 'b13-family-overdue' }));
SCENARIOS.push({ name: 'B13 review Safety page: "Calling the Coast Guard by radio" (16, 70, 22A, Bahamas) and the Sector Miami number as a tap-to-call link', size: 'phone', shot: 'b13-safety-radio',
  opts: { noTrip: true, file: 'safety.html' }, run: async function (page) {
  var st = await page.evaluate(function () { var c = document.getElementById('radioCard'); return { t: c.innerText, tel: Array.prototype.map.call(c.querySelectorAll('a[href^="tel:"]'), function (a) { return a.getAttribute('href'); }), nfn: !!document.querySelector('.nfn') }; });
  ok(/channel 16/.test(st.t) && /Channel 70/.test(st.t) && /22A/.test(st.t) && /BASRA/.test(st.t) && /\(833\) 642-7271/.test(st.t), st.t);
  ok(st.tel.join() === 'tel:+18336427271,tel:911' && st.nfn, JSON.stringify(st));
} });
SCENARIOS.push({ name: 'B13 review family overdue step 2: the US Coast Guard number and 911 are tap-to-call links', size: 'phone',
  opts: Object.assign({ familyOverdue: true }, B13_FAM, { waitFor: '#odAlert:not([hidden])' }), run: async function (page) {
  var tel = await page.$$eval('#odAlert a[href^="tel:"]', function (l) { return l.map(function (a) { return a.getAttribute('href') + ' ' + a.textContent; }); });
  ok(tel.join('|') === 'tel:+18336427271 Call the Coast Guard (833) 642-7271|tel:911 Call 911', tel.join('|'));   // buttons since Batch 15
} });
SCENARIOS.push({ name: 'B13 review family page before the boat moves: "Not moving yet · Planned arrival about ...", never "stopped"', size: 'phone', shot: 'b13-family-not-moving-yet',
  opts: Object.assign({}, B13_FAM, { familyNotMoved: true }), run: async function (page) {
  var st = await page.evaluate(function () { return { l1: document.getElementById('line1').textContent, l2: document.getElementById('line2').textContent }; });
  ok(/^Nick is [\d.]+ miles from Green Turtle Cay$/.test(st.l1), 'line 1: ' + st.l1);
  ok(/^Not moving yet · Planned arrival about \d{1,2}:\d\d [AP]M \w+$/.test(st.l2) && !/stopped/i.test(st.l1 + st.l2), 'line 2: ' + st.l2);
} });
SCENARIOS.push({ name: 'B13 review family page stopped mid-trip: the time at the captain\'s usual cruise, said as such', size: 'phone', shot: 'b13-family-stopped-midtrip',
  opts: Object.assign({}, B13_FAM, { familyStoppedMid: true }), run: async function (page) {
  var l2 = await page.$eval('#line2', function (e) { return e.textContent; });
  ok(/^At Nick’s usual 35 mph once moving again: about \d{1,2}:\d\d [AP]M \w+$/.test(l2), 'line 2: ' + l2);
} });
SCENARIOS.push({ name: 'B13 review family page: stopped sharing after this page saw the boat keeps the last known position and time', size: 'phone', shot: 'b13-family-stopped-last-known',
  opts: Object.assign({}, B13_FAM, { familyStopAfterFirst: true }), run: async function (page) {
  await page.evaluate(function () { document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(function () { return /sharing off/.test(document.getElementById('line1').textContent); }, null, { timeout: 10000 });
  var t = await page.$eval('#statusCard', function (e) { return e.innerText; });
  ok(/Nick turned sharing off at .+\. This is not an alarm\./.test(t), 'text: ' + t);
  ok(/Last known position \d+°.+ at \d{1,2}:\d\d [AP]M \w+\./.test(t), 'last known: ' + t);
} });
SCENARIOS.push({ name: 'B13 review family page: no update for a while says "<Name> may be outside service coverage."', size: 'phone', shot: 'b13-family-quiet',
  opts: Object.assign({}, B13_FAM, { familyQuiet: true }), run: async function (page) {
  var a = await page.$eval('#amber', function (e) { return e.textContent; });
  ok(/^No update for \d+ min\. Nick may be outside service coverage\./.test(a), 'amber: ' + a);
} });
PLAN_SCENARIOS.push({ name: 'B13 Plan at 8 PM: opens on Tomorrow (today has no departures left); chips say Today and Tomorrow', size: 'phone', shot: 'b13-plan-evening', opts: { clockEt: 20 }, run: async function (h) {
  await h.page.evaluate(function () { localStorage.removeItem('cx:beta:crossDay'); });
  await h.page.reload({ waitUntil: 'load' });
  await h.page.waitForFunction(function () { return /^Updated/.test(document.getElementById('upd').textContent); }, null, { timeout: 10000 });
  await h.page.waitForTimeout(400);
  var st = await h.page.evaluate(function () { var b = document.querySelectorAll('#days button'); return { c: [b[0].textContent, b[1].textContent], on: (document.querySelector('#days button.on') || {}).textContent, call: document.getElementById('call').textContent }; });
  ok(/^Today, /.test(st.c[0]) && /^Tomorrow, /.test(st.c[1]), 'chips: ' + JSON.stringify(st.c));
  ok(/^Tomorrow/.test(st.on || '') && !/Past/.test(st.call), 'opened on ' + st.on + ': ' + st.call.slice(0, 60));
} });
// ---- Radar time slider and the dark chart (Batch 10; RJ, Dec 17) ----
// Radar is off on every map until its button is tapped (Plan, Live and the tracking page). Then a slim
// bar under the map holds a real slider through the last ~2 hours of radar pictures and any forecast
// ones, opening on the latest real picture (a "Now" tick); no Play button and no animation. Pictures
// load lazily (the one shown, then its neighbours) and nothing downloads while the page is hidden or on
// Data Saver / 2G. One picture shows at a time; a few at most are kept.
var RADAR = { radar: {}, tiles: true };
var TIME_RE = /^\d{1,2}:\d\d [AP]M(?: [A-Z]{2,5}| GMT[+-]\d+)? \u00b7 /;
function radarState(page, mapSel) {
  return page.evaluate(function (mapSel) {
    var m = document.querySelector(mapSel); if (!m) return null;
    var mr = m.getBoundingClientRect();
    var btn = m.querySelector('.tm-radar');
    var bar = document.querySelector('.rbar');
    var vis = function (e) { return !!e && !e.closest('[hidden]') && e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== 'none'; };
    var r = bar && bar.querySelector('input[type=range]');
    var pane = m.querySelector('.leaflet-cxRadar-pane');
    var layers = pane ? Array.prototype.map.call(pane.querySelectorAll('.leaflet-layer'), function (l) {
      var img = l.querySelector('img'), mt = img && /\/v2\/radar\/(?:nc)?(\d+)\//.exec(img.src);
      return { op: parseFloat(l.style.opacity || '1'), time: mt ? +mt[1] : null, imgs: l.querySelectorAll('img').length };
    }) : [];
    var br = bar && bar.getBoundingClientRect();
    var btns = Array.prototype.map.call(m.querySelectorAll('.leaflet-control-container button'), function (b) { var q = b.getBoundingClientRect(); return { t: b.textContent.trim(), top: q.top, bottom: q.bottom, left: q.left, right: q.right }; });
    var tick = bar && bar.querySelector('.rbar-now');
    var tr = tick && vis(tick) ? tick.getBoundingClientRect() : null, rr = r && r.getBoundingClientRect();
    var msg = bar && bar.querySelector('.rbar-msg');
    return {
      pressed: btn ? btn.getAttribute('aria-pressed') : null, btnText: btn ? btn.textContent.trim() : null,
      bar: vis(bar), barTop: br ? br.top : 0, barBottom: br ? br.bottom : 0, mapBottom: mr.bottom, mapTop: mr.top,
      overlap: br && vis(bar) ? btns.filter(function (b) { return b.left < br.right && b.right > br.left && b.top < br.bottom && b.bottom > br.top; }).map(function (b) { return b.t; }) : [],
      range: r && vis(r) ? { type: r.type, min: +r.min, max: +r.max, value: +r.value, text: r.getAttribute('aria-valuetext'), label: r.getAttribute('aria-label') || (r.labels && r.labels[0] && r.labels[0].textContent), h: rr.height, w: rr.width, left: rr.left } : null,
      label: bar && bar.querySelector('.rbar-time') && vis(bar.querySelector('.rbar-time')) ? bar.querySelector('.rbar-time').textContent.trim() : null,
      msg: msg && vis(msg) ? msg.textContent.trim() : null,
      tickX: tr ? (tr.left + tr.right) / 2 : null,
      play: !!(bar && Array.prototype.some.call(bar.querySelectorAll('button'), function (b) { return /play|pause/i.test(b.textContent + (b.getAttribute('aria-label') || '')); })),
      layers: layers, shown: layers.filter(function (l) { return l.op > 0; })
    };
  }, mapSel);
}

// Night: every pixel of the map picture (chart, radar, route, buttons) is near-black or a red, counted
// from a screenshot (the Night scan above reads styles and cannot see inside map pictures).
async function mapPixelsRed(page, mapSel) {
  var buf = await page.locator(mapSel).screenshot();
  var r = await page.evaluate(async function (b64) {
    var img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    var x = c.getContext('2d'); x.drawImage(img, 0, 0);
    var d = x.getImageData(0, 0, c.width, c.height).data, bad = 0, n = 0, ex = null;
    for (var i = 0; i < d.length; i += 4) {
      var R = d[i], G = d[i + 1], B = d[i + 2], M = Math.max(R, G, B), m = Math.min(R, G, B); n++;
      if (M <= 48) continue;
      var h = 60 * ((G - B) / ((M - m) || 1)); if (h < 0) h += 360;
      if (R < M || !((h <= 25 || h >= 335) && (M - m) / M >= 0.45)) { bad++; if (!ex) ex = [R, G, B]; }
    }
    return { bad: bad, n: n, ex: ex };
  }, buf.toString('base64'));
  ok(r.bad / r.n < 0.005, mapSel + ' in Night: ' + (Math.round(r.bad / r.n * 1000) / 10) + '% of pixels not red, e.g. rgb(' + r.ex + ')');
}
async function radarOn(page, mapSel) {
  await page.locator(mapSel + ' .tm-radar').scrollIntoViewIfNeeded();
  await page.click(mapSel + ' .tm-radar');
  await page.waitForFunction(function () { var t = document.querySelector('.rbar .rbar-time'), m = document.querySelector('.rbar .rbar-msg'); return (t && /[AP]M(?: [A-Z]{2,5}| GMT[+-]\d+)? \u00b7/.test(t.textContent) && t.getBoundingClientRect().height > 0) || (m && m.textContent.trim() && !/Loading/.test(m.textContent) && m.getBoundingClientRect().height > 0); }, null, { timeout: 5000 });
}
async function radarSettles(page, mapSel, time) {   // the picture taken at `time` is the one shown
  await page.waitForFunction(function (a) {
    var pane = document.querySelector(a[0] + ' .leaflet-cxRadar-pane'); if (!pane) return false;
    var shown = Array.prototype.filter.call(pane.querySelectorAll('.leaflet-layer'), function (l) { return parseFloat(l.style.opacity || '1') > 0; });
    return shown.length === 1 && shown[0].querySelector('img') && shown[0].querySelector('img').src.indexOf(a[1] + '/256/') > 0;
  }, [mapSel, time], { timeout: 5000 });
}
function frameTimes(page) { return page.evaluate(function () { return window.CXRadar && CXRadar._last ? CXRadar._last.list.map(function (f) { return f.time; }) : null; }); }
async function barShot(page, name) {
  if (!SHOTS) return;
  // The map and the bar under it, clear of the BETA banner and the tab bar.
  await page.evaluate(function () {
    var m = document.querySelector('#map'), b = document.querySelector('.rbar'); if (!m) return;
    m.scrollIntoView({ block: 'start' });
    var sc = document.getElementById('scroller') || document.scrollingElement;
    sc.scrollTop -= 60;
    if (b) { var nav = document.querySelector('nav.tabbar'), lim = nav ? nav.getBoundingClientRect().top : innerHeight; var over = b.getBoundingClientRect().bottom + 8 - lim; if (over > 0) sc.scrollTop += over; }
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}
// The whole slider check on one map (Plan, Live or the tracking page).
async function radarFlow(page, mapSel, where, shotName) {
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: ' + where + ' radar check skipped)'); return; }
  var s0 = await radarState(page, mapSel);
  ok(s0.btnText === 'Radar' && s0.pressed === 'false', where + ': Radar button not there and off: ' + s0.btnText + ' ' + s0.pressed);
  ok(!s0.bar, where + ': the radar bar shows while Radar is off');
  ok(!page._cxRadar.length, where + ': radar or rain downloaded while off: ' + page._cxRadar.length + ' requests');
  await radarOn(page, mapSel);
  var times = await frameTimes(page);
  ok(times && times.length === 13 + 3, where + ': want 13 past + 3 forecast pictures, got ' + (times && times.length));
  var now = 12;
  await radarSettles(page, mapSel, times[now]);
  var s = await radarState(page, mapSel);
  ok(s.pressed === 'true', where + ': Radar not pressed after the tap');
  ok(s.bar && s.barTop >= s.mapBottom - 1, where + ': the bar is not under the map (' + px(s.barTop) + ' vs map bottom ' + px(s.mapBottom) + ')');
  ok(!s.overlap.length, where + ': the bar covers map buttons: ' + s.overlap.join(', '));
  ok(s.range && s.range.type === 'range' && s.range.min === 0 && s.range.max === 15, where + ': no 0-15 slider: ' + JSON.stringify(s.range));
  ok(s.range.value === now, where + ': does not open on the latest real picture: ' + s.range.value);
  ok(s.range.h >= 44, where + ': the slider is ' + px(s.range.h) + ' tall (thumb under 44 px)');
  ok(s.range.label && /radar/i.test(s.range.label), where + ': the slider has no name: ' + s.range.label);
  ok(/^\d{1,2}:\d\d [AP]M(?: [A-Z]{2,5}| GMT[+-]\d+)? \u00b7 latest, (\d+ min ago|just now)$/.test(s.label), where + ': label "' + s.label + '"');
  ok(s.range.text === s.label, where + ': aria-valuetext "' + s.range.text + '" is not the label');
  ok(!s.play, where + ': there is a Play button');
  ok(s.tickX !== null && Math.abs(s.tickX - (s.range.left + 22 + (s.range.w - 44) * now / 15)) <= 4, where + ': no "now" tick under the latest picture');
  ok(s.shown.length === 1 && s.shown[0].time === times[now], where + ': shown layers ' + JSON.stringify(s.shown));
  // No animation: the picture and its label stay put.
  await page.waitForTimeout(2200);
  var s2 = await radarState(page, mapSel);
  ok(s2.range.value === now && s2.label === s.label && s2.shown.length === 1 && s2.shown[0].time === times[now], where + ': the radar moved by itself');
  // Lazy: only the picture shown and its neighbours were fetched.
  var got = {}; page._cxRadar.forEach(function (q) { if (q.tile) got[q.tile] = 1; });
  var fetched = Object.keys(got).map(Number);
  ok(fetched.every(function (t) { return Math.abs(times.indexOf(t) - now) <= 1; }), where + ': fetched pictures beyond the neighbours: ' + fetched.map(function (t) { return times.indexOf(t); }).join(','));
  ok(fetched.indexOf(times[now]) >= 0, where + ': the latest picture was never fetched');
  await barShot(page, shotName + '-now');
  // Back one step with the keyboard: 10 minutes earlier.
  await page.focus('.rbar input[type=range]');
  await page.keyboard.press('ArrowLeft');
  await radarSettles(page, mapSel, times[now - 1]);
  s = await radarState(page, mapSel);
  ok(TIME_RE.test(s.label) && /\d+ min ago$/.test(s.label) && !/latest/.test(s.label) && s.range.text === s.label, where + ': one step back: "' + s.label + '"');
  ok(s.shown.length === 1, where + ': ' + s.shown.length + ' pictures showing at once');
  // Ahead into the forecast.
  await page.keyboard.press('End');
  await radarSettles(page, mapSel, times[15]);
  s = await radarState(page, mapSel);
  ok(/^\d{1,2}:\d\d [AP]M(?: [A-Z]{2,5}| GMT[+-]\d+)? \u00b7 forecast$/.test(s.label) && s.range.value === 15, where + ': last step: "' + s.label + '"');
  await barShot(page, shotName + '-forecast');
  // All the way back: about 2 hours ago. A few layers kept at most.
  await page.keyboard.press('Home');
  await radarSettles(page, mapSel, times[0]);
  s = await radarState(page, mapSel);
  ok(/\u00b7 (1 hr \d+ min|2 hr( \d+ min)?) ago$/.test(s.label) && s.range.value === 0, where + ': first step: "' + s.label + '"');
  ok(s.layers.length <= 4, where + ': ' + s.layers.length + ' radar layers kept');
  // Off again: the bar and every radar layer go.
  await page.click(mapSel + ' .tm-radar'); await page.waitForTimeout(200);
  s = await radarState(page, mapSel);
  ok(s.pressed === 'false' && !s.bar && !s.layers.length, where + ': after Radar off: ' + JSON.stringify({ p: s.pressed, bar: s.bar, layers: s.layers.length }));
}
PLAN_SCENARIOS.push({ name: 'Radar slider (Plan, Dark): off by default; on opens the latest picture with a Now tick; drag back and ahead; no animation; lazy', size: 'phone',
  opts: Object.assign({ look: 'dark', scheme: 'dark' }, RADAR), run: async function (h) {
  await radarFlow(h.page, '#map', 'Plan', 'b10-plan-radar-dark');
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
PLAN_SCENARIOS.push({ name: 'Radar slider (Plan, Night): the bar and the radar are red only (Night scan)', size: 'phone',
  opts: Object.assign({ look: 'night', scheme: 'dark' }, RADAR), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  await barShot(page, 'b10-plan-radar-night');
  await nightOk(page, 'Plan with radar on', '#mapwrap');
  await mapPixelsRed(page, '#map');
  var f = await page.$eval('#map .leaflet-cxRadar-pane', function (e) { return getComputedStyle(e).filter; });
  ok(f && f !== 'none' && /sepia|hue-rotate/.test(f), 'Night: the radar picture is not turned red: ' + f);
} });
PLAN_SCENARIOS.push({ name: 'Radar slider (Plan, iPad, after an ended trip): the bar fits under the map', size: 'ipad',
  opts: Object.assign({ look: 'dark', scheme: 'dark', trip: 'ended' }, RADAR), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  var s = await radarState(page, '#map');
  ok(s.bar && s.barTop >= s.mapBottom - 1 && !s.overlap.length && s.range && s.range.h >= 44, 'iPad bar: ' + JSON.stringify({ bar: s.bar, top: s.barTop, mb: s.mapBottom, ov: s.overlap }));
  await barShot(page, 'b10-plan-radar-ipad');
} });
PLAN_SCENARIOS.push({ name: 'Radar slider: no list fetched when RainViewer cannot be reached; a plain message, no errors', size: 'phone',
  opts: { radar: { fail: true }, tiles: true }, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var s = await radarState(page, '#map');
  ok(s.bar && /Radar unavailable right now/.test(s.msg || ''), 'message: ' + s.msg);
  ok(!s.range, 'a slider shows with no pictures');
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
PLAN_SCENARIOS.push({ name: 'Radar slider: on Data Saver or 2G nothing downloads; the bar says why', size: 'phone',
  opts: Object.assign({ radarInit: 'try{Object.defineProperty(navigator,"connection",{configurable:true,value:{saveData:true,effectiveType:"4g",addEventListener:function(){},removeEventListener:function(){}}});}catch(e){}' }, RADAR), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  await page.waitForTimeout(500);
  var s = await radarState(page, '#map');
  ok(!page._cxRadar.length, page._cxRadar.length + ' radar requests on Data Saver');
  ok(s.bar && /Data Saver|weak signal/.test(s.msg || ''), 'message: ' + s.msg);
} });
PLAN_SCENARIOS.push({ name: 'Radar slider: while the page is hidden nothing downloads; it catches up when the page is back', size: 'phone',
  opts: Object.assign({ radarInit: 'window.__hid=false;Object.defineProperty(document,"hidden",{configurable:true,get:function(){return window.__hid;}});Object.defineProperty(document,"visibilityState",{configurable:true,get:function(){return window.__hid?"hidden":"visible";}});' }, RADAR), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  await page.evaluate(function () { window.__hid = true; document.dispatchEvent(new Event('visibilitychange')); });
  var n = page._cxRadar.length;
  await page.evaluate(function () { var r = document.querySelector('.rbar input[type=range]'); r.value = 3; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(700);
  ok(page._cxRadar.length === n, (page._cxRadar.length - n) + ' radar requests while the page was hidden');
  await page.evaluate(function () { window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); });
  await radarSettles(page, '#map', t[3]);
} });
// Review fix (Batch 10): the label's time is always the time of the radar picture on the map, or no
// picture shows. Downloading blocked after the pictures loaded (no signal, then the app left and
// opened again): the time, slider and scale stay with the picture, the message above them.
function labelIsPicture(s, times, where) {
  ok(s.range && s.label, where + ': no time or slider with the picture still on the map: ' + JSON.stringify({ range: s.range, label: s.label, msg: s.msg }));
  ok(s.shown.length <= 1, where + ': ' + s.shown.length + ' pictures showing at once');
  if (s.shown.length === 1) ok(times[s.range.value] === s.shown[0].time, where + ': the label is for picture ' + s.range.value + ' but the map shows picture ' + times.indexOf(s.shown[0].time) + ' ("' + s.label + '")');
  else ok(/not loaded/.test(s.src || ''), where + ': no picture showing and the bar does not say "not loaded": ' + s.src);
  ok(s.range.text === s.label, where + ': aria-valuetext "' + s.range.text + '" is not the label "' + s.label + '"');
}
async function radarState2(page) {
  var s = await radarState(page, '#map');
  s.src = await page.$eval('.rbar .rbar-src', function (e) { return e.textContent + getComputedStyle(e, '::after').content; });
  s.cls = await page.$eval('.rbar', function (e) { return e.className; });
  return s;
}
PLAN_SCENARIOS.push({ name: 'Radar slider: no signal after the pictures loaded (and the app left and opened again): the picture keeps its time, slider and scale; the message shows above them', size: 'phone',
  opts: Object.assign({ radarInit: 'window.__hid=false;Object.defineProperty(document,"hidden",{configurable:true,get:function(){return window.__hid;}});' }, RADAR), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  await h.ctx.setOffline(true);
  await page.evaluate(function () { window.__hid = true; document.dispatchEvent(new Event('visibilitychange')); window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  var s = await radarState2(page);
  ok(/No signal/.test(s.msg || ''), 'no "No signal" message: ' + s.msg);
  labelIsPicture(s, t, 'offline, app back');
  ok(s.shown.length === 1 && s.shown[0].time === t[12] && /latest/.test(s.label), 'the latest picture and its time went: ' + JSON.stringify({ shown: s.shown, label: s.label }));
  var order = await page.$eval('.rbar', function (b) { var m = b.querySelector('.rbar-msg').getBoundingClientRect(), hd = b.querySelector('.rbar-head').getBoundingClientRect(); return m.bottom <= hd.top + 1; });
  ok(order, 'the message is not above the time');
  // Signal back: the message goes, the picture stays with its time.
  await h.ctx.setOffline(false);
  await page.waitForTimeout(400);
  s = await radarState2(page);
  ok(!s.msg, 'the message stayed after signal came back: ' + s.msg);
  labelIsPicture(s, t, 'signal back');
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
PLAN_SCENARIOS.push({ name: 'Radar slider: no signal, dragging back: the label stays on the picture the map shows (never an older time over the latest picture)', size: 'phone',
  opts: RADAR, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  // Online, a step back shows "loading" at once (before the picture settles).
  var cls = await page.evaluate(function () { var r = document.querySelector('.rbar input[type=range]'); r.value = 2; r.dispatchEvent(new Event('input', { bubbles: true })); return document.querySelector('.rbar').className; });
  ok(/is-wait/.test(cls), 'no "loading" at once while dragging to a picture not yet loaded: ' + cls);
  await page.evaluate(function () { var r = document.querySelector('.rbar input[type=range]'); r.value = 12; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await radarSettles(page, '#map', t[12]);
  await h.ctx.setOffline(true);
  await page.focus('.rbar input[type=range]');
  for (var k = 0; k < 6; k++) {
    await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(40);
    labelIsPicture(await radarState2(page), t, 'offline, ' + (k + 1) + ' step(s) back');
  }
  await page.waitForTimeout(500);
  var s = await radarState2(page);
  labelIsPicture(s, t, 'offline, after 6 steps back');
  ok(/No signal/.test(s.msg || ''), 'no "No signal" message: ' + s.msg);
  // A drag with the mouse too.
  var box = await page.$eval('.rbar input[type=range]', function (e) { var r = e.getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; });
  await page.mouse.click(box[0] + 30, box[1]);
  await page.waitForTimeout(300);
  labelIsPicture(await radarState2(page), t, 'offline, tapped near the start');
  // Signal back: the picture asked for loads, and the label moves with it.
  await h.ctx.setOffline(false);
  await page.waitForFunction(function (t) {
    var b = document.querySelector('.rbar'), r = b.querySelector('input[type=range]'), pane = document.querySelector('#map .leaflet-cxRadar-pane');
    var shown = Array.prototype.filter.call(pane.querySelectorAll('.leaflet-layer'), function (l) { return parseFloat(l.style.opacity || '1') > 0; });
    return !b.classList.contains('is-wait') && shown.length === 1 && shown[0].querySelector('img') && shown[0].querySelector('img').src.indexOf(t[+r.value] + '/256/') > 0 && +r.value < 12;
  }, t, { timeout: 5000 });
  labelIsPicture(await radarState2(page), t, 'signal back');
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
PLAN_SCENARIOS.push({ name: 'Radar slider: no signal before Radar is turned back on: no picture shows and the bar says "not loaded"', size: 'phone',
  opts: RADAR, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  await page.click('#map .tm-radar'); await page.waitForTimeout(100);
  await h.ctx.setOffline(true);
  await page.click('#map .tm-radar'); await page.waitForTimeout(300);
  var s = await radarState2(page);
  ok(!s.shown.length, 'a picture shows with no signal after Radar was off');
  labelIsPicture(s, t, 'back on with no signal');
  await h.ctx.setOffline(false);
  await radarSettles(page, '#map', t[12]);
  labelIsPicture(await radarState2(page), t, 'signal back');
} });
PLAN_SCENARIOS.push({ name: 'Radar slider at 200% text: the Radar button and the map credit line do not overlap; the time line wraps inside the bar', size: 'text200',
  opts: RADAR, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  var g = await page.evaluate(function () {
    function R(e) { return e.getBoundingClientRect(); }
    var a = R(document.querySelector('#map .tm-radar')), b = R(document.querySelector('#map .leaflet-control-attribution'));
    var bar = document.querySelector('.rbar'), head = bar.querySelector('.rbar-head');
    return { overlap: !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top), btn: [a.left, a.right], att: [b.left, b.right],
      over: head.scrollWidth > head.clientWidth + 1 || bar.scrollWidth > bar.clientWidth + 1 };
  });
  ok(!g.overlap, 'the map credit covers the Radar button: ' + JSON.stringify(g));
  ok(!g.over, 'the radar bar overflows at 200% text');
  if (SHOTS) await barShot(page, 'b10-plan-radar-text200');
} });
// The dark chart (captain maps in Dark and Night; the tracking page keeps the light chart).
PLAN_SCENARIOS.push({ name: 'Dark chart (Plan, Dark): the chart looks the same as in Light (RJ, Dec 18); the satellite and radar are never filtered; one screenshot per style option', size: 'phone',
  opts: Object.assign({ look: 'dark', scheme: 'dark' }, RADAR), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  var st = await page.evaluate(function () {
    var m = document.getElementById('map'), c = m.querySelector('.tm-chart');
    return { style: m.getAttribute('data-chart'), styles: window.CHART_STYLES || null, chart: c ? getComputedStyle(c).filter : null };
  });
  ok(st.styles && st.styles.length >= 2 && st.styles.indexOf(st.style) >= 0, 'no chart style options: ' + JSON.stringify(st));
  ok(st.style === 'plain' && (!st.chart || st.chart === 'none'), 'Dark: the chart is filtered, but it should look as in Light: ' + JSON.stringify(st));
  for (var i = 0; i < st.styles.length; i++) {
    await page.evaluate(function (k) { document.getElementById('map').setAttribute('data-chart', k); }, st.styles[i]);
    await page.waitForTimeout(150);
    await barShot(page, 'b10-chart-dark-' + st.styles[i]);
  }
  await page.evaluate(function (k) { document.getElementById('map').setAttribute('data-chart', k); }, st.style);
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  var rp = await page.$eval('#map .leaflet-cxRadar-pane', function (e) { return getComputedStyle(e).filter; });
  ok(rp === 'none', 'Dark: the radar picture is filtered too: ' + rp);
  await page.click(mapBtn('#map', 'Satellite')); await page.waitForTimeout(300);
  var sat = await page.evaluate(function () { var c = document.querySelector('#map .tm-sat'); return c ? getComputedStyle(c).filter : null; });
  ok(sat === 'none', 'Dark: the satellite picture is filtered: ' + sat);
  await page.click(mapBtn('#map', 'Chart')); await page.waitForTimeout(100);
} });
PLAN_SCENARIOS.push({ name: 'Dark chart (Plan, Light): the chart keeps its own colours', size: 'phone',
  opts: { look: 'light', tiles: true }, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  var f = await page.evaluate(function () { var c = document.querySelector('#map .tm-chart'); return c ? getComputedStyle(c).filter : null; });
  ok(f === 'none', 'Light: the chart is filtered: ' + f);
  await barShot(page, 'b10-chart-light');
} });
SCENARIOS.push({ name: 'Radar slider (Live, practice trip, Dark): the same slider under the Live map; the chart looks as in Light (RJ, Dec 18)', size: 'phone',
  opts: Object.assign({ look: 'dark', scheme: 'dark' }, RADAR), run: async function (page) {
  await radarFlow(page, '#map', 'Live', 'b10-live-radar');
  var f = await page.evaluate(function () { var c = document.querySelector('#map .tm-chart'); return c ? getComputedStyle(c).filter : null; });
  ok(!f || f === 'none', 'Live Dark: the chart is filtered, but it should look as in Light: ' + f);
} });
// Merge of Batch 9 and Batch 10: the radar bar sits between the Live map and the views. Turning radar
// on re-fits the map (the same layout re-fit as a view change), so the views and Trip tools stay
// above the thumb bar; Route weather and back keeps the map's height; radar off gives the height back.
['phone', 'phoneToolbars', 'ipad'].forEach(function (size) {
  SCENARIOS.push({ name: 'Radar and views share Live: radar on, Route weather, back to Live: the map is re-fitted (never under its minimum) and Trip tools stays above the thumb bar (by a scroll on a short phone)', size: size,
    opts: Object.assign({ forecast: true }, RADAR), run: async function (page) {
    if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
    var top = function () { return page.evaluate(function () { var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0; window.scrollTo(0, 0); }); };
    // The map's own minimum (live.js fitMap): its buttons plus 60 px of map, never under 120 px.
    var least = function () { return page.evaluate(function () { var b = document.querySelector('#map .tm-btns'); return Math.max(120, b ? Math.ceil(b.getBoundingClientRect().height) + 60 : 0); }); };
    // Trip tools above the thumb bar: at the top of the page whenever the map is above its minimum
    // (there was room to fit); on a short phone with radar on (390x664) the map stops at its minimum
    // and Trip tools is reached by scrolling: then it must come fully above the thumb bar at the bottom.
    var fit = async function (what) {
      await top(); await page.waitForTimeout(500);
      var v = await views(page), m = await rect(page, '#map'), lo = await least();
      ok(m.height >= lo - 1, what + ': the map is under its minimum: ' + m.height + ' < ' + lo);
      if (m.height > lo + 1 || v.tools.bottom <= v.thumb.top + 1) {
        ok(v.tools.bottom <= v.thumb.top + 1, what + ': Trip tools under the thumb bar: ' + JSON.stringify([v.tools.bottom, v.thumb.top]));
      } else if (v.tools.left >= -1 && v.tools.right <= v.vw + 1) {   // (Route weather showing: Trip tools is in the other view)
        await scrollPage(page, 'bottom'); await page.waitForTimeout(300);
        var v2 = await views(page);
        ok(v2.tools.bottom <= v2.thumb.top + 1 && v2.tools.top >= 0, what + ': Trip tools cannot be scrolled above the thumb bar: ' + JSON.stringify([v2.tools, v2.thumb.top]));
        await top(); await page.waitForTimeout(200);
      }
      return m.height;
    };
    var h0 = await fit('radar off');
    await radarOn(page, '#map');
    var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
    var r = await radarState(page, '#map');
    ok(r.bar && r.barTop >= r.mapBottom - 1, 'the radar bar is not under the map: ' + JSON.stringify([r.bar, r.barTop, r.mapBottom]));
    var h1 = await fit('radar on');
    var tabs = await page.evaluate(function () { var t = document.getElementById('vtWx'); return !!t && t.getBoundingClientRect().height > 0; });
    if (tabs) {
      await page.click('#vtWx');
      await page.waitForFunction(function () { return document.querySelectorAll('#rwList li').length > 0; }, null, { timeout: 8000 });
      var h2 = await fit('radar on, Route weather');
      ok(Math.abs(h2 - h1) < 2, 'choosing Route weather changed the map with radar on: ' + h1 + ' then ' + h2);
      await page.click('#vtLive');
    }
    var h3 = await fit('radar on, back on Live');
    ok(Math.abs(h3 - h1) < 2, 'back on Live the map changed: ' + h1 + ' then ' + h3);
    if (size === 'phone') {
      var v3 = await views(page); ok(v3.tools.bottom <= v3.thumb.top + 1, '390x844 with radar on: Trip tools needs a scroll');
      // The compact radar bar and the folded map credit leave the 390x844 map at least 180 px (it was 132).
      ok(h3 >= 180, '390x844: the Live map is only ' + h3 + ' px with radar on (want 180)');
      var vt = await page.evaluate(function () { var t = document.querySelector('#views .viewTabs'), b = document.getElementById('thumbBar'); return t && b ? [t.getBoundingClientRect().bottom, b.getBoundingClientRect().top] : null; });
      ok(vt && vt[0] <= vt[1] + 1, '390x844 with radar on: the view tabs are under the thumb bar: ' + JSON.stringify(vt));
      var bh = await page.evaluate(function () { return document.querySelector('.rbar').getBoundingClientRect().height; });
      ok(bh <= 64, '390x844: the compact radar bar is ' + bh + ' px tall (want one row, 64 px at most)');
      console.log('  (390x844, radar on: map ' + h3 + ' px, radar bar ' + Math.round(bh) + ' px)');
    }
    if (size === 'ipad') ok(h3 > 180, 'the iPad map is only ' + h3 + ' px with radar on');
    if (size === 'phone' && SHOTS) await page.screenshot({ path: path.join(SHOTS, 'live-radar-views.png') });
    await page.click('#map .tm-radar');
    var h4 = await fit('radar off again');
    ok(Math.abs(h4 - h0) < 2, 'radar off did not give the map its height back: ' + h0 + ' then ' + h4);
    ok(h1 <= h0 + 1, 'radar on made the map taller: ' + h0 + ' then ' + h1);
  } });
});
// The map credit on a small map (Live and the tracking page on a phone): folded into a "©" button
// (44 px to tap) that opens the full credit line; it never covers the Radar button; on the iPad it stays open.
async function creditFold(page, where, size) {
  var g = function () { return page.evaluate(function () {
    function R(e) { if (!e) return null; var r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).display !== 'none' ? { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height } : null; }
    var a = document.querySelector('#map .leaflet-control-attribution'), b = document.querySelector('#map .tm-credit-btn');
    return { att: R(a), text: a ? a.textContent : '', btn: R(b), exp: b ? b.getAttribute('aria-expanded') : null, name: b ? b.getAttribute('aria-label') : null, radar: R(document.querySelector('#map .tm-radar')) };
  }); };
  var hit = function (x, y) { return x && y && !(x.r <= y.l || y.r <= x.l || x.b <= y.t || y.b <= x.t); };
  var s = await g();
  if (size === 'ipad') { ok(s.att && !s.btn, where + ' (iPad): the credit line is folded on a big map'); return; }
  ok(!s.att && s.btn && s.btn.w >= 44 && s.btn.h >= 44 && s.exp === 'false' && /credit/i.test(s.name), where + ': the credit is not folded into a 44 px button: ' + JSON.stringify(s));
  ok(!hit(s.btn, s.radar), where + ': the credit button covers the Radar button');
  await page.click('#map .tm-credit-btn'); await page.waitForTimeout(150);
  s = await g();
  ok(s.att && s.exp === 'true' && /Leaflet/.test(s.text) && /RainViewer/.test(s.text) && /Esri/.test(s.text), where + ': tapping the credit button does not show the full credit: ' + JSON.stringify(s));
  ok(!hit(s.att, s.radar) && !hit(s.btn, s.radar), where + ': the open credit covers the Radar button: ' + JSON.stringify(s));
  if (SHOTS) await page.locator('#map').screenshot({ path: path.join(SHOTS, 'b10-' + where.toLowerCase().replace(/\W+/g, '-') + '-credit-open.png') });
  await page.click('#map .tm-credit-btn'); await page.waitForTimeout(150);
  s = await g();
  ok(!s.att && s.exp === 'false', where + ': a second tap does not fold the credit again');
}
['phone', 'ipad'].forEach(function (size) {
  SCENARIOS.push({ name: 'Map credit (Live, radar on): folded into a button on a phone, open on the iPad', size: size,
    opts: Object.assign({ forecast: true }, RADAR), run: async function (page) {
    if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
    await radarOn(page, '#map');
    var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
    await creditFold(page, 'Live', size);
  } });
});
SCENARIOS.push({ name: 'Radar slider (Live, Night): red only', size: 'phone',
  opts: Object.assign({ look: 'night', scheme: 'dark' }, RADAR), run: async function (page) {
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  await barShot(page, 'b10-live-radar-night');
  await nightOk(page, 'Live with radar on');
  await mapPixelsRed(page, '#map');
} });
SCENARIOS.push({ name: 'Radar slider (tracking page): off by default, works the same, saves nothing; the chart stays light', size: 'phone',
  opts: Object.assign({ file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, scheme: 'dark', waitFor: '#map .leaflet-control-container button' }, RADAR), run: async function (page) {
  await page.waitForSelector('#map .boat-ico', { timeout: 5000 });
  var before = await page.evaluate(function () { return Object.keys(localStorage).sort().join(); });
  await radarFlow(page, '#map', 'tracking page', 'b10-family-radar');
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  await creditFold(page, 'tracking page', 'phone');
  await barShot(page, 'b10-family-radar-on');
  var after = await page.evaluate(function () { return Object.keys(localStorage).sort().join(); });
  ok(after === before, 'the tracking page saved something: ' + before + ' -> ' + after);
  var lab = await page.$eval('.rbar .rbar-time', function (e) { return e.textContent; });
  ok(/^\d{1,2}:\d\d [AP]M [A-Z]{2,5} \u00b7 /.test(lab), 'tracking page radar time has no zone name: ' + lab);
  var f = await page.evaluate(function () { var c = document.querySelector('#map .tm-chart'); return c ? getComputedStyle(c).filter : null; });
  ok(f === 'none', 'the tracking page chart is darkened: ' + f);
} });
SCENARIOS.push({ name: 'Radar slider (tracking page, iPad)', size: 'ipad',
  opts: Object.assign({ file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .leaflet-control-container button' }, RADAR), run: async function (page) {
  await page.waitForSelector('#map .boat-ico', { timeout: 5000 });
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map');
  var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
  var s = await radarState(page, '#map');
  ok(s.bar && s.barTop >= s.mapBottom - 1 && !s.overlap.length, 'iPad tracking bar: ' + JSON.stringify({ bar: s.bar, top: s.barTop, mb: s.mapBottom }));
  await barShot(page, 'b10-family-radar-ipad');
} });

// ---- Batch 15: polish and accessibility (the Dec 18 design and accessibility review) ----
// ONLY=B15 runs just these.
// The contrast of one element's text against what is behind it, with the opacity of the element and its parents.
function textContrast(page, sel) {
  return page.evaluate(function (sel) {
    var el = document.querySelector(sel); if (!el) return null;
    function parse(c) { var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
    function over(top, under) { var a = top[3]; return [0, 1, 2].map(function (i) { return top[i] * a + under[i] * (1 - a); }).concat([1]); }
    function lum(c) { var t = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }
    var layers = [];
    for (var e = el; e; e = e.parentElement) { var c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    if (!layers.length || layers[layers.length - 1][3] < 1) layers.push([255, 255, 255, 1]);
    var bg = layers.pop(); while (layers.length) bg = over(layers.pop(), bg);
    var op = 1; for (var p = el; p; p = p.parentElement) op *= parseFloat(getComputedStyle(p).opacity);
    var fg = parse(getComputedStyle(el).color); fg[3] *= op; fg = over(fg, bg);
    var a = lum(fg), b = lum(bg);
    return { ratio: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100, text: el.textContent.trim().slice(0, 60), opacity: op };
  }, sel);
}
// The two call buttons in a box: their words, numbers, size, and that they span the box.
function callButtons(page, boxSel) {
  return page.evaluate(function (boxSel) {
    var box = document.querySelector(boxSel); if (!box) return null;
    var bb = box.getBoundingClientRect(), cs = getComputedStyle(box);
    var inner = bb.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
    var tel = Array.prototype.map.call(box.querySelectorAll('a[href^="tel:"]'), function (a) {
      var r = a.getBoundingClientRect();
      return { href: a.getAttribute('href'), text: a.textContent.replace(/\s+/g, ' ').trim(), w: r.width, h: r.height, top: r.top, shown: a.checkVisibility() };
    }).filter(function (a) { return a.shown; });
    var btns = box.querySelector('.callBtns');
    return { tel: tel, inner: inner, shown: box.checkVisibility(), before: btns && btns.previousElementSibling ? btns.previousElementSibling.id : null,
      beforeText: btns && btns.previousElementSibling ? btns.previousElementSibling.textContent.replace(/\s+/g, ' ').trim() : '' };
  }, boxSel);
}
function twoCallButtons(c, where) {
  ok(c && c.shown, where + ': not showing');
  eq(c.tel.map(function (a) { return a.href + ' ' + a.text; }).join('|'), 'tel:+18336427271 Call the Coast Guard (833) 642-7271|tel:911 Call 911', where + ': call buttons');
  c.tel.forEach(function (a) {
    ok(a.h >= 48, where + ': "' + a.text + '" is ' + px(a.h) + ' tall (want 48)');
    ok(a.w >= c.inner - 2, where + ': "' + a.text + '" is ' + px(a.w) + ' wide in a ' + px(c.inner) + ' box (want full width)');
  });
}
['phone', 'ipad'].forEach(function (size) {
  SCENARIOS.push({ name: 'B15 family overdue: two full-width call buttons (Coast Guard, 911), 48 px and up, the position line right above them', size: size, shot: 'b15-family-overdue',
    opts: Object.assign({ familyOverdue: true }, B13_FAM, { waitFor: '#odAlert:not([hidden])' }), run: async function (page) {
    var c = await callButtons(page, '#odAlert');
    twoCallButtons(c, 'overdue notice');
    ok(c.before === 'odPosBox' && /^Last known position \(read this to the Coast Guard\): \d/.test(c.beforeText), 'the line above the buttons: ' + c.before + ' "' + c.beforeText + '"');
    var steps = await page.$$eval('#odAlert li', function (l) { return l.map(function (x) { return x.textContent; }); });
    ok(steps.length === 2 && steps[0] === 'Try calling Test first.' && /Coast Guard/.test(steps[1]) && /below/.test(steps[1]), 'steps: ' + JSON.stringify(steps));
  } });
});
SCENARIOS.push({ name: 'B15 family stopped sharing: "turned sharing off ... This is not an alarm.", no coverage words, the "If you are worried" steps and call buttons', size: 'phone', shot: 'b15-family-stopped',
  opts: Object.assign({}, B13_FAM, { familyStopped: true, waitFor: '#line1' }), run: async function (page) {
  await page.waitForFunction(function () { return /sharing off/.test(document.getElementById('line1').textContent); }, null, { timeout: 10000 });
  var st = await page.evaluate(function () { return { l1: document.getElementById('line1').textContent, card: document.getElementById('statusCard').innerText, od: document.getElementById('odAlert').hidden,
    steps: Array.prototype.map.call(document.querySelectorAll('#worry li'), function (l) { return l.textContent; }), role: document.getElementById('worry').getAttribute('role'), head: (document.querySelector('#worry b') || {}).textContent }; });
  ok(/^Nick turned sharing off at \d{1,2}:\d\d [AP]M \w+\. This is not an alarm\.$/.test(st.l1), 'line 1: ' + st.l1);
  ok(!/coverage/.test(st.card), 'coverage words with a captain\'s Stop: ' + st.card);
  ok(st.od, 'the overdue alert shows');
  ok(st.head === 'If you are worried:' && st.steps.length === 2 && st.steps[0] === 'Try calling Nick first.' && /Coast Guard/.test(st.steps[1]), 'steps: ' + JSON.stringify(st));
  ok(st.role !== 'alert', 'the worried steps are an alert');
  twoCallButtons(await callButtons(page, '#worry'), 'stopped sharing');
} });
SCENARIOS.push({ name: 'B15 family stopped sharing after this page saw the boat: the last known position, then the steps', size: 'phone',
  opts: Object.assign({}, B13_FAM, { familyStopAfterFirst: true }), run: async function (page) {
  await page.evaluate(function () { document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(function () { return /sharing off/.test(document.getElementById('line1').textContent); }, null, { timeout: 10000 });
  var t = await page.$eval('#statusCard', function (e) { return e.innerText; });
  ok(/Last known position \d+°.+ at \d{1,2}:\d\d [AP]M \w+\./.test(t) && !/coverage/.test(t), 'card: ' + t);
  ok(await page.$eval('#worry', function (e) { return e.checkVisibility(); }), 'no "If you are worried" steps');
} });
SCENARIOS.push({ name: 'B15 family quiet: coverage words stay; no worried box; "Estimate was about" 4.5:1 and up in Light', size: 'phone', shot: 'b15-family-quiet',
  opts: Object.assign({}, B13_FAM, { familyQuiet: true }), run: async function (page) {
  var a = await page.$eval('#amber', function (e) { return e.textContent; });
  ok(/Nick may be outside service coverage\./.test(a), 'amber: ' + a);
  ok(!(await page.$eval('#worry', function (e) { return e.checkVisibility(); })), 'the worried box shows while just quiet');
  var c = await textContrast(page, '#line2');
  ok(/^Estimate was about/.test(c.text), 'line 2: ' + c.text);
  ok(c.ratio >= 4.5, '"' + c.text + '" is ' + c.ratio + ':1 (opacity ' + c.opacity + '), want 4.5:1');
} });
SCENARIOS.push({ name: 'B15 family quiet, phone set to dark: "Estimate was about" 4.5:1 and up', size: 'phone',
  opts: Object.assign({ scheme: 'dark' }, B13_FAM, { familyQuiet: true }), run: async function (page) {
  var c = await textContrast(page, '#line2');
  ok(c.ratio >= 4.5, '"' + c.text + '" is ' + c.ratio + ':1, want 4.5:1');
} });
// Item 3: the Live confirmation boxes are real modal dialogs, like Trip tools: focus goes in and stays in,
// Escape closes them as the cancel choice, and focus goes back to the button that opened them.
function dlgState(page, sel) {
  return page.evaluate(function (sel) {
    var d = document.querySelector(sel), a = document.activeElement;
    return { tag: d.tagName, open: !!d.open, modal: d.matches(':modal'), hidden: d.hidden, shown: d.checkVisibility(), inside: d.contains(a) && a !== d,
      focus: a ? (a.id || a.className || a.tagName) : null, live: !document.getElementById('live').hidden };
  }, sel);
}
async function modalDialog(page, sel, openSteps, wantBack, after) {
  for (var s of openSteps) { await page.click(s); await page.waitForTimeout(250); }
  var st = await dlgState(page, sel);
  ok(st.tag === 'DIALOG' && st.open && st.modal && st.shown && !st.hidden, sel + ' is not an open modal dialog: ' + JSON.stringify(st));
  ok(st.inside, sel + ': focus is not inside: ' + st.focus);
  for (var i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    st = await dlgState(page, sel);
    ok(st.inside, sel + ': Tab ' + (i + 1) + ' left the box, to ' + st.focus);
  }
  for (var j = 0; j < 3; j++) {
    await page.keyboard.press('Shift+Tab');
    st = await dlgState(page, sel);
    ok(st.inside, sel + ': Shift+Tab ' + (j + 1) + ' left the box, to ' + st.focus);
  }
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  st = await dlgState(page, sel);
  ok(!st.open && st.hidden && !st.shown, sel + ': Escape did not close it: ' + JSON.stringify(st));
  eq(st.focus, wantBack, sel + ': focus after Escape');
  if (after) await after(st);
}
SCENARIOS.push({ name: 'B15 Live Stop sharing box: a modal dialog; Escape = Keep sharing; focus back on Stop sharing', size: 'phone', run: async function (page) {
  await modalDialog(page, '#stopDialog', ['#stopBtn'], 'stopBtn', async function (st) { ok(st.live, 'Escape stopped the trip'); });
} });
SCENARIOS.push({ name: 'B15 Live "You\'re in?" box: a modal dialog; Escape = Not yet; focus back on Trip tools', size: 'phone', run: async function (page) {
  await modalDialog(page, '#arrDialog', ['#toolsBtn', '#arrBtn'], 'toolsBtn', async function (st) { ok(st.live, 'Escape ended the trip'); });
} });
SCENARIOS.push({ name: 'B15 Live "You\'re in?" from the Stop box: Escape there goes back to Stop sharing', size: 'phone', run: async function (page) {
  await modalDialog(page, '#arrDialog', ['#stopBtn', '#stopArr'], 'stopBtn', async function (st) { ok(st.live, 'Escape ended the trip'); });
} });
SCENARIOS.push({ name: 'B15 Live Change destination box: a modal dialog; Escape = Cancel; focus back on Trip tools', size: 'phone', run: async function (page) {
  await modalDialog(page, '#destDialog', ['#toolsBtn', '#destBtn'], 'toolsBtn', async function (st) {
    ok(st.live, 'Escape ended the trip');
    var nd = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')).newDest || null; });
    ok(!nd, 'Escape sent a new destination: ' + JSON.stringify(nd));
  });
} });
SCENARIOS.push({ name: 'B15 Live Delete box (trip ended): a modal dialog; Escape = Keep it; focus back on Delete', size: 'phone',
  opts: { noTrip: true, waitFor: '#ended:not([hidden])', seed: { 'cx:beta:trip': { tripKey: 'old-trip', familyKey: 'old-family', dir: 'over', startedAt: Date.now() - 7 * 86400e3 - 5 * 3600e3, status: 'ended', endedAt: Date.now() - 7 * 86400e3, endedHow: 'arrived', endRule: { kind: 'route' }, boat: 'My boat' } } }, run: async function (page) {
  await page.waitForSelector('#delBtn:not([hidden])', { timeout: 5000 });
  await modalDialog(page, '#delDialog', ['#delBtn'], 'delBtn', async function () {
    var d = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')).deleted || false; });
    ok(!d, 'Escape deleted the trip');
  });
} });
// Item 2: Settings that do something. Overdue time is used when a new trip starts; Keep screen on
// holds or lets go of the stay-awake request; Tracking interval is hidden until it can be connected.
SCENARIOS.push({ name: 'B15 Settings: Overdue time and Keep screen on, no Tracking interval, no "not connected" or crossing note', size: 'phone', shot: 'b15-settings',
  opts: { noTrip: true, file: 'settings.html', waitFor: '#prefsBox .seg' }, run: async function (page) {
  var st = await page.evaluate(function () {
    var sec = document.getElementById('trackTitle').closest('section');
    return { titles: Array.prototype.map.call(sec.querySelectorAll('.ptitle'), function (e) { return e.textContent; }).filter(function (x, i, a) { return true; }),
      shownTitles: Array.prototype.filter.call(sec.querySelectorAll('.ptitle'), function (e) { return e.checkVisibility(); }).map(function (e) { return e.textContent; }),
      text: sec.innerText, warn: !!sec.querySelector('.fwarn') };
  });
  eq(st.shownTitles.join(' / '), 'Overdue time / Keep screen on while sharing', 'groups shown');
  ok(!/crossing/i.test(st.text) && !/not connected/i.test(st.text) && !st.warn, 'old note: ' + st.text);
} });
function clockMin(s) { var m = /(\d{1,2}):(\d\d)\s?([AP]M)/.exec(s); return (+m[1] % 12 + (m[3] === 'PM' ? 12 : 0)) * 60 + +m[2]; }
[[120, 120], [30, 30], [null, 80]].forEach(function (c) {
  SCENARIOS.push({ name: 'B15 Live Start: the overdue time is ' + c[1] + ' min after the planned arrival with Settings at ' + (c[0] || 'nothing saved'), size: 'phone',
    opts: { noTrip: true, waitFor: '#ready:not([hidden])', seed: c[0] ? { 'cx:beta:prefs': { overdueMin: c[0], keepAwake: true } } : {} }, run: async function (page) {
    var st = await page.evaluate(function () { return { p: document.getElementById('rPlanned').textContent, o: document.getElementById('rOverdue').textContent }; });
    eq((clockMin(st.o) - clockMin(st.p) + 1440) % 1440, c[1], 'overdue minus planned (' + st.p + ', ' + st.o + ')');
  } });
});
SCENARIOS.push({ name: 'B15 Live: Keep screen on off lets the screen lock and says so; on again holds it', size: 'phone',
  opts: { seed: { 'cx:beta:prefs': { overdueMin: 80, keepAwake: false } } }, run: async function (page) {
  var a = await page.$eval('#awake', function (e) { return e.textContent; });
  ok(/Keep screen on is off/.test(a) && !/will stay awake/.test(a), 'note with it off: ' + a);
  ok(await page.evaluate(function () { return !window.__cxWakeHeld; }), 'the stay-awake request is held with it off');
  await page.evaluate(function () { localStorage.setItem('cx:beta:prefs', JSON.stringify({ overdueMin: 80, keepAwake: true })); });
  await page.reload(); await page.waitForSelector('#live:not([hidden])'); await page.waitForTimeout(600);
  a = await page.$eval('#awake', function (e) { return e.textContent; });
  ok(/Screen will stay awake/.test(a), 'note with it on: ' + a);
  ok(await page.evaluate(function () { return window.__cxWakeHeld === true; }), 'the stay-awake request is not held with it on');
} });
SCENARIOS.push({ name: 'B15 Live: the green "Screen will stay awake" note is one line after the first minute of the trip', size: 'phone',
  opts: { seed: { 'cx:beta:lockNoteSeen': { at: Date.now() - 2 * 60e3, trip: 'test-trip-key' } } }, run: async function (page) {
  var r = await page.evaluate(function () { var e = document.getElementById('awake'); var cs = getComputedStyle(e); return { text: e.textContent, h: e.getBoundingClientRect().height, lh: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3 }; });
  ok(r.text === 'Keep this page open in front while sharing.', 'after a minute: "' + r.text + '"');
  ok(r.h < r.lh * 1.8 + 6, 'not a single line: ' + px(r.h));
} });
// Item 4: the Live / Route weather switch sits above the views, right under the map (and the radar bar),
// in the same place in both views, on a tall and a short phone, with radar on.
['phone', 'phoneToolbars'].forEach(function (size) {
  SCENARIOS.push({ name: 'B15 Live: the Live / Route weather switch is above the views and stays in one place in both views (radar on)', size: size,
    opts: Object.assign({ forecast: true }, RADAR), run: async function (page) {   // screenshot taken in the run, on Route weather
    if (await page.evaluate(function () { return typeof L !== 'undefined'; })) {
      await radarOn(page, '#map');
      var t = await frameTimes(page); await radarSettles(page, '#map', t[12]);
    }
    var top = function () { return page.evaluate(function () { var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0; window.scrollTo(0, 0); }); };
    var where = function () { return page.evaluate(function () {
      function R(e) { var r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }
      var tl = document.querySelector('#views [role=tablist]'), m = document.getElementById('map'), rb = m.parentNode.querySelector('.rbar');
      var above = rb && rb.getClientRects().length ? R(rb).bottom : R(m).bottom;
      return { tabs: R(tl), live: R(document.getElementById('vpLive')), wx: R(document.getElementById('vpWx')), mapEnd: above, thumb: R(document.getElementById('thumbBar')), tools: R(document.getElementById('toolsBtn')) };
    }); };
    await top(); await page.waitForTimeout(400);
    var a = await where();
    ok(a.tabs.bottom <= a.live.top + 1, 'the tabs are not above the Live view: ' + JSON.stringify([a.tabs, a.live]));
    ok(a.tabs.top >= a.mapEnd - 1 && a.tabs.top - a.mapEnd < 30, 'the tabs are not right under the map: ' + JSON.stringify([a.mapEnd, a.tabs]));
    ok(a.tabs.bottom <= a.thumb.top, 'the tabs are under the thumb bar');
    if (size === 'phone') ok(a.tools.bottom <= a.thumb.top + 1, '390x844 with radar on: Trip tools needs a scroll: ' + JSON.stringify([a.tools, a.thumb]));
    await page.click('#vtWx');
    await page.waitForFunction(function () { return document.querySelectorAll('#rwList li').length > 0; }, null, { timeout: 8000 });
    await top(); await page.waitForTimeout(500);
    var b = await where();
    ok(Math.abs(b.tabs.top - a.tabs.top) <= 1, 'the switch moved when Route weather opened: ' + a.tabs.top + ' then ' + b.tabs.top);
    ok(b.tabs.bottom <= b.wx.top + 1 && b.tabs.bottom <= b.thumb.top, 'Route weather: the tabs are not above it, on screen: ' + JSON.stringify([b.tabs, b.wx, b.thumb]));
    if (SHOTS && size === 'phone') await page.screenshot({ path: path.join(SHOTS, 'phone-b15-live-route-weather.png') });
    await page.click('#vtLive'); await page.waitForTimeout(400);
  } });
});
// Item 5: the numbers the captain reads at arm's length.
[['phone', 23, 26], ['ipad', 28, 34]].forEach(function (c) {
  SCENARIOS.push({ name: 'B15 Live during a trip: Speed, Left to go and the arrival estimate ' + c[1] + '-' + c[2] + ' px', size: c[0], shot: 'b15-live-trip',
    // Radar on, on the first forecast hour (Batch 11's rain ahead): the busiest the screen gets.
    opts: { forecast: true, radar: {}, tiles: true, rain: {} }, run: async function (page) {
    if (await page.evaluate(function () { return typeof L !== 'undefined'; })) {
      await rainOn(page, '#map'); await toModel(page, 'first');
      await page.evaluate(function () { var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0; window.scrollTo(0, 0); });
      await page.waitForTimeout(500);
    }
    var f = await page.evaluate(function () { return ['sSpeed', 'sLeft', 'sEta', 'sUnder'].map(function (id) { return parseFloat(getComputedStyle(document.getElementById(id)).fontSize); }); });
    f.forEach(function (x) { ok(x >= c[1] && x <= c[2], 'number at ' + x + ' px: ' + f.join(', ')); });
    var v = await views(page);
    ok(v.tools.bottom <= v.thumb.top + 1 && v.stats.bottom <= v.thumb.top + 1, 'numbers or Trip tools under the thumb bar');
  } });
});
// Item 10: "Trip started ..." wraps, never cut off with dots.
['phone', 'small', 'text200'].forEach(function (size) {
  SCENARIOS.push({ name: 'B15 Live: the "Trip started" line wraps instead of being cut off', size: size, run: async function (page) {
    var s = await page.evaluate(function () { var e = document.getElementById('started'), cs = getComputedStyle(e); return { ws: cs.whiteSpace, to: cs.textOverflow, sw: e.scrollWidth, cw: e.clientWidth, text: e.textContent }; });
    ok(s.ws !== 'nowrap' && s.to !== 'ellipsis' && s.sw <= s.cw + 1, 'cut off: ' + JSON.stringify(s));
    ok(/practice, made-up boat$/.test(s.text), 'text: ' + s.text);
  } });
});
// Item 7: the picked day is announced (aria-pressed), on the day chips and the Best-day cards, like the departure times.
// WCAG: the hour-by-hour table has a caption and its headers say what they head.
PLAN_SCENARIOS.push({ name: 'B15 Plan: day chips and Best-day cards say which day is picked (aria-pressed); the hour-by-hour table has a caption and th scope', size: 'phone', run: async function (h) {
  var page = h.page;
  await page.waitForFunction(function () { return document.querySelectorAll('#bestDays .bestday').length > 1; }, null, { timeout: 8000 });
  var st = function () { return page.evaluate(function () {
    function p(sel) { return Array.prototype.map.call(document.querySelectorAll(sel), function (b) { return b.getAttribute('aria-pressed') + (b.classList.contains('on') ? '*' : ''); }); }
    return { days: p('#days button'), best: p('#bestDays .bestday') };
  }); };
  var a = await st();
  [a.days, a.best].forEach(function (l, i) {
    var what = i ? 'Best-day cards' : 'day chips';
    ok(l.length > 1 && l.every(function (x) { return x === 'true*' || x === 'false'; }) && l.filter(function (x) { return x === 'true*'; }).length === 1, what + ': ' + JSON.stringify(l));
  });
  await page.click('#days button:nth-child(3)'); await page.waitForTimeout(300);
  var b = await st();
  ok(b.days[2] === 'true*' && b.best[2] === 'true*' && b.days.filter(function (x) { return x !== 'false'; }).length === 1, 'after picking the third day: ' + JSON.stringify(b));
  var t = await page.evaluate(function () {
    var tb = document.getElementById('legs');
    return { cap: tb.caption ? tb.caption.textContent : null, capW: tb.caption ? tb.caption.getBoundingClientRect().width : 0, th: Array.prototype.map.call(tb.querySelectorAll('th'), function (x) { return x.getAttribute('scope'); }) };
  });
  ok(t.cap && /hour by hour/i.test(t.cap) && t.capW <= 1, 'caption (visually hidden, the card has its heading): ' + t.cap + ', ' + t.capW + ' px wide');
  ok(t.th.length >= 5 && t.th.every(function (x) { return x === 'col' || x === 'row'; }), 'th scope: ' + JSON.stringify(t.th));
} });
// Item 10, small things.
SCENARIOS.push({ name: 'B15 Family tab in a practice trip: no Share again; the practice message says the link only works for a real trip', size: 'phone', shot: 'b15-family-tab-practice',
  opts: { file: 'family-tab.html', waitFor: 'nav.tabbar' }, run: async function (page) {
  var st = await page.evaluate(function () { var v = function (id) { return document.getElementById(id).checkVisibility(); }; return { link: document.getElementById('famLink').textContent, share: v('famShare'), copy: v('famCopy'), open: v('famOpen'), note: document.getElementById('famTrip').innerText }; });
  ok(!st.share && !st.copy && !st.open, 'buttons in practice: ' + JSON.stringify(st));
  ok(st.link === 'Practice trip: the link only works for a real trip.', 'link: ' + st.link);
  ok(!/^Share again sends/m.test(st.note) && /On a real trip, Share again sends/.test(st.note), 'the note under it: ' + st.note);
} });
SCENARIOS.push({ name: 'B15 Menu: My Boat and Setup say what each holds', size: 'phone', opts: { noTrip: true, file: 'menu.html', waitFor: 'nav.tabbar' }, run: async function (page) {
  var r = await page.evaluate(function () { function sm(href) { var a = document.querySelector('#menuList a[href="' + href + '"]'); return a ? a.querySelector('small').textContent : null; } return { setup: sm('setup.html'), boat: sm('boat.html') }; });
  eq(r.setup, 'Boat basics, limits, route, followers', 'Setup row');
  eq(r.boat, 'Make, colour, marina, papers', 'My Boat row');
} });
['light', 'dark', 'night'].forEach(function (look) {
  SCENARIOS.push({ name: 'B15 Live Start, Adjust: "Hide my home" is the same switch as Setup and Settings (' + look + ')', size: 'phone', shot: look === 'dark' ? 'b15-hide-home' : null,
    opts: { noTrip: true, waitFor: '#ready:not([hidden])', look: look, scheme: look === 'light' ? 'light' : 'dark' }, run: async function (page) {
    await page.click('#adjBtn'); await page.waitForTimeout(200);
    var g = function () { return page.evaluate(function () {
      var i = document.getElementById('hideStart'), cs = getComputedStyle(i), r = i.getBoundingClientRect(), l = i.closest('label').getBoundingClientRect();
      var go = getComputedStyle(document.documentElement).getPropertyValue('--go').trim();
      var probe = document.createElement('span'); probe.style.color = go; document.body.appendChild(probe); var goRgb = getComputedStyle(probe).color; probe.remove();
      return { role: i.getAttribute('role'), app: cs.appearance, w: r.width, h: r.height, bg: cs.backgroundColor, go: goRgb, checked: i.checked, row: l.height };
    }); };
    var a = await g();
    ok(a.role === 'switch' && a.app === 'none' && a.w >= 44 && a.h >= 26 && a.row >= 44, 'not a switch: ' + JSON.stringify(a));
    ok(!a.checked && a.bg !== a.go, 'off looks on: ' + JSON.stringify(a));
    await page.click('label:has(#hideStart)'); await page.waitForTimeout(400);
    var b = await g();
    ok(b.checked && b.bg === b.go, 'on is not the green (go) colour: ' + JSON.stringify(b));
    if (SHOTS && look === 'dark') await page.locator('label:has(#hideStart)').screenshot({ path: path.join(SHOTS, 'phone-b15-hide-home-on.png') });
  } });
});
// 200 % text: the bottom bar's words never touch, and Setup never scrolls sideways.
SCENARIOS.push({ name: 'B15 200% text: the bottom bar labels do not touch', size: 'text200', opts: { noTrip: true, file: 'menu.html', waitFor: 'nav.tabbar' }, run: async function (page) {
  var r = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('nav.tabbar a'), function (a) {
      var rg = document.createRange(); rg.selectNodeContents(a); var b = rg.getBoundingClientRect(); return { t: a.textContent.trim(), l: b.left, r: b.right };
    });
  });
  for (var i = 1; i < r.length; i++) ok(r[i].l - r[i - 1].r >= 2, '"' + r[i - 1].t + '" and "' + r[i].t + '" are ' + px(r[i].l - r[i - 1].r) + ' apart: ' + JSON.stringify(r));
} });
SCENARIOS.push({ name: 'B15 200% text: Setup (the one-page form) never scrolls sideways', size: 'text200', opts: { blank: true, noTrip: true, file: 'setup.html', waitFor: '.ob' }, run: async function (page) {
  var b = await page.$('#obStart'); if (b) { await b.click(); await page.waitForSelector('#f_name'); await page.waitForTimeout(400); }
  var r = await page.evaluate(function () {
    var vw = document.documentElement.clientWidth, bad = [];
    document.querySelectorAll('body *').forEach(function (e) { if (!e.checkVisibility() || e.closest('.leaflet-container')) return; var x = e.getBoundingClientRect(); if (x.width && x.right > vw + 1) bad.push((e.id || e.className || e.tagName) + ' ' + Math.round(x.right)); });
    return { vw: vw, sw: document.documentElement.scrollWidth, bad: bad.slice(0, 8) };
  });
  ok(r.sw <= r.vw + 1 && !r.bad.length, 'sideways: ' + JSON.stringify(r));
} });

// ---- Rain ahead (Batch 11; RJ, Dec 17-18) ----
// The same slider goes on past the radar pictures, an hour at a time for the next 6 hours, with
// Open-Meteo's forecast rain around the route drawn as soft shading: labelled "forecast, not radar"
// (label, value text, source and a legend). One small Open-Meteo call, only while Radar is on; the
// tracking page saves nothing. Stand-in rain: fakeRain above.
var RAIN = { radar: {}, tiles: true, rain: {} };
// A forecast step is the hour from its time to an hour later: "5\u20136 PM · forecast, not radar"
// ("11 AM\u201312 PM", with the zone name on Live and the tracking page); value text "5 to 6 PM, ...".
var RANGE_LBL = /^\d{1,2}(?: [AP]M)?\u2013\d{1,2} [AP]M(?: [A-Z]{2,5}| GMT[+-]\d+)? \u00b7 forecast, not radar$/;
var RANGE_TXT = /^\d{1,2}(?: [AP]M)? to \d{1,2} [AP]M(?: [A-Z]{2,5}| GMT[+-]\d+)?, forecast, not radar$/;
function rainReqs(page) { return page._cxRadar.filter(function (q) { return q.rain; }); }
function rainState(page, mapSel) {
  return page.evaluate(function (mapSel) {
    var m = document.querySelector(mapSel), bar = document.querySelector('.rbar');
    var r = bar.querySelector('input[type=range]'), lg = bar.querySelector('.rbar-legend');
    var cv = m.querySelector('.leaflet-cxRain-pane canvas'), px = 0, rgb = null;
    if (cv && getComputedStyle(cv).display !== 'none' && cv.width) {
      var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, best = 0;
      for (var i = 3; i < d.length; i += 16) if (d[i] > 8) { px++; if (d[i] > best) { best = d[i]; rgb = [d[i - 3], d[i - 2], d[i - 1]]; } }
    }
    var z = function (n) { var e = m.querySelector('.leaflet-' + n + '-pane'); return e ? +getComputedStyle(e).zIndex : null; };
    var radarShown = Array.prototype.filter.call(m.querySelectorAll('.leaflet-cxRadar-pane .leaflet-layer'), function (l) { return parseFloat(l.style.opacity || '1') > 0; }).length;
    var list = window.CXRadar && CXRadar._last ? CXRadar._last.list : [];
    return { label: bar.querySelector('.rbar-time').textContent.trim(), text: r.getAttribute('aria-valuetext'), name: r.getAttribute('aria-label'),
      value: +r.value, max: +r.max, src: bar.querySelector('.rbar-src').textContent.trim(),
      legend: lg && getComputedStyle(lg).display !== 'none' && lg.getBoundingClientRect().height > 0 ? lg.textContent.replace(/\s+/g, ' ').trim() : null,
      shadePx: px, rgb: rgb, zRain: z('cxRain'), zRadar: z('cxRadar'), zRoute: z('overlay'), zMarker: z('marker'), radarShown: radarShown,
      models: list.filter(function (f) { return f.model; }).map(function (f) { return f.time; }), radars: list.filter(function (f) { return !f.model; }).length,
      credit: (m.querySelector('.leaflet-control-attribution') || {}).textContent || '' };
  }, mapSel);
}
async function rainOn(page, mapSel) {
  await radarOn(page, mapSel);
  await page.waitForFunction(function () { return window.CXRadar && CXRadar._last && CXRadar._last.list.some(function (f) { return f.model; }); }, null, { timeout: 5000 });
}
async function toModel(page, which) {   // which: 'last' or 'first' forecast hour
  await page.evaluate(function (which) {
    var l = CXRadar._last.list, i = which === 'first' ? l.findIndex(function (f) { return f.model; }) : l.length - 1;
    var r = document.querySelector('.rbar input[type=range]'); r.value = i;
    r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true }));
  }, which || 'last');
  await page.waitForTimeout(200);
}
async function rainFlow(page, mapSel, where, opts) {
  opts = opts || {};
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) { console.log('(no Leaflet: ' + where + ' rain check skipped)'); return; }
  ok(!rainReqs(page).length, where + ': rain forecast asked for while Radar is off');
  await rainOn(page, mapSel);
  var s = await rainState(page, mapSel);
  ok(s.radars === 16, where + ': radar pictures changed: ' + s.radars);
  ok(s.models.length === 6, where + ': want 6 forecast hours, got ' + s.models.length);
  ok(s.models.every(function (t, i) { return t % 3600 === 0 && (!i || t - s.models[i - 1] === 3600); }), where + ': forecast steps are not whole hours: ' + s.models);
  var lastRadar = await page.evaluate(function () { var l = CXRadar._last.list.filter(function (f) { return !f.model; }); return l[l.length - 1].time; });
  ok(s.models[0] >= Math.ceil(Date.now() / 3600e3) * 3600 - 60 && s.models[0] > lastRadar, where + ': the first forecast hour starts before the next whole hour or on an hour the radar covers: ' + s.models[0] + ' / radar ' + lastRadar);
  ok(s.value === 12 && /latest/.test(s.label), where + ': does not open on the latest radar picture: ' + s.value + ' "' + s.label + '"');
  ok(/radar/i.test(s.name || ''), where + ': slider name ' + s.name);
  var rq = rainReqs(page);
  ok(rq.length === 1, where + ': ' + rq.length + ' rain requests (want one)');
  var u = new URL(rq[0].rain), n = u.searchParams.get('latitude').split(',').length;
  ok(u.searchParams.get('hourly') === 'precipitation,precipitation_probability' && u.searchParams.get('timeformat') === 'unixtime' && +u.searchParams.get('forecast_hours') <= 9, where + ': request asks for more: ' + u.search);
  ok(n <= (opts.maxPts || 15) && n >= 2, where + ': ' + n + ' points asked for');
  ok(u.searchParams.get('latitude').split(',').every(function (v) { return /^-?\d+(\.\d{1,2})?$/.test(v); }), where + ': points not rounded: ' + u.searchParams.get('latitude'));
  ok(!s.shadePx, where + ': forecast shading shows on a radar picture');
  // The last forecast hour.
  await toModel(page, 'last');
  s = await rainState(page, mapSel);
  ok(RANGE_LBL.test(s.label), where + ': forecast hour label "' + s.label + '"');
  ok(RANGE_TXT.test(s.text || ''), where + ': value text "' + s.text + '"');
  ok(s.src === 'Rain forecast' && !/radar/i.test(s.src), where + ': the source says "' + s.src + '" on a forecast hour');
  ok(s.legend && /Forecast, not radar/.test(s.legend), where + ': no legend: ' + s.legend);
  ok(s.radarShown === 0, where + ': a radar picture shows on a forecast hour');
  ok(s.shadePx > 50, where + ': no forecast shading on the map (' + s.shadePx + ' px)');
  ok(s.zRain > s.zRadar && s.zRain < s.zRoute && s.zRain < s.zMarker, where + ': shading layer order: ' + JSON.stringify([s.zRadar, s.zRain, s.zRoute, s.zMarker]));
  ok(/Open-Meteo/.test(s.credit), where + ': no Open-Meteo credit while the shading shows: ' + s.credit);
  // Back to the latest radar picture: the shading goes, the radar picture is back.
  await page.evaluate(function () { var r = document.querySelector('.rbar input[type=range]'); r.value = 12; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  var t = await frameTimes(page); await radarSettles(page, mapSel, t[12]);
  s = await rainState(page, mapSel);
  ok(!s.shadePx && !s.legend && s.src === 'Radar', where + ': back on radar: ' + JSON.stringify({ px: s.shadePx, legend: s.legend, src: s.src }));
  // Off and on again: nothing asked for again (kept for an hour).
  await page.click(mapSel + ' .tm-radar'); await page.waitForTimeout(150);
  await rainOn(page, mapSel);
  ok(rainReqs(page).length === 1, where + ': asked again after Radar off and on: ' + rainReqs(page).length);
}
async function rainShot(page, name) { await toModel(page, 'first'); await barShot(page, name); }
PLAN_SCENARIOS.push({ name: 'Rain ahead (Plan, Dark): the slider goes on hourly for 6 hours with forecast shading, "forecast, not radar"; one small request; both shading styles', size: 'phone',
  opts: Object.assign({ look: 'dark', scheme: 'dark' }, RAIN), run: async function (h) {
  var page = h.page;
  await rainFlow(page, '#map', 'Plan', { maxPts: 10 });
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  var styles = await page.evaluate(function () { return CXRain.STYLES; });
  for (var i = 0; i < styles.length; i++) {
    await page.evaluate(function (k) { CXRain.setStyle(k); }, styles[i]);
    await toModel(page, 'last'); await toModel(page, 'first');
    var s = await rainState(page, '#map');
    ok(s.shadePx > 50, 'style ' + styles[i] + ': no shading');
    await barShot(page, 'b11-plan-dark-' + styles[i]);
  }
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
PLAN_SCENARIOS.push({ name: 'Rain ahead (Plan, Night): the shading, legend and bar are red only', size: 'phone',
  opts: Object.assign({ look: 'night', scheme: 'dark' }, RAIN), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  var s = await rainState(page, '#map');
  ok(s.shadePx > 50 && s.rgb && s.rgb[0] > 200 && s.rgb[1] < 60 && s.rgb[2] < 60, 'Night shading not red: ' + JSON.stringify(s.rgb));
  await barShot(page, 'b11-plan-night');
  await nightOk(page, 'Plan on a forecast hour', '#mapwrap');
  await mapPixelsRed(page, '#map');
} });
PLAN_SCENARIOS.push({ name: 'Rain ahead (Plan, Light): soft blue shading on the day chart', size: 'phone',
  opts: Object.assign({ look: 'light' }, RAIN), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  var s = await rainState(page, '#map');
  ok(s.shadePx > 50 && s.rgb && s.rgb[2] > s.rgb[0], 'Light shading: ' + JSON.stringify(s.rgb));
  await barShot(page, 'b11-plan-light');
} });
PLAN_SCENARIOS.push({ name: 'Rain ahead (Plan, iPad, after an ended trip): forecast hours work and the bar fits', size: 'ipad',
  opts: Object.assign({ look: 'dark', scheme: 'dark', trip: 'ended' }, RAIN), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  var s = await rainState(page, '#map'), r = await radarState(page, '#map');
  ok(s.shadePx > 50 && /forecast, not radar/.test(s.label), 'iPad forecast hour: ' + s.label);
  ok(r.bar && r.barTop >= r.mapBottom - 1 && !r.overlap.length, 'iPad bar: ' + JSON.stringify({ top: r.barTop, mb: r.mapBottom, ov: r.overlap }));
  await barShot(page, 'b11-plan-ipad');
} });
PLAN_SCENARIOS.push({ name: 'Rain ahead at 200% text: the legend wraps inside the bar', size: 'text200',
  opts: RAIN, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  var over = await page.evaluate(function () { var b = document.querySelector('.rbar'), l = b.querySelector('.rbar-legend'); return b.scrollWidth > b.clientWidth + 1 || l.scrollWidth > l.clientWidth + 1; });
  ok(!over, 'the radar bar overflows at 200% text on a forecast hour');
  await barShot(page, 'b11-plan-text200');
} });
PLAN_SCENARIOS.push({ name: 'Rain ahead: nothing asked for on Data Saver; radar only when the forecast cannot be reached', size: 'phone',
  opts: Object.assign({ radarInit: 'try{Object.defineProperty(navigator,"connection",{configurable:true,value:{saveData:true,effectiveType:"4g",addEventListener:function(){},removeEventListener:function(){}}});}catch(e){}' }, RAIN), run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map'); await page.waitForTimeout(500);
  ok(!rainReqs(page).length, rainReqs(page).length + ' rain requests on Data Saver');
} });
PLAN_SCENARIOS.push({ name: 'Rain ahead: the forecast cannot be reached: the radar slider works as before, no forecast hours, no errors', size: 'phone',
  opts: { radar: {}, tiles: true, rain: { fail: true } }, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await radarOn(page, '#map'); await page.waitForTimeout(500);
  var s = await rainState(page, '#map');
  ok(rainReqs(page).length === 1 && !s.models.length && s.radars === 16, 'after a failed forecast: ' + JSON.stringify({ req: rainReqs(page).length, models: s.models.length }));
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
SCENARIOS.push({ name: 'Rain ahead (Live, Dark): the same forecast hours under the Live map', size: 'phone',
  opts: Object.assign({ look: 'dark', scheme: 'dark' }, RAIN), run: async function (page) {
  await rainFlow(page, '#map', 'Live');
  if (await page.evaluate(function () { return typeof L !== 'undefined'; })) await rainShot(page, 'b11-live-dark');
} });
SCENARIOS.push({ name: 'Rain ahead (tracking page): forecast hours, saves nothing on the follower\'s phone', size: 'phone',
  opts: Object.assign({ file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, scheme: 'dark', waitFor: '#map .leaflet-control-container button' }, RAIN), run: async function (page) {
  await page.waitForSelector('#map .boat-ico', { timeout: 5000 });
  var before = await page.evaluate(function () { return JSON.stringify(Object.keys(localStorage).sort()); });
  await rainFlow(page, '#map', 'tracking page');
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await page.click(mapBtn('#map', 'Whole route')); await page.waitForTimeout(300);
  await toModel(page, 'first');
  var s = await rainState(page, '#map');
  ok(/^\d{1,2}(?: [AP]M)?\u2013\d{1,2} [AP]M [A-Z]{2,5} \u00b7 forecast, not radar$/.test(s.label), 'tracking page forecast label has no zone name: ' + s.label);
  ok(after0(await page.evaluate(function () { return localStorage.getItem('cx:beta:rainahead'); })), 'the tracking page saved the rain forecast');
  await barShot(page, 'b11-family');
  var after = await page.evaluate(function () { return JSON.stringify(Object.keys(localStorage).sort()); });
  ok(after === before, 'the tracking page saved something: ' + before + ' -> ' + after);
} });
SCENARIOS.push({ name: 'Rain ahead (tracking page, iPad)', size: 'ipad',
  opts: Object.assign({ file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .leaflet-control-container button' }, RAIN), run: async function (page) {
  await page.waitForSelector('#map .boat-ico', { timeout: 5000 });
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  var s = await rainState(page, '#map');
  ok(s.shadePx > 50, 'no shading on the iPad tracking page');
  await barShot(page, 'b11-family-ipad');
} });

// Merge of #89 (compact radar bar) and Batch 11 (rain ahead): on a forecast hour the compact bar on
// Live stays one row: "5\u20136 PM EST" with the shading's colour swatch over "Forecast, not radar"
// (the legend's words are kept for screen readers only); the 390x844 Live map keeps at least 180 px,
// the view tabs and Trip tools stay above the thumb bar, and the folded "\u00a9" credit includes
// "Rain forecast: Open-Meteo" while the shading shows.
SCENARIOS.push({ name: 'Rain ahead on the compact bar (Live, 390x844, forecast hour): one row, two-line label with swatch, map 180 px or more, credit names Open-Meteo', size: 'phone',
  opts: Object.assign({ look: 'dark', scheme: 'dark' }, RAIN), run: async function (page) {
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  await page.evaluate(function () { var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0; window.scrollTo(0, 0); });
  await page.waitForTimeout(500);
  var c = await page.evaluate(function () {
    var bar = document.querySelector('.rbar'), R = function (e) { var b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, h: b.height, w: b.width }; };
    var lg = bar.querySelector('.rbar-legend'), clk = bar.querySelector('.rt-clock'), rest = bar.querySelector('.rt-rest');
    var sw = clk ? getComputedStyle(clk, '::after') : null;
    var tabs = document.querySelector('#views .viewTabs'), thumb = document.getElementById('thumbBar');
    return { compact: bar.classList.contains('rbar-compact'), bar: R(bar), map: R(document.getElementById('map')),
      clock: clk ? clk.textContent : null, rest: rest ? rest.innerText : null, clockRow: clk && rest ? [R(clk).b, R(rest).t] : null,
      swatch: sw ? { w: sw.width, bg: sw.backgroundImage } : null, legend: lg.textContent.replace(/\s+/g, ' ').trim(), legendBox: R(lg),
      tabs: tabs ? R(tabs).b : null, tabsTop: tabs ? R(tabs).t : null, live: R(document.getElementById('vpLive')).t, thumb: thumb ? R(thumb).t : null };
  });
  ok(c.compact, 'the Live bar is not the compact one');
  ok(/^\d{1,2}(?: [AP]M)?\u2013\d{1,2} [AP]M [A-Z]{2,5}$/.test(c.clock || '') && c.rest === 'Forecast, not radar' && c.clockRow && c.clockRow[0] <= c.clockRow[1] + 1,
    'compact forecast label is not "5\u20136 PM EST" over "Forecast, not radar": ' + JSON.stringify([c.clock, c.rest, c.clockRow]));
  ok(c.swatch && c.swatch.w === '24px' && /gradient/.test(c.swatch.bg), 'no rain colour swatch next to the hour: ' + JSON.stringify(c.swatch));
  ok(/Light to heavy rain/.test(c.legend) && c.legendBox.h <= 1, 'the legend words are not kept for screen readers only: ' + JSON.stringify([c.legend, c.legendBox]));
  ok(c.map.h >= 180, '390x844, forecast hour: the Live map is only ' + c.map.h + ' px (want 180)');
  ok(c.bar.h <= 64, '390x844, forecast hour: the compact bar is ' + c.bar.h + ' px tall (want one row, 64 px at most)');
  ok(c.tabs !== null && c.thumb !== null && c.tabs <= c.thumb + 1, '390x844, forecast hour: the view tabs are under the thumb bar: ' + JSON.stringify([c.tabs, c.thumb]));
  // Batch 15: the tabs sit above the views, right under the map and the radar bar.
  ok(c.tabsTop >= c.bar.b - 1 && c.tabs <= c.live + 1, '390x844, forecast hour: the view tabs are not between the radar bar and the Live view: ' + JSON.stringify([c.bar.b, c.tabsTop, c.tabs, c.live]));
  var v = await views(page); ok(v.tools.bottom <= v.thumb.top + 1, '390x844, forecast hour: Trip tools under the thumb bar');
  console.log('  (390x844, forecast hour: map ' + Math.round(c.map.h) + ' px, radar bar ' + Math.round(c.bar.h) + ' px)');
  await page.click('#map .tm-credit-btn'); await page.waitForTimeout(150);
  var cr = await page.evaluate(function () { var a = document.querySelector('#map .leaflet-control-attribution'); return a && getComputedStyle(a).display !== 'none' ? a.textContent : null; });
  ok(cr && /Rain forecast: Open-Meteo/.test(cr) && /RainViewer/.test(cr), 'the opened credit does not name the rain forecast: ' + cr);
  if (SHOTS) await page.locator('#map').screenshot({ path: path.join(SHOTS, 'b11-live-credit-open.png') });
  await page.click('#map .tm-credit-btn'); await page.waitForTimeout(150);
} });
function after0(v) { return v === null; }
// Review fix (Dec 18): from a forecast hour to a radar picture that is still loading, the forecast
// shading goes at once: the label then says a radar time and "loading", so no forecast rain under it.
var SLOW = { ms: 0 };
PLAN_SCENARIOS.push({ name: 'Rain ahead: from a forecast hour to a radar picture still loading, no forecast shading while it loads', size: 'phone',
  opts: { look: 'dark', scheme: 'dark', radar: { slow: SLOW }, tiles: true, rain: {} }, run: async function (h) {
  var page = h.page;
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'last');
  var s = await rainState(page, '#map');
  ok(s.shadePx > 50, 'no shading on the last forecast hour');
  SLOW.ms = 2500;
  try {
    var wait = function () { return page.evaluate(function () { return document.querySelector('.rbar').classList.contains('is-wait'); }); };
    // The finger is still moving (input only): the label already says the radar time.
    await page.evaluate(function () { var r = document.querySelector('.rbar input[type=range]'); r.value = 3; r.dispatchEvent(new Event('input', { bubbles: true })); });
    s = await rainState(page, '#map');
    ok(await wait() && s.shadePx === 0 && !/forecast/.test(s.label), 'while the finger moves to a radar time: ' + JSON.stringify({ wait: await wait(), px: s.shadePx, label: s.label }));
    await page.evaluate(function () { var r = document.querySelector('.rbar input[type=range]'); r.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(500);
    s = await rainState(page, '#map');
    ok(await wait() && s.shadePx === 0 && !s.legend && s.src === 'Radar', 'radar picture loading: ' + JSON.stringify({ wait: await wait(), px: s.shadePx, legend: s.legend, src: s.src, label: s.label }));
  } finally { SLOW.ms = 0; }
  var t = await frameTimes(page); await radarSettles(page, '#map', t[3]);
  s = await rainState(page, '#map');
  ok(!(await page.evaluate(function () { return document.querySelector('.rbar').classList.contains('is-wait'); })) && s.shadePx === 0 && s.radarShown === 1, 'after the picture loads: ' + JSON.stringify({ px: s.shadePx, radar: s.radarShown }));
  ok(!h.errors.length, 'script errors: ' + h.errors.join(' | '));
} });
SCENARIOS.push({ name: 'Rain ahead (Live): a dry forecast hour says "No rain forecast near the route", no swatch, no shading', size: 'phone',
  opts: { look: 'dark', scheme: 'dark', radar: {}, tiles: true, rain: { dry: true } }, run: async function (page) {
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  var s = await rainState(page, '#map');
  var sw = await page.evaluate(function () { var e = document.querySelector('.rbar-sw'); return e.getBoundingClientRect().width; });
  ok(s.legend && /No rain forecast near the route/.test(s.legend) && !/Light to heavy/.test(s.legend) && /Forecast, not radar/.test(s.legend), 'dry legend: ' + s.legend);
  ok(!sw && !s.shadePx, 'dry hour: swatch ' + sw + ', shading ' + s.shadePx);
} });
SCENARIOS.push({ name: 'Rain ahead (Live): the captain\'s page keeps the rain forecast for an hour', size: 'phone',
  opts: Object.assign({ look: 'dark', scheme: 'dark' }, RAIN), run: async function (page) {
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map');
  ok(await page.evaluate(function () { return !!localStorage.getItem('cx:beta:rainahead'); }), 'Live did not keep the rain forecast');
} });
SCENARIOS.push({ name: 'Rain ahead (tracking page at /beta/family, no .html): saves nothing on the follower\'s phone', size: 'phone',
  opts: Object.assign({ file: 'family', query: '#k=test-family-key', family: true, noTrip: true, scheme: 'dark', waitFor: '#map .leaflet-control-container button' }, RAIN), run: async function (page) {
  await page.waitForSelector('#map .boat-ico', { timeout: 5000 });
  ok(/\/beta\/family$/.test(await page.evaluate(function () { return location.pathname; })), 'not opened at /beta/family');
  var before = await page.evaluate(function () { return JSON.stringify(Object.keys(localStorage).sort()); });
  if (!(await page.evaluate(function () { return typeof L !== 'undefined'; }))) return;
  await rainOn(page, '#map'); await toModel(page, 'first');
  var s = await rainState(page, '#map');
  ok(s.shadePx > 50, 'no shading at /beta/family');
  var after = await page.evaluate(function () { return JSON.stringify(Object.keys(localStorage).sort()); });
  ok(after === before && after0(await page.evaluate(function () { return localStorage.getItem('cx:beta:rainahead'); })), 'the tracking page at /beta/family saved something: ' + before + ' -> ' + after);
} });

// ---- Batch 12a: the center console boat marker (turns to the heading, flips, status stripe) ----
// What the boat marker on a map shows: the picture, its box, the turn, the flip, the status
// stripe's colour and anything that would grey the picture out.
function boatMarker(page, mapSel) {
  return page.evaluate(function (mapSel) {
    var mk = document.querySelector(mapSel + ' .boat-mk');
    if (!mk) return null;
    var img = mk.querySelector('img.boat-img'), rot = mk.querySelector('.boat-rot'), flip = mk.querySelector('.boat-flip');
    var line = mk.querySelector('svg.boat-stripe line');
    function angle(el) { var m = new DOMMatrix(getComputedStyle(el).transform); return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); }
    function sy(el) { var r = /scaleY\((-?[\d.]+)\)/.exec(el.style.transform); return r ? +r[1] : null; }
    var r = mk.getBoundingClientRect(), ics = img ? getComputedStyle(img) : null;
    // Every element from the picture up to the map: none may grey it out or fade it.
    var fade = [], el = img;
    while (el && el !== document.body) { var cs = getComputedStyle(el); if (/grayscale|opacity|saturate\(0/.test(cs.filter) || +cs.opacity < 1) fade.push((el.className.baseVal || el.className) + ' ' + cs.filter + ' ' + cs.opacity); el = el.parentElement; }
    return {
      src: img ? img.getAttribute('src') : null, loaded: img ? img.complete && img.naturalWidth > 0 : false, natural: img ? img.naturalWidth : 0,
      w: Math.round(r.width), h: Math.round(r.height), heading: +mk.getAttribute('data-heading'),
      rot: rot ? angle(rot) : null, rotStyle: rot ? rot.style.transform : '', scaleY: flip ? sy(flip) : null,
      transition: flip ? getComputedStyle(flip).transition : '',
      cls: ['live', 'overdue', 'stale'].filter(function (k) { return mk.classList.contains('boat-' + k); }),
      stroke: line ? getComputedStyle(line).stroke : null, imgFilter: ics ? ics.filter : null, fade: fade,
      stripeIn: !!(flip && line && flip.contains(line)), grey: !!mk.querySelector('.grey')
    };
  }, mapSel);
}
// Batch 12b: one picture per type. key: which (default the generic walkaround); box 44 x scale.
var B12_ICONS = { 'center-console': [256, 1.00], 'sportfish': [384, 1.02], 'walkaround': [384, 1.00], 'express-cruiser': [384, 1.00],
  'trawler': [384, 1.00], 'sailboat': [384, 1.18], 'power-catamaran': [384, 1.01], 'sailing-catamaran': [384, 1.25] };
function boatRuleOk(b, where, key) {
  key = key || 'walkaround';
  var px = Math.round(44 * B12_ICONS[key][1]);
  ok(b, where + ': no boat marker');
  ok(new RegExp('(^|/)img/boats/' + key + '\\.png$').test(b.src) && b.loaded && b.natural === B12_ICONS[key][0], where + ': picture ' + b.src + ' loaded ' + b.loaded + ' ' + b.natural + ' px, want ' + key);
  ok(b.w === px && b.h === px, where + ': box ' + b.w + 'x' + b.h + ', want ' + px);
  var want = ((b.heading - 90 + 540) % 360) - 180;          // the same turn, in −180..180 as the browser reports it
  ok(Math.abs(b.rot - want) <= 1 || Math.abs(Math.abs(b.rot) - 180) <= 1 && Math.abs(Math.abs(want) - 180) <= 1, where + ': turned ' + b.rot + ', heading ' + b.heading + ' wants ' + want);
  var flipped = b.heading === 0 || b.heading > 180;            // fresh marker, no earlier state
  ok(b.scaleY === (flipped ? -1 : 1) || (b.heading % 180 > 175 || b.heading % 180 < 5), where + ': scaleY ' + b.scaleY + ' at ' + b.heading);
  ok(/transform 0\.3s( ease)?(,|$)/.test(b.transition), where + ': flip transition ' + b.transition);
  ok(b.stripeIn, where + ': the stripe is not inside the flipping layer');
  ok(!b.fade.length && !b.grey, where + ': the picture is greyed or faded: ' + b.fade.join(' | '));
}
var STRIPE = { live: 'rgb(47, 191, 113)', overdue: 'rgb(240, 160, 32)', stale: 'rgb(154, 164, 173)' };
function stripeOk(b, want, where, night) {
  eq(b.cls.join(), want, where + ': status class');
  if (!night) eq(b.stroke, STRIPE[want], where + ': stripe colour');
}
// A test map with only the boat on it (no tiles, a flat magenta background), made by the page's own
// makeTripMap, so the boat can be set to any heading. Returns nothing; window.__hm is the map.
async function headingMap(page, key) {
  await page.evaluate(function (key) {
    var st = document.createElement('style');
    st.textContent = '#hdgTest .leaflet-tile-pane,#hdgTest .leaflet-control-container{display:none!important}';
    document.head.appendChild(st);
    var d = document.createElement('div'); d.id = 'hdgTest';
    d.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:240px;z-index:99999;background:#ff00ff!important';
    document.body.appendChild(d);
    window.__hm = makeTripMap(d, { points: [], boatIcon: key });
    d.style.background = '#ff00ff';
  }, key || null);
}
// Set the test map's boat to a heading, then find the nose in a screenshot: the boat pixel
// furthest along the heading. It must sit on the heading line through the marker's centre.
async function noseAt(page, h, status) {
  var box = await page.evaluate(function (a) {
    window.__hm.setBoat({ lat: 26.75, lon: -79.2 }, a.h, a.status || 'live');
    window.__hm.recenter();
    var r = document.querySelector('#hdgTest .boat-mk').getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  }, { h: h, status: status });
  await page.waitForTimeout(450);    // the .3 s flip
  // The clip starts on a whole pixel; the centre is measured from there (a 45 or 55 px box has its
  // centre on a half pixel, Batch 12b).
  var R = 40, cl = { x: Math.floor(box.x - R), y: Math.floor(box.y - R), width: 2 * R, height: 2 * R };
  var buf = await page.screenshot({ clip: cl });
  return page.evaluate(async function (a) {
    var im = new Image(); im.src = 'data:image/png;base64,' + a.b64; await im.decode();
    var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    var g = c.getContext('2d'); g.drawImage(im, 0, 0);
    var d = g.getImageData(0, 0, c.width, c.height).data, k = c.width / (2 * a.R), cx = a.ox * k, cy = a.oy * k;
    var rad = a.h * Math.PI / 180, ux = Math.sin(rad), uy = -Math.cos(rad), best = -1e9, pts = [], hull = [0, 0];
    for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++) {
      var i = (y * c.width + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
      if (r > gg * 1.4 && b > gg * 1.4 && Math.abs(r - b) < 60) continue;      // the magenta background (and its shadow)
      var dx = x + 0.5 - cx, dy = y + 0.5 - cy, p = dx * ux + dy * uy;
      pts.push([p, dx * -uy + dy * ux]);                                       // along, across (to the right of the heading)
      if (p > best) best = p;
      if (b > r + 40 && b > gg) { hull[0] += dy; hull[1]++; }
    }
    var tip = pts.filter(function (q) { return q[0] >= best - 1.5 * k; });
    var across = tip.reduce(function (s, q) { return s + q[1]; }, 0) / (tip.length || 1);
    return { along: best / k, across: across / k, errDeg: Math.atan2(across, best) * 180 / Math.PI, hullDy: hull[1] ? hull[0] / hull[1] / k : null };
  }, { b64: buf.toString('base64'), R: R, h: h, ox: box.x - cl.x, oy: box.y - cl.y });
}

SCENARIOS.push({ name: 'Boat marker (12a): Live uses the center console picture (type saved in Setup), turned heading − 90, flipped by the rule, green stripe, never greyed', size: 'phone',
  opts: { tiles: true, seed: { 'cx:beta:setup': { done: true, boat: { type: 'Center console' } } } }, run: async function (page) {
  await page.waitForSelector('#map .boat-mk img.boat-img', { timeout: 8000 });
  await page.waitForTimeout(500);
  var b = await boatMarker(page, '#map');
  boatRuleOk(b, 'Live', 'center-console');
  stripeOk(b, 'live', 'Live');
  await page.$eval('#map', function (m) { m.scrollIntoView({ block: 'center' }); });
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b12a-live-light.png') });
} });
SCENARIOS.push({ name: 'Boat marker (12a): Live past the overdue time: amber stripe, the picture still in full colour', size: 'phone',
  opts: { tiles: true, overdueInMs: -60e3 }, run: async function (page) {
  await page.waitForFunction(function () { var m = document.querySelector('#map .boat-mk'); return m && m.classList.contains('boat-overdue'); }, null, { timeout: 10000 });
  var b = await boatMarker(page, '#map');
  boatRuleOk(b, 'Live overdue (no type saved: the walkaround)');
  stripeOk(b, 'overdue', 'Live overdue');
  await page.$eval('#map', function (m) { m.scrollIntoView({ block: 'center' }); });
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b12a-live-overdue.png') });
} });
[['fresh', {}, 'live'], ['quiet 30 min (old position)', { familyQuiet: true }, 'stale'], ['overdue', { familyOverdue: true }, 'overdue']].forEach(function (v) {
  SCENARIOS.push({ name: 'Boat marker (12a): the family page uses it too, ' + v[0] + ': ' + v[2] + ' stripe, the picture never greyed', size: 'phone',
    opts: Object.assign({ file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, tiles: true, waitFor: '#map .boat-mk img.boat-img' }, v[1]), run: async function (page) {
    await page.waitForTimeout(500);
    var b = await boatMarker(page, '#map');
    boatRuleOk(b, 'family ' + v[0] + ' (the type isn\u2019t sent: the walkaround)');
    stripeOk(b, v[2], 'family ' + v[0]);
    await page.$eval('#map', function (m) { m.scrollIntoView({ block: 'center' }); });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b12a-family-' + v[2] + '.png') });
  } });
});
SCENARIOS.push({ name: 'Boat marker (12a): the nose points exactly at 0, 45 … 315 (measured in a screenshot); hull at the bottom at 90 and 270', size: 'phone',
  opts: {}, run: async function (page) {
  await headingMap(page, 'center-console');
  var bad = [];
  for (var h = 0; h < 360; h += 45) {
    var n = await noseAt(page, h);
    if (Math.abs(n.errDeg) > 3 || Math.abs(n.along - 44 * (230 - 128) / 256) > 2) bad.push(h + ': ' + JSON.stringify(n));
    if ((h === 90 || h === 270) && !(n.hullDy > 2)) bad.push(h + ' hull not at the bottom: ' + JSON.stringify(n));
    var b = await boatMarker(page, '#hdgTest');
    if (b.heading !== h || ((b.rot - (h - 90)) % 360 + 360) % 360 > 1 && ((b.rot - (h - 90)) % 360 + 360) % 360 < 359) bad.push(h + ' turned ' + b.rot);
  }
  ok(!bad.length, bad.join(' | '));
} });
SCENARIOS.push({ name: 'Boat marker (12a): sweeping 350 → 10 and 170 → 190 a degree at a time flips once each; 0 flipped, 90 not, 270 flipped', size: 'phone',
  opts: {}, run: async function (page) {
  await headingMap(page);
  var r = await page.evaluate(function () {
    function sy() { return /scaleY\(-1\)/.test(document.querySelector('#hdgTest .boat-flip').style.transform) ? -1 : 1; }
    function sweep(from, to) {
      var flips = 0, last = null;
      for (var h = from; h <= to; h++) { window.__hm.setBoat({ lat: 26.75, lon: -79.2 }, (h + 360) % 360, 'live'); var s = sy(); if (last !== null && s !== last) flips++; last = s; }
      return flips;
    }
    var out = {};
    window.__hm.clearBoat(); out.a = sweep(-10, 10);
    window.__hm.clearBoat(); out.b = sweep(170, 190);
    [0, 90, 270].forEach(function (h) { window.__hm.clearBoat(); window.__hm.setBoat({ lat: 26.75, lon: -79.2 }, h, 'live'); out['h' + h] = sy(); });
    return out;
  });
  ok(r.a === 1 && r.b === 1 && r.h0 === -1 && r.h90 === 1 && r.h270 === -1, JSON.stringify(r));
} });
// Screenshots for the pull request: headings 0, 90, 180, 270 and the three stripes on small maps in
// each look (Light, Dark, Satellite, Night); Night also passes the red-only scan with the boat in it.
[['light', false], ['dark', false], ['light', true], ['night', false]].forEach(function (v) {
  var look = v[0], sat = v[1], tag = sat ? 'satellite' : look;
  SCENARIOS.push({ name: 'Boat marker (12a): headings 0/90/180/270 and live/overdue/stale stripes in ' + tag + (look === 'night' ? ' (only reds; the picture tinted red)' : ''), size: 'phone',
    opts: { tiles: true, look: look, seed: sat ? { 'cx:beta:mapSat': '1' } : {} }, run: async function (page) {
    await page.evaluate(function (zoom) {
      var st = document.createElement('style');
      st.textContent = '#bsheet .leaflet-control-container{display:none!important}#bsheet{position:fixed;left:0;top:0;right:0;z-index:99999;display:flex;flex-wrap:wrap;gap:4px;padding:4px;background:var(--bg)}#bsheet>div{width:124px}#bsheet>div>div{width:124px;height:110px}#bsheet b{display:block;font:12px sans-serif;color:var(--ink);text-align:center}';
      document.head.appendChild(st);
      var sh = document.createElement('div'); sh.id = 'bsheet'; document.body.appendChild(sh);
      [[0, 'live'], [90, 'live'], [180, 'live'], [270, 'live'], [45, 'live'], [45, 'overdue'], [45, 'stale']].forEach(function (c) {
        var w = document.createElement('div'), m = document.createElement('div'), l = document.createElement('b');
        l.textContent = c[0] + '° ' + c[1]; w.appendChild(m); w.appendChild(l); sh.appendChild(w);
        var tm = makeTripMap(m, { points: [] });
        tm.map.setView([26.75, -79.2], zoom, { animate: false });   // the chart below zoom 11, the satellite picture at 12
        tm.setBoat({ lat: 26.75, lon: -79.2 }, c[0], c[1]);
      });
    }, sat ? 12 : 9);
    await page.waitForTimeout(900);
    var bs = await page.evaluate(function () { return Array.prototype.map.call(document.querySelectorAll('#bsheet .boat-mk'), function (m) { return m.className; }); });
    ok(bs.length === 7, 'boats: ' + bs.length);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b12a-sheet-' + tag + '.png'), clip: { x: 0, y: 0, width: 390, height: 400 } });
    if (look === 'night') {
      var f = await page.evaluate(function () { return getComputedStyle(document.querySelector('#bsheet .boat-img')).filter; });
      ok(/sepia/.test(f) && /hue-rotate/.test(f), 'Night picture filter: ' + f);
      var strokes = await page.evaluate(function () { return Array.prototype.map.call(document.querySelectorAll('#bsheet .boat-stripe line'), function (l) { return getComputedStyle(l).stroke; }); });
      ok(strokes[4] !== strokes[5] && strokes[5] !== strokes[6] && strokes[4] !== strokes[6], 'Night stripes not told apart: ' + strokes.slice(4).join(' '));
      await nightOk(page, 'boat sheet', '#bsheet');
      await page.evaluate(function () { document.getElementById('bsheet').remove(); });
      await nightOk(page, 'Live map with the boat', '#map');
    }
  } });
});

// ---- Batch 12b: a map icon for every boat type, picked from Setup ----
var B12_KEYS = Object.keys(B12_ICONS);
var B12_NAMES = ['Center console', 'Sportfish', 'Walkaround', 'Express cruiser', 'Trawler', 'Sailboat', 'Power catamaran', 'Sailing catamaran'];
// The picture's own nose, measured in the PNG the way noseAt measures the screen: the right-most
// opaque column and the pixels within 1.5 px (on the map) of it; in map px from the box's centre.
function imageNose(page, key) {
  return page.evaluate(async function (a) {
    var im = new Image(); im.src = 'img/boats/' + a.key + '.png'; await im.decode();
    var W = im.naturalWidth, c = document.createElement('canvas'); c.width = W; c.height = W;
    var g = c.getContext('2d'); g.drawImage(im, 0, 0);
    var d = g.getImageData(0, 0, W, W).data, xmax = -1, f = a.px / W;
    for (var y = 0; y < W; y++) for (var x = W - 1; x > xmax; x--) if (d[(y * W + x) * 4 + 3] > 128) { xmax = x; break; }
    var band = 1.5 / f, sy = 0, n = 0;
    for (y = 0; y < W; y++) for (x = Math.floor(xmax - band); x <= xmax; x++) if (d[(y * W + x) * 4 + 3] > 128) { sy += y + 0.5; n++; }
    return { W: W, along: (xmax + 1 - W / 2) * f, across: (sy / n - W / 2) * f, noseX: xmax + 1, noseY: sy / n };
  }, { key: key, px: Math.round(44 * B12_ICONS[key][1]) });
}
// The boat's length on the map at heading 90: its left-most to right-most pixel (magenta test background).
async function boatLengthAt90(page) {
  var box = await page.evaluate(function () {
    window.__hm.setBoat({ lat: 26.75, lon: -79.2 }, 90, 'live'); window.__hm.recenter();
    var r = document.querySelector('#hdgTest .boat-mk').getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  });
  await page.waitForTimeout(450);
  var R = 40, buf = await page.screenshot({ clip: { x: box.x - R, y: box.y - R, width: 2 * R, height: 2 * R } });
  return page.evaluate(async function (a) {
    var im = new Image(); im.src = 'data:image/png;base64,' + a.b64; await im.decode();
    var c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    var g = c.getContext('2d'); g.drawImage(im, 0, 0);
    var d = g.getImageData(0, 0, c.width, c.height).data, lo = 1e9, hi = -1, k = c.width / (2 * a.R);
    for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++) {
      var i = (y * c.width + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
      if (r > gg * 1.4 && b > gg * 1.4 && Math.abs(r - b) < 60) continue;
      if (x < lo) lo = x; if (x > hi) hi = x;
    }
    return (hi + 1 - lo) / k;
  }, { b64: buf.toString('base64'), R: R });
}
var B12_NOSE = {};   // for the report: what each picture measured
B12_KEYS.forEach(function (key) {
  SCENARIOS.push({ name: 'B12b boat marker ' + key + ': box 44 x scale, nose on the heading at 0/90/180/270 (measured), hull at the bottom at 90 and 270, flipped at 0 and 270, stripe on the foredeck', size: 'phone',
    opts: {}, run: async function (page) {
    await headingMap(page, key);
    var want = await imageNose(page, key), bad = [], out = { image: want, at: {} }, at90 = null;
    var px = Math.round(44 * B12_ICONS[key][1]);
    // 90 first: the picture as drawn. Its on-screen nose must match the PNG's (a thin rail at the tip
    // may fade at map size, so 2 px along); every other heading must be that nose turned (and
    // mirrored when flipped): within half a pixel, or 1 px for a 45 or 55 px box, whose edges sit on
    // half pixels and which the browser may draw a pixel over when turned (laid out exactly, below).
    for (var h of [90, 0, 180, 270]) {
      await page.evaluate(function () { window.__hm.clearBoat(); });
      var n = await noseAt(page, h), b = await boatMarker(page, '#hdgTest');
      var flipped = h === 0 || h === 270;
      if (h === 90) at90 = n;
      var across = at90.across * (flipped ? -1 : 1);
      out.at[h] = { along: +n.along.toFixed(2), across: +n.across.toFixed(2), errDeg: +n.errDeg.toFixed(2), hullDy: n.hullDy == null ? null : +n.hullDy.toFixed(1) };
      // Laid out: the turned picture's centre is the marker's centre, exactly, at every heading.
      var lay = await page.evaluate(function () { var m = document.querySelector('#hdgTest .boat-mk').getBoundingClientRect(), i = document.querySelector('#hdgTest .boat-img').getBoundingClientRect(); return [(i.left + i.right) / 2 - (m.left + m.right) / 2, (i.top + i.bottom) / 2 - (m.top + m.bottom) / 2]; });
      if (Math.abs(lay[0]) > 0.01 || Math.abs(lay[1]) > 0.01) bad.push(h + ': the picture is off the marker centre by ' + lay.join(', '));
      if (h === 90 && (Math.abs(n.along - want.along) > 2 || Math.abs(n.across - want.across) > 1)) bad.push('90: on screen ' + JSON.stringify(out.at[h]) + ' vs the picture ' + JSON.stringify(want));
      var tol = px % 2 ? 1.01 : 0.5;
      if (Math.abs(n.along - at90.along) > tol || Math.abs(n.across - across) > tol) bad.push(h + ': nose ' + JSON.stringify(out.at[h]) + ' vs 90 turned ' + JSON.stringify({ along: at90.along, across: across }));
      // The hull (navy) sits below the centre line at 90 and 270 (an express cruiser's navy windows pull it up a little).
      if ((h === 90 || h === 270) && !(n.hullDy > 1)) bad.push(h + ' hull not at the bottom: ' + JSON.stringify(n));
      if (b.scaleY !== (flipped ? -1 : 1)) bad.push(h + ' scaleY ' + b.scaleY);
      boatRuleOk(b, key + ' at ' + h, key);
      var ln = await page.evaluate(function () { var l = document.querySelector('#hdgTest .boat-stripe line'); return [l.getAttribute('x1'), l.getAttribute('x2'), l.getAttribute('stroke-width')].map(Number); });
      var k = B12_ICONS[key][1];
      if (Math.abs(ln[0] - (50 + 20 / k)) > 0.01 || Math.abs(ln[1] - (50 + 36 / k)) > 0.01 || Math.abs(ln[2] - 2.8 / k) > 0.01) bad.push('stripe ' + ln.join(' '));
    }
    await page.evaluate(function () { window.__hm.clearBoat(); });
    out.lengthPx = +(await boatLengthAt90(page)).toFixed(1); out.box = px;
    if (out.lengthPx < 34 || out.lengthPx > 44) bad.push('boat length on the map ' + out.lengthPx + ' px');
    B12_NOSE[key] = out;
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'b12b-nose.json'), JSON.stringify(B12_NOSE, null, 1));
    ok(!bad.length, bad.join(' | '));
  } });
});
// The sheets for the pull request: all 8 pictures at 0/90/180/270 (green stripe), in Light, Dark,
// satellite and Night (Night: only reds, the pictures tinted red).
[['light', false], ['dark', false], ['light', true], ['night', false]].forEach(function (v) {
  var look = v[0], sat = v[1], tag = sat ? 'satellite' : look;
  SCENARIOS.push({ name: 'B12b boat marker: every type at 0/90/180/270 in ' + tag + (look === 'night' ? ' (only reds)' : ''), size: 'phone',
    opts: { tiles: true, look: look, seed: sat ? { 'cx:beta:mapSat': '1' } : {} }, run: async function (page) {
    await page.evaluate(function (a) {
      var st = document.createElement('style');
      st.textContent = '#bsheet .leaflet-control-container{display:none!important}#bsheet{position:fixed;left:0;top:0;width:390px;z-index:99999;display:grid;grid-template-columns:62px repeat(4,minmax(0,1fr));gap:3px;padding:3px;box-sizing:border-box;background:var(--bg)}' +
        '#bsheet>div{min-width:0;overflow:hidden}#bsheet>div>div{height:74px}#bsheet b,#bsheet i{display:block;font:600 11px/1.2 sans-serif;font-style:normal;color:var(--ink);text-align:center}#bsheet i{align-self:center;text-align:left}';
      document.head.appendChild(st);
      var sh = document.createElement('div'); sh.id = 'bsheet'; document.body.appendChild(sh);
      a.keys.forEach(function (key, i) {
        var nm = document.createElement('i'); nm.textContent = a.names[i]; sh.appendChild(nm);
        [0, 90, 180, 270].forEach(function (h) {
          var w = document.createElement('div'), m = document.createElement('div'), l = document.createElement('b');
          l.textContent = h + '°'; w.appendChild(m); w.appendChild(l); sh.appendChild(w);
          var tm = makeTripMap(m, { points: [], boatIcon: key });
          tm.map.setView([26.75, -79.2], a.zoom, { animate: false });
          tm.setBoat({ lat: 26.75, lon: -79.2 }, h, 'live');
        });
      });
    }, { keys: B12_KEYS, names: B12_NAMES, zoom: sat ? 12 : 9 });
    await page.waitForTimeout(1200);
    var r = await page.evaluate(function () {
      var mk = document.querySelectorAll('#bsheet .boat-mk img.boat-img');
      return { n: mk.length, loaded: Array.prototype.every.call(mk, function (i) { return i.complete && i.naturalWidth > 0; }), h: document.getElementById('bsheet').getBoundingClientRect().height };
    });
    ok(r.n === 32 && r.loaded, 'boats: ' + JSON.stringify(r));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b12b-sheet-' + tag + '.png'), clip: { x: 0, y: 0, width: 390, height: Math.ceil(r.h) } });
    if (look === 'night') await nightOk(page, 'boat sheet', '#bsheet');
  } });
});
// Live: the type saved in Setup picks the picture through the matcher (a typed type, not a chip).
SCENARIOS.push({ name: 'B12b Live: a typed type ("Hatteras convertible") shows the sportfish, box 45 px', size: 'phone',
  opts: { tiles: true, seed: { 'cx:beta:setup': { done: true, boat: { type: 'Hatteras convertible' } } } }, run: async function (page) {
  await page.waitForSelector('#map .boat-mk img.boat-img', { timeout: 8000 });
  await page.waitForTimeout(500);
  boatRuleOk(await boatMarker(page, '#map'), 'Live', 'sportfish');
  await page.$eval('#map', function (m) { m.scrollIntoView({ block: 'center' }); });
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b12b-live-sportfish.png') });
} });
SCENARIOS.push({ name: 'B12b Live: an old saved "Catamaran" shows the power catamaran (and stays "Catamaran")', size: 'phone',
  opts: { tiles: true, seed: { 'cx:beta:setup': { done: true, boat: { type: 'Catamaran' } } } }, run: async function (page) {
  await page.waitForSelector('#map .boat-mk img.boat-img', { timeout: 8000 });
  boatRuleOk(await boatMarker(page, '#map'), 'Live', 'power-catamaran');
  eq((await savedSetup(page)).boat.type, 'Catamaran', 'saved type');
} });
// Setup: the type chips.
async function typeState(page) {
  return page.evaluate(function () {
    var on = Array.prototype.filter.call(document.querySelectorAll('#obBoatType button'), function (b) { return b.getAttribute('aria-pressed') === 'true'; }).map(function (b) { return b.id; });
    var inp = document.getElementById('f_type'), mp = document.getElementById('obTypeMap'), c = document.getElementById('c_type');
    return { on: on, box: inp.hidden ? null : inp.value, map: mp.hidden ? '' : mp.textContent, check: !c.hidden,
      chips: Array.prototype.map.call(document.querySelectorAll('#obBoatType button'), function (b) { var r = b.getBoundingClientRect(); return { id: b.id, text: b.textContent, h: r.height, w: r.width, img: b.querySelector('img') ? b.querySelector('img').getAttribute('src') : null }; }) };
  });
}
var B12_SEED = { 'cx:beta:setup': { v: 1, boat: { name: 'Goof n Off', cruiseKt: 26, type: 'Catamaran' }, doneAt: 1, savedAt: 1 } };
SCENARIOS.push({ name: 'B12b Setup: 8 type chips with their pictures and Something else; old "Catamaran" shows as typed with the power catamaran; a chip saves', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: B12_SEED }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#obBoatType');
  var t = await typeState(page);
  eq(t.chips.map(function (c) { return c.text; }).join(), B12_NAMES.concat(['Something else']).join(), 'chips');
  ok(t.chips.every(function (c, i) { return i === 8 ? !c.img : c.img === 'img/boats/' + B12_KEYS[i] + '.png'; }), 'chip pictures: ' + JSON.stringify(t.chips));
  ok(t.chips.every(function (c) { return c.h >= 44 && c.w >= 44; }), 'a chip under 44 px: ' + JSON.stringify(t.chips));
  ok(t.on.join() === 'ty_other' && t.box === 'Catamaran' && /On the map: Power catamaran/.test(t.map), 'old Catamaran: ' + JSON.stringify(t));
  await still(page, 'tapping Trawler', '#ty_trawler', function () { return page.click('#ty_trawler'); });
  t = await typeState(page);
  ok(t.on.join() === 'ty_trawler' && t.box === null && !t.map, 'after Trawler: ' + JSON.stringify(t));
  ok(await page.evaluate(function () { return document.activeElement && document.activeElement.id; }) === 'ty_trawler', 'focus left the tapped chip');
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  eq((await savedSetup(page)).boat.type, 'Trawler', 'saved type');
} });
SCENARIOS.push({ name: 'B12b Setup: Something else, typed: saves as typed, shows which picture; saving without a pick keeps the old type', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: B12_SEED }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#obBoatType');
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  eq((await savedSetup(page)).boat.type, 'Catamaran', 'kept as saved');
  await page.goto(page.url().split('#')[0]); await page.click('#obStart'); await page.waitForSelector('#obBoatType');
  await page.click('#ty_sportfish'); await page.click('#ty_other');
  ok(await page.evaluate(function () { return document.activeElement.id; }) === 'f_type', 'the box did not get focus');
  await typeIn(page, 'f_type', 'Grand Banks 42');
  var t = await typeState(page);
  ok(t.on.join() === 'ty_other' && t.box === 'Grand Banks 42' && /On the map: Trawler/.test(t.map), 'typed: ' + JSON.stringify(t));
  await page.keyboard.press('Enter');
  eq(await page.evaluate(function () { return document.activeElement.id; }), 'f_length', 'Enter in the type box goes on to');
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  eq((await savedSetup(page)).boat.type, 'Grand Banks 42', 'saved as typed');
} });
SCENARIOS.push({ name: 'B12b Setup: Describe your boat puts the type on the chips, marked Check this; a fresh setup saves no type', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: { 'cx:beta:setup': { v: 1, boat: {} } } }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#obBoatType');
  var t = await typeState(page);
  ok(!t.on.length && t.box === null, 'fresh: ' + JSON.stringify(t));
  await typeIn(page, 'obDescribe', '34 ft sportfish named Reel Time, cruise 28 kt');
  await page.click('#obFill');
  t = await typeState(page);
  ok(t.on.join() === 'ty_sportfish' && t.check, 'after Fill: ' + JSON.stringify(t));
  ok(/Boat type Sportfish/.test(await page.textContent('#obFillMsg')), 'Fill line: ' + await page.textContent('#obFillMsg'));
  await page.click('#ty_walkaround');
  t = await typeState(page);
  ok(t.on.join() === 'ty_walkaround' && !t.check, 'a tap clears the mark: ' + JSON.stringify(t));
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  eq((await savedSetup(page)).boat.type, 'Walkaround');
} });
[['phone', 'light'], ['phone', 'dark'], ['phone', 'night'], ['ipad', 'light'], ['text200', 'light']].forEach(function (v) {
  SCENARIOS.push({ name: 'B12b Setup type chips: layout and shots (' + v[0] + ', ' + v[1] + ')', size: v[0],
    opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', look: v[1], scheme: v[1] === 'light' ? 'light' : 'dark', seed: B12_SEED }, run: async function (page) {
    await page.click('#obStart'); await page.waitForSelector('#obBoatType');
    await page.$eval('#w_type', function (e) { e.scrollIntoView({ block: 'start' }); }); await page.waitForTimeout(250);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'b12b-setup-types-' + v[0] + '-' + v[1] + '.png') });
    var t = await typeState(page);
    ok(t.chips.every(function (c) { return c.h >= 44; }), 'a chip under 44 px: ' + JSON.stringify(t.chips));
    var over = await page.evaluate(function () { return document.documentElement.scrollWidth - innerWidth; });
    ok(over <= 1, 'wider than the screen by ' + over + ' px');
    if (v[1] === 'night') await nightOk(page, 'Setup boat type', '#w_type');
  } });
});

async function runPlan(browser, base, report, shot) {
  for (var sizeName of (process.env.ONLY ? [] : ['phone', 'ipad'])) {
    for (var trip of ['fresh', 'ended']) {
      if (!mine()) continue;
      var h = await openPlan(browser, base, sizeName, { trip: trip });
      var s = SIZES[sizeName], tag = 'plan-' + trip + '-' + sizeName + '-' + s.w + 'x' + s.h;
      if (SHOTS) await h.page.screenshot({ path: path.join(SHOTS, tag + '-full.png'), fullPage: true });
      await shot(h.page, tag + '-top');
      if (SHOTS) {
        await scrollPage(h.page, 'bottom');
        await h.page.waitForTimeout(200);
        await shot(h.page, tag + '-bottom');
        await scrollPage(h.page, 'top');
      }
      for (var c of PLAN_CHECKS) {
        try { await c.run(h.page, sizeName, h); report(true, c.name, sizeName + ', ' + trip); }
        catch (e) { report(false, c.name, sizeName + ', ' + trip, e.message.split('\n')[0]); }
        try { await h.page.evaluate(function () { document.querySelectorAll('details[open]').forEach(function (d) { d.open = false; }); var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0; window.scrollTo(0, 0); }); } catch (e) {}
      }
      await h.ctx.close();
    }
  }
  for (var sc of PLAN_SCENARIOS) {
    if (process.env.ONLY && sc.name.indexOf(process.env.ONLY) < 0) continue;
    if (!mine()) continue;
    var hh = await openPlan(browser, base, sc.size, sc.opts);
    try { await sc.run(hh); report(true, sc.name, sc.size); }
    catch (e) { report(false, sc.name, sc.size, e.message.split('\n')[0]); }
    if (SHOTS && sc.shot) await hh.page.screenshot({ path: path.join(SHOTS, sc.size + '-' + sc.shot + '.png'), fullPage: true });
    await hh.ctx.close();
  }
}


// ---- Routes step 2: Live runs any route (the hidden test route, ?testroute=1) ----
function rsCatchStarts() {
  return function () {
    window.__starts = [];
    var orig = Tracker.call;
    Tracker.call = function (path, body) { if (path === '/v1/start') window.__starts.push(JSON.parse(JSON.stringify(body))); return orig.apply(this, arguments); };
  };
}
async function rsStart(page, hide) {
  await page.waitForSelector('#ready:not([hidden])', { timeout: 10000 });
  await page.evaluate(rsCatchStarts());
  await page.evaluate(function () { var n = document.getElementById('capName'); if (n && !n.value) n.value = 'Test'; });
  if (hide) { await page.evaluate(function () { var h = document.getElementById('hideStart'); h.checked = true; h.dispatchEvent(new Event('change')); }); }
  await page.click('#startBtn');
  await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
  return page.evaluate(function () { return { sent: window.__starts[0], trip: JSON.parse(localStorage.getItem('cx:beta:trip')) }; });
}
var RS_OPTS = { noTrip: true, query: '?practice=1&testroute=1', seed: { 'cx:beta:setup': { done: true, boat: { cruiseKt: 26 } } } };
SCENARIOS.push({ name: 'routes step 2: hidden test route runs a practice trip to Boynton', size: 'phone', opts: RS_OPTS, run: async function (page) {
  await page.waitForSelector('#ready:not([hidden])', { timeout: 10000 });
  var shown = await page.$eval('#rRoute', function (e) { return e.textContent; });
  ok(shown === 'Palm Beach Inlet to Boynton Inlet', 'route shown: ' + shown);
  var r = await rsStart(page, false);
  var names = r.sent.route.points.map(function (p) { return p.name; }).join('|');
  ok(names === 'Palm Beach Inlet|Offshore|Boynton Inlet', 'sent points: ' + names);
  ok(r.sent.route.dest === 'Boynton Inlet', 'dest: ' + r.sent.route.dest);
  ok(r.trip.routeId === 'test-boynton' && r.trip.routeCopy && r.trip.routeCopy.points.length === 3, 'trip route: ' + JSON.stringify([r.trip.routeId, r.trip.routeCopy && r.trip.routeCopy.points.length]));
} });
SCENARIOS.push({ name: 'routes step 2: test route arrives inside the circle at Boynton', size: 'phone', opts: RS_OPTS, run: async function (page) {
  await rsStart(page, false);
  await page.waitForSelector('#ended:not([hidden])', { timeout: 120000 });
  var how = await page.$eval('#eHow', function (e) { return e.textContent; });
  ok(/Arrived at Boynton Inlet/.test(how), 'ended line: ' + how);
} });
SCENARIOS.push({ name: 'routes step 2: Hide my home leaves out check points near the start', size: 'phone', opts: RS_OPTS, run: async function (page) {
  var r = await rsStart(page, true);
  var names = r.sent.route.points.map(function (p) { return p.name; });
  ok(names.indexOf('Palm Beach Inlet') < 0, 'inlet sent: ' + names.join('|'));
  ok(names.length >= 2 && names[names.length - 1] === 'Boynton Inlet', 'sent: ' + names.join('|'));
  var near = r.sent.route.points.filter(function (p) { return Math.abs(p.lat - 26.7665) < 0.003 && Math.abs(p.lon + 80.0335) < 0.003; });
  ok(!near.length, 'a point near the start was sent: ' + JSON.stringify(near));
} });
function rsTrip(extra) {
  var now = Date.now(), t = { tripKey: 'test-trip-key', familyKey: 'test-family-key', dir: 'over', startedAt: now - 60e3, clockOffsetMs: 0,
    plannedArrival: now + 3600e3, overdueAt: now + 2 * 3600e3, hideStart: false, startPoint: null, gateOpened: false, status: 'underway',
    practice: true, lastRecordT: 0, endRule: { kind: 'route' }, type: 'crossing', boat: 'Practice run', captain: 'Test', routeId: 'rgone1' };
  for (var k in (extra || {})) t[k] = extra[k];
  return t;
}
var RS_COPY = { id: 'rgone1', name: 'Jupiter to Stuart', points: [{ id: 'p1', name: 'Jupiter Inlet', lat: 26.944, lon: -80.07, stream: false }, { id: 'p2', name: 'St Lucie Inlet', lat: 27.166, lon: -80.15, stream: false }], line: [[26.944, -80.07], [27.05, -80.08], [27.166, -80.15]] };
SCENARIOS.push({ name: 'routes step 2: a route deleted from My routes keeps running from the trip\'s copy', size: 'phone',
  opts: { noTrip: true, query: '?practice=1', waitFor: '#live:not([hidden])', seed: { 'cx:beta:setup': { done: true }, 'cx:beta:trip': rsTrip({ routeCopy: RS_COPY }) } }, run: async function (page) {
  var st = await page.$eval('#started', function (e) { return e.textContent; });
  ok(!/no longer saved/.test(st), 'started line: ' + st);
  var dest = await page.evaluate(function () { return RT.wp.map(function (p) { return p.name; }).join('|'); });
  ok(dest === 'Jupiter Inlet|St Lucie Inlet', 'route: ' + dest);
} });
SCENARIOS.push({ name: 'routes step 2: a trip whose route and copy are both gone says so', size: 'phone',
  opts: { noTrip: true, query: '?practice=1', waitFor: '#live:not([hidden])', seed: { 'cx:beta:setup': { done: true }, 'cx:beta:trip': rsTrip() } }, run: async function (page) {
  var st = await page.$eval('#started', function (e) { return e.textContent; });
  ok(/This trip's route is no longer saved/.test(st), 'started line: ' + st);
} });

// A hand-over link (routes step 2): the other phone's trip, with its route id.
function rsHandHash(routeId) {
  var TE = require('../js/trip-events.js');
  return TE.handoverHash(rsTrip({ tripKey: 'a'.repeat(32), familyKey: 'b'.repeat(32), routeId: routeId }));
}
async function rsPickUp(page) {
  await page.waitForSelector('#contIn:not([hidden])', { timeout: 10000 });
  await page.click('#contInYes');
  await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
  return page.evaluate(function () { return { trip: JSON.parse(localStorage.getItem('cx:beta:trip')), started: document.getElementById('started').textContent }; });
}
SCENARIOS.push({ name: 'routes step 2: picking up a trip on a My routes route says "Route from the other device"', size: 'phone',
  opts: { noTrip: true, query: '?practice=1' + rsHandHash('rk3x9ab'), seed: { 'cx:beta:setup': { done: true } } }, run: async function (page) {
  var r = await rsPickUp(page);
  ok(/Route from the other device/.test(r.started), 'started line: ' + r.started);
  ok(r.trip.routeOther === true && !r.trip.routeId, 'trip: ' + JSON.stringify([r.trip.routeOther, r.trip.routeId]));
} });
SCENARIOS.push({ name: 'routes step 2: picking up a trip on a ready-made route keeps that route', size: 'phone',
  opts: { noTrip: true, query: '?practice=1&testroute=1' + rsHandHash('test-boynton'), seed: { 'cx:beta:setup': { done: true } } }, run: async function (page) {
  var r = await rsPickUp(page);
  ok(r.trip.routeId === 'test-boynton' && r.trip.routeCopy && r.trip.routeCopy.points.length === 3, 'trip: ' + JSON.stringify([r.trip.routeId, r.trip.routeCopy]));
  ok(!/other device|no longer saved/.test(r.started), 'started line: ' + r.started);
} });

// ---- Routes step 2: fixes from the final review ----
function rsPayload(extra) { return decodeURIComponent(require('../js/trip-events.js').handoverHash(rsTrip(Object.assign({ tripKey: 'a'.repeat(32), familyKey: 'b'.repeat(32) }, extra))).slice(6)); }
SCENARIOS.push({ name: 'routes step 2 review C1: a trip home from its copy runs as it ran, not reversed again', size: 'phone',
  opts: { noTrip: true, query: '?practice=1&trip=home', waitFor: '#live:not([hidden])', seed: { 'cx:beta:setup': { done: true }, 'cx:beta:trip': rsTrip({ dir: 'home', routeCopy: RS_COPY }) } }, run: async function (page) {
  var names = await page.evaluate(function () { return RT.wp.map(function (p) { return p.name; }).join('|'); });
  ok(names === 'Jupiter Inlet|St Lucie Inlet', 'route: ' + names);
} });
SCENARIOS.push({ name: 'routes step 2 review I1: picking up by code keeps the other phone\'s route, not this phone\'s', size: 'phone',
  opts: { noTrip: true, query: '?practice=1#pick=123456', pickup: rsPayload({ routeId: 'rk3x9ab' }), waitFor: '#live:not([hidden])', seed: { 'cx:beta:setup': { done: true } } }, run: async function (page) {
  var t = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')); });
  ok(t && t.routeOther === true && !t.routeId, 'trip: ' + JSON.stringify(t && [t.routeOther, t.routeId]));
} });
SCENARIOS.push({ name: 'routes step 2 review I2: a QR pick-up survives "remember Home"', size: 'phone',
  opts: { noTrip: true, query: '?practice=1#pick=123456', pickup: rsPayload({ dir: 'home' }), waitFor: '#live:not([hidden])', seed: { 'cx:beta:setup': { done: true, route: { id: 'abaco', dir: 'home' } } } }, run: async function (page) {
  var t = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')); });
  ok(t && t.tripKey === 'a'.repeat(32) && t.dir === 'home', 'trip: ' + JSON.stringify(t && [t.tripKey, t.dir]));
} });
SCENARIOS.push({ name: 'routes step 2 review I3: New trip after a lost route opens on the route chosen now', size: 'phone',
  opts: { noTrip: true, query: '?practice=1', waitFor: '#ended:not([hidden])', seed: { 'cx:beta:setup': { done: true }, 'cx:beta:trip': rsTrip({ status: 'ended', endedAt: Date.now() - 60e3, endedHow: 'arrived' }) } }, run: async function (page) {
  await page.click('#newBtn');
  await page.waitForSelector('#ready:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(500);
  var shown = await page.$eval('#rRoute', function (e) { return e.textContent; });
  ok(!/no longer saved/.test(shown), 'route shown: ' + shown);
} });

// Plan page (routes step 2, task 5): a My routes route draws its own curvy line.
function rsCurvedRoutes() {
  var RLn = require('../js/route-line.js'), line = [];
  for (var i = 0; i < 50; i++) line.push([26.77 - i * 0.005, -80.03 + 0.02 * Math.sin(i / 5)]);
  var pts = [{ name: 'North Dock', lat: line[0][0], lon: line[0][1], stream: false }, { name: 'South Dock', lat: line[49][0], lon: line[49][1], stream: false }];
  return { v: 1, moved: true, routes: [{ id: 'rcurve1', name: 'Curvy test', source: 'gpx', file: 'curvy.gpx', createdAt: Date.now(), line: RLn.encode(line), points: pts }] };
}
PLAN_SCENARIOS.push({ name: 'routes step 2: Plan draws a My routes route\'s own line; Plan: a non-Abaco route shows a start tide and names its source', size: 'phone',
  opts: { seedExtra: { 'cx:beta:routes': rsCurvedRoutes(), 'cx:beta:setup': { boat: { name: 'My boat', cruiseKt: 26, tankGal: 300, burnGph: 30 }, limits: { seasFt: 4, windKt: 15, noNorthInStream: true }, route: { id: 'rcurve1', dir: 'over' }, followers: [] } } }, run: async function (h) {
  var page = h.page;
  await page.waitForFunction(function () { return typeof RT !== 'undefined' && RT.id === 'rcurve1'; }, null, { timeout: 10000 });
  var r = await page.evaluate(function () { return { n: RT.track.length, cum: RT.cum.slice(), total: RT.totalNm, wp: RT.wp.length }; });
  ok(r.n >= 45, 'line points: ' + r.n);
  ok(r.wp === 2 && r.cum[0] === 0 && Math.abs(r.cum[1] - r.total) < 0.01, 'cum: ' + JSON.stringify(r));
  // Routes step 4b: the start tide comes from the nearest NOAA station (Port of Palm Beach, about 1 nm).
  await page.waitForFunction(function () { var e = document.getElementById('tidePBTxt'); return e && /Port of Palm Beach tide \(NOAA station, \d+ nm away\)/.test(e.textContent); }, null, { timeout: 15000 });
  ok(/PORT OF PALM BEACH TIDE/.test(await page.textContent('#tidePB')), 'chart title');
  if (SHOTS) { await page.locator('#tidePB').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, 'plan-start-tide-phone.png') }); }
  ok(!/not set/.test(await page.textContent('main')), 'no "not set" line');
} });
function rsOffshoreRoutes() {
  var RLn = require('../js/route-line.js'), line = [[26.70, -79.72], [26.70, -79.40]];
  var pts = [{ name: 'Mid Stream', lat: 26.70, lon: -79.72, stream: true }, { name: 'Far East', lat: 26.70, lon: -79.40, stream: false }];
  return { v: 1, moved: true, routes: [{ id: 'roff1', name: 'Offshore test', source: 'gpx', file: 'off.gpx', createdAt: Date.now(), line: RLn.encode(line), points: pts }] };
}
PLAN_SCENARIOS.push({ name: 'Plan: a non-Abaco route with no station near its start shows the model estimate and says so', size: 'phone',
  opts: { seedExtra: { 'cx:beta:routes': rsOffshoreRoutes(), 'cx:beta:setup': { boat: { name: 'My boat', cruiseKt: 26, tankGal: 300, burnGph: 30 }, limits: { seasFt: 4, windKt: 15, noNorthInStream: true }, route: { id: 'roff1', dir: 'over' }, followers: [] } } }, run: async function (h) {
  var page = h.page;
  await page.waitForFunction(function () { var e = document.getElementById('tidePBTxt'); return e && /Mid Stream \(model estimate\)|Tide not available for Mid Stream/.test(e.textContent); }, null, { timeout: 15000 });
  var t = await page.textContent('#tidePBTxt');
  ok(/Mid Stream \(model estimate\)/.test(t), 'model words: ' + t);
} });

async function main() {
  var srv = await serve();
  var base = 'http://127.0.0.1:' + srv.address().port;
  var browser = await chromium.launch();
  var fails = 0, passes = 0;
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  if (!LEAFLET_DIR) console.log('(LEAFLET_DIR not set: Leaflet is blocked, the map stays blank)');
  function report(okv, name, size, err) {
    if (okv) passes++; else fails++;
    console.log((okv ? 'PASS ' : 'FAIL ') + name + ' [' + size + ']' + (err ? ': ' + err : ''));
  }
  async function shot(page, file) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, file + '.png'), fullPage: false }); }
  try {
    for (var sizeName of (process.env.ONLY ? [] : Object.keys(SIZES))) {
      if (!mine()) continue;
      var h = await openLive(browser, base, sizeName);
      var page = h.page;
      var s = SIZES[sizeName], tag = sizeName + '-' + s.w + 'x' + s.h;
      await shot(page, tag + '-top');
      if (SHOTS) {
        await scrollPage(page, 'bottom');
        await page.waitForTimeout(200);
        await shot(page, tag + '-bottom');
        await scrollPage(page, 'top');
      }
      for (var c of CHECKS) {
        if (c.sizes !== ALL && c.sizes.indexOf(sizeName) < 0) continue;
        try {
          await c.run(page, sizeName, h);
          if (c.shot) await shot(page, tag + '-' + c.shot);
          report(true, c.name, sizeName);
        } catch (e) {
          if (c.shot) await shot(page, tag + '-' + c.shot + '-FAIL');
          report(false, c.name, sizeName, e.message.split('\n')[0]);
        }
        try {
          if (c.after) await c.after(page);
          await page.keyboard.press('Escape');
          await page.evaluate(function () {
            var d = document.getElementById('toolsSheet'); if (d && d.open) d.close();
            ['stopDialog', 'arrDialog', 'destDialog'].forEach(function (id) { var e = document.getElementById(id); if (e) { e.hidden = true; if (e.open && e.close) e.close(); } });
            var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0;
            window.scrollTo(0, 0);
          });
        } catch (e) {}
      }
      await h.ctx.close();
    }
    for (var sc of SCENARIOS) {
      if (process.env.ONLY && sc.name.indexOf(process.env.ONLY) < 0) continue;
      if (!mine()) continue;
      var hh;
      try { hh = await openLive(browser, base, sc.size, sc.opts); }
      catch (e) { report(false, sc.name, sc.size, 'page did not open: ' + e.message.split('\n')[0]); continue; }
      try { await sc.run.call(sc, hh.page); report(true, sc.name, sc.size); }
      catch (e) { report(false, sc.name, sc.size, e.message.split('\n')[0]); }
      if (sc.shot) await shot(hh.page, sc.size + '-' + sc.shot);
      await hh.ctx.close();
    }
    if (!process.env.ONLY_LIVE) await runPlan(browser, base, report, shot);   // with ONLY: just the matching Plan scenarios
  } catch (e) {
    fails++; console.log('FAIL the check run stopped: ' + e.message);
  }
  await browser.close();
  srv.close();
  console.log(passes + ' passed, ' + fails + ' failed' + (SHOTS ? '; screenshots in ' + SHOTS : ''));
  process.exit(fails ? 1 : 0);
}

// ---- Routes step 4: the Where to sheet (beta/test/where-to-page.html) ----
var WT_ROUTES = { v: 1, routes: [{ id: 'rbimini', name: 'Bimini run', source: 'file', file: 'bimini.gpx', copyOf: null, createdAt: Date.UTC(2026, 11, 20, 15),
  line: 'svf|Cru`hNrkCshrAnvAoomA', points: [{ name: 'Government Cut', lat: 25.7625, lon: -80.1265, stream: false }, { name: 'Alice Town', lat: 25.726, lon: -79.298, stream: false }] }] };
var WT_SEED = { 'cx:beta:routes': WT_ROUTES, 'cx:beta:recent': [{ id: 'abaco', dir: 'home', t: 1 }],
  'cx:beta:setup': { done: true, boat: { cruiseKt: 28, burnGph: 30 }, route: { id: 'abaco', dir: 'over' } } };
function wtOpts(extra) { return Object.assign({ noTrip: true, file: 'test/where-to-page.html', waitFor: '#opener', seed: WT_SEED }, extra || {}); }
async function wtOpen(page) { await page.click('#opener'); await page.waitForSelector('#whereSheet[open] #wtSearch'); }
function wtText(page) { return page.$eval('#wtIn', function (e) { return e.innerText; }); }
['phone', 'ipad'].forEach(function (sz) {
  SCENARIOS.push({ name: 'Where to: sections show Recent, My routes, Ready-made in that order (' + sz + ')', size: sz, opts: wtOpts(), run: async function (page) {
    await wtOpen(page);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'where-to-list-' + sz + '.png') });
    var secs = await page.$$eval('.wt-sec', function (a) { return a.map(function (e) { return e.textContent; }); });
    ok(JSON.stringify(secs) === JSON.stringify(['Recent', 'My routes', 'Ready-made routes']), 'sections: ' + JSON.stringify(secs));
    var t = await wtText(page);
    ok(/Guana Cay to Palm Beach Inlet/.test(t), 'Recent shows the trip home: ' + t);
    ok(/Loaded Dec 20 from bimini\.gpx/.test(t), 'My route says where it came from');
    ok(/Captain-checked: run on a real crossing, Aug 14, 2026/.test(t), 'Abaco shows its check');
    ok(/Planning aid, not for navigation\./.test(t), 'planning-aid line');
    var small = await page.$$eval('#whereSheet button', function (a) { return a.filter(function (b) { var r = b.getBoundingClientRect(); return r.width && r.height < 44; }).map(function (b) { return b.id || b.textContent; }); });
    ok(!small.length, 'buttons under 44 px: ' + small.join(', '));
    var over = await page.evaluate(function () { return document.documentElement.scrollWidth - innerWidth; });
    ok(over <= 1, 'wider than the screen by ' + over);
  } });
});
SCENARIOS.push({ name: 'Where to: search "gtc" leaves only Abaco; "zzz" shows the empty words', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.fill('#wtSearch', 'gtc');
  var rows = await page.$$eval('.wt-row', function (a) { return a.map(function (e) { return e.getAttribute('data-id'); }); });
  ok(JSON.stringify(rows) === '["abaco"]', 'gtc rows: ' + JSON.stringify(rows));
  await page.fill('#wtSearch', 'zzz');
  ok(/No ready-made route to there yet\. Load a route file or draw one\./.test(await wtText(page)), 'empty words');
} });
SCENARIOS.push({ name: 'Where to: preview shows distance, time, the check text and Use this route; reversed saves home', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.click('.wt-row[data-sec="ready"][data-id="abaco"]');
  await page.waitForSelector('#wtUse');
  if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, 'where-to-preview-phone.png') }); }
  var st = await page.textContent('#wtStats');
  ok(/^\d+ nm · about \d+ h \d\d at 28 kt · about \d+ gal$/.test(st), 'stats: ' + st);
  ok(/Captain-checked/.test(await page.textContent('#wtCheck')), 'check text');
  ok(/Planning aid, not for navigation\./.test(await wtText(page)), 'planning-aid line on the preview');
  await page.click('#wtHome');
  await page.click('#wtUse');
  var used = await page.evaluate(function () { return window.__used; });
  ok(used && used.id === 'abaco' && used.dir === 'home', 'onUse: ' + JSON.stringify(used));
  var su = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:setup')); });
  ok(su.route.id === 'abaco' && su.route.dir === 'home' && su.boat.cruiseKt === 28, 'setup: ' + JSON.stringify(su));
  ok(!(await page.$('#whereSheet[open]')), 'sheet closed');
  ok(await page.evaluate(function () { return document.activeElement && document.activeElement.id === 'opener'; }), 'focus back on the opener');
} });
SCENARIOS.push({ name: 'Where to: Rename, Save a copy and Delete on a My route', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.click('.wt-row[data-sec="mine"]');
  await page.waitForSelector('#wtRename');
  ok(/Your route\. Not checked by Crossing\./.test(await page.textContent('#wtCheck')), 'your-route words');
  await page.click('#wtRename'); await page.fill('#wtNewName', 'Bimini Saturday'); await page.click('#wtRenameOk');
  await page.waitForFunction(function () { var h = document.getElementById('wtTitle'); return h && h.textContent === 'Bimini Saturday'; });
  var dl = page.waitForEvent('download');
  await page.click('#wtSaveCopy');
  var d = await dl;
  ok(d.suggestedFilename() === 'Bimini-Saturday.gpx', 'file name: ' + d.suggestedFilename());
  await page.click('#wtDelete'); await page.click('#wtDelOk');
  await page.waitForSelector('#wtSearch');
  ok(!(await page.$('.wt-row[data-sec="mine"]')), 'row gone after Delete');
} });
SCENARIOS.push({ name: 'Where to: Escape closes and focus returns; Make a copy opens drawing on a copy', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.keyboard.press('Escape');
  await page.waitForFunction(function () { return !document.getElementById('whereSheet').open; });
  ok(await page.evaluate(function () { return document.activeElement && document.activeElement.id === 'opener'; }), 'focus back');
  await wtOpen(page);
  await page.click('.wt-row[data-sec="ready"][data-id="abaco"]');
  await page.click('#wtCopy');
  var drawn = await page.evaluate(function () { return window.__drawn; });
  var saved = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:routes')).routes.filter(function (r) { return r.source === 'copy'; }); });
  ok(saved.length === 1 && saved[0].id === drawn && saved[0].copyOf === 'West Palm → Abaco via Green Turtle', 'copy: ' + JSON.stringify(saved.map(function (r) { return [r.id, r.copyOf]; })) + ' drawn ' + drawn);
} });

function wtGpx(f) { return path.join(__dirname, 'gpx', f); }
SCENARIOS.push({ name: 'Load a route file: one route goes to the preview and saves', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.setInputFiles('#wtFile', wtGpx('rj-garmin-abaco.gpx'));
  await page.waitForSelector('#wtSave');
  if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, 'where-to-load-phone.png') }); }
  ok(/^1\d\d nm/.test(await page.textContent('#wtStats')), 'stats ' + await page.textContent('#wtStats'));
  await page.fill('#wtName', 'My Abaco line');
  await page.click('#wtSave');
  await page.waitForSelector('#wtUse');
  ok(await page.textContent('#wtTitle') === 'My Abaco line', 'title after save');
  ok(/Loaded \w+ \d+ from rj-garmin-abaco\.gpx/.test(await page.textContent('#wtCheck')), 'source words: ' + await page.textContent('#wtCheck'));
  var n = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:routes')).routes.length; });
  ok(n === 2, 'saved: ' + n);
} });
SCENARIOS.push({ name: 'Load a route file: twelve routes show a pick list', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.setInputFiles('#wtFile', wtGpx('many-routes.gpx'));
  await page.waitForSelector('.wt-row[data-i="11"]');
  ok((await page.$$('.wt-row[data-i]')).length === 12, '12 rows');
  await page.click('.wt-row[data-i="2"]');
  await page.waitForSelector('#wtSave');
  ok(await page.inputValue('#wtName') === 'Route C', 'name from the file');
} });
SCENARIOS.push({ name: 'Load a route file: not a GPX shows "This doesn\'t look like a route file."', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.setInputFiles('#wtFile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await page.waitForFunction(function () { var m = document.getElementById('wtMsg'); return m && !m.hidden; });
  ok(/This doesn't look like a route file\./.test(await page.textContent('#wtMsg')), 'message: ' + await page.textContent('#wtMsg'));
} });
(function () {
  var many = { v: 1, routes: [] };
  for (var i = 0; i < 50; i++) many.routes.push({ id: 'r' + i, name: 'Route ' + i, source: 'drawn', file: null, copyOf: null, createdAt: 1000 + i, line: WT_ROUTES.routes[0].line, points: WT_ROUTES.routes[0].points });
  SCENARIOS.push({ name: 'Load a route file: the 51st save shows the limit message and keeps the 50', size: 'phone',
    opts: wtOpts({ seed: Object.assign({}, WT_SEED, { 'cx:beta:routes': many }) }), run: async function (page) {
    await wtOpen(page);
    await page.setInputFiles('#wtFile', wtGpx('rj-garmin-abaco.gpx'));
    await page.waitForSelector('#wtSave');
    await page.click('#wtSave');
    await page.waitForFunction(function () { var m = document.getElementById('wtMsg'); return m && !m.hidden; });
    ok(/You have 50 saved routes\. Delete one to save this\./.test(await page.textContent('#wtMsg')), 'limit message');
    var n = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:routes')).routes.length; });
    ok(n === 50, 'kept ' + n);
  } });
})();

// ---- Routes step 4, Task 4: Where to on Live and the Plan page ----
SCENARIOS.push({ name: 'Live: the Where to row opens the sheet; picking a My route and Use reloads on it', size: 'phone',
  opts: { noTrip: true, waitFor: '#whereBtn', seed: { 'cx:beta:routes': WT_ROUTES } }, run: async function (page) {
  await page.waitForSelector('#ready:not([hidden])');
  ok(/Green Turtle/.test(await page.textContent('#whereVal')), 'starts on Abaco');
  await page.click('#whereBtn');
  await page.waitForSelector('#whereSheet[open]');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'where-to-live-phone.png') });
  await page.click('.wt-row[data-id="rbimini"]');
  await page.click('#wtUse');
  await page.waitForFunction(function () { var e = document.getElementById('whereVal'); return e && /Alice Town/.test(e.textContent); }, null, { timeout: 10000 });
  var su = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:setup')).route; });
  ok(su.id === 'rbimini' && su.dir === 'over', 'setup route ' + JSON.stringify(su));
} });
SCENARIOS.push({ name: 'Live: during a trip the Where to row is not on screen', size: 'phone', opts: {}, run: async function (page) {
  ok(!(await page.isVisible('#whereBtn')), 'Where to row visible during a trip');
} });
SCENARIOS.push({ name: 'Live: setup route { abaco, home } with no ?trip opens the crossing home', size: 'phone',
  opts: { noTrip: true, waitFor: '#whereBtn', seed: { 'cx:beta:setup': { done: true, route: { id: 'abaco', dir: 'home' } } } }, run: async function (page) {
  await page.waitForFunction(function () { return /trip=home/.test(location.search); }, null, { timeout: 10000 });
  await page.waitForSelector('#ready:not([hidden])');
  ok(/Palm Beach/.test(await page.textContent('#whereVal')), 'where: ' + await page.textContent('#whereVal'));
} });
SCENARIOS.push({ name: 'Live: Just tracking still opens Back by from the row', size: 'phone', opts: { noTrip: true, waitFor: '#whereBtn' }, run: async function (page) {
  await page.waitForSelector('#ready:not([hidden])');
  await page.click('#typeTrack');
  await page.click('#whereBtn');
  ok(!(await page.$('#whereSheet[open]')), 'sheet opened for Just tracking');
  ok(await page.evaluate(function () { return document.activeElement && document.activeElement.id === 'bbPlus'; }), 'focus on Back by');
} });
PLAN_SCENARIOS.push({ name: 'Plan: the route bar opens the sheet; Use reloads the Plan page on that way', size: 'phone', opts: {}, run: async function (h) {
  var page = h.page;
  await page.click('#routeBtn');
  await page.waitForSelector('#whereSheet[open]');
  await page.click('.wt-row[data-sec="ready"][data-id="abaco"]');
  await page.click('#wtHome');
  await page.click('#wtUse');
  await page.waitForFunction(function () { return /trip=home/.test(location.search); }, null, { timeout: 10000 });
  await page.waitForSelector('#routeBtn');
  ok(/Crossing home/i.test(await page.textContent('#routeBtn')), 'bar: ' + await page.textContent('#routeBtn'));
} });
PLAN_SCENARIOS.push({ name: 'Plan: the flip is remembered, so the page opens that way next time', size: 'phone', opts: {}, run: async function (h) {
  var page = h.page;
  await page.click('#flipBtn');
  await page.waitForFunction(function () { return /trip=home/.test(location.search); }, null, { timeout: 10000 });
  await page.waitForSelector('#flipBtn');
  await page.click('#flipBtn');
  await page.waitForFunction(function () { return !/trip=home/.test(location.search); }, null, { timeout: 10000 });
  await page.waitForTimeout(800);
  ok(!/trip=home/.test(await page.evaluate(function () { return location.search; })), 'flipped back to over and stayed');
} });

PLAN_SCENARIOS.push({ name: 'Plan: picking a route the same way (#captain) still reloads the page on it (review 4a #1)', size: 'phone', opts: {}, run: async function (h) {
  var page = h.page;
  await page.evaluate(function () { window.__before = 1; });
  await page.click('#routeBtn');
  await page.waitForSelector('#whereSheet[open]');
  await page.click('.wt-row[data-sec="ready"][data-id="abaco"]');
  await page.click('#wtUse');
  await page.waitForFunction(function () { return window.__before === undefined; }, null, { timeout: 10000 });
  ok(/#captain/.test(await page.evaluate(function () { return location.hash; })), 'still #captain');
} });

// ---- Review fixes (4a) ----
SCENARIOS.push({ name: 'Where to: with no setup, Use keeps the pick on its own and makes no setup (review 4a #4)', size: 'phone',
  opts: wtOpts({ seed: { 'cx:beta:routes': WT_ROUTES, 'cx:beta:setup': null } }), run: async function (page) {
  await wtOpen(page);
  await page.click('.wt-row[data-sec="mine"]'); await page.click('#wtUse');
  var got = await page.evaluate(function () { return [localStorage.getItem('cx:beta:setup'), JSON.parse(localStorage.getItem('cx:beta:pick'))]; });
  ok(got[0] === null, 'no setup made: ' + got[0]);
  ok(got[1] && got[1].id === 'rbimini', 'pick: ' + JSON.stringify(got[1]));
} });
SCENARIOS.push({ name: 'Where to: deleting the Setup route warns first (review 4a #7)', size: 'phone',
  opts: wtOpts({ seed: Object.assign({}, WT_SEED, { 'cx:beta:setup': { done: true, boat: { cruiseKt: 28 }, route: { id: 'rbimini', dir: 'over' } } }) }), run: async function (page) {
  await wtOpen(page);
  await page.click('.wt-row[data-sec="mine"]'); await page.click('#wtDelete');
  ok(/This is your Setup route/.test(await page.textContent('#wtDelQ')), 'warning: ' + await page.textContent('#wtDelQ'));
  ok(await page.evaluate(function () { return document.activeElement && document.activeElement.id === 'wtDelNo'; }), 'focus on Keep it');
} });
SCENARIOS.push({ name: 'Where to: a route name with HTML shows as text and runs nothing; screen changes focus the heading', size: 'phone',
  opts: wtOpts({ seed: Object.assign({}, WT_SEED, { 'cx:beta:routes': { v: 1, routes: [Object.assign({}, WT_ROUTES.routes[0], { name: '<img src=x onerror="window.__x=1">' })] } }) }), run: async function (page) {
  await wtOpen(page);
  ok(/<img src=x/.test(await wtText(page)), 'name shown as text');
  await page.click('.wt-row[data-sec="mine"]'); await page.waitForSelector('#wtUse');
  ok(await page.evaluate(function () { return document.activeElement && document.activeElement.id === 'wtTitle'; }), 'focus on the preview heading');
  await page.waitForTimeout(300);
  ok(await page.evaluate(function () { return window.__x === undefined; }), 'nothing ran');
} });
// ---- Routes step 4, Task 5: Setup uses Where to; drawing allows 30 points ----
function T5_SETUP_DRAWN() {
  var su = JSON.parse(JSON.stringify(T5_SETUP)); su['cx:beta:setup'].route = { id: 'rdrawn', dir: 'over' };
  su['cx:beta:routes'] = { v: 1, routes: [{ id: 'rdrawn', name: 'Drawn run', source: 'drawn', copyOf: null, createdAt: 1, line: WT_ROUTES.routes[0].line, points: WT_ROUTES.routes[0].points }] };
  return su;
}
var T5_SETUP = { 'cx:beta:setup': { v: 1, boat: { name: 'Goof', length: '31', cruiseKt: 28, tankGal: 300, burnGph: 30 }, limits: { seasFt: 4, windKt: 15, noNorthInStream: true }, route: { id: 'abaco' }, followers: [] } };
SCENARIOS.push({ name: 'Setup: the route step shows one Where to row and opens the sheet; the choice waits for Save', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: Object.assign({ 'cx:beta:routes': WT_ROUTES }, T5_SETUP) }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#rtWhere');
  ok(/West Palm → Abaco/.test(await page.textContent('#rtWhere')), 'row: ' + await page.textContent('#rtWhere'));
  await page.click('#rtWhere'); await page.waitForSelector('#whereSheet[open]');
  await page.click('#whereSheet .wt-row[data-id="rbimini"]'); await page.click('#wtHome'); await page.click('#wtUse');
  await page.waitForFunction(function () { return /Bimini run/.test(document.getElementById('rtWhere').textContent); });
  ok(/Alice Town to Government Cut/.test(await page.textContent('#rtWhere')), 'reversed: ' + await page.textContent('#rtWhere'));
  var s = await savedSetup(page);
  ok(s.route.id === 'abaco', 'saved before Save: ' + JSON.stringify(s.route));
  if (SHOTS) await page.locator('#secRoute').screenshot({ path: path.join(SHOTS, 'where-to-setup-row.png') });
  await page.click('#obSave'); await page.waitForSelector('#obOpen', { timeout: 5000 });
  s = await savedSetup(page);
  ok(s.route.id === 'rbimini' && s.route.dir === 'home', 'after Save: ' + JSON.stringify(s.route));
} });
SCENARIOS.push({ name: 'Setup: Draw a new route allows 30 points and saves to My routes', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: T5_SETUP }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#rtWhere');
  await obDraw(page);
  await page.waitForSelector('#obMap.leaflet-container', { timeout: 5000 });
  await page.waitForFunction(function () { return !document.getElementById('obAddPt').disabled; });
  for (var i = 0; i < 30; i++) {
    await page.evaluate(function (i) { var m = document.getElementById('obMap')._leaflet_map; }, i);
    await page.click('#obAddPt');
  }
  ok(await page.isDisabled('#obAddPt') && (await page.textContent('#obAddPt')) === '30 points is the most', 'button: ' + await page.textContent('#obAddPt'));
  await page.fill('#obRouteName', 'Tapped route');
  await page.click('#obNext'); await page.waitForSelector('#rtWhere');
  ok(/Tapped route/.test(await page.textContent('#rtWhere')), 'row: ' + await page.textContent('#rtWhere'));
  var saved = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:routes')).routes.filter(function (r) { return r.source === 'drawn'; }); });
  ok(saved.length === 1 && saved[0].points.length === 30 && saved[0].name === 'Tapped route', 'saved: ' + JSON.stringify(saved.map(function (r) { return [r.name, r.points.length]; })));
} });
SCENARIOS.push({ name: 'Setup: Make a copy to change opens the drawing tool on a copy; Abaco is unchanged', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: T5_SETUP }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#rtWhere');
  await page.click('#rtWhere'); await page.click('#whereSheet .wt-row[data-id="abaco"]'); await page.click('#wtCopy');
  await page.waitForSelector('#obMap');
  var n = await page.$$eval('#obPts li', function (l) { return l.length; });
  ok(n >= 5, 'copy has the Abaco points: ' + n);
  await page.click('#obNext'); await page.waitForSelector('#rtWhere');
  var r = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:routes')).routes; });
  ok(r.length === 1 && r[0].source === 'copy' && r[0].copyOf === 'West Palm → Abaco via Green Turtle', 'copies: ' + JSON.stringify(r.map(function (x) { return [x.source, x.copyOf]; })));
  ok(r[0].line.length > 40, 'an unchanged copy keeps its full line');
  ok(/Green Turtle/.test(await page.textContent('#rtWhere')), 'row: ' + await page.textContent('#rtWhere'));
} });
SCENARIOS.push({ name: 'Setup: setup.html#draw (from Live or Plan) opens the drawing tool', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', query: '#draw', waitFor: '#obMap', seed: T5_SETUP }, run: async function (page) {
  ok(await page.$$eval('#obPts li', function (l) { return l.length; }) === 0, 'starts empty');
  ok(await page.evaluate(function () { return location.hash; }) === '', 'hash cleared');
} });
SCENARIOS.push({ name: 'Setup: a page that already ran and ended a trip still opens Setup and the Plan route bar', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', waitFor: '#obStart', seed: Object.assign({ 'cx:beta:trip': { tripKey: 'old', familyKey: 'oldf', dir: 'over', startedAt: 1, status: 'ended', endedAt: 2, endedHow: 'arrived', boat: 'Goof' } }, T5_SETUP) }, run: async function (page) {
  await page.click('#obStart'); await page.waitForSelector('#rtWhere');
  await page.goto(page.url().replace(/setup\.html.*$/, 'index.html#captain'));
  await page.waitForSelector('#routeBtn', { timeout: 10000 });
  await page.click('#routeBtn'); await page.waitForSelector('#whereSheet[open]');
} });

SCENARIOS.push({ name: 'Setup: Change points on the Setup route keeps its id (review 4a #2)', size: 'phone',
  opts: { noTrip: true, file: 'setup.html', query: '#draw=rdrawn', waitFor: '#obMap', seed: Object.assign({}, T5_SETUP_DRAWN()) }, run: async function (page) {
  await page.waitForFunction(function () { return !document.getElementById('obAddPt').disabled; });
  ok(await page.$$eval('#obPts li', function (l) { return l.length; }) === 2, 'starts with its 2 points');
  await page.click('#obAddPt');
  await page.click('#obNext'); await page.waitForSelector('#rtWhere');
  var r = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:routes')).routes; });
  ok(r.length === 1 && r[0].id === 'rdrawn' && r[0].points.length === 3, 'routes: ' + JSON.stringify(r.map(function (x) { return [x.id, x.points.length]; })));
} });


// ---- Routes step 4b, Task 6: one look for routes on every map ----
SCENARIOS.push({ name: 'Map: preview shows a start mark, a finish mark and one dot per check point', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.click('.wt-row[data-sec="ready"][data-id="abaco"]');
  await page.waitForSelector('#wtMap .rd-start', { timeout: 10000 });
  var n = await page.evaluate(function () {
    var q = function (c) { return document.querySelectorAll('#wtMap .' + c).length; };
    return { start: q('rd-start'), finish: q('rd-finish'), dots: q('rd-dot'), pts: (typeof ROUTES !== 'undefined' ? ROUTES[0].points.length : -1) };
  });
  ok(n.start === 1 && n.finish === 1, 'marks: ' + JSON.stringify(n));
  ok(n.pts > 2 && n.dots === n.pts - 2, 'one dot per check point between: ' + JSON.stringify(n));
  if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, 'where-to-map-phone.png') }); }
} });
SCENARIOS.push({ name: 'Map: Stream stretch uses the Stream colour', size: 'phone', opts: wtOpts(), run: async function (page) {
  await wtOpen(page);
  await page.click('.wt-row[data-sec="ready"][data-id="abaco"]');
  await page.waitForSelector('#wtMap .rd-stream', { timeout: 10000 });
  var c = await page.evaluate(function () {
    var a = getComputedStyle(document.querySelector('#wtMap .rd-stream')).stroke;
    var b = getComputedStyle(document.querySelector('#wtMap .rd-line:not(.rd-stream)')).stroke;
    return [a, b];
  });
  ok(c[0] && c[0] !== c[1], 'Stream and plain line differ: ' + JSON.stringify(c));
  ok(await page.$('#wtKey') !== null && /Gulf Stream/.test(await page.textContent('#wtKey')), 'key names the Gulf Stream');
} });
PLAN_SCENARIOS.push({ name: 'Map: the Plan map marks the start (round) and the finish (square)', size: 'phone', opts: {}, run: async function (h) {
  var page = h.page;
  await page.waitForSelector('.rd-start', { timeout: 15000 });
  ok(await page.$$eval('.rd-start', function (a) { return a.length; }) === 1, 'one start mark');
  ok(await page.$$eval('.rd-finish', function (a) { return a.length; }) === 1, 'one finish mark');
} });

// ---- Routes step 4b, Task 7: Share and Back up carry the route's check points ----
SCENARIOS.push({ name: 'Share: a My route travels as its check points; opening it saves a shared My route', size: 'phone',
  opts: { noTrip: true, file: 'share.html', waitFor: '#shareBtn', seed: { 'cx:beta:routes': WT_ROUTES,
    'cx:beta:setup': { v: 1, boat: { cruiseKt: 28 }, route: { id: 'rbimini', dir: 'over' } } } }, run: async function (page) {
  await page.click('#shareBtn'); await page.waitForSelector('#linkText');
  var link = await page.inputValue('#linkText');
  var d = await page.evaluate(function (l) { return window.CXShare.decode(l.split('#s=')[1]); }, link);
  ok(d.route && d.route.id === 'mine' && d.myRoute && d.myRoute.name === 'Bimini run' && d.myRoute.points.length === 2, 'sent: ' + JSON.stringify({ r: d.route, m: d.myRoute && d.myRoute.name }));
  ok(/Bimini run \(2 check points\)/.test(await page.textContent('#linkList')), 'review row');
  await page.evaluate(function () { localStorage.removeItem('cx:beta:routes'); localStorage.removeItem('cx:beta:setup'); });
  await page.goto(link, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
  await page.click('#openUse'); await page.waitForTimeout(300);
  var got = await page.evaluate(function () { return [JSON.parse(localStorage.getItem('cx:beta:routes')).routes, JSON.parse(localStorage.getItem('cx:beta:setup')).route]; });
  ok(got[0].length === 1 && got[0][0].source === 'shared' && got[0][0].name === 'Bimini run', 'saved: ' + JSON.stringify(got[0].map(function (r) { return [r.source, r.name]; })));
  ok(got[1].id === got[0][0].id, 'setup route: ' + JSON.stringify(got[1]));
  ok(/Shared as check points\. Load the route file for the full line\./.test(await page.textContent('#openMsg')), 'note: ' + await page.textContent('#openMsg'));
  // Review 4b #1 and #3: opening the link again reuses the route, and Setup adds no second copy.
  await page.goto(link, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
  await page.click('#openUse'); await page.waitForTimeout(300);
  await page.goto(page.url().replace(/[^\/]*$/, 'setup.html').replace(/#.*$/, ''), { waitUntil: 'load' });
  await page.waitForTimeout(500);
  var all = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:routes')).routes.map(function (r) { return r.source + ':' + r.name; }); });
  ok(all.length === 1, 'one saved route after opening twice and Setup: ' + JSON.stringify(all));
} });
SCENARIOS.push({ name: 'Back up: the route in use comes back with its trips still on it, and the way it goes (review 4b #2, #7)', size: 'phone',
  opts: { noTrip: true, file: 'share.html', waitFor: '#backupBtn', seed: { 'cx:beta:routes': WT_ROUTES,
    'cx:beta:setup': { v: 1, boat: { cruiseKt: 28 }, route: { id: 'rbimini', dir: 'home' } } } }, run: async function (page) {
  await page.evaluate(function () {
    var day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    localStorage.setItem('cx:beta:trips', JSON.stringify([]));
    MyTrips.upsert({ name: 'Bimini Saturday', route: 'rbimini', home: false, date: day, followers: [] });
  });
  await page.click('#backupBtn'); await page.waitForSelector('#linkText');
  var link = await page.inputValue('#linkText');
  await page.evaluate(function () { localStorage.clear(); });
  await page.goto(link, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
  await page.click('#openUse'); await page.waitForTimeout(300);
  var got = await page.evaluate(function () { return { routes: JSON.parse(localStorage.getItem('cx:beta:routes')).routes, setup: JSON.parse(localStorage.getItem('cx:beta:setup')).route, trips: MyTrips.upcoming() }; });
  ok(got.routes.length === 1 && got.setup.id === got.routes[0].id && got.setup.dir === 'home', 'setup route: ' + JSON.stringify(got.setup));
  ok(got.trips.length === 1 && got.trips[0].route === got.routes[0].id, 'trip route: ' + JSON.stringify(got.trips.map(function (t) { return t.route; })));
} });
SCENARIOS.push({ name: 'Share: a ready-made route goes by its id only', size: 'phone',
  opts: { noTrip: true, file: 'share.html', waitFor: '#shareBtn', seed: { 'cx:beta:setup': { v: 1, boat: { cruiseKt: 28 }, route: { id: 'abaco', dir: 'home' } } } }, run: async function (page) {
  await page.click('#shareBtn'); await page.waitForSelector('#linkText');
  var d = await page.evaluate(function () { return window.CXShare.decode(document.getElementById('linkText').value.split('#s=')[1]); });
  ok(d.route && d.route.id === 'abaco' && !d.myRoute, 'sent: ' + JSON.stringify({ r: d.route, m: !!d.myRoute }));
} });
SCENARIOS.push({ name: 'Back up: a trip on a route not saved here is kept and says so in My Trips', size: 'phone',
  opts: { noTrip: true, file: 'share.html', waitFor: '#shareBtn' }, run: async function (page) {
  var link = await page.evaluate(function () {
    var day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    return location.href.split('#')[0] + '#b=' + window.CXShare.encode({ v: 1, k: 'b', boat: { cruiseKt: 28 },
      trips: [{ id: 'trip0001', name: 'Bimini weekend', route: 'rgone12', home: false, date: day, followers: [] }] });
  });
  await page.goto(link, { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
  ok(!/Some trips/.test(await page.textContent('#openDropped')), 'not dropped: ' + await page.textContent('#openDropped'));
  await page.click('#openUse'); await page.waitForTimeout(300);
  await page.goto(page.url().replace(/[^\/]*$/, 'mytrips.html'), { waitUntil: 'load' });
  await page.waitForSelector('.card.trip');
  ok(/This trip\u2019s route is no longer saved\./.test(await page.textContent('main')), 'My Trips says the route is gone');
} });

// contrast.js (Task 5.1) borrows the server, the seeded pages and the stand-in forecast.
if (require.main === module) main();
module.exports = { chromium: chromium, serve: serve, openLive: openLive, openPlan: openPlan, SIZES: SIZES, scrollPage: scrollPage };

// ---- Routes step 5, Task 1: Start sends the curvy line ----
SCENARIOS.push({ name: 'routes step 5: Start sends the route line', size: 'phone', opts: RS_OPTS, run: async function (page) {
  var r = await rsStart(page, false);
  var l = r.sent.route.line;
  ok(Array.isArray(l) && l.length >= 2 && l.length <= 300, 'line: ' + JSON.stringify(l && l.length));
  ok(l[0][0] === 26.7665 || Math.abs(l[0][0] - 26.7665) < 0.01, 'first: ' + JSON.stringify(l[0]));
} });
SCENARIOS.push({ name: 'routes step 5: Start with Hide my home sends no line point near the start', size: 'phone', opts: RS_OPTS, run: async function (page) {
  var r = await rsStart(page, true);
  var l = r.sent.route.line || [];
  ok(l.length >= 2, 'line: ' + l.length);
  var near = l.filter(function (q) { return Math.abs(q[0] - 26.7665) < 0.003 && Math.abs(q[1] + 80.0335) < 0.003; });
  ok(!near.length, 'line near the start: ' + JSON.stringify(near));
} });

// ---- Routes step 5, Task 3: a whole new route during a trip ----
var ROUTE_CALLS = [];
var RC_MINE = { name: 'Jupiter to Fort Pierce', source: 'file', points: [{ name: 'Jupiter Inlet', lat: 26.944, lon: -80.07 }, { name: 'Off Stuart', lat: 27.2, lon: -80.14 }, { name: 'Fort Pierce Inlet', lat: 27.47, lon: -80.29 }],
  line: [[26.944, -80.07], [27.2, -80.14], [27.47, -80.29]] };
var RC_FAR = { name: 'Key Largo run', source: 'file', points: [{ name: 'Key Largo', lat: 25.1, lon: -80.4 }, { name: 'Islamorada', lat: 24.9, lon: -80.6 }],
  line: [[25.1, -80.4], [24.9, -80.6]] };
function rcOpts(extra, noSignal) {
  return { noTrip: true, query: '?practice=1', waitFor: '#live:not([hidden])', noSignal: !!noSignal,
    seed: { 'cx:beta:setup': { done: true, boat: { cruiseKt: 20 } }, 'cx:beta:trip': rsTrip(Object.assign({ routeCopy: RS_COPY }, extra || {})) } };
}
async function rcPick(page, route) {
  await page.waitForFunction(function () { return !!document.getElementById('destBtn'); });
  var id = await page.evaluate(function (r) { var res = MyRoutes.save(r); return res && res.id ? res.id : (MyRoutes.list()[0] || {}).id; }, route);
  await page.waitForTimeout(1500);    // a practice position first
  await page.evaluate(function () { document.getElementById('destBtn').click(); });
  await page.evaluate(function () { document.getElementById('destRouteBtn').click(); });
  await page.waitForSelector('#whereSheet .wt-row[data-id="' + id + '"]', { timeout: 5000 });
  await page.click('#whereSheet .wt-row[data-id="' + id + '"]');
  await page.click('#wtUse');
  return id;
}
SCENARIOS.push({ name: 'routes step 5: change to a whole route mid-trip', size: 'phone', opts: rcOpts(), run: async function (page) {
  ROUTE_CALLS.length = 0;
  await rcPick(page, RC_MINE);
  await page.waitForFunction(function () { var r = document.getElementById('destResult'); return r && /Now heading to Fort Pierce Inlet/.test(r.textContent); }, null, { timeout: 15000 });
  ok(ROUTE_CALLS.length === 1, 'route calls: ' + ROUTE_CALLS.length);
  var b = ROUTE_CALLS[0];
  ok(b.route.points[0].name === 'Route changed here', 'first: ' + b.route.points[0].name);
  ok(b.route.points[b.route.points.length - 1].name === 'Fort Pierce Inlet', 'last');
  ok(b.route.line.length >= 2 && b.plannedArrival > b.t && b.overdueAt >= b.plannedArrival, 'times');
  var t = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')); });
  ok(!t.routePending && t.routeChanges === 1 && /^chg-/.test(t.routeId), 'trip: ' + JSON.stringify([t.routePending, t.routeChanges, t.routeId]));
  var where = await page.evaluate(function () { return RT.wp.map(function (p) { return p.name; }).join('|'); });
  ok(/Fort Pierce Inlet$/.test(where), 'Live runs the new route: ' + where);
} });
SCENARIOS.push({ name: 'routes step 5: a route that passes far from the boat is refused', size: 'phone', opts: rcOpts(), run: async function (page) {
  ROUTE_CALLS.length = 0;
  await rcPick(page, RC_FAR);
  await page.waitForFunction(function () { var r = document.getElementById('destResult'); return r && /doesn.t pass near where you are now/.test(r.textContent); }, null, { timeout: 5000 });
  ok(ROUTE_CALLS.length === 0, 'sent: ' + ROUTE_CALLS.length);
} });
SCENARIOS.push({ name: 'routes step 5: a route change with no signal waits and keeps the new route', size: 'phone', opts: rcOpts({}, true), run: async function (page) {
  ROUTE_CALLS.length = 0;
  await rcPick(page, RC_MINE);
  await page.waitForFunction(function () { var r = document.getElementById('destResult'); return r && /Now heading to Fort Pierce Inlet/.test(r.textContent); }, null, { timeout: 15000 });
  var t = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')); });
  ok(t.routePending && t.routePending.route.dest === 'Fort Pierce Inlet', 'waiting: ' + JSON.stringify(t.routePending && t.routePending.route.dest));
} });
SCENARIOS.push({ name: 'routes step 5: after 5 route changes the sixth is refused', size: 'phone', opts: rcOpts({ routeChanges: 5 }), run: async function (page) {
  await page.waitForFunction(function () { return !!document.getElementById('destBtn'); });
  await page.evaluate(function () { document.getElementById('destBtn').click(); document.getElementById('destRouteBtn').click(); });
  var r = await page.$eval('#destSaveResult', function (e) { return e.textContent; });
  ok(/changed the route 5 times/.test(r), 'result: ' + r);
} });

// ---- Routes step 5, Task 4: the family page draws the curvy line and route changes ----
var FAMILY_BODIES = [];
// A curvy line along the test route (Palm Beach Inlet, Memory Rock, Green Turtle Cay), 80 points.
function curvy(a, b, n, bend) {
  var out = [];
  for (var i = 0; i < n; i++) { var f = i / (n - 1); out.push([+(a[0] + (b[0] - a[0]) * f + Math.sin(f * Math.PI) * bend).toFixed(5), +(a[1] + (b[1] - a[1]) * f).toFixed(5)]); }
  return out;
}
var FAM_LINE = curvy([26.772, -80.034], [26.95, -79.12], 40, 0.05).concat(curvy([26.95, -79.12], [26.77, -77.33], 40, 0.08).slice(1));
var FAM_LINE2 = curvy([26.87, -79.55], [26.62, -78.98], 40, 0.03);
// opts.familyLine: the trip has a line (version 1). opts.familyRouteChange: from the second read the
// captain is on a new route (version 2, to West End), changed 2 minutes ago. The line is left out
// when the page says it holds that version, as the tracker does.
function withLine(ans, opts, reads, body) {
  if (!opts || !(opts.familyLine || opts.familyRouteChange) || ans.status !== 'underway') return ans;
  var v = opts.familyRouteChange && reads > 1 ? 2 : 1;
  if (v === 2) {
    ans.route = { name: 'Trip', dest: 'West End', cruiseKt: 22, points: [{ name: 'Route changed here', lat: 26.87, lon: -79.55 }, { name: 'West End', lat: 26.62, lon: -78.98 }] };
    ans.routeT = Date.now() - 120e3;
  }
  ans.routeV = v;
  if (body.haveRoute !== v) ans.route.line = v === 2 ? FAM_LINE2 : FAM_LINE;
  return ans;
}
function famOpts(extra) {
  return Object.assign({ file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .leaflet-control-container button' }, extra);
}
async function famRouteVertices(page) {
  return page.evaluate(function () {
    var best = 0;
    document.querySelectorAll('#map path.leaflet-interactive').forEach(function (p) { var d = p.getAttribute('d') || ''; var n = (d.match(/L/g) || []).length; if (p.getAttribute('stroke') === '#5cc8ff' && n > best) best = n; });
    return best;
  });
}
SCENARIOS.push({ name: 'routes step 5: family page draws the curvy line', size: 'phone', opts: famOpts({ familyLine: true }), run: async function (page) {
  await page.waitForTimeout(500);
  var n = await famRouteVertices(page);
  ok(n > 2, 'route vertices (Leaflet thins at this zoom; 3 points would give 2): ' + n);
  var rc = await page.$eval('#routeChanged', function (e) { return e.hidden; });
  ok(rc, 'no "Route changed" on a first route');
} });
SCENARIOS.push({ name: 'routes step 5: family page asks with haveRoute and keeps its line', size: 'phone', opts: famOpts({ familyLine: true }), run: async function (page) {
  FAMILY_BODIES.length = 0;
  await page.evaluate(function () { document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(function () { return true; });
  await page.waitForTimeout(31000);   // the next read (pollSeconds 30)
  ok(FAMILY_BODIES.some(function (b) { return b.haveRoute === 1; }), 'bodies: ' + JSON.stringify(FAMILY_BODIES));
  var n = await famRouteVertices(page);
  ok(n > 2, 'line kept: ' + n);
} });
async function famRouteD(page) {
  return page.evaluate(function () { var d = ''; document.querySelectorAll('#map path.leaflet-interactive').forEach(function (p) { if (p.getAttribute('stroke') === '#5cc8ff') d += p.getAttribute('d'); }); return d; });
}
SCENARIOS.push({ name: 'routes step 5: family page shows a route change', size: 'phone', opts: famOpts({ familyRouteChange: true }), run: async function (page) {
  var d0 = await famRouteD(page);
  await page.waitForFunction(function () { var e = document.getElementById('routeChanged'); return e && !e.hidden; }, null, { timeout: 40000 });
  var t = await page.$eval('#routeChanged', function (e) { return e.textContent; });
  ok(/^Route changed at \d{1,2}:\d\d [AP]M/.test(t), 'text: ' + t);
  var d1 = await famRouteD(page);
  ok(d0 && d1 && d1 !== d0, 'the route was redrawn');
} });
SCENARIOS.push({ name: 'routes step 5: family page with an older trip (no line) draws as before', size: 'phone', opts: famOpts({}), run: async function (page) {
  var n = await famRouteVertices(page);
  ok(n === 2, 'route vertices (3 points): ' + n);
  var rc = await page.$eval('#routeChanged', function (e) { return e.hidden; });
  ok(rc, 'no "Route changed"');
} });

// ---- Routes step 5, Task 5: a second device gets the captain's own route from the tracker ----
var HO_ROUTE = { name: 'Jupiter to Fort Pierce', dest: 'Fort Pierce Inlet', cruiseKt: 22,
  points: [{ name: 'Jupiter Inlet', lat: 26.944, lon: -80.07 }, { name: 'Off Stuart', lat: 27.2, lon: -80.14 }, { name: 'Fort Pierce Inlet', lat: 27.47, lon: -80.29 }],
  line: [[26.944, -80.07], [27.05, -80.1], [27.2, -80.14], [27.47, -80.29]] };
function hoOpts(extra) {
  return Object.assign({ noTrip: true, waitFor: '#live:not([hidden])',
    seed: { 'cx:beta:setup': { done: true }, 'cx:beta:trip': rsTrip({ practice: false, routeId: undefined, routeOther: true, continued: true }) } }, extra);
}
SCENARIOS.push({ name: 'routes step 5: hand-over: the captain\'s own route arrives from the tracker', size: 'phone', opts: hoOpts({ readRoute: HO_ROUTE }), run: async function (page) {
  await page.waitForFunction(function () { return typeof RT !== 'undefined' && RT.wp.length === 3 && RT.wp[2].name === 'Fort Pierce Inlet'; }, null, { timeout: 10000 });
  var t = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')); });
  ok(!t.routeOther && t.routeCopy && t.routeCopy.line.length === 4, 'trip: ' + JSON.stringify([t.routeOther, t.routeCopy && t.routeCopy.line.length]));
  var st = await page.$eval('#started', function (e) { return e.textContent; });
  ok(!/Route from the other device/.test(st), 'started: ' + st);
} });
SCENARIOS.push({ name: 'routes step 5: hand-over with no signal keeps "Route from the other device"', size: 'phone', opts: hoOpts({ noSignal: true }), run: async function (page) {
  await page.waitForTimeout(1500);
  var st = await page.$eval('#started', function (e) { return e.textContent; });
  ok(/Route from the other device/.test(st), 'started: ' + st);
  var t = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trip')); });
  ok(t.routeOther === true, 'still waiting for the route');
} });

// ---- Routes step 5, gap tests (midnight run, Dec 21) ----
// A spot picked on the map, about 3 nm off the route: one dashed "Direct line, not a route" leg.
// overdueTest parks the practice boat halfway along Jupiter to Stuart, so the spot ahead is still ahead.
SCENARIOS.push({ name: 'routes step 5: a map spot near the route gets one direct leg', size: 'phone', opts: rcOpts({ overdueTest: true }), run: async function (page) {
  ROUTE_CALLS.length = 0;
  await page.waitForFunction(function () { return !!document.getElementById('destBtn'); });
  await page.waitForTimeout(1500);    // a practice position first
  await page.evaluate(function () { window.__maps = []; L.Map.addInitHook(function () { window.__maps.push(this); }); });
  await page.evaluate(function () { document.getElementById('destBtn').click(); document.getElementById('destMapBtn').click(); });
  await page.waitForFunction(function () { return window.__maps.length > 0; });
  await page.waitForTimeout(300);
  await page.evaluate(function () { var i = document.getElementById('destName'); i.value = 'Peck Lake'; i.dispatchEvent(new Event('input')); });
  await page.evaluate(function () { window.__maps[window.__maps.length - 1].setView([27.12, -80.07], 11, { animate: false }); });
  await page.waitForFunction(function () { return !document.getElementById('destSave').disabled; });
  await page.waitForTimeout(200);
  await page.click('#destSave');
  await page.waitForFunction(function () { var r = document.getElementById('destResult'); return r && /Now heading to Peck Lake/.test(r.textContent); }, null, { timeout: 15000 });
  ok(ROUTE_CALLS.length === 1, 'route calls: ' + ROUTE_CALLS.length);
  var names = ROUTE_CALLS[0].route.points.map(function (p) { return p.name; });
  ok(names[names.length - 1] === 'Peck Lake' && names[names.length - 2] === 'Direct line, not a route', 'points: ' + names.join('|'));
  var last = ROUTE_CALLS[0].route.line[ROUTE_CALLS[0].route.line.length - 1];
  ok(Math.abs(last[0] - 27.12) < 0.001 && Math.abs(last[1] + 80.07) < 0.001, 'line ends at the spot: ' + JSON.stringify(last));
} });
// The Abaco route, mid-crossing, changed to its other direction: the new route runs from the boat back to Palm Beach Inlet.
SCENARIOS.push({ name: 'routes step 5: Abaco in the other direction mid-trip heads home from the boat', size: 'phone',
  opts: { noTrip: true, query: '?practice=1', waitFor: '#live:not([hidden])',
    seed: { 'cx:beta:setup': { done: true, boat: { cruiseKt: 20 } }, 'cx:beta:trip': rsTrip({ routeId: 'abaco', startedAt: Date.now() - 3 * 60e3 }) } }, run: async function (page) {
  ROUTE_CALLS.length = 0;
  await page.waitForFunction(function () { return !!document.getElementById('destBtn'); });
  await page.waitForTimeout(1500);
  await page.evaluate(function () { document.getElementById('destBtn').click(); document.getElementById('destRouteBtn').click(); });
  await page.waitForSelector('#whereSheet .wt-row[data-id="abaco"]', { timeout: 5000 });
  await page.click('#whereSheet .wt-row[data-id="abaco"]');
  await page.click('#wtHome');
  await page.click('#wtUse');
  await page.waitForFunction(function () { var r = document.getElementById('destResult'); return r && /Now heading to Palm Beach Inlet/.test(r.textContent); }, null, { timeout: 15000 });
  ok(ROUTE_CALLS.length === 1, 'route calls: ' + ROUTE_CALLS.length);
  var pts = ROUTE_CALLS[0].route.points, names = pts.map(function (p) { return p.name; });
  ok(names[0] === 'Route changed here' && names[names.length - 1] === 'Palm Beach Inlet', 'points: ' + names.join('|'));
  ok(names.indexOf('Green Turtle Cay') < 0 && names.indexOf('Guana Cay') < 0, 'nothing behind the boat: ' + names.join('|'));
  ok(pts[0].lon > -79.9 && pts[0].lon < -77.4, 'starts out on the crossing at the boat: ' + pts[0].lon);
} });

// ---- My Trips keeps the whole trip, and Hide my home holds after a change of plan (Dec 28) ----
// A real trip (not practice) that started an hour ago, with three saved positions.
function ktTrip(extra) {
  var now = Date.now();
  return rsTrip(Object.assign({ practice: false, boat: 'Test boat', startedAt: now - 3600e3, gateOpened: true,
    startPoint: { lat: 26.77, lon: -77.33 }, routeId: 'abaco' }, extra || {}));
}
function ktTrail() {
  var now = Date.now();
  return [[26.90, -79.00, 50], [26.90, -79.20, 30], [26.90, -79.40, 10]].map(function (p) { return { lat: p[0], lon: p[1], t: now - p[2] * 60e3 }; });
}
function ktPast(page) { return page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:pasttrips') || '[]'); }); }
async function ktStop(page) {
  await page.evaluate(function () { document.getElementById('stopBtn').click(); });
  await page.click('#stopYes');
  await page.waitForSelector('#ended:not([hidden])');
}
SCENARIOS.push({ name: 'kept trips: Start a new trip straight after the end keeps the old one in My Trips', size: 'phone',
  opts: { noTrip: true, waitFor: '#live:not([hidden])', seed: { 'cx:beta:trip': ktTrip(), 'cx:beta:trail': ktTrail() } }, run: async function (page) {
  await ktStop(page);
  await page.waitForSelector('#newBtn:not([hidden])', { timeout: 10000 });
  await page.click('#newBtn');
  await page.waitForSelector('#ready:not([hidden])', { timeout: 10000 });
  var past = await ktPast(page);
  ok(past.length === 1 && past[0].positions === 3, 'past trips: ' + JSON.stringify(past.map(function (p) { return p.positions; })));
} });
SCENARIOS.push({ name: 'kept trips: a resumed trip is saved whole, with its fuel and name kept', size: 'phone',
  opts: { noTrip: true, waitFor: '#ended:not([hidden])', seed: { 'cx:beta:trip': ktTrip({ status: 'ended', endedHow: 'arrived', endedAt: Date.now() - 60e3 }), 'cx:beta:trail': ktTrail() } }, run: async function (page) {
  // Times are set again now: Resume is offered for 10 minutes only, and a full run of this file takes longer.
  await page.evaluate(function () {
    var t = JSON.parse(localStorage.getItem('cx:beta:trip')); t.endedAt = Date.now() - 60e3;
    localStorage.removeItem('cx:beta:pasttrips'); localStorage.setItem('cx:beta:trip', JSON.stringify(t));
  });
  await page.reload(); await page.waitForSelector('#resumeBtn:not([hidden])');
  var a = await ktPast(page);
  ok(a.length === 1 && a[0].positions === 3, 'first save: ' + JSON.stringify(a.map(function (p) { return p.positions; })));
  await page.evaluate(function () { MyTrips.updatePast(MyTrips.loadPast()[0].id, { fuelGal: 160, name: 'Home run' }); });
  await page.click('#resumeBtn');
  await page.waitForSelector('#live:not([hidden])');
  await page.evaluate(function () {
    var t = JSON.parse(localStorage.getItem('cx:beta:trail')); t.push({ lat: 26.90, lon: -79.60, t: Date.now() });
    localStorage.setItem('cx:beta:trail', JSON.stringify(t));
  });
  await ktStop(page);
  await page.reload(); await page.waitForSelector('#ended:not([hidden])'); await page.waitForTimeout(300);
  var b = await ktPast(page);
  ok(b.length === 1, 'one entry, got ' + b.length);
  ok(b[0].positions === 4 && b[0].distanceNm > a[0].distanceNm && b[0].endedAt > a[0].endedAt, 'saved: ' + JSON.stringify([b[0].positions, b[0].distanceNm, a[0].distanceNm]));
  ok(b[0].fuelGal === 160 && b[0].name === 'Home run', 'kept: ' + JSON.stringify([b[0].fuelGal, b[0].name]));
} });
// One place per run: the app records at most once a minute, so a second place in the same run would prove nothing.
function ktHide(name, lat, lon, want, tripExtra) {
  SCENARIOS.push({ name: 'kept private: ' + name, size: 'phone',
    opts: { noTrip: true, waitFor: '#live:not([hidden])', seed: { 'cx:beta:homeport': { lat: 26.78, lon: -80.04 },
      'cx:beta:trip': ktTrip(Object.assign({ hideStart: true, newDest: { name: 'Fort Pierce', lat: 27.47, lon: -80.29, idx: 0 }, endRule: { kind: 'dest', lat: 27.47, lon: -80.29, r: 0.2469 } }, tripExtra || {})) } }, run: async function (page) {
    var ctx = page.context();
    await ctx.grantPermissions(['geolocation'], { origin: new URL(page.url()).origin });
    await ctx.setGeolocation({ latitude: lat, longitude: lon, accuracy: 10 });
    await page.reload(); await page.waitForSelector('#live:not([hidden])'); await page.waitForTimeout(2500);
    var n = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trail') || '[]').length; });
    ok(want ? n > 0 : n === 0, 'positions recorded: ' + n + ', want ' + (want ? 'some' : 'none'));
  } });
}
ktHide('destination changed far away, back at the dock: nothing is recorded', 26.7801, -80.0401, false);
ktHide('destination changed far away, 2 nm off the dock: still recorded', 26.80, -80.00, true);
ktHide('destination changed far away, at the dock with Hide my home off: recorded', 26.7801, -80.0401, true, { hideStart: false });
// The same checks at iPad size (the helm iPad).
SCENARIOS.filter(function (s) { return /^kept (trips|private):/.test(s.name) && s.size === 'phone'; })
  .forEach(function (s) { SCENARIOS.push(Object.assign({}, s, { size: 'ipad' })); });

// ---- The closer track (save a trip as a route, build 3): kept on the phone, never sent ----
// Fixes come quickly here: the 10 s and 20 yards are turned down so a check takes seconds.
function ctDrive(page, n, from, everyMs) {
  var ctx = page.context(), i = 0;
  return (async function () {
    for (; i < n; i++) {
      await ctx.setGeolocation({ latitude: from[0], longitude: from[1] + i * 0.00005, accuracy: 5 });
      await page.waitForTimeout(everyMs || 250);
    }
  })();
}
async function ctReady(page, from) {
  await page.context().grantPermissions(['geolocation'], { origin: new URL(page.url()).origin });
  await page.context().setGeolocation({ latitude: from[0], longitude: from[1], accuracy: 5 });
  await page.reload(); await page.waitForSelector('#live:not([hidden])');
  await page.evaluate(function () { TripRoute.N.EVERY_MS = 100; TripRoute.N.MOVE_NM = 0.0005; });
}
function ctFixes(page) { return page.evaluate(function () { FineTrack.flush(); var d = JSON.parse(localStorage.getItem('cx:beta:finetrack') || 'null'); return d ? d.f : []; }); }
function ctBodies(page) {
  var all = [];
  page.on('request', function (r) { var b = r.postData(); if (b) all.push(b); });
  return all;
}
// A closer track of an hour's run that matches ktTrail: west along 26.90 N, 20 minutes slow half way.
function ctFine(startedAt, lateMin) {
  var f = [], now = Date.now(), t = now - 55 * 60e3, lon = -78.92;
  while (t < now - 5e3) {
    var min = (t - (now - 55 * 60e3)) / 60e3, slow = min >= 20 && min < 40;
    lon -= (slow ? 2 : 22) * 10 / 3600 / 60 / 0.892; t += 10e3;
    if (!lateMin || min >= lateMin) f.push([t, t, 26.9 + (Math.round(min) % 2) * 0.0004, Math.round(lon * 1e5) / 1e5]);
  }
  return { s: startedAt, f: f };
}
// An ended trip, as it is just after the end, with nothing in My Trips yet.
async function ctEnd(page, fine, tripExtra) {
  await page.evaluate(function (a) {
    ['cx:beta:pasttrips', 'cx:beta:pastgone'].forEach(function (k) { localStorage.removeItem(k); });
    localStorage.setItem('cx:beta:trip', JSON.stringify(a.trip)); localStorage.setItem('cx:beta:trail', JSON.stringify(a.trail));
    if (a.fine) localStorage.setItem('cx:beta:finetrack', JSON.stringify(a.fine)); else localStorage.removeItem('cx:beta:finetrack');
  }, { trip: ktTrip(Object.assign({ status: 'ended', endedHow: 'stopped', endedAt: Date.now() - 1000 }, tripExtra || {})), trail: ktTrail(), fine: fine });
}
var CT_OPTS = { noTrip: true, file: 'mytrips.html', waitFor: '#newBtn' };
SCENARIOS.push({ name: 'closer track: recorded on the phone, never sent', size: 'phone',
  opts: { noTrip: true, waitFor: '#live:not([hidden])', seed: { 'cx:beta:trip': ktTrip() } }, run: async function (page) {
  var sent = ctBodies(page);
  await ctReady(page, [26.9, -79.4]);
  await ctDrive(page, 16, [26.9, -79.4]);
  var f = await ctFixes(page);
  ok(f.length >= 8, 'fixes kept: ' + f.length);
  await ktStop(page); await page.waitForTimeout(500);
  var pos = 0; sent.forEach(function (b) { pos += (b.match(/"kind":"pos"/g) || []).length; });
  ok(pos <= 2, 'positions sent: ' + pos);
  ok(!/finetrack|"f":\[\[/.test(sent.join('')), 'the closer track is in a request');
  var past = await ktPast(page);
  ok(past.length === 1 && past[0].type === 'crossing', 'past: ' + JSON.stringify(past.map(function (p) { return p.type; })));
  await page.waitForSelector('#newBtn:not([hidden])', { timeout: 10000 }); await page.click('#newBtn');
  await page.waitForSelector('#ready:not([hidden])', { timeout: 10000 });
  ok(await page.evaluate(function () { return localStorage.getItem('cx:beta:finetrack'); }) === null, 'the working copy is still there after Start a new trip');
} });
SCENARIOS.push({ name: 'closer track: nothing inside Hide my home', size: 'phone',
  opts: { noTrip: true, waitFor: '#live:not([hidden])', seed: { 'cx:beta:homeport': { lat: 26.78, lon: -80.04 }, 'cx:beta:trip': ktTrip({ hideStart: true, endRule: { kind: 'home', lat: 26.78, lon: -80.04, r: 0.2469 } }) } }, run: async function (page) {
  await ctReady(page, [26.7801, -80.0401]);
  await ctDrive(page, 8, [26.7801, -80.0401]);
  var f = await ctFixes(page);
  ok(f.length === 0, 'fixes kept near home: ' + f.length);
  await ctDrive(page, 12, [26.80, -80.00]);      // out past the circle: readings do arrive, and are kept
  ok((await ctFixes(page)).length > 0, 'nothing kept outside the circle either, so this proves nothing');
} });
SCENARIOS.push({ name: 'closer track: written down when the other device ends the trip', size: 'phone',
  opts: { noTrip: true, waitFor: '#live:not([hidden])', seed: { 'cx:beta:trip': ktTrip({ continued: true }) } }, run: async function (page) {
  await page.context().addInitScript(function () { var real = window.setInterval; window.setInterval = function (f, ms) { return real(f, ms === 60e3 ? 5000 : ms); }; });
  await page.route(/workers\.dev\/v1\/read/, function (r) { return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ status: 'stopped', endedAt: Date.now(), items: [] }) }); });
  await ctReady(page, [26.9, -79.4]);
  await ctDrive(page, 12, [26.9, -79.4]);
  await page.waitForSelector('#ended:not([hidden])', { timeout: 10000 });
  var n = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:finetrack')).f.length; });
  ok(n >= 8, 'fixes written down: ' + n);
} });
SCENARIOS.push({ name: 'closer track: a practice run keeps none', size: 'phone',
  opts: { noTrip: true, query: '?practice=1', waitFor: '#live:not([hidden])', seed: { 'cx:beta:trip': rsTrip({ routeId: 'abaco', gateOpened: true, startPoint: { lat: 26.77, lon: -77.33 } }) } }, run: async function (page) {
  await page.waitForTimeout(12000);
  var n = await page.evaluate(function () { return JSON.parse(localStorage.getItem('cx:beta:trail') || '[]').length; });
  ok(n > 0, 'the practice boat never moved, so this proves nothing');
  ok((await ctFixes(page)).length === 0, 'a practice run was kept');
} });
SCENARIOS.push({ name: 'closer track: storage full stops it quietly and sharing goes on', size: 'phone',
  opts: { noTrip: true, waitFor: '#live:not([hidden])', seed: { 'cx:beta:trip': ktTrip() } }, run: async function (page) {
  await page.context().addInitScript(function () {
    var real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'cx:beta:finetrack') throw new Error('QuotaExceededError'); return real.call(this, k, v); };
  });
  await ctReady(page, [26.9, -79.4]);
  await ctDrive(page, 6, [26.9, -79.4]);
  var r = await page.evaluate(function () { return { off: JSON.parse(localStorage.getItem('cx:beta:trip')).fineOff, trail: JSON.parse(localStorage.getItem('cx:beta:trail') || '[]').length }; });
  ok(r.off === true && r.trail > 0, JSON.stringify(r));
} });
SCENARIOS.push({ name: 'closer track: gives way when a family update has no room', size: 'phone',
  opts: { noTrip: true, waitFor: '#live:not([hidden])', seed: { 'cx:beta:trip': ktTrip() } }, run: async function (page) {
  var r = await page.evaluate(function () {
    localStorage.setItem('cx:beta:finetrack', JSON.stringify({ s: 1, f: [[1, 1, 26, -80]] }));
    var real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (localStorage.getItem('cx:beta:finetrack')) throw new Error('QuotaExceededError'); return real.call(this, k, v); };
    Queue.store.set('probe', { a: 1 });
    return { probe: localStorage.getItem('cx:beta:probe'), fine: localStorage.getItem('cx:beta:finetrack') };
  });
  ok(r.probe === '{"a":1}' && r.fine === null, JSON.stringify(r));
} });
SCENARIOS.push({ name: 'closer track: a past trip keeps its type, closer line and slow spot, and View track draws it', size: 'phone', opts: CT_OPTS, run: async function (page) {
  var fine = ctFine(Date.now() - 3600e3), s = fine.s;
  await ctEnd(page, fine, { startedAt: s, type: 'track', hideStart: true });
  await page.reload(); await page.waitForSelector('.pasttrip');
  var p = (await ktPast(page))[0];
  ok(p.type === 'track' && p.hideStart === true && typeof p.fine === 'string', JSON.stringify([p.type, p.hideStart, typeof p.fine]));
  ok(p.spots.length === 1 && /^Slow spot, (19|20|21) min$/.test(p.spots[0].name), 'spots: ' + JSON.stringify(p.spots));
  ok(p.positions === 3 && p.track.length === 3, 'the shared track is kept too');
  var n = await page.evaluate(function () { return MyTrips.lineOf(MyTrips.loadPast()[0]).length; });
  ok(n > 20, 'closer line points: ' + n);
  await page.click('.pasttrip button:has-text("View track")');
  await page.waitForSelector('.pmap .leaflet-overlay-pane path', { state: 'attached' });
  var drawn = await page.evaluate(function () { var m = document.querySelector('.pmap')._map, k = 0; m.eachLayer(function (l) { if (l.getLatLngs) k = Math.max(k, l.getLatLngs().length); }); return k; });
  ok(drawn === n, 'drawn ' + drawn + ' of ' + n);
} });
SCENARIOS.push({ name: 'closer track: half a run recorded uses the shared track', size: 'phone', opts: CT_OPTS, run: async function (page) {
  var fine = ctFine(Date.now() - 3600e3, 25);
  await ctEnd(page, fine, { startedAt: fine.s });
  await page.reload(); await page.waitForSelector('.pasttrip');
  var p = (await ktPast(page))[0];
  ok(p.fine === null && p.spots.length === 0, JSON.stringify([p.fine, p.spots]));
  ok(await page.evaluate(function () { return MyTrips.lineOf(MyTrips.loadPast()[0]).length; }) === 3, 'line is not the shared track');
} });
SCENARIOS.push({ name: 'closer track: no room for it, the past trip still saves', size: 'phone', opts: CT_OPTS, run: async function (page) {
  var fine = ctFine(Date.now() - 3600e3);
  await ctEnd(page, fine, { startedAt: fine.s });
  await page.context().addInitScript(function () {
    var real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'cx:beta:pasttrips' && /"fine":"/.test(v)) throw new Error('QuotaExceededError'); return real.call(this, k, v); };
  });
  await page.reload(); await page.waitForSelector('.pasttrip');
  var p = (await ktPast(page))[0];
  ok(p.fine === null && p.positions === 3, JSON.stringify([p.fine, p.positions]));
} });
SCENARIOS.push({ name: 'closer track: filled in when another page saved the trip first', size: 'phone', opts: CT_OPTS, run: async function (page) {
  var fine = ctFine(Date.now() - 3600e3);
  await ctEnd(page, null, { startedAt: fine.s });
  await page.reload(); await page.waitForSelector('.pasttrip');
  ok((await ktPast(page))[0].fine === null, 'should start without one');
  await page.evaluate(function (f) { localStorage.setItem('cx:beta:finetrack', JSON.stringify(f)); MyTrips.updatePast(MyTrips.loadPast()[0].id, { fuelGal: 80 }); }, fine);
  await page.reload(); await page.waitForSelector('.pasttrip');
  var p = (await ktPast(page))[0];
  ok(typeof p.fine === 'string' && p.fuelGal === 80, JSON.stringify([typeof p.fine, p.fuelGal]));
} });
SCENARIOS.push({ name: 'closer track: a resumed trip gets a line for the whole run', size: 'phone', opts: CT_OPTS, run: async function (page) {
  var fine = ctFine(Date.now() - 3600e3), part = { s: fine.s, f: fine.f.slice(0, 200) };
  await ctEnd(page, part, { startedAt: fine.s, endedAt: Date.now() - 20 * 60e3 });
  await page.evaluate(function () { var t = JSON.parse(localStorage.getItem('cx:beta:trail')); localStorage.setItem('cx:beta:trail', JSON.stringify(t.slice(0, 2))); });
  await page.evaluate(function () { MyTrips.capture(); });
  var a = (await ktPast(page))[0];
  await page.evaluate(function (x) { localStorage.setItem('cx:beta:trip', x.trip); localStorage.setItem('cx:beta:trail', x.trail); localStorage.setItem('cx:beta:finetrack', x.fine); MyTrips.capture(); },
    { trip: JSON.stringify(ktTrip({ status: 'ended', endedHow: 'arrived', endedAt: Date.now(), startedAt: fine.s })), trail: JSON.stringify(ktTrail()), fine: JSON.stringify(fine) });
  var b = (await ktPast(page))[0];
  ok(typeof a.fine === 'string' && typeof b.fine === 'string' && b.fine.length > a.fine.length, JSON.stringify([a.fine && a.fine.length, b.fine && b.fine.length]));
} });
SCENARIOS.push({ name: 'closer track: a deleted past trip stays deleted, with its closer track', size: 'phone', opts: CT_OPTS, run: async function (page) {
  var fine = ctFine(Date.now() - 3600e3);
  await ctEnd(page, fine, { startedAt: fine.s });
  await page.reload(); await page.waitForSelector('.pasttrip');
  await page.click('.pasttrip button:text-is("Delete")'); await page.click('.pasttrip button:has-text("Tap again")');
  ok(await page.evaluate(function () { return localStorage.getItem('cx:beta:finetrack'); }) === null, 'the working copy is still there');
  await page.reload(); await page.waitForTimeout(500);
  ok((await ktPast(page)).length === 0, 'it came back on My Trips');
  await page.goto(page.url().replace('mytrips.html', 'live.html')); await page.waitForSelector('#ended:not([hidden])'); await page.waitForTimeout(500);
  ok((await ktPast(page)).length === 0, 'it came back on Live');
} });
SCENARIOS.filter(function (s) { return /^closer track:/.test(s.name) && s.size === 'phone'; })
  .forEach(function (s) { SCENARIOS.push(Object.assign({}, s, { size: 'ipad' })); });
