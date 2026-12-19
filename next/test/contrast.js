// Contrast and text-size check for the light, dark and night looks (Task 5.1, F11, F16; Night: Batch 6b).
// Local only, like screens.js (GitHub Actions does not run it).
//
// Run once to fetch axe-core outside the repo (never commit node_modules):
//   npm i --prefix /some/scratch/axe axe-core
// then:
//   AXE=/some/scratch/axe/node_modules/axe-core/axe.min.js \
//   LEAFLET_DIR=/path/to/leaflet/dist SHOTS=/some/folder node next/test/contrast.js
//
// What it does, for every page below, once in each look (Light, Dark and Night, chosen in Menu;
// the phone set to light for Light and to dark for the others):
//  * opens the page the way screens.js does (made-up forecast, practice trip, stand-in tracker;
//    nothing leaves this computer);
//  * opens every <details> and every "Show all" list, and the sheet or dialog the page is about;
//  * runs axe-core's color-contrast rule (4.5:1 for text, 3:1 for 24 px, or 18.7 px bold, and up), and works
//    out by itself what axe could not judge (text on a map, in the tide chart, in a sheet);
//  * scans every piece of text that shows for a size under 14 px (the PREVIEW banner may be 13 px bold,
//    the map credit line 12 px);
//  * prints PASS or FAIL per page and look, and exits 1 on any FAIL.
// ONLY=some words runs just the pages whose names contain them.
// SHOTS saves a screenshot of each page and look (the whole page, as checked).
'use strict';
var fs = require('fs');
var path = require('path');
var S = require('./screens.js');

var AXE = process.env.AXE || '';
if (!AXE) { try { AXE = require.resolve('axe-core/axe.min.js'); } catch (e) {} }
if (!AXE || !fs.existsSync(AXE)) {
  console.error('axe-core not found. Run: npm i --prefix /some/scratch/axe axe-core\n' +
    'then AXE=/some/scratch/axe/node_modules/axe-core/axe.min.js node next/test/contrast.js');
  process.exit(2);
}
var SHOTS = process.env.SHOTS || '';
var MIN_PX = 14;

// ---- Fixtures ----
// A US marine warning that overlaps any run (Plan "warnings" box).
var ALERT = [{ properties: { event: 'Small Craft Advisory', onset: new Date(Date.now() - 3600e3).toISOString(),
  ends: new Date(Date.now() + 5 * 86400e3).toISOString(), areaDesc: 'Waters from Jupiter Inlet to Deerfield Beach FL out 20 NM' } }];

function live(opts) { return function (browser, base, look) { opts.look = look; opts.scheme = look === 'light' ? 'light' : 'dark'; return S.openLive(browser, base, 'phone', opts); }; }
function plan(opts) { return function (browser, base, look) { opts.look = look; opts.scheme = look === 'light' ? 'light' : 'dark'; return S.openPlan(browser, base, 'phone', opts); }; }
function other(file, waitFor, extra) {
  return live(Object.assign({ noTrip: true, file: file, waitFor: waitFor || 'body' }, extra || {}));
}
// The tour (Batch 6): move on to card k+1 (one card shows at a time).
function tourTo(k) { return async function (page) { for (var i = 0; i < k; i++) await page.click('#tourNext'); await page.waitForTimeout(300); }; }
var FAMILY = { file: 'family.html', query: '#k=test-family-key', family: true, noTrip: true, waitFor: '#map .leaflet-control-container button' };

