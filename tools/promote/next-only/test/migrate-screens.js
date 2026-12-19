// Opens the rebuilt next/ pages on a phone that holds what the OLD next/ saved
// (old-next-data.js), at iPhone (390 px) and iPad sizes, and checks every
// saved thing is read and nothing is lost. Local only (needs Playwright).
// Run:  LEAFLET_DIR=/path/to/leaflet/dist SHOTS=/some/folder node next/test/migrate-screens.js
// Map tiles, radar and the real tracker are blocked; a stand-in tracker
// answers "stored" for every update, and a made-up forecast feeds the Plan page.
'use strict';
var http = require('http');
var fs = require('fs');
var path = require('path');
var oldNextData = require('./old-next-data.js');

function loadPlaywright() {
  try { return require('playwright'); } catch (e) {}
  var roots = ['/opt/node22/lib/node_modules', process.env.NODE_PATH || ''];
  try { roots.push(require('child_process').execSync('npm root -g').toString().trim()); } catch (e) {}
  for (var i = 0; i < roots.length; i++) { try { if (roots[i]) return require(path.join(roots[i], 'playwright')); } catch (e) {} }
  console.error('Playwright not found. Install it (npm i -g playwright) and try again.');
  process.exit(2);
}
var chromium = loadPlaywright().chromium;
// The repo folder: two up from next/test/ (also runs from tools/promote/next-only/test/ with REPO_ROOT set).
var ROOT = process.env.REPO_ROOT ? path.resolve(process.env.REPO_ROOT) : path.resolve(__dirname, '..', '..');
var LEAFLET_DIR = process.env.LEAFLET_DIR || '';
var SHOTS = process.env.SHOTS || '';
var SIZES = { phone: { w: 390, h: 844, scale: 2, mobile: true }, ipad: { w: 820, h: 1180, scale: 1, mobile: true } };

var TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
function serve() {
  return new Promise(function (resolve) {
    var srv = http.createServer(function (req, res) {
      var p = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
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

// ---- A made-up forecast and tides (calm, 5 days, hourly; Eastern time labels) ----
function etDay(ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); }
function fakeOne(kind) {
  var d = etDay(Date.now()).split('-').map(Number), base = Date.UTC(d[0], d[1] - 1, d[2]), T = [];
  for (var i = 0; i < 120; i++) T.push(new Date(base + i * 3600e3).toISOString().slice(0, 16));
  var wave = T.map(function (_, i) { return +(1.4 + 0.4 * Math.sin(i / 7)).toFixed(1); });
  if (kind === 'models') return { utc_offset_seconds: -18000, hourly: { time: T, wave_height_ecmwf_wam025: wave, wave_height_ncep_gfswave016: wave, wave_height_meteofrance_wave: wave } };
  if (kind === 'marine') return { utc_offset_seconds: -18000, hourly: { time: T, wave_height: wave, wave_period: T.map(function () { return 6; }),
    wave_direction: T.map(function () { return 95; }), swell_wave_height: T.map(function () { return 1; }), swell_wave_direction: T.map(function () { return 90; }),
    sea_level_height_msl: T.map(function (_, i) { return +(1.2 * Math.sin(i * 2 * Math.PI / 12.4)).toFixed(2); }), sea_surface_temperature: T.map(function () { return 77; }) } };
  var days = T.map(function (t) { return t.slice(0, 10); }).filter(function (x, i, a) { return a.indexOf(x) === i; });
  return { utc_offset_seconds: -18000, hourly: { time: T, wind_speed_10m: T.map(function () { return 8; }), wind_direction_10m: T.map(function () { return 100; }),
    wind_gusts_10m: T.map(function () { return 12; }), precipitation_probability: T.map(function () { return 10; }), weather_code: T.map(function () { return 1; }),
    temperature_2m: T.map(function () { return 76; }) }, daily: { time: days, sunrise: days.map(function (x) { return x + 'T07:05'; }), sunset: days.map(function (x) { return x + 'T17:32'; }) } };
}
function fakeForecast(url) {
  var u = new URL(url), kind = u.searchParams.get('models') ? 'models' : u.hostname.indexOf('marine') === 0 ? 'marine' : 'wind';
  var n = (u.searchParams.get('latitude') || '').split(',').length, arr = [];
  for (var i = 0; i < n; i++) arr.push(fakeOne(kind));
  return n > 1 ? arr : arr[0];
}
function fakeTides(url) {
  var b = new URL(url).searchParams.get('begin_date') || '20261218', t0 = Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8), 4, 0), out = [];
  for (var i = 0; i < 12; i++) { var t = new Date(t0 + i * 372 * 60e3).toISOString(); out.push({ t: t.slice(0, 10) + ' ' + t.slice(11, 16), v: i % 2 ? '0.2' : '2.6', type: i % 2 ? 'L' : 'H' }); }
  return { predictions: out };
}

var results = [], failed = 0;
function ok(v, msg) { if (!v) throw new Error(msg); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'values differ') + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); }

