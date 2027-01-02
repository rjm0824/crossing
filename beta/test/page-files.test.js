// What beta's pages are allowed to load (Jan 2, 2027). Plain file checks, no browser.
// Run: node --test beta/test/page-files.test.js
'use strict';
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var DIR = path.resolve(__dirname, '..');
var read = function (f) { return fs.readFileSync(path.join(DIR, f), 'utf8'); };
var PAGES = fs.readdirSync(DIR).filter(function (f) { return /\.html$/.test(f); });
var SCRIPTS = fs.readdirSync(path.join(DIR, 'js')).filter(function (f) { return /\.js$/.test(f); });

test('the map library is the official Leaflet 1.9.4, unchanged', function () {
  // Fingerprints (SHA-256) of dist/leaflet.js and dist/leaflet.css in the official package.
  var want = {
    'leaflet.js': '20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',
    'leaflet.css': 'p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='
  };
  Object.keys(want).forEach(function (f) {
    var got = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, 'lib/leaflet-1.9.4', f))).digest('base64');
    assert.strictEqual(got, want[f], f + ' is not the official file');
  });
});

test('no page loads a script or style from another site', function () {
  PAGES.forEach(function (p) {
    var html = read(p);
    (html.match(/<script\b[^>]*\bsrc="[^"]*"/g) || []).concat(html.match(/<link\b[^>]*rel="stylesheet"[^>]*>/g) || []).forEach(function (tag) {
      assert.ok(!/(src|href)="(https?:)?\/\//.test(tag), p + ': ' + tag);
    });
  });
  SCRIPTS.forEach(function (f) { assert.ok(!/cdnjs|unpkg|jsdelivr/.test(read('js/' + f)), 'js/' + f + ' names an outside script host'); });
});

test('every script and style a page names is there', function () {
  PAGES.forEach(function (p) {
    var re = /<(?:script|link)\b[^>]*\b(?:src|href)="((?:js|css|lib)\/[^"?]+)/g, html = read(p), m;
    while ((m = re.exec(html))) assert.ok(fs.existsSync(path.join(DIR, m[1])), p + ' names ' + m[1]);
  });
});

test('the saved copy for no signal includes the map library', function () {
  var sw = read('sw.js');
  ['lib/leaflet-1.9.4/leaflet.css', 'lib/leaflet-1.9.4/leaflet.js'].forEach(function (f) {
    assert.ok(sw.indexOf("'" + f + "'") !== -1, 'sw.js does not list ' + f);
  });
});

// Each page tells the browser to run only script files from this site: nothing
// from elsewhere, and nothing typed into the page. The two test pages are not part
// of the app and carry their own script, so they are left out.
var TEST_PAGES = ['tracker-test.html', 'trip-test.html'];
var LIMIT = "script-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'";
test('every app page limits scripts to this site, before any script loads', function () {
  PAGES.filter(function (p) { return TEST_PAGES.indexOf(p) === -1; }).forEach(function (p) {
    var html = read(p), at = html.indexOf('<meta http-equiv="Content-Security-Policy" content="' + LIMIT + '">');
    assert.ok(at !== -1, p + ' has no script limit');
    assert.ok(at < html.indexOf('<script'), p + ' loads a script before the limit');
  });
});

test('nothing in the app needs what the limit blocks', function () {
  PAGES.filter(function (p) { return TEST_PAGES.indexOf(p) === -1; }).forEach(function (p) {
    var html = read(p);
    assert.ok(!/<script(?![^>]*\bsrc=)/.test(html), p + ' has a script typed into the page');
    assert.ok(!/<[^>]+\son[a-z]+\s*=/.test(html), p + ' has a tap handler typed into the page');
    assert.ok(!/href="javascript:/.test(html), p + ' has a javascript: link');
  });
  SCRIPTS.forEach(function (f) {
    var js = read('js/' + f);
    assert.ok(!/\son(click|change|input|submit|load|error|toggle|focus|blur|key\w+|touch\w+|pointer\w+)=\\?["']/.test(js), 'js/' + f + ' writes a tap handler into a page');
    if (f !== 'tide-stations.js') assert.ok(!/\beval\(|new Function\(/.test(js), 'js/' + f + ' runs text as code');
    assert.ok(!/set(Timeout|Interval)\(\s*["']/.test(js), 'js/' + f + ' runs text as code');
  });
});