// name, open, prep (optional), only (optional: check just this part, for sheets and dialogs).
var PAGES = [
  { name: 'Plan, GO', open: plan({}) },
  { name: 'Plan, Crossable', open: plan({ waveAdd: 2.2 }), prep: needCall('maybe') },
  { name: 'Plan, No-go', open: plan({ waveAdd: 4 }), prep: needCall('no') },
  { name: 'Plan, wave period lowers the call', open: plan({ waveAdd: 1, wavePeriod: 5, prefs: { wavePeriod: true } }), prep: needCall('maybe') },
  { name: 'Plan, marine warning', open: plan({ alerts: ALERT }), prep: async function (page) {
    await page.waitForSelector('#warnings.has', { timeout: 5000 });
  } },
  { name: 'Plan, forecast failed', open: plan({ failForecast: true }) },
  { name: 'Plan, after a trip (ended)', open: plan({ trip: 'ended' }) },
  // The route coloured by leg (Batch 7): the key under the map, in words, in each look's colours.
  { name: 'Plan, route legend (mixed legs)', open: plan({ pointWave: function (pt) { return pt === 3 ? 3.4 : pt === 5 ? 2.1 : 0; } }), only: '#legLegend', prep: async function (page) {
    await page.waitForFunction(function () { var e = document.getElementById('legLegend'); return e && e.checkVisibility() && e.getBoundingClientRect().height > 0; }, null, { timeout: 5000 });
  } },
  // Plan map gestures (RJ, Dec 18): the dim cover's words while one finger drags on the map, and its
  // mouse-wheel words, in each look (held on here without its fade).
  { name: 'Plan, map gesture cover', open: plan({}), only: '#map .mapgest', prep: gestCover('two') },
  { name: 'Plan, map wheel cover', open: plan({}), only: '#map .mapgest', prep: gestCover('wheel') },
  // Radar with its time slider (Batch 10): the bar under the map, on the latest picture and on a forecast one.
  { name: 'Plan, radar bar', open: plan({ radar: {}, tiles: true }), only: '.rbar', prep: radarBar(false) },
  { name: 'Plan, radar bar on a forecast picture', open: plan({ radar: {}, tiles: true }), only: '.rbar', prep: radarBar(true) },
  // Rain ahead (Batch 11): the bar on a forecast hour, with its legend ("Forecast, not radar").
  { name: 'Plan, radar bar on a rain-ahead hour', open: plan({ radar: {}, tiles: true, rain: {} }), only: '.rbar', prep: radarBar('model') },
  { name: 'Plan, radar bar with no radar', open: plan({ radar: { fail: true }, tiles: true }), only: '.rbar', prep: radarBar(false) },
  { name: 'Live Start', open: live({ noTrip: true }), prep: async function (page) {
    await page.click('#adjBtn').catch(function () {}); await page.waitForTimeout(150);
  } },
  { name: 'Live trip', open: live({}) },
  // Batch 9: the Route weather view ("Within your limits" rows; then near and over with tighter limits; then no forecast).
  { name: 'Live trip, Route weather', open: live({ forecast: true }), prep: wxView },
  { name: 'Live trip, Route weather, Crossable and No-go', open: live({ forecast: true, seed: { 'cx:next:setup': { done: true, limits: { seasFt: 2, windKt: 10, noNorthInStream: true } } } }), prep: wxView },
  { name: 'Live trip, Route weather, no forecast', open: live({}), prep: async function (page) {
    await page.click('#vtWx');
    await page.waitForFunction(function () { return /No forecast/.test(document.getElementById('rwFrom').textContent); }, null, { timeout: 8000 });
    await page.waitForTimeout(400);
  } },
  { name: 'Live trip, Trip tools sheet open', open: live({}), only: '#toolsSheet', prep: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(250);
  } },
  { name: 'Live trip, stop dialog', open: live({}), only: '#stopDialog', prep: async function (page) {
    await page.click('#stopBtn'); await page.waitForTimeout(200);
  } },
  { name: 'Live trip, arrival question', open: live({}), only: '#arrDialog', prep: async function (page) {
    await page.click('#stopBtn'); await page.waitForTimeout(100); await page.click('#stopArr'); await page.waitForTimeout(200);
  } },
  { name: 'Live trip, overdue notice', open: live({ overdueInMs: -60e3 }), prep: async function (page) {
    await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 10000 });
  } },
  { name: 'Live trip, no signal', open: live({ noSignal: true }), prep: async function (page) { await page.waitForTimeout(1500); } },
  { name: 'Live trip, hand-over box', open: live({}), prep: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(200);
    await page.click('#contBtn');
    await page.waitForFunction(function () { return /\d{3} \d{3}/.test(document.getElementById('contCode').textContent); }, null, { timeout: 5000 });
    await page.waitForTimeout(500);
  } },
  { name: 'Live trip, Menu panel over the trip', open: live({}), only: '.lp.lp-on .lp-top', prep: async function (page) {
    await page.click('nav.tabbar a[data-tab="menu"], nav.tabbar a[href*="menu"]'); await page.waitForTimeout(600);
  } },
  { name: 'Menu', open: other('menu.html', 'nav.tabbar') },
  { name: 'My Trips', open: other('mytrips.html', 'nav.tabbar') },
  { name: 'Family tab', open: other('family-tab.html', 'nav.tabbar') },
  { name: 'Boat', open: other('boat.html', 'nav.tabbar') },
  { name: 'Settings', open: other('settings.html', 'nav.tabbar') },
  { name: 'Settings, wave period on', open: other('settings.html', '#wavePeriodSw', { seed: { 'cx:next:prefs': { wavePeriod: true } } }) },
  { name: 'Log', open: other('log.html', '#noteText') },
  { name: 'Safety', open: other('safety.html', 'nav.tabbar') },
  { name: 'Customs', open: other('customs.html', 'nav.tabbar') },
  { name: 'Share', open: other('share.html', 'nav.tabbar') },
  { name: 'Float plan', open: other('float-plan.html', 'nav.tabbar', { query: '#captain' }) },
  { name: 'Tour, card 1', open: other('tour.html', '#tourCard h1') },
  { name: 'Tour, card 2', open: other('tour.html', '#tourCard h1'), prep: tourTo(1) },
  { name: 'Tour, card 3', open: other('tour.html', '#tourCard h1'), prep: tourTo(2) },
  { name: 'Tour, card 4', open: other('tour.html', '#tourCard h1'), prep: tourTo(3) },
  { name: 'Tour, card 5', open: other('tour.html', '#tourCard h1'), prep: tourTo(4) },
  // One-time tips (Batch 6): a fresh phone, the tip open, checked on its own.
  { name: 'Plan, tip open', open: plan({ freshTips: true }), only: '.cxtip', prep: async function (page) {
    await page.evaluate(function () { localStorage.removeItem('cx:next:tipsSeen'); });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(function () { return document.querySelectorAll('#days button').length > 1; }, null, { timeout: 10000 });
    await page.evaluate(function () { document.querySelector('#days button:nth-child(2)').click(); });
    await page.waitForSelector('.cxtip', { timeout: 5000 }); await page.waitForTimeout(300);
  } },
  { name: 'Live trip, tip open', open: live({ freshTips: true }), only: '.cxtip', prep: async function (page) {
    await page.waitForSelector('.cxtip', { timeout: 5000 }); await page.waitForTimeout(300);
  } },
  { name: 'Setup welcome', open: other('setup.html', '.ob', { seed: { 'cx:next:setup': { done: false } } }) },
  // Setup as one page (Batch 7b): the page with a friend's values marked, an estimate, and every problem shown.
  { name: 'Setup page', open: other('setup.html', '#obStart', { seed: { 'cx:next:setup': { prefilled: 'friend', boat: { length: '30', cruiseKt: 26, tankGal: 300 } } } }), prep: async function (page) {
    await page.click('#obStart'); await page.waitForSelector('#f_name');
    await page.click('#obEstimate'); await page.click('#obAdd');
    await page.fill('#f_tank', '5000');
    await page.click('#obSave'); await page.waitForTimeout(300);
    if (!(await page.isVisible('#e_name'))) throw new Error('the problems did not show (fixture)');
  } },
  // Describe your boat (Batch 14): the card after Fill, with the filled line, "Check this" marks and the estimate offer.
  { name: 'Setup page, Describe your boat filled', open: other('setup.html', '#obStart', { seed: { 'cx:next:setup': { v: 1, boat: {} } } }), prep: async function (page) {
    await page.click('#obStart'); await page.waitForSelector('#obDescribe');
    await page.fill('#obDescribe', '31 ft Contender, twin 300s, 215 gal, cruise 30 kt, cruise 30');
    await page.click('#obFill'); await page.waitForSelector('#obFillEst');
    await page.$eval('#obDescribeCard', function (e) { e.scrollIntoView({ block: 'start' }); }); await page.waitForTimeout(200);
  } },
  { name: 'Tracking page (family)', open: live(Object.assign({}, FAMILY)) },
  { name: 'Live trip, radar bar', open: live({ radar: {}, tiles: true }), only: '.rbar', prep: radarBar(false) },
  { name: 'Tracking page (family), radar bar', open: live(Object.assign({ radar: {}, tiles: true }, FAMILY)), only: '.rbar', prep: radarBar(false) },
  { name: 'Tracking page (family), radar bar on a rain-ahead hour', open: live(Object.assign({ radar: {}, tiles: true, rain: {} }, FAMILY)), only: '.rbar', prep: radarBar('model') },
  { name: 'Tracking page (family), overdue', open: live(Object.assign({ familyOverdue: true }, FAMILY)), prep: async function (page) {
    await page.waitForFunction(function () { return !document.getElementById('odAlert').hidden; }, null, { timeout: 10000 });
  } },
  // Batch 15: the quiet state ("Estimate was about ...") and the captain turning sharing off (with the call buttons).
  { name: 'Tracking page (family), quiet', open: live(Object.assign({ familyQuiet: true }, FAMILY)) },
  { name: 'Tracking page (family), sharing turned off', open: live(Object.assign({}, FAMILY, { familyStopped: true, waitFor: '#worry:not([hidden])' })) },
  { name: 'Live trip, change destination on the map', open: live({}), only: '#destDialog', prep: async function (page) {
    await page.click('#toolsBtn'); await page.waitForTimeout(200); await page.click('#destBtn'); await page.waitForTimeout(300);
    await page.click('#destMapBtn'); await page.waitForSelector('#destName', { state: 'visible', timeout: 5000 }); await page.waitForTimeout(300);
  } }
];