// One phone: a browser context with the old data saved once (as on RJ's iPad), kept across pages.
async function phone(browser, base, size, seed) {
  var s = SIZES[size];
  var ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale, isMobile: s.mobile, hasTouch: true,
    serviceWorkers: 'block', timezoneId: 'America/New_York', geolocation: { latitude: 26.78, longitude: -79.6, accuracy: 8 }, permissions: ['geolocation'] });
  var sent = [];
  await ctx.route('**/*', function (route) {
    var url = route.request().url();
    if (url.indexOf(base) === 0) return route.continue();
    var fj = function (o) { return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(o) }); };
    if (/^https:\/\/(marine-api|api)\.open-meteo\.com\//.test(url)) return fj(fakeForecast(url));
    if (/^https:\/\/api\.weather\.gov\/alerts/.test(url)) return fj({ features: [] });
    if (/^https:\/\/api\.tidesandcurrents\.noaa\.gov\//.test(url)) return fj(fakeTides(url));
    var m = /cdnjs\.cloudflare\.com\/.*\/(leaflet\.min\.(js|css))(\?|$)/.exec(url);
    if (m && LEAFLET_DIR) return route.fulfill({ path: path.join(LEAFLET_DIR, m[1].replace('.min', '')), contentType: m[2] === 'js' ? 'text/javascript' : 'text/css' });
    if (/workers\.dev\/v1\/add/.test(url)) {
      var body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch (e) {}
      (body.items || []).forEach(function (it) { sent.push(it); });
      return fj({ results: (body.items || []).map(function (it) { return { id: it.id, r: 'stored' }; }) });
    }
    if (/workers\.dev\/v1\/read/.test(url)) return fj({ status: 'underway', items: [] });
    return route.abort();
  });
  // Saved once, before the first page opens (later pages see what the app itself saved).
  await ctx.addInitScript('try{if(!localStorage.getItem("cx:test:seeded")){var d=' + JSON.stringify(seed) +
    ';for(var k in d)localStorage.setItem(k,d[k]);localStorage.setItem("cx:test:seeded","1");}}catch(e){}');
  var page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  var errors = [];
  page.on('pageerror', function (e) { errors.push(e.message); });
  return { ctx: ctx, page: page, errors: errors, sent: sent };
}
async function open(p, base, file) {
  await p.page.goto(base + '/next/' + file, { waitUntil: 'load' });
  await p.page.waitForTimeout(900);
}
function saved(p) { return p.page.evaluate(function () { var o = {}; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; }); }
async function snap(p, name) { if (SHOTS) await p.page.screenshot({ path: path.join(SHOTS, 'migrate-' + name + '.png'), fullPage: false }); }

async function run(name, fn) {
  try { await fn(); results.push('PASS  ' + name); }
  catch (e) { failed++; results.push('FAIL  ' + name + ': ' + (e && e.message || e)); }
  console.log(results[results.length - 1]);
}

