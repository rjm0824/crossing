// Screen checks for the Live page during a trip (local only, not run by GitHub Actions).
// Run:  LEAFLET_DIR=/path/to/leaflet/dist SHOTS=/some/folder node beta/test/screens.js
//  * serves this repo on a free port and opens beta/live.html in Playwright Chromium;
//  * Leaflet comes from LEAFLET_DIR when set (otherwise it is blocked and the map stays blank);
//    map tiles, radar, the tracker and address search are always blocked;
//  * seeds a practice trip that is under way (saved under cx:beta: only);
//  * prints PASS or FAIL for each check and exits 1 on any FAIL;
//  * saves screenshots to SHOTS when set;
//  * ONLY=some words runs just the separate-page checks whose names contain them.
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

// ---- The seeded trip ----
// The fewest fields live.js needs to pick a trip up as under way (a practice run:
// a made-up boat moves along the route and nothing real is sent).
function seedScript(opts) {
  var now = Date.now();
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
  // The stay-awake request is held, as on a recent iPhone or iPad (headless
  // Chromium can't hold one); the lock note is then its calm form.
  var wake = 'try{var fake={released:false,addEventListener:function(){},release:function(){this.released=true;return Promise.resolve();}};' +
    'Object.defineProperty(navigator,"wakeLock",{configurable:true,value:{request:function(){fake.released=false;return Promise.resolve(fake);}}});}catch(e){}';
  return wake + 'try{if(!sessionStorage.getItem("cx:test:seeded")){' +
    'var d=' + JSON.stringify(data) + ';for(var k in d)localStorage.setItem(k,d[k]);' +
    'sessionStorage.setItem("cx:test:seeded","1");}}catch(e){}';
}