// Radar on (the button in the map's corner), the bar settled; ahead: the last (forecast) picture.
function radarBar(ahead) {
  return async function (page) {
    await page.locator('#map .tm-radar').scrollIntoViewIfNeeded();
    await page.click('#map .tm-radar');
    await page.waitForFunction(function () {
      var t = document.querySelector('.rbar .rbar-time'), m = document.querySelector('.rbar .rbar-msg');
      return (t && /\u00b7/.test(t.textContent) && t.getBoundingClientRect().height > 0) || (m && m.textContent.trim() && !/Loading/.test(m.textContent) && m.getBoundingClientRect().height > 0);
    }, null, { timeout: 8000 });
    // 'model': wait for the rain-ahead hours (Batch 11), then the last one.
    if (ahead === 'model') await page.waitForFunction(function () { return window.CXRadar && CXRadar._last && CXRadar._last.list.some(function (f) { return f.model; }); }, null, { timeout: 8000 });
    if (ahead) { await page.focus('.rbar input[type=range]'); await page.keyboard.press('End'); }
    await page.$eval('.rbar', function (e) { e.scrollIntoView({ block: 'center' }); });
    await page.waitForTimeout(400);
  };
}

async function wxView(page) {
  await page.click('#vtWx');
  await page.waitForFunction(function () { return document.querySelectorAll('#rwList li .lv').length > 0; }, null, { timeout: 8000 });
  await page.waitForTimeout(400);
}