(async function () {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  var srv = await serve(), base = 'http://127.0.0.1:' + srv.address().port;
  var browser = await chromium.launch();
  try {
    for (var size of Object.keys(SIZES)) {
      // ---------- An ended trip, settings, boat, safety, log, Plan day (the usual case) ----------
      var now = Date.now(), seed = oldNextData(now);
      var tomorrow = etDay(now + 86400e3);
      seed.crossDay = tomorrow;                                  // a day still on the Plan page's list
      seed.crossDep = JSON.stringify({ day: tomorrow, ms: now + 86400e3, home: true, actual: false });
      var p = await phone(browser, base, size, seed);

      await run(size + ': first open (Menu) moves the old data once and loses nothing', async function () {
        await open(p, base, 'menu.html');
        var s = await saved(p);
        Object.keys(seed).forEach(function (k) { eq(s[k], seed[k], k + ' changed or lost'); });
        eq(s['cx:next:migrated'], '1', 'done mark');
        var setup = JSON.parse(s['cx:next:setup']);
        eq(setup.boat.name, "Goof n' Off", 'setup boat name'); eq(setup.boat.marina, 'North Palm Beach', 'setup marina');
        eq(s['cx:next:startedHere'], 'true', 'startedHere');
        ok(await p.page.isVisible('#previewBar'), 'PREVIEW banner shows');
        ok(/PREVIEW · test copy/.test(await p.page.textContent('#previewBar')), 'banner text');
        await snap(p, size + '-menu');
      });
      await run(size + ': My Boat shows the old boat', async function () {
        await open(p, base, 'boat.html');
        eq(await p.page.inputValue('#b_name'), "Goof n' Off", 'boat name');
        eq(await p.page.inputValue('#b_make'), 'Center console 39', 'make');
        eq(await p.page.inputValue('#b_length'), '39', 'length');
        eq(await p.page.inputValue('#b_engines'), 'Twin 300 hp outboards', 'engines');
        eq(await p.page.inputValue('#b_colour'), 'White with a blue stripe', 'colour');
        await snap(p, size + '-boat');
      });
      await run(size + ': Safety checklist keeps its ticks', async function () {
        await open(p, base, 'safety.html');
        var ticked = await p.page.$$eval('#safetyList input[type=checkbox]', function (els) { return els.filter(function (e) { return e.checked; }).length; });
        eq(ticked, 3, 'ticked items');
        ok(/^3 of /.test(await p.page.textContent('#safetyCount')), 'count line: ' + await p.page.textContent('#safetyCount'));
      });
      await run(size + ': Crossing log keeps its notes', async function () {
        await open(p, base, 'log.html');
        var t = await p.page.textContent('#logList');
        ok(/Left the dock/.test(t) && /Seas 2 ft, light east wind/.test(t) && /Arrived/.test(t), 'log entries: ' + t.slice(0, 200));
      });
      await run(size + ': Settings keep the tracking choices', async function () {
        await open(p, base, 'settings.html');
        var on = await p.page.$$eval('#prefsBox button[aria-checked=true]', function (els) { return els.map(function (e) { return e.textContent; }); });
        // The tracking interval is hidden since Batch 15 (its value is still saved); the other two show as picked.
        eq(on.filter(function (t) { return t !== '10 min'; }).join(','), '2 hours,On', 'chosen settings');
        var s = await saved(p);
        ok(/"intervalMin":10/.test(s['cx:next:prefs'] || ''), 'the saved interval is kept: ' + s['cx:next:prefs']);
      });
      await run(size + ': Live shows the ended trip and My Trips gets it as a past trip', async function () {
        await open(p, base, 'live.html');
        ok(/trip=home/.test(p.page.url()), 'opened the trip home direction: ' + p.page.url());
        ok(await p.page.isVisible('#ended'), 'Ended screen');
        var s = await saved(p);
        eq(s['cx:next:trip'], seed['cx:next:trip'], 'ended trip unchanged');
        var past = JSON.parse(s['cx:next:pasttrips'] || '[]');
        eq(past.length, 1, 'past trips');
        eq(past[0].positions, 60, 'positions in the past trip'); eq(past[0].home, true, 'direction');
        await open(p, base, 'mytrips.html');
        ok((await p.page.textContent('#past')).trim().length > 0, 'My Trips lists the past trip');
        await snap(p, size + '-mytrips');
      });
      await run(size + ': Plan page keeps the picked day, departure and checklist names', async function () {
        await open(p, base, 'index.html?trip=home#captain');
        await p.page.waitForSelector('#bestDays .bestday', { timeout: 10000 });
        var on = await p.page.$$eval('#bestDays .bestday', function (els) { return els.map(function (e) { return e.classList.contains('on'); }).indexOf(true); });
        eq(on, 1, 'tomorrow (the saved crossDay) is picked');
        ok(await p.page.isVisible('#goday'), 'go-day checklist shows');
        var s = await saved(p);
        eq(s.crossDay, seed.crossDay, 'crossDay'); eq(s.crossDep, seed.crossDep, 'crossDep'); eq(s['goday-ticks'], seed['goday-ticks'], 'old go-day ticks kept');
        var other = new RegExp('^cx:' + 'be' + 'ta:'); // built in pieces so the promote script's renaming leaves it alone
        ok(!Object.keys(s).some(function (k) { return other.test(k); }), 'nothing saved under the test copy\'s names');
        eq(await p.page.textContent('#boatTitle'), "Goof n' Off", 'boat name on Plan');
        await snap(p, size + '-plan');
      });
      await run(size + ': no page errors', async function () { eq(p.errors.join(' | '), '', 'page errors'); });
      await p.ctx.close();

      // ---------- A trip UNDERWAY when the update lands (the helm iPad) ----------
      now = Date.now(); seed = oldNextData(now, { underway: true });
      var u = await phone(browser, base, size, seed);
      await run(size + ': an underway trip keeps tracking on the first load after the update', async function () {
        await open(u, base, 'live.html?trip=home');
        await u.page.waitForSelector('#live:not([hidden])', { timeout: 10000 });
        ok(!(await u.page.isVisible('#ready')), 'Ready screen shown instead of the trip');
        await u.page.waitForTimeout(6000);
        var s = await saved(u);
        var trip = JSON.parse(s['cx:next:trip']);
        eq(trip.status, 'underway', 'trip status'); eq(trip.tripKey, 'old-trip-key-0001', 'same trip');
        var trail = JSON.parse(s['cx:next:trail']);
        ok(trail.length >= 61, 'a new position was added to the old trail (' + trail.length + ')');
        eq(JSON.stringify(trail.slice(0, 60)), seed['cx:next:trail'], 'old trail kept');
        var oldItem = JSON.parse(seed['cx:next:queue'])[0];
        ok(u.sent.some(function (it) { return it.id === oldItem.id; }), 'the position waiting in the old queue was sent');
        ok(u.sent.some(function (it) { return it.kind === 'pos' && it.id !== oldItem.id; }), 'a new position was sent');
        eq(JSON.parse(s['cx:next:queue'] || '[]').length, 0, 'queue empties');
        eq(s['cx:next:invite'], seed['cx:next:invite'], 'invite kept');
        eq(s['cx:next:homeport'], seed['cx:next:homeport'], 'home port kept');
        await snap(u, size + '-live-underway');
      });
      await run(size + ': underway trip, no page errors', async function () { eq(u.errors.join(' | '), '', 'page errors'); });
      await u.ctx.close();
    }
  } finally {
    await browser.close(); srv.close();
  }
  console.log(failed ? failed + ' migration screen check(s) FAILED' : 'All ' + results.length + ' migration screen checks passed.');
  process.exit(failed ? 1 : 0);
})();
