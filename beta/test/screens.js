// Screen checks for the Live page during a trip and for the Plan page (local only, not run by GitHub Actions).
// Run:  LEAFLET_DIR=/path/to/leaflet/dist SHOTS=/some/folder node beta/test/screens.js
//  * serves this repo on a free port and opens beta/live.html in Playwright Chromium;
//  * Leaflet comes from LEAFLET_DIR when set (otherwise it is blocked and the map stays blank);
//    map tiles, radar, the tracker and address search are always blocked;
//  * seeds a practice trip that is under way (saved under cx:beta: only);
//  * prints PASS or FAIL for each check and exits 1 on any FAIL;
//  * saves screenshots to SHOTS when set;
//  * then opens beta/index.html#captain with a made-up forecast, tides and no warnings
//    (Open-Meteo, NOAA and api.weather.gov are answered here) and checks the Plan order (F5).
//    ONLY_LIVE=1 skips the Plan checks.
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
  var page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  var errors = [];
  page.on('pageerror', function (e) { errors.push(e.message); });
  await page.goto(base + '/beta/' + ((opts && opts.file) || 'live.html') + ((opts && opts.query) || ''), { waitUntil: 'load' });
  if (!(opts && (opts.noTrip || opts.file))) await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
  await page.waitForSelector('nav.tabbar', { timeout: 10000 });
  await page.waitForTimeout(600);
  return { ctx: ctx, page: page, errors: errors };
}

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
    await page.evaluate(function () { window.scrollTo(0, 0); });
    await page.waitForTimeout(150);
    var r = await bars(page), st = await rect(page, '#statsCard'), tb = await rect(page, '#toolsBtn');
    ok(st.bottom <= r.thumb.top, 'numbers end ' + px(st.bottom - r.thumb.top) + ' below the thumb bar');
    ok(tb.bottom <= r.thumb.top, 'Trip tools ends ' + px(tb.bottom - r.thumb.top) + ' below the thumb bar');
    var m = await rect(page, '#map');
    ok(m.height >= 120, 'map only ' + px(m.height) + ' tall');
  } },
  { name: 'Planning aid line scrolls fully above the bars', sizes: ALL, run: async function (page) {
    await page.evaluate(function () { window.scrollTo(0, document.documentElement.scrollHeight); });
    await page.waitForTimeout(200);
    var r = await bars(page), n = await rect(page, '.nfn');
    ok(n.bottom <= r.thumb.top + 0.5, 'Planning aid line ends ' + px(n.bottom - r.thumb.top) + ' under the thumb bar');
    await page.evaluate(function () { window.scrollTo(0, 0); });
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
  } }
];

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
function fakeOne(kind, models) {
  var T = fakeHours(), w = function (i) { return Math.sin(i / 7); };
  var wave = T.map(function (_, i) { return +(1.4 + 0.4 * w(i)).toFixed(1); });
  if (models) {   // the three wave models: the US one runs 1.5 ft higher, so they differ by more than 1 ft
    return { utc_offset_seconds: -18000, hourly: { time: T, wave_height_ecmwf_wam025: wave,
      wave_height_ncep_gfswave016: wave.map(function (v) { return +(v + 1.5).toFixed(1); }),
      wave_height_meteofrance_wave: wave.map(function (v) { return +(v + 0.2).toFixed(1); }) } };
  }
  if (kind === 'marine') return { utc_offset_seconds: -18000, hourly: { time: T,
    wave_height: wave, wave_period: T.map(function () { return 6; }), wave_direction: T.map(function () { return 95; }),
    swell_wave_height: T.map(function () { return 1; }), swell_wave_direction: T.map(function () { return 90; }),
    sea_level_height_msl: T.map(function (_, i) { return +(1.2 * Math.sin(i * 2 * Math.PI / 12.4)).toFixed(2); }),
    sea_surface_temperature: T.map(function () { return 77; }) } };
  var days = T.map(function (t) { return t.slice(0, 10); }).filter(function (d, i, a) { return a.indexOf(d) === i; });
  return { utc_offset_seconds: -18000, hourly: { time: T, wind_speed_10m: T.map(function (_, i) { return Math.round(8 + 3 * w(i)); }),
    wind_direction_10m: T.map(function () { return 100; }), wind_gusts_10m: T.map(function (_, i) { return Math.round(12 + 3 * w(i)); }),
    precipitation_probability: T.map(function () { return 10; }), weather_code: T.map(function () { return 1; }), temperature_2m: T.map(function () { return 76; }) },
    daily: { time: days, sunrise: days.map(function (d) { return d + 'T07:05'; }), sunset: days.map(function (d) { return d + 'T17:32'; }) } };
}
function fakeForecast(url) {
  var u = new URL(url), kind = u.hostname.indexOf('marine') === 0 ? 'marine' : 'wind';
  var n = (u.searchParams.get('latitude') || '').split(',').length, models = !!u.searchParams.get('models');
  var arr = []; for (var i = 0; i < n; i++) arr.push(fakeOne(kind, models));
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
      limits: { seasFt: 4, windKt: 15, noNorthInStream: true }, route: { id: 'abaco' }, followers: [] }),
    'cx:beta:setupOffered': String(now)
  };
  if (opts.trip === 'ended') data['cx:beta:trip'] = JSON.stringify({ tripKey: 'old-trip', familyKey: 'old-family', dir: 'over',
    startedAt: now - 8 * 3600e3, status: 'ended', endedAt: now - 2 * 3600e3, endedHow: 'arrived', boat: 'My boat' });
  return 'try{if(!sessionStorage.getItem("cx:test:seeded")){var d=' + JSON.stringify(data) +
    ';for(var k in d)localStorage.setItem(k,d[k]);sessionStorage.setItem("cx:test:seeded","1");}}catch(e){}';
}
async function openPlan(browser, base, sizeName, opts) {
  opts = opts || {};
  var s = SIZES[sizeName], state = { fail: !!opts.failForecast };
  var ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale,
    isMobile: s.w < 700 || sizeName === 'ipad', hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/New_York' });
  await ctx.route('**/*', function (route) {
    var url = route.request().url();
    if (url.indexOf(base) === 0) return route.continue();
    var m = /cdnjs\.cloudflare\.com\/.*\/(leaflet\.min\.(js|css))(\?|$)/.exec(url);
    if (m && LEAFLET_DIR) return route.fulfill({ path: path.join(LEAFLET_DIR, m[1].replace('.min', '')), contentType: m[2] === 'js' ? 'text/javascript' : 'text/css' });
    var json = function (o) { return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(o) }); };
    if (/^https:\/\/(marine-api|api)\.open-meteo\.com\//.test(url)) return state.fail ? route.abort() : json(fakeForecast(url));
    if (/^https:\/\/api\.weather\.gov\/alerts/.test(url)) return json({ features: [] });
    if (/^https:\/\/api\.tidesandcurrents\.noaa\.gov\//.test(url)) return json(opts.noTides ? { predictions: [] } : fakeTides(url));
    return route.abort();      // tiles, radar, anything else
  });
  await ctx.addInitScript(planSeed(opts));
  if (opts.clockEt != null) await ctx.clock.setFixedTime(etAt(opts.clockEt));   // the page's clock, Eastern time today
  var page = await ctx.newPage();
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
  { name: 'Radar, Fit route and Full screen sit under the map', run: async function (page) {
    var m = await rect(page, '#map');
    for (var id of ['#radarBtn', '#fitBtn', '#fullBtn']) {
      var r = await rect(page, id);
      ok(r && r.shown && r.top >= m.bottom - 1, id + ' not under the map');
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
  { name: 'no script errors on the Plan page', run: async function (page, size, h) {
    ok(!h.errors.length, h.errors.join(' | '));
  } }
];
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
  { name: 'Plan: on the plain link (no Get ready row) the first visible More detail row has no top border, later rows do', size: 'phone', opts: { hash: '' }, run: async function (h) {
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
  } }
];

async function runPlan(browser, base, report, shot) {
  for (var sizeName of ['phone', 'ipad']) {
    for (var trip of ['fresh', 'ended']) {
      var h = await openPlan(browser, base, sizeName, { trip: trip });
      var s = SIZES[sizeName], tag = 'plan-' + trip + '-' + sizeName + '-' + s.w + 'x' + s.h;
      if (SHOTS) await h.page.screenshot({ path: path.join(SHOTS, tag + '-full.png'), fullPage: true });
      await shot(h.page, tag + '-top');
      for (var c of PLAN_CHECKS) {
        try { await c.run(h.page, sizeName, h); report(true, c.name, sizeName + ', ' + trip); }
        catch (e) { report(false, c.name, sizeName + ', ' + trip, e.message.split('\n')[0]); }
        try { await h.page.evaluate(function () { document.querySelectorAll('details[open]').forEach(function (d) { d.open = false; }); window.scrollTo(0, 0); }); } catch (e) {}
      }
      await h.ctx.close();
    }
  }
  for (var sc of PLAN_SCENARIOS) {
    var hh = await openPlan(browser, base, sc.size, sc.opts);
    try { await sc.run(hh); report(true, sc.name, sc.size); }
    catch (e) { report(false, sc.name, sc.size, e.message.split('\n')[0]); }
    if (SHOTS && sc.shot) await hh.page.screenshot({ path: path.join(SHOTS, sc.size + '-' + sc.shot + '.png'), fullPage: true });
    await hh.ctx.close();
  }
}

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
    for (var sizeName of Object.keys(SIZES)) {
      var h = await openLive(browser, base, sizeName);
      var page = h.page;
      var s = SIZES[sizeName], tag = sizeName + '-' + s.w + 'x' + s.h;
      await shot(page, tag + '-top');
      if (SHOTS) {
        await page.evaluate(function () { window.scrollTo(0, document.documentElement.scrollHeight); });
        await page.waitForTimeout(200);
        await shot(page, tag + '-bottom');
        await page.evaluate(function () { window.scrollTo(0, 0); });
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
            window.scrollTo(0, 0);
          });
        } catch (e) {}
      }
      await h.ctx.close();
    }
    for (var sc of SCENARIOS) {
      var hh = await openLive(browser, base, sc.size, sc.opts);
      try { await sc.run(hh.page); report(true, sc.name, sc.size); }
      catch (e) { report(false, sc.name, sc.size, e.message.split('\n')[0]); }
      if (sc.shot) await shot(hh.page, sc.size + '-' + sc.shot);
      await hh.ctx.close();
    }
    if (!process.env.ONLY_LIVE) await runPlan(browser, base, report, shot);
  } catch (e) {
    fails++; console.log('FAIL the check run stopped: ' + e.message);
  }
  await browser.close();
  srv.close();
  console.log(passes + ' passed, ' + fails + ' failed' + (SHOTS ? '; screenshots in ' + SHOTS : ''));
  process.exit(fails ? 1 : 0);
})();