function gestCover(kind) {
  return async function (page) {
    await page.waitForSelector('#map .mapgest', { state: 'attached', timeout: 8000 });
    await page.$eval('#mapCard', function (e) { e.scrollIntoView({ block: 'start' }); });
    if (kind === 'wheel') {
      var m = await page.$eval('#map', function (e) { var r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 150]; });
      await page.mouse.move(m[0], m[1]); await page.mouse.wheel(0, 40);
    }
    var t = await page.evaluate(function (kind) {
      var g = document.querySelector('#map .mapgest');
      g.style.transition = 'none';
      if (kind !== 'wheel') g.classList.add('show');
      else if (!g.classList.contains('show')) return 'the wheel did not show the cover';
      g.classList.add('show'); g.style.opacity = '1';   // held on (its timer would fade it in 1 s)
      return g.textContent.trim();
    }, kind);
    var want = kind === 'wheel' ? /^Use (ctrl|\u2318) \+ scroll to zoom the map$/ : /^Use two fingers to move the map$/;
    if (!want.test(t)) throw new Error('cover words: ' + t);
  };
}
function needCall(level) {
  return async function (page) {
    var cls = await page.$eval('#call .badge', function (b) { return b.className; });
    if (cls.indexOf(level) < 0) throw new Error('the call is "' + cls + '", wanted ' + level + ' (fixture)');
  };
}

// Open every expander and "Show all" list; then let the whole page show at once
// (the page normally scrolls inside #scroller) so every line is on screen for axe.
async function expand(page, flatten) {
  await page.evaluate(function () {
    document.querySelectorAll('details').forEach(function (d) { d.open = true; });
    Array.prototype.forEach.call(document.querySelectorAll('button'), function (b) {
      if (/^Show all/.test(b.textContent.trim()) && b.offsetParent) b.click();
    });
  });
  await page.waitForTimeout(250);
  if (!flatten) return;
  var h = await page.evaluate(function () {
    document.documentElement.classList.remove('inscroll');
    document.querySelectorAll('nav.tabbar,#thumbBar').forEach(function (b) { b.style.position = 'static'; });
    var sc = document.getElementById('scroller');
    return Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, sc ? sc.scrollHeight + 160 : 0));
  });
  await page.setViewportSize({ width: 390, height: Math.min(h, 12000) });
  await page.waitForTimeout(300);
}