async function openLive(browser, base, sizeName, opts) {
  var s = SIZES[sizeName];
  var ctx = await browser.newContext({
    viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale, isMobile: s.w < 700 || sizeName === 'ipad', hasTouch: true,
    serviceWorkers: 'block'
  });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  var codeGiven = false;
  await ctx.route('**/*', function (route) {
    var url = route.request().url();
    // Self-update checks (F10): the site's version.json says what opts.su.v says.
    if (opts && opts.su && /\/beta\/version\.json(\?|$)/.test(url)) {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Cache-Control': 'no-store' }, body: JSON.stringify({ version: opts.su.v }) });
    }
    if (url.indexOf(base) === 0) return route.continue();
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
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(familyAnswer(opts)) });
    }
    if (/workers\.dev\/v1\/read/.test(url) && !(opts && opts.noSignal)) {
      if (opts && opts.pickupAfterCode && codeGiven) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'underway', items: [{ seq: 5, kind: 'waypoint', label: '#pickedup', t: Date.now() }] }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'underway', items: [] }) });
    }
    if (/workers\.dev\/v1\/handover-code/.test(url) && !(opts && opts.noSignal)) {
      codeGiven = true;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: '123456', expiresAt: Date.now() + 600e3 }) });
    }
    if (/workers\.dev\/v1\/start/.test(url) && !(opts && opts.noSignal)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tripKey: 'test-trip-key-2', familyKey: 'test-family-key-2', startedAt: Date.now() }) });
    }
    return route.abort();      // tiles, radar, address search, anything else
  });
  await ctx.addInitScript(seedScript(opts || {}));
  // Self-update checks: short timers through the test hook (the app's own are 5 min and 60 s).
  if (opts && opts.su) await ctx.addInitScript('window.__selfUpdateTest={checkMs:500,idleMs:1500,tickMs:200,saveWaitMs:2000};');
  var page = await ctx.newPage();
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
function familyAnswer(opts) {
  var now = Date.now();
  var late = opts && opts.familyOverdue;     // past the overdue time: the overdue notice shows
  var pts = [{ name: 'Palm Beach Inlet', lat: 26.772, lon: -80.034 }, { name: 'Memory Rock', lat: 26.95, lon: -79.12 }, { name: 'Green Turtle Cay', lat: 26.77, lon: -77.33 }];
  var pos = [[26.80, -79.85], [26.84, -79.70], [26.87, -79.55]].map(function (p, i) { return { seq: i + 1, kind: 'pos', t: now - (3 - i) * 5 * 60e3, lat: p[0], lon: p[1], sog: 22 }; });
  var last = pos[pos.length - 1];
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
    var bs = Array.prototype.map.call(m.querySelectorAll('.leaflet-control-container button'), function (b) {
      var r = b.getBoundingClientRect();
      return {
        text: b.textContent.replace(/\s+/g, ' ').trim(), name: b.getAttribute('aria-label') || b.textContent.trim(),
        pressed: b.hasAttribute('aria-pressed'), h: r.height, w: r.width,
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
    ok(!b.pressed, b.text + ' has aria-pressed');
  });
}
function mapBtn(mapSel, text) { return mapSel + ' .leaflet-control-container button:text-is("' + text + '")'; }
async function btnState(page, mapSel) {
  return page.evaluate(function (mapSel) {
    var b = document.querySelector(mapSel + ' .leaflet-control-container button');
    return { text: b.textContent.replace(/\s+/g, ' ').trim(), name: b.getAttribute('aria-label'), pressed: b.hasAttribute('aria-pressed'), saved: localStorage.getItem('cx:beta:mapSat') };
  }, mapSel);
}
// Tap Satellite: it reads Chart ("Show chart"); tap again: back to Satellite.
// remembered: whether cx:beta:mapSat is saved (captain's phone yes, family page no).
async function checkSatToggle(page, mapSel, remembered) {
  var a = await btnState(page, mapSel);
  ok(a.text === 'Satellite' && a.name === 'Show satellite', 'before: "' + a.text + '" / "' + a.name + '"');
  await page.click(mapBtn(mapSel, 'Satellite')); await page.waitForTimeout(100);
  var b = await btnState(page, mapSel);
  ok(b.text === 'Chart' && b.name === 'Show chart', 'after a tap: "' + b.text + '" / "' + b.name + '"');
  ok(!b.pressed, 'has aria-pressed');
  ok(remembered ? b.saved === '1' : b.saved === null, 'cx:beta:mapSat is ' + b.saved);
  await page.click(mapBtn(mapSel, 'Chart')); await page.waitForTimeout(100);
  var c = await btnState(page, mapSel);
  ok(c.text === 'Satellite' && c.name === 'Show satellite', 'after a second tap: "' + c.text + '" / "' + c.name + '"');
}
// Whole route: the dashed route line is all inside the map.
async function checkWholeRoute(page, mapSel) {
  await page.click(mapBtn(mapSel, 'Whole route')); await page.waitForTimeout(400);
  var r = await page.evaluate(function (mapSel) {
    var m = document.querySelector(mapSel), mr = m.getBoundingClientRect();
    var line = m.querySelector('path[stroke-dasharray="6 6"]');
    if (!line) return null;
    var b = line.getBoundingClientRect();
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
var TRIP_BUTTONS = ['Satellite', 'Find boat', 'Whole route'];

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
function px(n) { return Math.round(n * 10) / 10 + ' px'; }

var FALLBACK = 'On your other device: open Crossing, go to Live, tap "Already tracking on another device? Pick it up", and type this code. Or point its camera at the square.';
var SHEET_ROWS = ['Send "All good" to family', 'I\'ve arrived', 'I\'m fine, add 1 hour', 'Change destination',
  'Send tracking link (text or email)', 'Continue on another device'];

// ---- Checks ----
var ALL = Object.keys(SIZES);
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
    ok(/copied|press and hold/i.test(t), 'said "' + t + '"');
    var r = await rect(page, '#copyResult');
    ok(r.shown, 'not shown');
  } },
  { name: 'Copy tracking link: the button says "Copied \u2713" for 2 seconds', sizes: ['phone'], shot: 'copied', run: async function (page) {
    await page.evaluate(function () { document.getElementById('copyResult').textContent = ''; });
    await page.click('#copyBtn');
    await page.waitForFunction(function () { return document.getElementById('copyResult').textContent.trim(); }, null, { timeout: 5000 });
    var b = await page.$eval('#copyBtn', function (e) { return e.textContent.trim(); });
    var said = await page.$eval('#copyResult', function (e) { return e.textContent.trim(); });
    ok(b === 'Copied \u2713', 'button says "' + b + '" (status line: ' + said + ')');
    // An element shot first: headless Chromium's full-page shot can show the fixed bar's last frame.
    if (SHOTS) { await page.locator('#thumbBar').screenshot({ path: path.join(SHOTS, 'phone-390x844-copied-bar.png') }); await page.screenshot({ path: path.join(SHOTS, 'phone-390x844-copied.png') }); }
    ok(await textLines(page, '#copyBtn') === 1, 'takes more than one line');
    await page.waitForTimeout(2300);
    b = await page.$eval('#copyBtn', function (e) { return e.textContent.trim(); });
    ok(b === 'Copy tracking link', 'button did not come back: "' + b + '"');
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
  { name: 'Live map at its smallest (120 px tall): all three buttons fit inside, in one row', sizes: ['phone', 'small'], run: async function (page) {
    await page.evaluate(function () { document.getElementById('map').style.height = '120px'; });
    await page.waitForTimeout(100);
    if (SHOTS) await page.locator('#map').screenshot({ path: path.join(SHOTS, 'live-map-120px-' + page.viewportSize().width + '.png') });
    var tops = await page.$$eval('#map .tm-btn', function (l) { return l.filter(function (b) { return !b.hidden; }).map(function (b) { return Math.round(b.getBoundingClientRect().top); }); });
    ok(tops.every(function (t) { return Math.abs(t - tops[0]) <= 1; }), 'buttons are not in one row on a 120 px map (tops ' + tops.join(', ') + ')');
    try { await checkMapButtons(page, '#map', TRIP_BUTTONS); }
    finally { await page.evaluate(function () { document.getElementById('map').style.height = ''; window.dispatchEvent(new Event('resize')); }); await page.waitForTimeout(300); }
  } },
  { name: 'Live map: Satellite reads Chart ("Show chart") while on, remembered on this phone', sizes: ['phone'], run: async function (page) {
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
  { name: 'family page map: no + and −; Satellite / Chart (not saved), Find boat, Whole route', size: 'phone', shot: 'family-map',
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
    await checkMapButtons(page, '#map', ['Satellite', 'Whole route']);
    await checkSatToggle(page, '#map', true);
    await checkWholeRoute(page, '#map');
    var d = await page.evaluate(function () { return { drag: map.dragging.enabled(), pinch: map.touchZoom.enabled(), ta: getComputedStyle(document.getElementById('map')).touchAction }; });
    ok(!d.drag, 'one-finger drag moves the map (the page cannot scroll past it)');
    ok(d.pinch, 'two-finger pinch is off');
    ok(d.ta !== 'none', 'touch-action is none: the page cannot scroll over the map');
    var hint = await page.evaluate(function () { var e = document.querySelector('#map .tm-hint'); return e && e.textContent.trim(); });
    ok(hint === 'Use two fingers to move the map', 'hint "' + hint + '"');
    await page.click('#fullBtn'); await page.waitForTimeout(300);
    ok(await page.evaluate(function () { return map.dragging.enabled(); }), 'full screen: one finger does not move the map');
    await page.click('#fullBtn'); await page.waitForTimeout(300);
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
  await page.locator('#fullBtn').scrollIntoViewIfNeeded();
  await page.click('#fullBtn'); await page.waitForTimeout(400);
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

(async function main() {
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
            ['stopDialog', 'arrDialog', 'destDialog'].forEach(function (id) { var e = document.getElementById(id); if (e) e.hidden = true; });
            var sc = document.getElementById('scroller'); if (sc) sc.scrollTop = 0;
            window.scrollTo(0, 0);
          });
        } catch (e) {}
      }
      await h.ctx.close();
    }
    for (var sc of SCENARIOS) {
      if (process.env.ONLY && sc.name.indexOf(process.env.ONLY) < 0) continue;
      var hh;
      try { hh = await openLive(browser, base, sc.size, sc.opts); }
      catch (e) { report(false, sc.name, sc.size, 'page did not open: ' + e.message.split('\n')[0]); continue; }
      try { await sc.run.call(sc, hh.page); report(true, sc.name, sc.size); }
      catch (e) { report(false, sc.name, sc.size, e.message.split('\n')[0]); }
      if (sc.shot) await shot(hh.page, sc.size + '-' + sc.shot);
      await hh.ctx.close();
    }
  } catch (e) {
    fails++; console.log('FAIL the check run stopped: ' + e.message);
  }
  await browser.close();
  srv.close();
  console.log(passes + ' passed, ' + fails + ' failed' + (SHOTS ? '; screenshots in ' + SHOTS : ''));
  process.exit(fails ? 1 : 0);
})();
