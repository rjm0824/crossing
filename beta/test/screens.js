// Screen checks for the Live page during a trip (local only, not run by GitHub Actions).
// Run:  LEAFLET_DIR=/path/to/leaflet/dist SHOTS=/some/folder node beta/test/screens.js
//  * serves this repo on a free port and opens beta/live.html in Playwright Chromium;
//  * Leaflet comes from LEAFLET_DIR when set (otherwise it is blocked and the map stays blank);
//    map tiles, radar, the tracker and address search are always blocked;
//  * seeds a practice trip that is under way (saved under cx:beta: only);
//  * prints PASS or FAIL for each check and exits 1 on any FAIL;
//  * saves screenshots to SHOTS when set.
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
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'underway', items: [] }) });
    }
    if (/workers\.dev\/v1\/handover-code/.test(url) && !(opts && opts.noSignal)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: '123456', expiresAt: Date.now() + 600e3 }) });
    }
    return route.abort();      // tiles, radar, address search, anything else
  });
  await ctx.addInitScript(seedScript(opts || {}));
  var page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  var errors = [];
  page.on('pageerror', function (e) { errors.push(e.message); });
  await page.goto(base + '/beta/live.html', { waitUntil: 'load' });
  await page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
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
    ok(/Already tracking on another device\? Pick it up/.test(t) && /Trip tools|Stop sharing/.test(t) || /Already tracking on another device\? Pick it up/.test(t), 'fallback line missing');
  }, after: async function (page) { await page.evaluate(function () { document.getElementById('contBox').hidden = true; document.getElementById('contBtn').hidden = false; }); } },
  { name: 'no script errors on the page', sizes: ALL, run: async function (page, size, h) {
    ok(h.errors.length === 0, h.errors.join(' / '));
  } }
];

// A separate page load: the overdue time passes while the sheet is open.
var SCENARIOS = [
  { name: 'an overdue notice closes an open sheet', size: 'phone', opts: { overdueInMs: 4000 }, run: async function (page) {
    ok(await page.$eval('#odAlert', function (e) { return e.hidden; }), 'overdue notice already showing');
    await page.click('#toolsBtn'); await page.waitForTimeout(150);
    ok(await page.$eval('#toolsSheet', function (d) { return d.open; }), 'sheet did not open');
    await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 10000 });
    await page.waitForTimeout(150);
    ok(!(await page.$eval('#toolsSheet', function (d) { return d.open; })), 'sheet still open over the overdue notice');
    var r = await rect(page, '#odAlert');
    ok(r.top < (await rect(page, '#map')).top, 'overdue notice not above the map');
  }, shot: 'overdue' }
];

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
  } catch (e) {
    fails++; console.log('FAIL the check run stopped: ' + e.message);
  }
  await browser.close();
  srv.close();
  console.log(passes + ' passed, ' + fails + ' failed' + (SHOTS ? '; screenshots in ' + SHOTS : ''));
  process.exit(fails ? 1 : 0);
})();