function axeRun(page, only) {
  return page.evaluate(function (only) {
    return axe.run(only ? { include: [only] } : document, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations', 'incomplete'] })
      .then(function (r) {
        function flat(list) {
          var out = [];
          list.forEach(function (v) {
            v.nodes.forEach(function (n) {
              var d = (n.any[0] || n.all[0] || n.none[0] || {}).data || {};
              out.push({ target: n.target.join(' '), html: n.html.slice(0, 110), fg: d.fgColor, bg: d.bgColor, ratio: d.contrastRatio,
                need: d.expectedContrastRatio, size: d.fontSize, weight: d.fontWeight, why: d.messageKey || '' });
            });
          });
          return out;
        }
        return { bad: flat(r.violations), unsure: flat(r.incomplete) };
      });
  }, only || null);
}

// What axe could not judge (text over a map, inside an SVG chart, in a sheet over a dimmed page,
// partly hidden in a sideways-scrolling table): work it out here from the text colour (fill for
// SVG) and the solid backgrounds behind it, and hold it to the same 4.5:1 and 3:1.
function ownCheck(page, targets) {
  return page.evaluate(function (targets) {
    function parse(c) {
      var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null;
      var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat);
      return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
    }
    function over(top, under) { var a = top[3]; return [0, 1, 2].map(function (i) { return top[i] * a + under[i] * (1 - a); }).concat([1]); }
    function lum(c) { var t = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }
    function bgOf(el) {
      var layers = [];
      for (var e = el; e; e = e.parentElement) {
        var c = parse(getComputedStyle(e).backgroundColor);
        if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
      }
      var base = [255, 255, 255, 1];
      if (!layers.length || layers[layers.length - 1][3] < 1) layers.push(base);
      var out = layers.pop();
      while (layers.length) out = over(layers.pop(), out);
      return out;
    }
    var out = [];
    targets.forEach(function (sel) {
      var el; try { el = document.querySelector(sel); } catch (e) { return; }
      if (!el) return;
      var cs = getComputedStyle(el), svg = el instanceof SVGElement;
      var fg = parse(svg ? cs.fill : cs.color); if (!fg) return;
      var bg = bgOf(svg ? el.ownerSVGElement || el : el);
      if (svg && el.getBBox) {   // text drawn on a filled box inside the drawing
        var tb = el.getBBox();
        for (var sib = el.previousElementSibling; sib; sib = sib.previousElementSibling) {
          if (sib.tagName !== 'rect' || !sib.getBBox) continue;
          var rb = sib.getBBox(), fill = parse(getComputedStyle(sib).fill);
          if (fill && rb.x <= tb.x && rb.y <= tb.y && rb.x + rb.width >= tb.x + tb.width && rb.y + rb.height >= tb.y + tb.height) { bg = fill[3] < 1 ? over(fill, bg) : fill; break; }
        }
      }
      if (fg[3] < 1) fg = over(fg, bg);
      var a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      var px = parseFloat(cs.fontSize);
      if (svg && el.getScreenCTM && el.getScreenCTM()) { var m = el.getScreenCTM(); px *= Math.sqrt(m.a * m.a + m.b * m.b); }
      var bold = +cs.fontWeight >= 700, need = (px >= 24 || (px >= 18.66 && bold)) ? 3 : 4.5;
      if (ratio < need - 0.005) out.push({ target: sel, ratio: Math.round(ratio * 100) / 100, need: need, fg: 'rgb(' + fg.slice(0, 3).map(Math.round) + ')', bg: 'rgb(' + bg.slice(0, 3).map(Math.round) + ')', text: el.textContent.trim().slice(0, 50) });
    });
    return out;
  }, targets);
}

function smallText(page, only) {
  return page.evaluate(function (a) {
    var root = a.only ? document.querySelector(a.only) : document.body, out = [];
    if (!root) return [{ text: 'missing ' + a.only, px: 0 }];
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var t = n.textContent.replace(/\s+/g, ' ').trim();
      if (!t) continue;
      var el = n.parentElement;
      if (!el || el.closest('script,style,noscript,title')) continue;
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || !el.getClientRects().length) continue;
      if (el.closest('[hidden]')) continue;
      var box = el.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      var px = parseFloat(cs.fontSize);
      if (el instanceof SVGElement && el.getScreenCTM) { var m = el.getScreenCTM(); if (m) px = px * Math.sqrt(m.a * m.a + m.b * m.b); }
      // The map credit line may be 12 px (it covers the map at 14 px; see app.css).
      if (el.closest('.leaflet-control-attribution')) { if (px < 12 - 0.05) out.push({ text: 'map credit: ' + t.slice(0, 40), px: Math.round(px * 10) / 10 }); continue; }
      var banner = el.closest('.preview');
      if (banner) { if (px < 13 - 0.05 || +cs.fontWeight < 700) out.push({ text: 'PREVIEW banner: ' + t.slice(0, 40), px: Math.round(px * 10) / 10 }); continue; }
      if (px < a.min - 0.05) out.push({ text: t.slice(0, 60), px: Math.round(px * 10) / 10, where: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : '') });
    }
    return out;
  }, { only: only || null, min: MIN_PX });
}


