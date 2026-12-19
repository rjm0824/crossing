// ---------- Describe your boat: one typed line fills Setup's boxes (Batch 14) ----------
// RJ, Dec 18 ("Option A" of the AI helper review): no AI. A small reader that
// runs in the page: no key, no network, no cost, works with no signal.
// "31 ft Contender, twin 300s, 215 gal, cruise 30 kt" gives Length 31,
// Engines "twin 300s", Fuel tank 215 and Cruise speed 30.
// Rules: copy only what the captain typed, never guess.
// - A number counts only next to its unit (ft, kt, gal, gph; mph is turned
//   into knots and said so). "cruise 30" with no unit is left for the captain.
// - The same ranges as the boxes (SetupForm.NUMS); outside them: left empty.
// - Two different values for one box: left empty, never picked between.
// - The boat's name only when the text says "named X", "called X" or "X" in
//   quotes. A capitalised word next to the length (e.g. "Contender") is likely
//   the make: it is mentioned, never put in Boat name.
// - Wave and wind limits, beam, draft and top speed are not boat boxes.
// Returns { name, lengthFt, cruiseKt, tankGal, burnGph, type, engines, make,
//   unused[] (what was not used, with why), notes[] (plain sentences to show) }.
// No page code here (Node checks: next/test/trip.test.js).
var DescribeBoat = (function () {
  'use strict';
  var SF = typeof SetupForm !== 'undefined' ? SetupForm : require('./setup-form.js');
  var MAX = 300;
  var MPH_KT = 0.868976;

  var BRAND = '(?:yamaha|mercury|merc|mercruiser|verado|suzuki|evinrude|honda|volvo|cummins|caterpillar|cat|yanmar|johnson|tohatsu|detroit)';
  var KIND = '(?:outboards?|inboards?|diesels?|engines?|motors?|sterndrives?|i\\/?os?)';
  var COUNT = '(?:single|twin|triple|quad|dual|two|three|four)';
  var ENGINES = [
    // twin 300s, single 250, triple 350 Yamahas, Twin 300 hp outboards, twin Yamaha 300s
    new RegExp('\\b' + COUNT + '\\s+(?:' + BRAND + 's?\\s+)?\\d{2,4}\\s*(?:s\\b|hp\\b|horsepower\\b)?(?:\\s*' + BRAND + 's?\\b)?(?:\\s+' + KIND + '\\b)?', 'i'),
    // 2x 300 Mercury, 2 x 300
    new RegExp('\\b[1-4]\\s*x\\s*\\d{2,4}\\s*(?:s\\b|hp\\b)?(?:\\s*' + BRAND + 's?\\b)?(?:\\s+' + KIND + '\\b)?', 'i'),
    // twin diesels, single Yamaha
    new RegExp('\\b' + COUNT + '\\s+(?:' + BRAND + 's?\\s+)?(?:' + KIND + '|' + BRAND + 's?)\\b', 'i'),
    // 300 hp Mercury
    new RegExp('\\b\\d{2,4}\\s*hp\\b(?:\\s*' + BRAND + 's?\\b)?(?:\\s+' + KIND + '\\b)?', 'i')
  ];
  // Longest first, so "express cruiser" wins over "express".
  // Batch 12b: the catamaran chips first, so "sailing cat" isn't read as a plain catamaran.
  var TYPES = ['sailing catamaran', 'power catamaran', 'sailing cat', 'sail cat', 'center console', 'centre console', 'dual console', 'bay boat', 'deck boat', 'jon boat', 'pontoon', 'bowrider', 'walk-around', 'walkaround',
    'cuddy cabin', 'cuddy', 'express cruiser', 'cabin cruiser', 'express', 'sportfisherman', 'sportfisher', 'sport fish', 'sportfish', 'convertible',
    'trawler', 'sail boat', 'sailboat', 'catamaran', 'power cat', 'trimaran', 'motor yacht', 'yacht', 'flybridge', 'skiff', 'downeast'];
  var TYPE_RE = new RegExp('\\b(' + TYPES.map(function (w) { return w.replace(/[- ]/g, '[- ]?'); }).join('|') + ')\\b', 'gi');

  var NUM = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d{1,2}(?!\\d))?)';
  // Order matters: "gal per hour" before "gal", "mph" before "m".
  var UNIT = '(gph|g\\/h|gal(?:lon)?s?\\s*\\/\\s*h(?:r|our)?|gal(?:lon)?s?\\s+(?:per|an|a|every)\\s+h(?:ou)?r|' +
    'mph|miles?\\s+(?:per|an|a)\\s+hour|knots?|kts?|kn|' +
    'lit(?:er|re)s?|ltrs?|l|gal(?:lon)?s?|g|footer|foot|feet|ft|\')';
  var UNIT_RE = new RegExp('(^|[^\\w.])' + NUM + '\\s*-?\\s*' + UNIT + '(?![a-z])', 'gi');
  var BARE_RE = new RegExp('(^|[^\\w.])' + NUM + '(?![\\w.]|,\\d)', 'g');

  function kindOf(u) {
    u = u.toLowerCase();
    if (/^(mph|miles?)/.test(u)) return 'mph';
    if (/^(gph|g\/h)$/.test(u) || /hour|hr$|\/\s*h$/.test(u)) return 'burn';
    if (/^(knots?|kts?|kn)$/.test(u)) return 'cruise';
    if (/^(lit|ltr|l$)/.test(u)) return 'litres';
    if (/^(gal|g$)/.test(u)) return 'tank';
    return 'length';
  }
  var BOX = { length: 'length', cruise: 'cruise', tank: 'tank', burn: 'burn' };
  var PLURAL = { length: 'lengths', cruise: 'cruise speeds', tank: 'fuel tanks', burn: 'fuel burns' };
  // Words that make a number something other than a boat box.
  var NOT_BOAT = /\b(waves?|seas?|wind|winds|limits?|beam|draft|draught|height|clearance|depth|swell|chop|bridge|air)\b/i;
  var NOT_CRUISE = /\b(top|max|maximum|wot|wide|full|fastest|flat)\b/i;
  var BURN_WORD = /\b(burns?|burning|uses?|using|drinks?)\b/i;
  var BARE = [
    [/\b(cruise[sd]?|cruising|speed)\b/i, 'no unit \u2014 knots or mph?'],
    [/\b(tanks?|fuel|gas|holds|capacity)\b/i, 'no unit \u2014 gallons?'],
    [/\b(burns?|burning|uses?)\b/i, 'no unit \u2014 gallons an hour?'],
    [/\b(long|length|loa)\b/i, 'no unit \u2014 feet?']
  ];
  // Capitalised words that are never a make.
  var STOP = ('a an the my our we i it its it\'s this that these his her their your me us he she they is are was has have had holds ' +
    'set ignore name named called boat boats cruise cruising fuel tank tanks gas burn burns twin single triple quad dual ' +
    'top speed max wind wave waves seas limit limits beam draft length loa and or with at about around so tomorrow today ' +
    'new old used hp outboard outboards inboard inboards diesel diesels engine engines go no not yes ok please hi hello thanks ' +
    'yamaha yamahas mercury mercurys merc suzuki evinrude honda volvo cummins caterpillar yanmar johnson tohatsu detroit').split(' ');

  function clean(text) {
    return String(text == null ? '' : text).slice(0, MAX).replace(/[\u0000-\u001f]/g, ' ')
      .replace(/[\u2018\u2019\u2032]/g, '\'').replace(/[\u201c\u201d\u2033]/g, '"').replace(/[\u2013\u2014]/g, '-');
  }
  function cap(s) { s = s.replace(/\s+/g, ' ').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s; }
  function fmt(n) { return n >= 1000 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : String(n); }
  // The words just before position i, in the same part of the sentence.
  function before(t, i, n) {
    var part = t.slice(0, i).split(/[,;.!?\n]/).pop();
    return part.trim().split(/\s+/).slice(-n).join(' ');
  }
  function after(t, i) {
    var part = t.slice(i).split(/[,;.!?\n]/)[0];
    return (part.trim().split(/\s+/)[0]) || '';
  }

  function parse(text) {
    var out = { name: '', lengthFt: null, cruiseKt: null, tankGal: null, burnGph: null, type: '', engines: '', make: '', unused: [], notes: [] };
    var t = clean(text);
    if (!t.trim()) return out;
    var m = t.split('');          // the text with used parts blanked (same positions)
    var spans = [];               // used parts, for spotting the make next to them
    function use(start, end, kind) { for (var i = start; i < end; i++) m[i] = ' '; spans.push({ s: start, e: end, kind: kind }); }
    function left() { return m.join(''); }
    var conv = [];

    // 1. The name, only when the captain says so.
    var nm = /\b(?:named|called)\s+(?:"([^"]{1,80})"|'([^']{1,80})'|([^,;.!?\n"]+))/i.exec(t);
    if (nm) {
      var nmText = nm[1] || nm[2];
      var nmEnd = nm.index + nm[0].length;
      if (!nmText) {
        // Unquoted: the words up to a number or "with".
        var words = nm[3].split(/(\s+)/), keep = '';
        for (var w = 0; w < words.length; w++) {
          if (/^\s+$/.test(words[w])) { keep += words[w]; continue; }
          if (/^\d/.test(words[w]) || /^(with|and|cruises?|cruising|twin|single|triple|quad)$/i.test(words[w])) break;
          keep += words[w];
        }
        nmText = keep;
        nmEnd = nm.index + nm[0].length - nm[3].length + keep.replace(/\s+$/, '').length;
      }
      out.name = SF.clip(nmText, 40);
      if (out.name) use(nm.index, nmEnd, 'name');
    } else {
      var q = /"([^"]{1,80})"/.exec(t);
      if (q && SF.clip(q[1], 40)) { out.name = SF.clip(q[1], 40); use(q.index, q.index + q[0].length, 'name'); }
    }

    // 2. Engines, as typed.
    for (var e = 0; e < ENGINES.length; e++) {
      var em = ENGINES[e].exec(left());
      if (em) { out.engines = SF.clip(t.slice(em.index, em.index + em[0].length), 60); use(em.index, em.index + em[0].length, 'engines'); break; }
    }

    // 3. Boat type.
    var types = [], tm;
    var L = left();
    TYPE_RE.lastIndex = 0;
    while ((tm = TYPE_RE.exec(L))) {
      var key = tm[1].toLowerCase().replace(/[- ]/g, '');
      if (!types.some(function (x) { return x.key === key; })) types.push({ key: key, text: t.slice(tm.index, tm.index + tm[0].length) });
      use(tm.index, tm.index + tm[0].length, 'type');
    }
    if (types.length === 1) out.type = cap(types[0].text);
    else if (types.length > 1) out.unused.push(types.map(function (x) { return x.text.toLowerCase(); }).join(' and ') + ' (two boat types \u2014 which one?)');

    // 4. Numbers next to their units.
    var found = { length: [], cruise: [], tank: [], burn: [] }, um;
    L = left();
    UNIT_RE.lastIndex = 0;
    while ((um = UNIT_RE.exec(L))) {
      var s0 = um.index + um[1].length, s1 = um.index + um[0].length;
      var raw = t.slice(s0, s1).replace(/\s+/g, ' ').trim(), kind = kindOf(um[3]);
      var r = SF.readNum(um[2]);
      use(s0, s1, 'num');
      var pre = before(t, s0, 4), post = after(t, s1);
      var bad = NOT_BOAT.exec(pre) || NOT_BOAT.exec(post);
      if (bad) { out.unused.push(raw + ' (next to \u201c' + bad[1].toLowerCase() + '\u201d \u2014 only the boat boxes are filled here)'); continue; }
      if ((kind === 'cruise' || kind === 'mph') && NOT_CRUISE.test(pre)) { out.unused.push(raw + ' (top speed, not cruise)'); continue; }
      if (kind === 'tank' && BURN_WORD.test(pre)) { out.unused.push(before(t, s0, 1) + ' ' + raw + ' (gallons an hour?)'); continue; }
      if (kind === 'litres') { out.unused.push(raw + ' (litres \u2014 the boxes are in gallons)'); continue; }
      if (r.n == null) continue;
      var n = r.n;
      if (kind === 'mph') {
        n = Math.round(n * MPH_KT * 10) / 10;
        conv.push(raw + ' is about ' + n + ' knots, so I used ' + n + ' for Cruise speed.');
        kind = 'cruise';
      }
      found[kind].push({ n: n, raw: raw });
    }
    var FIELD = { length: 'lengthFt', cruise: 'cruiseKt', tank: 'tankGal', burn: 'burnGph' };
    Object.keys(found).forEach(function (k) {
      var list = found[k];
      if (!list.length) return;
      var vals = list.map(function (x) { return x.n; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      if (vals.length > 1) { out.unused.push(list.map(function (x) { return x.raw; }).join(' and ') + ' (two ' + PLURAL[k] + ' \u2014 which one?)'); return; }
      var f = SF.NUMS[BOX[k]];
      if (vals[0] < f.min || vals[0] > f.max) { out.unused.push(list[0].raw + ' (' + f.label + ' is ' + fmt(f.min) + ' to ' + fmt(f.max) + ' ' + f.unit + ')'); return; }
      out[FIELD[k]] = vals[0];
    });

    // 5. Numbers with no unit: left for the captain, with a question.
    var bm;
    L = left();
    BARE_RE.lastIndex = 0;
    while ((bm = BARE_RE.exec(L))) {
      var b0 = bm.index + bm[1].length, b1 = b0 + bm[2].length;
      spans.push({ s: b0, e: b1, kind: 'bare' });
      if (/^(19|20)\d\d$/.test(bm[2])) continue;          // a model year
      var pw = before(t, b0, 2), why = 'no unit', label = bm[2];
      for (var k2 = 0; k2 < BARE.length; k2++) {
        var km = BARE[k2][0].exec(pw);
        if (km) { why = BARE[k2][1]; label = t.slice(t.slice(0, b0).toLowerCase().lastIndexOf(km[1].toLowerCase()), b1).replace(/\s+/g, ' '); break; }
      }
      out.unused.push(label + ' (' + why + ')');
    }

    // 6. The make: capitalised words right next to a number or the boat type.
    var cw = /[A-Z][A-Za-z&'-]*(?:[ ]+[A-Z][A-Za-z&'-]*)*/g, cm;
    L = left();
    while ((cm = cw.exec(L)) && !out.make) {
      var ws = cm[0].split(/\s+/), a = 0, z = ws.length;
      while (a < z && STOP.indexOf(ws[a].toLowerCase()) >= 0) a++;
      while (z > a && STOP.indexOf(ws[z - 1].toLowerCase()) >= 0) z--;
      if (z <= a) continue;
      var run = ws.slice(a, z).join(' ');
      if (ws.slice(a, z).some(function (x) { return STOP.indexOf(x.toLowerCase()) >= 0; }) || run.replace(/[^A-Za-z]/g, '').length < 2) continue;
      var rs = cm.index + cm[0].indexOf(run), re = rs + run.length;
      var next = spans.some(function (sp) {
        if (sp.kind === 'name' || sp.kind === 'engines') return false;
        return (sp.e <= rs && /^[\s-]*$/.test(t.slice(sp.e, rs))) || (sp.s >= re && /^[\s-]*$/.test(t.slice(re, sp.s)));
      });
      if (next) out.make = run;
    }
    if (out.make && !out.name) out.unused.push(out.make + ' (the make? For the boat\u2019s own name, write \u201cnamed \u2026\u201d or type it in Boat name)');

    out.notes = conv.slice();
    if (out.unused.length) out.notes.push('I didn\u2019t use: ' + out.unused.join('; ') + '.');
    return out;
  }

  return { parse: parse, MAX: MAX };
})();
if (typeof window !== 'undefined') window.DescribeBoat = DescribeBoat;
if (typeof module !== 'undefined') module.exports = DescribeBoat;
