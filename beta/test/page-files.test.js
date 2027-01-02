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