// Fix wave b5 item 4 (WCAG 1.4.11), light look: a field or a button that is not filled with its own
// colour (white on white, white on the pale page) needs an outline at least 3:1 against what is around it.
function outlines(page, only, inputsOnly) {
  return page.evaluate(function (a) {
    var only = a.only, inputsOnly = a.inputsOnly;
    function parse(c) {
      var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null;
      var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat);
      return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
    }
    function over(top, under) { var a = top[3]; return [0, 1, 2].map(function (i) { return top[i] * a + under[i] * (1 - a); }).concat([1]); }
    function lum(c) { var t = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }
    function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function bgOf(el) {
      var layers = [];
      for (var e = el; e; e = e.parentElement) {
        var c = parse(getComputedStyle(e).backgroundColor);
        if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
      }
      if (!layers.length || layers[layers.length - 1][3] < 1) layers.push([255, 255, 255, 1]);
      var out = layers.pop();
      while (layers.length) out = over(layers.pop(), out);
      return out;
    }
    var root = only ? document.querySelector(only) : document.body, out = [];
    if (!root) return out;
    root.querySelectorAll(inputsOnly ? 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select'
      : 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select, button').forEach(function (el) {
      if (!el.checkVisibility() || el.closest('.leaflet-container')) return;
      if (el.matches('.dep.go,.dep.maybe,.dep.no')) return;   // departure tiles: the outline is the call's colour (GO, Crossable, No-go), named in words inside
      var cs = getComputedStyle(el), bw = parseFloat(cs.borderTopWidth) || 0, bc = parse(cs.borderTopColor);
      if (!bw || cs.borderTopStyle === 'none' || !bc || bc[3] === 0) return;   // no outline: a text-style button
      var own = bgOf(el), around = bgOf(el.parentElement);
      if (ratio(own, around) >= 3) return;                                    // filled: its own colour shows the edge
      var edge = bc[3] < 1 ? over(bc, around) : bc, r = Math.min(ratio(edge, around), ratio(edge, own));
      if (r < 3 - 0.005) out.push({ what: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ').join('.') : ''),
        text: (el.textContent || el.placeholder || el.value || '').trim().slice(0, 30), ratio: Math.round(r * 100) / 100, edge: cs.borderTopColor });
    });
    return out;
  }, { only: only || null, inputsOnly: !!inputsOnly });
}

// Batch 15 (WCAG 1.4.11 and 1.4.3, every look): text boxes keep an edge of at least 3:1 against what is
// around them; example text (placeholder) is normal weight and at least 4.5:1 on the box.
function placeholders(page, only) {
  return page.evaluate(function (only) {
    function parse(c) { var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
    function over(top, under) { var a = top[3]; return [0, 1, 2].map(function (i) { return top[i] * a + under[i] * (1 - a); }).concat([1]); }
    function lum(c) { var t = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }
    function bgOf(el) {
      var layers = [];
      for (var e = el; e; e = e.parentElement) { var c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
      if (!layers.length || layers[layers.length - 1][3] < 1) layers.push([255, 255, 255, 1]);
      var out = layers.pop(); while (layers.length) out = over(layers.pop(), out); return out;
    }
    var root = only ? document.querySelector(only) : document.body, out = [], n = 0;
    if (!root) return { bad: out, n: 0 };
    root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(function (el) {
      if (!el.placeholder || el.value || !el.checkVisibility()) return;
      n++;
      var ps = getComputedStyle(el, '::placeholder'), bg = bgOf(el), fg = parse(ps.color);
      fg[3] *= parseFloat(ps.opacity || '1');
      fg = over(fg, bg);
      var a = lum(fg), b = lum(bg), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), w = +ps.fontWeight;
      if (r < 4.5 - 0.005 || w > 400) out.push({ what: el.id || el.className, text: el.placeholder, ratio: Math.round(r * 100) / 100, weight: w });
    });
    return { bad: out, n: n };
  }, only || null);
}
// The map credit line (12 px) at 4.5:1 or more, its own opacity counted (WCAG row 6 of the Dec 18 review).
function creditCheck(page) {
  return page.evaluate(function () {
    function parse(c) { var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
    function over(top, under) { var a = top[3]; return [0, 1, 2].map(function (i) { return top[i] * a + under[i] * (1 - a); }).concat([1]); }
    function lum(c) { var t = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }
    var out = [];
    document.querySelectorAll('.leaflet-control-attribution').forEach(function (att) {
      if (!att.checkVisibility()) return;
      var op = 1; for (var p = att; p; p = p.parentElement) op *= parseFloat(getComputedStyle(p).opacity);
      var bg = parse(getComputedStyle(att).backgroundColor);
      // Whatever map shows through a see-through credit is unknown: count the worst of black and white under it.
      [[0, 0, 0, 1], [255, 255, 255, 1]].forEach(function (under) {
        var b = over([bg[0], bg[1], bg[2], bg[3] * op], under);
        [att].concat(Array.prototype.slice.call(att.querySelectorAll('a'))).forEach(function (el) {
          var fg = parse(getComputedStyle(el).color); fg[3] *= op; fg = over(fg, b);
          var x = lum(fg), y = lum(b), r = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
          if (r < 4.5 - 0.005) out.push({ what: el.tagName.toLowerCase() + ' "' + el.textContent.trim().slice(0, 20) + '"', ratio: Math.round(r * 100) / 100, opacity: op });
        });
      });
    });
    return out;
  });
}

// Review fix (Batch 10): the radar slider's track (a non-text part, WCAG 1.4.11) at least 3:1 against
// the bar behind it, in every look. The track is drawn in the slider's text colour (app.css).
function trackCheck(page) {
  return page.evaluate(function () {
    var r = document.querySelector('.rbar input[type=range]');
    if (!r || !r.checkVisibility()) return null;
    function parse(c) { var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
    function lum(c) { var t = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }
    var bg = null;
    for (var e = r; e && !bg; e = e.parentElement) { var c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] >= 1) bg = c; }
    bg = bg || [255, 255, 255, 1];
    var fg = parse(getComputedStyle(r).color), a = lum(fg), b = lum(bg);
    return { ratio: Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100, fg: getComputedStyle(r).color, bg: 'rgb(' + bg.slice(0, 3) + ')' };
  });
}

async function main() {
  var srv = await S.serve();
  var base = 'http://127.0.0.1:' + srv.address().port;
  var browser = await S.chromium.launch();
  var fails = 0, passes = 0, unsureAll = 0, boxes = 0;
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (var p of PAGES) {
    if (process.env.ONLY && p.name.indexOf(process.env.ONLY) < 0) continue;
    for (var scheme of ['light', 'dark', 'night']) {
      // The tracking page has no Night: it follows the follower's phone (light or dark).
      if (scheme === 'night' && /\(family\)/.test(p.name)) continue;
      var label = p.name + ' [' + scheme + ']', h = null;
      try {
        h = await p.open(browser, base, scheme);
        if (p.prep) await p.prep(h.page);
        await expand(h.page, !p.only);
        await h.page.addScriptTag({ path: AXE });
        var r = await axeRun(h.page, p.only);
        var small = await smallText(h.page, p.only);
        var own = await ownCheck(h.page, r.unsure.map(function (u) { return u.target; }));
        if (SHOTS) await h.page.screenshot({ path: path.join(SHOTS, 'contrast-' + p.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + scheme + '.png'), fullPage: !p.only });
        var probs = [];
        r.bad.forEach(function (b) { probs.push('  contrast ' + b.ratio + ' (needs ' + b.need + ') ' + b.fg + ' on ' + b.bg + ', ' + b.size + ' ' + b.weight + ': ' + b.target + '  ' + b.html); });
        own.forEach(function (o) { probs.push('  contrast ' + o.ratio + ' (needs ' + o.need + ', worked out here) ' + o.fg + ' on ' + o.bg + ': ' + o.target + '  "' + o.text + '"'); });
        small.forEach(function (s) { probs.push('  text ' + s.px + ' px: "' + s.text + '" ' + (s.where || '')); });
        if (p.only === '.rbar') { var tk = await trackCheck(h.page); if (tk && tk.ratio < 3 - 0.005) probs.push('  slider track ' + tk.ratio + ' (needs 3) ' + tk.fg + ' on ' + tk.bg); }
        // Every look: text boxes (Batch 15); Light: every outlined control (fix wave b5).
        (await outlines(h.page, p.only, scheme !== 'light')).forEach(function (o) { probs.push('  outline ' + o.ratio + ' (needs 3) ' + o.edge + ': ' + o.what + ' "' + o.text + '"'); });
        var ph = await placeholders(h.page, p.only);
        ph.bad.forEach(function (o) { probs.push('  example text ' + o.ratio + ' (needs 4.5), weight ' + o.weight + ' (needs 400): ' + o.what + ' "' + o.text + '"'); });
        boxes += ph.n;
        (await creditCheck(h.page)).forEach(function (o) { probs.push('  map credit ' + o.ratio + ' (needs 4.5, opacity ' + o.opacity + '): ' + o.what); });
        unsureAll += r.unsure.length;
        if (probs.length) { fails++; console.log('FAIL ' + label + ': ' + (r.bad.length + own.length) + ' contrast, ' + small.length + ' small text, outlines in the list'); console.log(probs.join('\n')); }
        else { passes++; console.log('PASS ' + label + (r.unsure.length ? ' (axe could not judge ' + r.unsure.length + ': ' + summary(r.unsure) + '; all worked out here)' : '')); }
        if (process.env.VERBOSE && r.unsure.length) r.unsure.forEach(function (u) { console.log('    unsure ' + u.why + ' ' + u.target + ' ' + u.html); });
      } catch (e) {
        fails++; console.log('FAIL ' + label + ': ' + e.message.split('\n')[0]);
      }
      if (h) await h.ctx.close();
    }
  }
  // The Menu switch: Dark on a phone set to light, Light on a phone set to dark, Night on either.
  for (var c of [{ look: 'dark', scheme: 'light', bg: 'rgb(11, 26, 38)' }, { look: 'light', scheme: 'dark', bg: 'rgb(244, 247, 248)' },
    { look: 'night', scheme: 'light', bg: 'rgb(0, 0, 0)' }, { look: 'night', scheme: 'dark', bg: 'rgb(0, 0, 0)' }]) {
    if (process.env.ONLY && 'Menu switch'.indexOf(process.env.ONLY) < 0) continue;
    var hh = await S.openLive(browser, base, 'phone', { noTrip: true, file: 'menu.html', waitFor: 'nav.tabbar', scheme: c.scheme, seed: { 'cx:next:look': c.look } });
    var st = await hh.page.evaluate(function () {
      return { attr: document.documentElement.getAttribute('data-look'), bg: getComputedStyle(document.body).backgroundColor,
        meta: (document.querySelector('meta[name=theme-color]:not([media])') || document.querySelector('meta[name=theme-color]')).content };
    });
    var good = st.attr === c.look && st.bg === c.bg;
    if (good) passes++; else fails++;
    console.log((good ? 'PASS' : 'FAIL') + ' Menu switch "' + c.look + '" on a phone set to ' + c.scheme + ': data-look=' + st.attr + ', page ' + st.bg + ', bar colour ' + st.meta);
    await hh.ctx.close();
  }
  // Fix wave b5 item 1: the float plan always prints dark ink on white, whatever the look.
  for (var pc of [{ name: 'Light', scheme: 'light', look: 'light' }, { name: 'Dark (Menu)', scheme: 'light', look: 'dark' }, { name: 'Night (Menu)', scheme: 'dark', look: 'night' }, { name: 'Auto on a dark phone', scheme: 'dark', look: 'auto' }]) {
    if (process.env.ONLY && 'Float plan print'.indexOf(process.env.ONLY) < 0) continue;
    var hp = await S.openLive(browser, base, 'phone', { noTrip: true, file: 'float-plan.html', query: '#captain', waitFor: 'nav.tabbar', scheme: pc.scheme, look: pc.look });
    await hp.page.emulateMedia({ media: 'print' });
    await hp.page.waitForTimeout(200);
    var pr = await hp.page.evaluate(function () {
      function parse(c) { var m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; var v = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
      function lum(c) { var t = c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]; }
      function onWhite(c) { if (c[3] < 1) c = [0, 1, 2].map(function (i) { return c[i] * c[3] + 255 * (1 - c[3]); }); return 1.05 / (lum(c) + 0.05); }
      var bad = [], count = 0, w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
      while ((n = w.nextNode())) {
        var t = n.textContent.replace(/\s+/g, ' ').trim(), el = n.parentElement;
        if (!t || !el || el.closest('script,style,noscript')) continue;
        if (!el.checkVisibility() || !el.getClientRects().length) continue;
        count++;
        var r = onWhite(parse(getComputedStyle(el).color));
        if (r < 4.5 - 0.005) bad.push({ text: t.slice(0, 40), ratio: Math.round(r * 100) / 100, color: getComputedStyle(el).color });
      }
      var aid = document.querySelector('.nfn'), aidR = aid && aid.checkVisibility() ? onWhite(parse(getComputedStyle(aid).color)) : 0;
      return { bad: bad, count: count, aid: aid ? aid.textContent.trim() : '', aidR: Math.round(aidR * 100) / 100, look: document.documentElement.getAttribute('data-look') };
    });
    if (SHOTS) await hp.page.screenshot({ path: path.join(SHOTS, 'print-float-plan-' + pc.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png'), fullPage: true });
    var pgood = !pr.bad.length && pr.count > 10 && /^Planning aid, not for navigation\./.test(pr.aid) && pr.aidR >= 7;
    if (pgood) passes++; else fails++;
    console.log((pgood ? 'PASS' : 'FAIL') + ' Float plan print, ' + pc.name + ': ' + pr.count + ' text items, ' + pr.bad.length + ' under 4.5:1 on white; Planning aid line ' + pr.aidR + ':1' +
      (pr.bad.length ? '\n' + pr.bad.slice(0, 12).map(function (b) { return '  ' + b.ratio + ' ' + b.color + ' "' + b.text + '"'; }).join('\n') : ''));
    await hp.ctx.close();
  }
  await browser.close();
  srv.close();
  console.log('(example text checked in ' + boxes + ' empty boxes)');
  console.log(passes + ' passed, ' + fails + ' failed' + (unsureAll ? '; axe could not judge ' + unsureAll + ' items (VERBOSE=1 lists them)' : '') + (SHOTS ? '; screenshots in ' + SHOTS : ''));
  process.exit(fails ? 1 : 0);
}
function summary(list) {
  var k = {}; list.forEach(function (u) { k[u.why || 'other'] = (k[u.why || 'other'] || 0) + 1; });
  return Object.keys(k).map(function (x) { return x + ' ' + k[x]; }).join(', ');
}
main();
