// ---------- Setup: Welcome, then one page (Batch 7b, RJ Dec 18) ----------
// Was: onboarding questions, one at a time (MVP row 8). RJ, Dec 18: the
// questions jumped to the bottom after each answer and "31 feet, 215 gallons"
// landed in one box, so: Welcome, then ONE page like the old final check page:
// Your boat, Your limits, Your route, Who follows you, and one Save.
// Only boat name and cruise speed are needed. Problems show beside their box;
// the page scrolls by itself only to the first problem, never otherwise.
// Reading and checking the boxes: setup-form.js. Saves into the one setup
// (setup.js), in the same places My Boat, Plan, Live and Settings read.
// Everything stays on this device.
(function () {
  var S = window.CXSetup, F = window.SetupForm;
  var app = document.getElementById('ob');
  var st = { screen: 'welcome' };

  // ---------- small helpers ----------
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v != null) el.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function clip(s, n) { return F.clip(s, n); }
  function go(screen) { st.screen = screen; render(); window.scrollTo(0, 0); }

  // ---------- Unsaved typing (review fix, Dec 18) ----------
  // What the page holds is kept for this tab only (sessionStorage), so going
  // Back, the route map, or iOS reloading the tab never loses it. It is used
  // only while the saved setup is the one it started from, and cleared on Save
  // or when the captain chooses to leave without saving.
  var DRAFT = 'cx:beta:setupDraft';
  // type, engines, filled and describe: "Describe your boat" (Batch 14).
  var DRAFT_KEYS = ['name', 'length', 'cruise', 'tank', 'burn', 'burnEstimate', 'captain', 'limits', 'routeId', 'routeDir', 'followers', 'myRoute',
    'type', 'engines', 'filled', 'describe', 'typePicked'];
  function pick(v) { var o = {}; DRAFT_KEYS.forEach(function (k) { o[k] = v[k] === undefined ? null : v[k]; }); return o; }
  function routeKey() { var c = typeof routeChoice === 'function' ? routeChoice(S.load()) : null; return c ? c.id + '/' + (c.dir || 'over') : ''; }
  function baseOf() { var s = S.load(); return (s && s.savedAt) || 0; }
  function readDraft() {
    try {
      var d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null');
      if (d && d.v && typeof d.v === 'object' && d.base === baseOf()) return d;
    } catch (e) {}
    return null;
  }
  function clearDraft() { try { sessionStorage.removeItem(DRAFT); } catch (e) {} }
  function unsaved() { return st.formEl && st.dirty ? st.dirty() : !!readDraft(); }
  // Leaving Setup (Menu, Skip): ask only when something changed.
  function leaveGuard(e) {
    if (!unsaved()) return;
    if (!window.confirm('Leave without saving?')) { e.preventDefault(); return; }
    clearDraft(); st.formEl = null;
  }

  function previewBanner() {
    var bar = h('div', { class: 'preview', text: 'BETA · trying new features, not the crossing copy' });
    // Inside a panel over Live the Live page already shows the bar.
    if (location.pathname.indexOf('/beta/') !== -1 && window.self === window.top) bar.style.display = 'block';
    return bar;
  }
  function planningAid() {
    return h('div', { class: 'nfn' }, [h('b', { text: 'Planning aid, not for navigation.' }), ' The captain decides.']);
  }
  // A plain screen with a navy header (the route map; the form uses it too).
  function frame(title, onBack, body, foot, sub) {
    return h('div', { class: 'ob' }, [
      previewBanner(),
      h('header', { class: 'ob-head' }, [h('div', { class: 'ob-in' }, [
        h('div', { class: 'row' }, [
          h('button', { type: 'button', class: 'ob-back', text: 'Back', onclick: onBack }),
          h('span', { class: 'ob-count', text: sub || 'Saved on this phone only' })
        ]),
        h('h1', { text: title })
      ])]),
      h('main', { class: 'ob-body' }, [h('div', { class: 'ob-in' }, body)]),
      h('footer', { class: 'ob-foot' }, [h('div', { class: 'ob-in' }, [foot])])
    ]);
  }

  // ---------- Welcome ----------
  function welcome() {
    var s = S.load() || {}, finished = !!s.doneAt;
    var started = !!(s.agreedAt || (s.boat && Object.keys(s.boat).length));
    var fromLive = /[?&]from=live(&|$)/.test(location.search);
    return h('div', { class: 'welcome' }, [h('div', { class: 'ob-in' }, [
      h('div', { class: 'top' }, [
        h('a', { class: 'exit', href: 'menu.html', text: '‹ Menu', onclick: leaveGuard }),
        h('span', { class: 'appname', text: 'Crossing' }),     // working name until the real one is picked
        h('h1', { text: 'Know when to go.' }),
        h('p', { class: 'lede', text: 'Seas, wind and tides along your whole route, checked against your limits. And the people who worry about you can watch you cross, live, from one link.' })
      ]),
      art(),
      h('div', { class: 'acts' }, [
        h('button', { type: 'button', class: 'bigwhite', id: 'obStart', text: unsaved() ? 'Carry on setting up' : finished ? 'Change my setup' : started ? 'Carry on setting up' : 'Set up my boat', onclick: function () { go('form'); } }),
        h('span', { class: 'small', text: 'One page. About 2 minutes. Free while we test it with friends.' }),
        h('span', { class: 'small', id: 'obFriendTip', text: 'Got a friend\u2019s setup link? Open it to fill everything at once.' }),
        // First open (sent here once by the Plan page or Live): a way straight there.
        !started && /[?&]first=1/.test(location.search) ? h('a', { class: 'linkbtn', id: 'obSkip', href: fromLive ? 'live.html' : 'index.html#captain', style: 'color:#A9C3D3;align-self:center;min-height:44px;display:inline-flex;align-items:center', text: fromLive ? 'Skip for now, go to Live' : 'Skip for now, show me the plan', onclick: leaveGuard }) : null,
        planningAid()
      ])
    ])]);
  }

  // A simple drawing for the welcome screen: a crossing on a map, and a
  // follower's phone on shore.
  function art() {
    var NS = 'http://www.w3.org/2000/svg';
    var wrap = h('div', { class: 'art', 'aria-hidden': 'true' });
    wrap.innerHTML = '<svg xmlns="' + NS + '" viewBox="0 0 340 200" role="img">' +
      '<path d="M0 0 H48 Q60 60 44 110 Q36 160 52 200 H0 Z" fill="#23405A"/>' +
      '<path d="M340 40 Q300 52 292 80 Q286 104 304 118 Q326 130 340 126 Z" fill="#23405A"/>' +
      '<path d="M56 120 C120 70 200 140 288 92" fill="none" stroke="#5CC8FF" stroke-width="3" stroke-dasharray="7 7" stroke-linecap="round"/>' +
      '<circle cx="56" cy="120" r="6" fill="#A9C3D3"/><circle cx="288" cy="92" r="6" fill="#A9C3D3"/>' +
      '<circle cx="168" cy="104" r="11" fill="#2FBF71" opacity=".25"/><circle cx="168" cy="104" r="6" fill="#2FBF71"/>' +
      '<rect x="150" y="126" width="180" height="64" rx="10" fill="#FFFFFF"/>' +
      '<text x="162" y="151" font-size="16" font-weight="700" fill="#0E2233" font-family="system-ui,sans-serif">On the way</text>' +
      '<text x="162" y="176" font-size="15" fill="#4A5E6D" font-family="system-ui,sans-serif">Arriving about 12:40</text>' +
      '</svg>';
    return wrap;
  }

  // ---------- The one page ----------
  // Built once and kept while Setup is open, so going to the route map and
  // back keeps every box as typed and the page where it was. Nothing here
  // redraws the page while typing; parts change in place.
  function formPage() {
    var s0 = S.load() || {};
    var v = F.fromSaved(s0);
    v.filled = []; v.describe = '';
    var start = JSON.stringify(pick(v));
    var draft = readDraft(), restored = false;
    var savedRoute = { routeId: v.routeId, routeDir: v.routeDir };
    if (draft) {
      Object.assign(v, JSON.parse(JSON.stringify(draft.v)));
      // The route was picked again on Live or the Plan page since this draft: that pick wins (review #3).
      if (draft.route !== routeKey()) Object.assign(v, savedRoute);
      restored = JSON.stringify(pick(v)) !== start; }
    if (!Array.isArray(v.filled)) v.filled = [];
    if (typeof v.describe !== 'string') v.describe = '';
    v.type = v.type || ''; v.engines = v.engines || '';
    if (!restored) clearDraft();
    st.v = v;
    st.dirty = function () { return JSON.stringify(pick(v)) !== start; };
    function saveDraft() {
      if (st.formEl !== page) return;   // saved (or left) since
      try {
        if (st.dirty()) sessionStorage.setItem(DRAFT, JSON.stringify({ base: baseOf(), route: routeKey(), at: Date.now(), v: pick(v) }));
        else sessionStorage.removeItem(DRAFT);
      } catch (e) {}
    }
    st.saveDraft = saveDraft;
    var errs = {};   // field -> its error line
    var msg = h('div', { class: 'obresult', id: 'obMsg', 'aria-live': 'polite' });

    function tag(text, cls) { return h('span', { class: 'ftag ' + (cls || ''), text: text }); }
    // Only what the friend's link carried is marked (share.js lists it; older links: what is filled in).
    function friendHas(k) { return v.friend && (v.friendKeys ? v.friendKeys.indexOf(k) >= 0 : v[k] !== ''); }
    // One box: label, input, a short hint, and the place for its problem.
    function field(k, label, o) {
      o = o || {};
      var hintId = 'h_' + k, errId = 'e_' + k;
      var inp = h('input', { id: 'f_' + k, type: 'text', value: v[k] || '', maxlength: String(o.max || 24), autocomplete: o.auto || 'off',
        placeholder: o.ph || '', inputmode: o.num ? 'decimal' : null, enterkeyhint: 'next', 'aria-describedby': hintId + ' ' + errId,
        'aria-required': o.need ? 'true' : null });
      var hint = h('small', { class: 'fhint', id: hintId, text: o.hint || '' });
      var err = h('p', { class: 'ferr', id: errId });
      // "Check this": filled by Describe your boat, until the captain edits the box.
      var chk = tag('Check this', 'check'); chk.id = 'c_' + k; chk.hidden = v.filled.indexOf(k) < 0;
      var wrap = h('div', { class: 'obfield' + (o.est ? ' est' : '') + (chk.hidden ? '' : ' filled'), id: 'w_' + k }, [
        h('label', { for: 'f_' + k }, [h('span', { text: label }), o.need ? tag('Needed', 'need') : null, friendHas(k) && o.num ? tag('From your friend', 'friend') : null, chk]),
        inp, hint, err, o.extra || null
      ]);
      inp.addEventListener('input', function () {
        v[k] = inp.value;
        markFilled(k, false);
        if (wrap.classList.contains('bad')) setErr(k, '');
        if (o.oninput) o.oninput();
      });
      errs[k] = { wrap: wrap, err: err, inp: inp, hint: hint, chk: chk };
      return wrap;
    }
    function markFilled(k, on) {
      var i = v.filled.indexOf(k);
      if (on && i < 0) v.filled.push(k);
      if (!on && i >= 0) v.filled.splice(i, 1);
      if (errs[k]) { errs[k].chk.hidden = !on; errs[k].wrap.classList.toggle('filled', !!on); }
    }
    function setErr(k, text) {
      var e = errs[k]; if (!e) return;
      // The "!" is drawn, not read out ("exclamation") by screen readers.
      e.err.replaceChildren.apply(e.err, text ? [h('span', { class: 'bang', 'aria-hidden': 'true', text: '! ' }), text] : []);
      e.wrap.classList.toggle('bad', !!text);
      if (text) e.inp.setAttribute('aria-invalid', 'true'); else e.inp.removeAttribute('aria-invalid');
    }

    // --- Your boat ---
    var BURN_HINT = 'At cruise. Not sure? Tap Estimate it for me, or leave it empty.';
    function lengthNow() { var r = F.readNum(v.length); return r.n != null && r.n >= 10 && r.n <= 200 ? r.n : null; }
    function estimate() {
      var len = lengthNow();
      if (!len) { setErr('length', 'Add the length first, then I can estimate the burn.'); errs.length.inp.focus({ preventScroll: true }); return false; }
      var e = F.estimateBurn(len, v.engines, v.type);
      v.burn = String(e); v.burnEstimate = true;
      errs.burn.inp.value = v.burn; setErr('burn', ''); markFilled('burn', false);
      showEstimate();
      return true;
    }
    // Easy to see (Batch 14): an outlined button, not a link.
    var burnEst = h('button', { type: 'button', class: 'estbtn', id: 'obEstimate', text: 'Estimate it for me', onclick: estimate });
    var burnField = field('burn', 'Fuel burn (gallons an hour)', { num: true, ph: 'e.g. 28', hint: BURN_HINT, extra: burnEst,
      oninput: function () { v.burnEstimate = false; showEstimate(); } });
    function showEstimate() {
      burnField.classList.toggle('est', !!v.burnEstimate);
      errs.burn.hint.textContent = v.burnEstimate ? 'A rough estimate for a boat this long. Check it after your first trip.' : BURN_HINT;
    }
    showEstimate();
    // --- Boat type (Batch 12b, RJ Dec 19): picks the boat picture on the map ---
    // Eight chips, each with its picture, and "Something else" to type one (setup.js iconFor()
    // picks the nearest picture; "On the map" shows which). An older saved type that isn't a chip
    // (like "Catamaran") shows under Something else, as saved; nothing changes until a pick.
    var TYPES = window.BOAT_TYPES || [], ICONS = window.BOAT_ICONS || {};
    function chipFor(t) {
      t = String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
      for (var i = 0; i < TYPES.length; i++) if (TYPES[i].toLowerCase() === t) return TYPES[i];
      return null;
    }
    var typeOther = !!String(v.type || '').trim() && !chipFor(v.type);
    var typeInp = h('input', { id: 'f_type', type: 'text', value: typeOther ? v.type : '', maxlength: '40', autocomplete: 'off', autocapitalize: 'words',
      enterkeyhint: 'done', placeholder: 'e.g. Grand Banks 42', 'aria-label': 'Your boat type', 'aria-describedby': 'h_type' });
    var typeChips = h('div', { class: 'typechips', id: 'obBoatType' });
    var typeMap = h('p', { class: 'typemap', id: 'obTypeMap', 'aria-live': 'polite' });
    var typeChk = tag('Check this', 'check'); typeChk.id = 'c_type'; typeChk.hidden = v.filled.indexOf('type') < 0;
    var typeWrap = h('div', { class: 'obfield obtype' + (typeChk.hidden ? '' : ' filled'), id: 'w_type', role: 'group', 'aria-labelledby': 'l_type' }, [
      h('label', { id: 'l_type', for: 'f_type' }, [h('span', { text: 'Boat type' }), typeChk]),
      h('small', { class: 'fhint', id: 'h_type', text: 'Picks the boat picture on your map.' }),
      typeChips, typeInp, typeMap
    ]);
    errs.type = { wrap: typeWrap, err: h('p'), inp: typeInp, hint: typeWrap.querySelector('.fhint'), chk: typeChk };
    function pickType(name, other) {
      typeOther = !!other;
      v.type = other ? typeInp.value : name; v.typePicked = true;
      markFilled('type', false);
      drawType(true);
      if (other) typeInp.focus({ preventScroll: true });
    }
    function typeChip(id, name, key, on, other) {
      var ic = key && ICONS[key];
      return h('button', { type: 'button', class: 'tchip' + (on ? ' on' : '') + (other ? ' other' : ''), id: id, 'aria-pressed': on ? 'true' : 'false',
        onclick: function () { pickType(name, other); } }, [
        ic ? h('img', { src: ic.src, alt: '', draggable: 'false', width: '44', height: '44' }) : null,
        h('span', { text: name })
      ]);
    }
    function drawType(keepFocus) {
      var on = typeOther ? null : chipFor(v.type);
      var focused = keepFocus && document.activeElement && typeChips.contains(document.activeElement) ? document.activeElement.id : null;
      typeChips.replaceChildren.apply(typeChips, TYPES.map(function (n) {
        return typeChip('ty_' + n.toLowerCase().replace(/ /g, '-'), n, n.toLowerCase().replace(/ /g, '-'), n === on);
      }).concat([typeChip('ty_other', 'Something else', null, typeOther, true)]));
      typeInp.hidden = !typeOther;
      if (typeOther && typeInp.value !== v.type) typeInp.value = v.type || '';
      // Typed (or an older saved type): which picture it gets.
      var key = window.CXSetup && window.CXSetup.iconFor ? window.CXSetup.iconFor(v.type) : '';
      var ic = ICONS[key], t = String(v.type || '').trim();
      typeMap.hidden = !(typeOther && ic);
      typeMap.replaceChildren.apply(typeMap, typeOther && ic ? [h('img', { src: ic.src, alt: '', width: '44', height: '44' }),
        h('span', { text: 'On the map: ' + TYPES.filter(function (n) { return n.toLowerCase().replace(/ /g, '-') === key; })[0] + (t ? '' : ' (the usual picture)') })] : []);
      if (focused && document.getElementById(focused)) document.getElementById(focused).focus({ preventScroll: true });
    }
    typeInp.addEventListener('input', function () { v.type = typeInp.value; v.typePicked = true; markFilled('type', false); drawType(); });
    drawType();
    // --- Describe your boat (Batch 14, RJ Dec 18 "Option A") ---
    // One typed line fills the EMPTY boat boxes, read on this phone by
    // describe-boat.js: no AI, no network. Nothing saves until Save my setup.
    function describeCard() {
      var D = window.DescribeBoat;
      var box = h('textarea', { id: 'obDescribe', maxlength: String(D.MAX), rows: '2', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done',
        'aria-describedby': 'obDescribeHelp', placeholder: 'e.g. 31 ft Contender named Reel Time, twin 300s, 215 gal, cruise 30 kt' });
      box.value = v.describe;
      var out = h('div', { class: 'dmsg', id: 'obFillMsg', 'aria-live': 'polite' });
      box.addEventListener('input', function () { v.describe = box.value; });
      box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fill(); } });
      var BOXES = [['name', 'name', 'Boat name', ''], ['length', 'lengthFt', 'Length', ' ft'], ['cruise', 'cruiseKt', 'Cruise speed', ' kt'],
        ['tank', 'tankGal', 'Fuel tank', ' gal'], ['burn', 'burnGph', 'Fuel burn', ' gph']];
      function line(text, cls) { return h('p', { class: cls || '', text: text }); }
      function fill() {
        var text = clip(v.describe, D.MAX);
        if (!text) { out.replaceChildren(line('Type a line about your boat first, like the example.', 'dnote')); box.focus({ preventScroll: true }); return; }
        var r = D.parse(text), put = [], kept = [], extra = [];
        BOXES.forEach(function (b) {
          var val = r[b[1]];
          if (val == null || val === '') return;
          var str = String(val);
          // Never over what the captain typed (a box still marked from an earlier fill may change).
          if (String(v[b[0]] || '').trim() && v.filled.indexOf(b[0]) < 0) { if (String(v[b[0]]).trim() !== str) kept.push(b[2]); return; }
          v[b[0]] = str; errs[b[0]].inp.value = str; setErr(b[0], ''); markFilled(b[0], true);
          if (b[0] === 'burn') { v.burnEstimate = false; showEstimate(); }
          put.push(b[2] + ' ' + str + b[3]);
        });
        // Boat type (Batch 12b): onto the chips (or Something else), marked "Check this";
        // never over a type the captain picked or typed.
        if (r.type) {
          if (String(v.type || '').trim() && v.filled.indexOf('type') < 0) { if (String(v.type).trim() !== r.type) kept.push('Boat type'); }
          else {
            v.type = r.type; typeOther = !chipFor(r.type); markFilled('type', true); drawType();
            put.push('Boat type ' + r.type);
          }
        }
        // No box for this on this page: kept with the boat when it is saved.
        [['engines', 'engines']].forEach(function (b) {
          if (!r[b[0]]) return;
          if (clip(v[b[0]], 60)) { if (v.filled.indexOf(b[0]) < 0) return; }
          v[b[0]] = r[b[0]]; if (v.filled.indexOf(b[0]) < 0) v.filled.push(b[0]);
          extra.push(b[1] + ' \u201c' + r[b[0]] + '\u201d');
        });
        var kids = [];
        if (put.length) kids.push(line('Filled: ' + put.join(', ') + '. Check each box marked \u201cCheck this\u201d.', 'dok'));
        if (extra.length) kids.push(line('Also kept with your boat when you tap Save my setup: ' + extra.join(' and ') + ' (change ' + (extra.length > 1 ? 'them' : 'it') + ' later in My Boat).', 'dnote'));
        if (kept.length) kids.push(line('I left ' + kept.join(', ') + ' as you typed ' + (kept.length > 1 ? 'them.' : 'it.'), 'dnote'));
        r.notes.forEach(function (n) { kids.push(line(n, 'dnote')); });
        if (!put.length && !extra.length && !kept.length) kids.unshift(line('I couldn\u2019t find anything to fill. Numbers need their units, like: 31 ft, cruise 26 kt, 215 gal, 28 gph.', 'dnote'));
        // Burn still empty: offer the estimate right here.
        if (!String(v.burn || '').trim() && lengthNow()) {
          kids.push(h('button', { type: 'button', class: 'estbtn', id: 'obFillEst', text: 'Fuel burn is empty: estimate it for me', onclick: function (e) {
            if (estimate()) { e.currentTarget.remove(); out.appendChild(line('Fuel burn ' + v.burn + ' gph is a rough estimate. Check it after your first trip.', 'dnote')); }
          } }));
        }
        out.replaceChildren.apply(out, kids);
      }
      return h('div', { class: 'ob-card describe', id: 'obDescribeCard' }, [
        h('label', { for: 'obDescribe', class: 'dlabel', text: 'Describe your boat' }),
        h('p', { class: 'ob-help', id: 'obDescribeHelp', text: 'Type it the way you\u2019d say it. I fill only the empty boxes below and mark them for you to check. Works with no signal; nothing is saved until you tap Save my setup.' }),
        box,
        h('button', { type: 'button', class: 'ob-fill', id: 'obFill', text: 'Fill my boxes', onclick: fill }),
        out
      ]);
    }
    var boatSec = h('section', { class: 'ob-sec', id: 'secBoat', 'aria-labelledby': 'hBoat' }, [
      h('h2', { id: 'hBoat', text: 'Your boat' }),
      describeCard(),
      h('div', { class: 'ob-card' }, [
        field('name', 'Boat name', { max: 40, ph: 'e.g. Sea Breeze', need: true, hint: 'Shown on your plan and to the people who follow you.' }),
        typeWrap,
        field('length', 'Length (feet)', { num: true, ph: 'e.g. 31', hint: 'Just the number, like 31.' }),
        field('cruise', 'Cruise speed (knots)', { num: true, need: true, ph: 'e.g. 26', hint: 'Your usual speed across. Plan uses it for times and fuel.' }),
        field('tank', 'Fuel tank (gallons)', { num: true, ph: 'e.g. 215', hint: 'All tanks together. Leave it empty if you’re not sure.' }),
        burnField
      ]),
      photoCard()
    ]);

    // --- Your limits ---
    var limBox = h('div', { class: 'limits' });
    function drawLimits() {
      var L = v.limits;
      function stepper(label, key, unit) {
        var r = F.LIMITS[key];
        function nudge(d) { L[key] = Math.max(r[0], Math.min(r[1], L[key] + d)); L.preset = 'custom'; drawLimits(); }
        return h('div', { class: 'stepper' }, [
          h('div', {}, [h('span', { text: label }), h('b', { id: 'v_' + key, 'aria-live': 'polite', text: L[key] + ' ' + unit })]),
          h('div', { class: 'pm' }, [
            h('button', { type: 'button', id: 'less_' + key, 'aria-label': 'Less ' + label.toLowerCase(), text: '−', disabled: L[key] <= r[0], onclick: function () { nudge(-1); } }),
            h('button', { type: 'button', id: 'more_' + key, 'aria-label': 'More ' + label.toLowerCase(), text: '+', disabled: L[key] >= r[1], onclick: function () { nudge(1); } })
          ])
        ]);
      }
      var focused = document.activeElement && limBox.contains(document.activeElement) ? document.activeElement.id : null;
      limBox.replaceChildren(
        h('div', { class: 'presets' }, F.PRESETS.map(function (p) {
          var on = L.preset === p[0];
          return h('button', { type: 'button', id: 'pre_' + p[0], class: on ? 'on' : '', 'aria-pressed': on ? 'true' : 'false', onclick: function () { L.preset = p[0]; L.seasFt = p[2]; L.windKt = p[3]; drawLimits(); } },
            [h('b', { text: p[1] }), h('small', { text: p[2] + ' ft · ' + p[3] + ' kt' })]);
        })),
        stepper('Max seas', 'seasFt', 'ft'),
        stepper('Max wind', 'windKt', 'kt'),
        h('button', { type: 'button', class: 'switchrow', role: 'switch', 'aria-checked': L.noNorthInStream ? 'true' : 'false', id: 'obNorth', onclick: function () { L.noNorthInStream = !L.noNorthInStream; drawLimits(); } }, [
          h('span', {}, [h('b', { text: 'No north wind in the Gulf Stream' }), h('small', { text: 'Wind against the current stacks up steep waves' })]),
          h('span', { class: 'sw' + (L.noNorthInStream ? ' on' : ''), 'aria-hidden': 'true' })
        ])
      );
      // Keep the finger's place: the tapped button keeps focus, with no scroll.
      if (focused && document.getElementById(focused)) document.getElementById(focused).focus({ preventScroll: true });
    }
    drawLimits();
    var limSec = h('section', { class: 'ob-sec', id: 'secLimits', 'aria-labelledby': 'hLimits' }, [
      h('h2', { id: 'hLimits' }, ['Your limits', friendHas('limits') ? tag('From your friend', 'friend') : null]),
      h('p', { class: 'ob-help', text: 'Your limits decide GO or NO-GO. Standard is a good start; change it any time.' }),
      limBox,
      h('p', { class: 'ob-help', text: 'Seas over your max, or north wind at your max in the Stream, is NO-GO. Wind over your max anywhere else is CROSSABLE, not comfortable.' })
    ]);

    // --- Your route ---
    var routeBox = h('div', { class: 'routes' });
    // A route tapped on the map waits on the page until Save (v.myRoute).
    function withMine() { var s = S.load() || {}; return v.myRoute ? Object.assign({}, s, { myRoute: v.myRoute }) : s; }
    // Routes step 4: one Where to row; the sheet (where-to.js) picks, loads or draws the route.
    function drawRoutes() {
      var saved = withMine();
      var r = (typeof findRoute === 'function' && findRoute(v.routeId, saved, null)) || routeById(v.routeId, saved);
      if (r.id !== v.routeId) v.routeId = r.id;
      var dir = v.routeDir === 'home' ? 'home' : 'over', ends = WhereTo.ends(r, dir);
      var btn = h('button', { type: 'button', class: 'whereBtn', id: 'rtWhere', 'aria-haspopup': 'dialog', onclick: openSheet }, [
        h('span', { class: 't' }, [
          h('span', { class: 'lbl', text: dir === 'home' ? 'Your route, the trip home' : 'Your route' }),
          h('b', { text: r.name }),
          h('small', { text: ends.from + ' to ' + ends.to + ' \u00b7 about ' + Math.round(WhereTo.lengthNm(r)) + ' nm' }),
          h('small', { text: WhereTo.checkText(r) })
        ]),
        h('span', { class: 'wchev', 'aria-hidden': 'true', text: '\u203a' })
      ]);
      var pts = h('ol', { class: 'ptlist', id: 'rtPoints' }, r.points.map(function (p) { return h('li', {}, [p.name, p.stream ? h('span', { class: 'stag', text: 'Stream' }) : null]); }));
      routeBox.replaceChildren(btn, pts);
    }
    function openSheet() {
      WhereToSheet.open({ from: 'setup', current: { id: v.routeId, dir: v.routeDir },
        onUse: function (id, dir) { v.routeId = id; v.routeDir = dir; drawRoutes(); if (st.saveDraft) st.saveDraft(); var b = document.getElementById('rtWhere'); if (b) b.focus(); },
        onDraw: function (copyId) { st.drawFrom = copyId || ''; openMap(); } });
    }
    st.drawRoutes = drawRoutes;
    drawRoutes();
    var routeSec = h('section', { class: 'ob-sec', id: 'secRoute', 'aria-labelledby': 'hRoute' }, [
      h('h2', { id: 'hRoute' }, ['Your route', friendHas('route') ? tag('From your friend', 'friend') : null]),
      h('p', { class: 'ob-help', text: 'Pick where you usually go: a ready-made route, one loaded from your plotter, or one you draw. \u201cStream\u201d marks where the no-north-wind rule applies.' }),
      routeBox
    ]);

    // --- Who follows you ---
    var fList = h('div', { class: 'followers', id: 'obFollowers' });
    var rowN = 0;
    function followerRow(fo) {
      var id = 'fn_' + (rowN++);
      var nm = h('input', { type: 'text', id: id, value: fo.name, maxlength: '40', autocomplete: 'off', autocapitalize: 'words', placeholder: 'First name', 'aria-label': 'Follower’s first name' });
      var ini = h('span', { class: 'ini', 'aria-hidden': 'true', text: (clip(fo.name, 1) || '?').toUpperCase() });
      var rm = h('button', { type: 'button', class: 'rm', 'aria-label': 'Remove ' + (clip(fo.name, 40) || 'this follower'), text: '×' });
      var row = h('div', { class: 'follower' }, [ini, h('div', { class: 'fins' }, [nm]), rm]);
      // A saved phone number belongs to the name it was saved with: change the
      // name and the number is dropped, so it never moves to someone else.
      var name0 = clip(fo.name, 40), phone0 = fo.phone || '';
      nm.addEventListener('input', function () { fo.name = nm.value; fo.phone = clip(nm.value, 40) === name0 ? phone0 : ''; ini.textContent = (clip(nm.value, 1) || '?').toUpperCase(); rm.setAttribute('aria-label', 'Remove ' + (clip(nm.value, 40) || 'this follower')); });
      rm.addEventListener('click', function () {
        var i = v.followers.indexOf(fo); if (i >= 0) v.followers.splice(i, 1);
        // Focus moves to the next row, or the Add button, without scrolling.
        var next = row.nextElementSibling ? row.nextElementSibling.querySelector('input') : addBtn;
        row.remove(); syncAdd();
        if (next) next.focus({ preventScroll: true });
      });
      return row;
    }
    var addBtn = h('button', { type: 'button', class: 'addrow', id: 'obAdd', text: '+ Add a follower', onclick: function () {
      if (v.followers.length >= F.MAX_FOLLOWERS) return;
      var fo = { name: '', phone: '' }; v.followers.push(fo);
      var row = followerRow(fo); fList.appendChild(row); syncAdd();
      row.querySelector('input').focus({ preventScroll: true });
    } });
    function syncAdd() { addBtn.hidden = v.followers.length >= F.MAX_FOLLOWERS; }
    v.followers.forEach(function (fo) { fList.appendChild(followerRow(fo)); });
    syncAdd();
    var followSec = h('section', { class: 'ob-sec', id: 'secFollow', 'aria-labelledby': 'hFollow' }, [
      h('h2', { id: 'hFollow', text: 'Who follows you' }),
      h('p', { class: 'ob-help', text: 'Who should get the tracking link when you cross? First names only. They don’t need the app.' }),
      fList, addBtn,
      h('div', { class: 'ob-card' }, [field('captain', 'Your first name', { max: 30, ph: 'e.g. Nick', auto: 'given-name', hint: 'Optional. Your followers see it on the tracking page.' })]),
      h('p', { class: 'ob-help', text: 'When you start a trip you send them one text with the link. The app never sends texts itself.' })
    ]);

    // --- Save ---
    function save() {
      var r = F.validate(v);
      F.ORDER.forEach(function (k) { setErr(k, r.errors[k] || ''); });
      if (!r.ok) {
        var n = Object.keys(r.errors).length;
        msg.textContent = n === 1 ? 'One box needs a look. It’s marked below.' : n + ' boxes need a look. They’re marked.';
        var el = errs[r.first].inp;
        // The only time the page moves by itself: to the first problem.
        errs[r.first].wrap.scrollIntoView({ block: 'center' });
        el.focus({ preventScroll: true });
        return;
      }
      msg.textContent = '';
      var p = r.parts, now = Date.now();
      // Keep what this page doesn't show (type, engines, My Boat's details) by merging the boat.
      var parts = { boat: p.boat, limits: p.limits, route: p.route, followers: p.followers,
        boatCheckedAt: now, followersCheckedAt: now, agreedAt: (S.load() || {}).agreedAt || now, doneAt: now };
      // A friend's setup is now the captain's own: drop the marks.
      if ((S.load() || {}).prefilled) parts.prefilled = null;
      if ((S.load() || {}).prefilledKeys) parts.prefilledKeys = null;
      if (v.myRoute) parts.myRoute = v.myRoute;
      var ok = S.save(parts);
      if (!ok) { msg.textContent = 'Couldn’t save on this device. Check that private browsing is off.'; return; }
      clearDraft();
      // Recent gets the Setup route once it is saved (review #9), not when it was only picked.
      if (typeof WhereTo !== 'undefined') WhereTo.addRecent(v.routeId, v.routeDir, Date.now());
      st.formEl = null;
      go('done');
    }

    // Back keeps the page as typed (and the tab keeps a copy, above).
    var page = frame('Your setup', function () { go('welcome'); }, [
      h('p', { class: 'ob-lede', text: 'Fill in what you know. Only the boat name and cruise speed are needed to start; the rest can wait.' }),
      restored ? h('p', { class: 'ob-ok', id: 'obDraft', text: 'What you typed last time is back. It isn’t saved until you tap Save my setup.' }) : null,
      v.friend ? h('p', { class: 'ob-ok', id: 'obFriend', text: 'Pre-filled from your friend’s setup (marked below). Add your boat’s name and change anything that’s different.' }) : null,
      !s0.doneAt && !v.friend ? h('p', { class: 'ob-help', text: 'Moving from another phone? Open your backup link (Menu \u2192 Share or back up) and it fills this page.' }) : null,
      boatSec, limSec, routeSec, followSec,
      h('div', { class: 'ob-card ob-help', id: 'obAgreeNote' }, [
        h('p', {}, [h('b', { text: 'This is a planning aid, not a navigation tool.' }), ' Forecasts can be wrong. Use your charts, plotter, VHF and your own eyes. The tracking link never replaces a VHF radio, an EPIRB or calling the Coast Guard.']),
        h('p', {}, ['By saving you confirm: I’m the captain and I make the call. See the ', h('a', { href: '../privacy.html', target: '_blank', rel: 'noopener', text: 'Privacy statement' }), '.'])
      ]),
      planningAid()
    ], h('div', {}, [msg, h('button', { type: 'button', class: 'ob-next', id: 'obSave', text: 'Save my setup', onclick: save })]), 'Saved on this phone only');
    page.classList.add('obform');
    var foot = page.querySelector('.ob-foot');
    // The Save bar stays at the bottom of the screen: a box that gets focus is
    // moved up just enough to sit above it (and above the keyboard), never more.
    function clearBar(el) {
      if (!el || !foot || !page.contains(el) || foot.contains(el)) return;
      var r = el.getBoundingClientRect(), f = foot.getBoundingClientRect(), vv = window.visualViewport;
      var limit = Math.min(f.top, vv ? vv.offsetTop + vv.height : window.innerHeight) - 12;
      if (r.bottom > limit) window.scrollBy(0, Math.ceil(r.bottom - limit));
    }
    function sizeBar() { page.style.setProperty('--obfoot', Math.ceil(foot.getBoundingClientRect().height) + 'px'); }
    if (window.ResizeObserver) new ResizeObserver(sizeBar).observe(foot);
    page.addEventListener('focusin', function (e) {
      var t = e.target;
      if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA')) return;
      sizeBar();
      requestAnimationFrame(function () { if (document.activeElement === t) clearBar(t); });
    });
    // Enter in a box moves on, like a paper form; it never saves by surprise.
    page.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || !e.target || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox') return;
      e.preventDefault();
      // Only boxes on show (the boat type box is hidden until Something else, Batch 12b).
      var ins = Array.prototype.slice.call(page.querySelectorAll('main input[type=text]')).filter(function (i) { return !i.hidden; });
      var nx = ins[ins.indexOf(e.target) + 1];
      if (nx) { nx.focus(); clearBar(nx); } else e.target.blur();
    });
    // Every change is kept for this tab until Save (see DRAFT above).
    page.addEventListener('input', saveDraft);
    page.addEventListener('click', function () { setTimeout(saveDraft, 0); });
    return page;
  }

  // The route map is its own screen; Back or Use my route returns to the page as it was.
  function openMap() { st.formScroll = window.scrollY; st.screen = 'mymap'; render(); window.scrollTo(0, 0); }
  function backToForm() {
    st.screen = 'form'; render();
    if (st.drawRoutes) st.drawRoutes();
    window.scrollTo(0, st.formScroll || 0);
  }

  // The boat photo (photo.js): picked from the phone's photos or camera, made
  // smaller and saved on this device only. Replaces the outline (RJ, Nov 27).
  function setPhoto(blob) {
    if (st.photoUrl) URL.revokeObjectURL(st.photoUrl);
    st.photoUrl = blob ? URL.createObjectURL(blob) : null;
  }
  function cameraIcon() {
    var w = h('span', { class: 'camicon', 'aria-hidden': 'true' });
    w.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.6"/></svg>';
    return w;
  }
  function photoCard() {
    var card = h('div', { class: 'ob-card photocard' });
    var input = h('input', { type: 'file', accept: 'image/*', id: 'obPhotoFile', class: 'vh', tabindex: '-1', 'aria-hidden': 'true' });
    var note = h('div', { class: 'obresult', 'aria-live': 'polite' });
    function pick() { note.textContent = ''; input.value = ''; input.click(); }
    function draw() {
      var top;
      if (st.photoUrl) {
        top = [h('img', { src: st.photoUrl, alt: 'Photo of your boat', class: 'boatphoto', id: 'obPhotoImg' }),
          h('div', { class: 'photorow' }, [
            h('span', { class: 'photook', text: '\u2713 Photo added' }),
            h('span', { class: 'photoacts' }, [
              h('button', { type: 'button', class: 'linkbtn', id: 'obPhotoChange', text: 'Use a different photo', onclick: pick }),
              h('button', { type: 'button', class: 'linkbtn quiet', id: 'obPhotoRemove', text: 'Remove', onclick: function () {
                window.CXPhoto.remove().catch(function () {}).then(function () { setPhoto(null); draw(); });
              } })
            ])
          ])];
      } else {
        top = [h('button', { type: 'button', class: 'addphoto', id: 'obPhoto', disabled: !!st.photoBusy, onclick: pick }, [
          cameraIcon(),
          h('b', { text: st.photoBusy ? 'Saving your photo\u2026' : 'Add a photo of your boat' }),
          h('small', { text: 'A side view works best. It stays on this phone.' })
        ])];
      }
      card.replaceChildren.apply(card, top.concat([note, input]));
    }
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      note.textContent = ''; st.photoBusy = true; draw();
      window.CXPhoto.save(file).then(function (b) { st.photoBusy = false; setPhoto(b); draw(); })
        .catch(function () { st.photoBusy = false; draw(); note.textContent = 'Couldn\u2019t use that photo. Try a different one.'; });
    });
    if (!st.photoLoaded) {
      st.photoLoaded = true;
      window.CXPhoto.get().then(function (b) { if (b) { setPhoto(b); draw(); } }).catch(function () {});
    }
    draw();
    return card;
  }

  // ---------- Step 5b: my own route on the map (MVP row 9) ----------
  // A fixed crosshair, as in the home port picker: move the map until the
  // crosshair is on the spot, then "Add point here". A tap on the map moves
  // it there too. (A tap alone did not register on RJ's iPad, Nov 25.)
  // The map library loads only here, so the rest of Setup works with no signal.
  var LEAFLET = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min';
  function loadLeaflet() {
    if (window.L) return Promise.resolve();
    if (st.leafletLoading) return st.leafletLoading;
    st.leafletLoading = new Promise(function (ok, fail) {
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = LEAFLET + '.css'; document.head.appendChild(css);
      var js = document.createElement('script'); js.src = LEAFLET + '.js';
      js.onload = function () { window.L ? ok() : fail(); };
      js.onerror = function () { st.leafletLoading = null; js.remove(); fail(); };
      document.head.appendChild(js);
    });
    return st.leafletLoading;
  }
  function legNm(a, b) {
    var R = 3440.065, rad = function (d) { return d * Math.PI / 180; };
    var dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    var x = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.pow(Math.sin(dLon / 2), 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  var MAX_PTS = 30;   // routes step 4 (was 12)
  function mymap() {
    // Routes step 4: Draw a new route starts empty (drawFrom ''); Make a copy to change and Change
    // points start from that My routes entry (drawFrom = its id), which the result then replaces.
    var copyOf = st.drawFrom && typeof MyRoutes !== 'undefined' ? MyRoutes.get(st.drawFrom) : null;
    var saved = copyOf || (st.drawFrom === '' ? {} : (st.v && st.v.myRoute) || (S.load() || {}).myRoute || {});
    if (!st.myPts) st.myPts = Array.isArray(saved.points) ? saved.points.slice(0, MAX_PTS).map(function (p) { return { name: p.name, lat: p.lat, lon: p.lon, stream: !!p.stream }; }) : [];
    if (st.myName == null) st.myName = saved.name || 'My route';
    var startPts = JSON.stringify(st.myPts);
    var pts = st.myPts, msg = h('div', { class: 'obresult', 'aria-live': 'polite' });
    var mapEl = h('div', { class: 'mymap', id: 'obMap', 'aria-label': 'Map for placing your route points' });
    var wrap = h('div', { class: 'mapwrap' }, [mapEl, h('div', { class: 'xhair', 'aria-hidden': 'true' })]);
    var mapNote = h('p', { class: 'ob-help', id: 'obMapNote', text: 'Loading the map\u2026' });
    var listEl = h('ol', { class: 'mypts', id: 'obPts' });
    var total = h('p', { class: 'ob-help', id: 'obTotal' });
    var addBtn = h('button', { type: 'button', class: 'ob-next', id: 'obAddPt', disabled: true, text: 'Add point here' });
    var map = null, layer = null;

    function drawMap() {
      if (!map) return;
      layer.clearLayers();
      if (pts.length > 1) L.polyline(pts.map(function (p) { return [p.lat, p.lon]; }), { color: '#0F5F7A', weight: 3, dashArray: '6 6' }).addTo(layer);
      pts.forEach(function (p, i) {
        L.marker([p.lat, p.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ptpin' + (p.stream ? ' stream' : ''), html: String(i + 1), iconSize: [28, 28] }) }).addTo(layer);
      });
    }
    function drawList() {
      var nm = 0; for (var i = 1; i < pts.length; i++) nm += legNm(pts[i - 1], pts[i]);
      total.textContent = pts.length ? pts.length + (pts.length === 1 ? ' point' : ' points') + (pts.length > 1 ? ' \u00b7 about ' + Math.round(nm) + ' nm' : '') : 'No points yet. Put the crosshair on your start and tap Add point here.';
      listEl.replaceChildren.apply(listEl, pts.map(function (p, i) {
        var nmIn = h('input', { type: 'text', value: p.name, maxlength: '30', autocomplete: 'off', id: 'pn_' + i, 'aria-label': 'Name of point ' + (i + 1) });
        nmIn.addEventListener('input', function () { p.name = nmIn.value; });
        var tick = h('input', { type: 'checkbox', id: 'ps_' + i, checked: p.stream });
        tick.addEventListener('change', function () { p.stream = tick.checked; drawMap(); });
        return h('li', {}, [
          h('span', { class: 'pnum' + (p.stream ? ' stream' : ''), text: String(i + 1) }),
          h('div', { class: 'pmain' }, [nmIn, h('label', { class: 'ptick', for: 'ps_' + i }, [tick, ' In the Gulf Stream'])]),
          h('button', { type: 'button', class: 'rm', 'aria-label': 'Remove point ' + (i + 1), text: '\u00d7', onclick: function () { pts.splice(i, 1); drawList(); drawMap(); } })
        ]);
      }));
      addBtn.disabled = !map || pts.length >= MAX_PTS;
      addBtn.textContent = pts.length >= MAX_PTS ? MAX_PTS + ' points is the most' : 'Add point here';
    }
    addBtn.addEventListener('click', function () {
      if (!map || pts.length >= MAX_PTS) return;
      var c = map.getCenter(), r5 = function (v) { return Math.round(v * 1e5) / 1e5; };
      pts.push({ name: 'Point ' + (pts.length + 1), lat: r5(c.lat), lon: r5(((c.lng + 540) % 360) - 180), stream: false });
      msg.textContent = '';
      drawList(); drawMap();
    });

    var nameIn = h('input', { type: 'text', id: 'obRouteName', value: st.myName, maxlength: '30', autocomplete: 'off' });
    nameIn.addEventListener('input', function () { st.myName = nameIn.value; });

    var screen = frame('Your own route', function () { st.myPts = null; st.myName = null; st.drawFrom = undefined; backToForm(); }, [
      h('p', { class: 'ob-lede', text: 'Move the map until the crosshair is on a point, then tap Add point here. Start to finish, in order.' }),
      wrap, mapNote, addBtn, total, listEl,
      h('label', { class: 'obfield' }, [h('span', { text: 'Route name' }), nameIn]),
      h('p', { class: 'ob-help', text: 'Tick \u201cIn the Gulf Stream\u201d for points where the no-north-wind rule should apply. Points are for the forecast only, not a course to steer.' })
    ], h('div', {}, [msg, h('button', { type: 'button', class: 'ob-next', id: 'obNext', text: 'Use my route', onclick: function () {
      if (pts.length < 2) { msg.textContent = 'Add at least 2 points: a start and a finish.'; return; }
      var out = pts.map(function (p, i) { return { name: clip(p.name, 30) || 'Point ' + (i + 1), lat: p.lat, lon: p.lon, stream: !!p.stream }; });
      // Saved in My routes now (a route library, like loading a file); the setup's choice of it
      // still waits for Save my setup. A copy left unchanged keeps its full line.
      var same = copyOf && JSON.stringify(pts) === startPts;
      var mine = { name: clip(st.myName, 30) || 'My route', line: same ? MyRoutes.lineOf(copyOf) : out.map(function (p) { return [p.lat, p.lon]; }), points: out };
      // Changing a saved route keeps its id (review #2); a new drawing is a new saved route.
      var res = copyOf ? MyRoutes.update(copyOf.id, mine) : MyRoutes.save(Object.assign({ source: 'drawn' }, mine));
      if (!res.ok) { msg.textContent = res.message; return; }
      st.v.routeId = res.id; st.v.routeDir = 'over'; st.myPts = null; st.myName = null; st.drawFrom = undefined;
      backToForm();
      if (st.saveDraft) st.saveDraft();
    } })]));

    drawList();
    loadLeaflet().then(function () {
      if (!document.body.contains(mapEl)) return;
      // No + and \u2212 (RJ, app-wide): pinch to zoom; Satellite and Whole
      // route buttons, as on the other maps (tripmap.js).
      map = L.map(mapEl, { zoomControl: false, attributionControl: true });
      var chart = addChartLayers(map);
      chart.addButton('Whole route', function () {
        if (pts.length) map.fitBounds(pts.map(function (p) { return [p.lat, p.lon]; }), { padding: [30, 30], maxZoom: 12, animate: false });
        else map.setView([26.3, -79.4], 7, { animate: false });
      });
      layer = L.layerGroup().addTo(map);
      map.on('click', function (e) { map.panTo(e.latlng); });
      if (pts.length) map.fitBounds(pts.map(function (p) { return [p.lat, p.lon]; }), { padding: [30, 30], maxZoom: 12 });
      else map.setView([26.3, -79.4], 7);
      setTimeout(function () { map.invalidateSize(); }, 120);
      mapNote.textContent = 'Pinch to zoom. Numbered dots are your points; blue ones are in the Stream.';
      drawList(); drawMap();
    }).catch(function () {
      mapNote.textContent = 'The map needs signal. Pick a route above for now, or try again when you\u2019re online.';
      mapNote.className = 'ob-placeholder';
    });
    return screen;
  }

  // ---------- Done: the first verdict ----------
  // Tomorrow's best departure on today's route, judged with the saved limits,
  // using the Plan page's own forecast code (forecast.js, mysetup.js).
  function firstVerdict(box) {
    // Same badge colours and words as the Plan page.
    var WORDS = ['GO', 'CROSS-ABLE', 'NO-GO'], CLS = ['go', 'maybe', 'no'];
    var SAY = ['Looks like a go', 'Crossable, not comfortable', 'Not today'];
    function show(kids) { box.replaceChildren.apply(box, kids); }
    if (typeof loadForecast !== 'function') return;
    Object.assign(MY, readMySetup());
    Object.assign(RT, buildRoute());
    var day = etDate(new Date(Date.now() + 86400e3));
    var label = h('span', { class: 'vlabel', text: 'Tomorrow \u00b7 ' + RT.orig + ' \u2192 ' + RT.dest });
    show([label, h('p', { class: 'ob-help', text: 'Checking tomorrow\u2019s forecast\u2026' })]);
    loadForecast().then(function () {
      // Plan's own rule: same departure hours, after-dark marking and Best pick.
      var lastPt = FC.route[FC.route.length - 1], dd = (lastPt && lastPt.w && lastPt.w.daily) || FC.daily, k = dd && dd.time ? dd.time.indexOf(day) : -1;
      var sunMs = k >= 0 && dd.sunset && dd.sunset[k] ? etMs(dd.sunset[k]) : null;
      var anyData = false;
      var best = TripMath.firstBest(TripMath.depHours(false, 0, null), function (hr) { var o = scoreRun(etTime(day, hr)); if (o.level >= 0) anyData = true; return o; }, sunMs);
      if (!best && anyData) { show([label, h('p', { class: 'ob-help', text: 'Every departure tomorrow would arrive after dark. Open your plan to compare the days.' })]); return; }
      if (!best) { show([label, h('p', { class: 'ob-help', text: 'The forecast doesn\u2019t reach tomorrow yet. Open your plan to see the days it covers.' })]); return; }
      var arr = best.rows[best.rows.length - 1].t;
      show([label,
        h('div', { class: 'vrow' }, [
          h('span', { class: 'vbadge ' + CLS[best.level], id: 'obWord', text: WORDS[best.level] }),
          h('span', { class: 'vwhy' }, [h('b', { class: 'vsay', text: SAY[best.level] }), 'Best departure ', h('b', { text: fmtT(best.dep) }), '. Worst seas ' + best.worstWave.toFixed(1) + ' ft. ' + RT.dest + ' about ' + fmtT(arr) + '.'])
        ]),
        best.flags.length ? h('p', { class: 'ob-help', text: best.flags[0] }) : null,
        h('p', { class: 'ob-help', text: 'Judged with your limits: seas ' + MY.seasFt + ' ft, wind ' + MY.windKt + ' kt' + (typeof WavePeriod !== 'undefined' && WavePeriod.isOn() ? ', wave period' : '') + ', at ' + MY.cruiseKt + ' kt. Forecasts can be wrong; the captain decides.' })
      ].filter(Boolean));
    }).catch(function () {
      show([label, h('p', { class: 'ob-help', text: 'Couldn\u2019t reach the forecast. Open your plan when you have signal.' })]);
    });
  }

  function done() {
    var names = (S.load() || {}).followers || [];
    names = names.map(function (x) { return x.name; }).filter(Boolean);
    var follow = names.length ? names.slice(0, -1).join(', ') + (names.length > 1 ? ' and ' : '') + names[names.length - 1] + (names.length > 1 ? ' get' : ' gets') + ' a link to watch you cross when you start a trip.' : 'Add the people who worry about you in ☰ Menu → Setup.';
    var verdictBox = h('div', { class: 'ob-card', id: 'obVerdict' });
    firstVerdict(verdictBox);
    return h('div', { class: 'ob' }, [previewBanner(), h('main', { class: 'ob-body' }, [h('div', { class: 'ob-in donebox' }, [
      h('span', { class: 'kicker', text: 'You’re set' }),
      h('h1', { text: 'Here\u2019s your first answer.' }),
      verdictBox,
      h('div', { class: 'ob-card tips' }, [h('b', { text: 'Tips' }),
        h('span', { text: '• ' + follow }),
        h('span', { text: '• Add it to your Home Screen: Share → Add to Home Screen' }),
        h('span', { text: '• Change anything later in ☰ Menu → Setup' })]),
      h('a', { class: 'ob-next', id: 'obOpen', href: 'index.html#captain', text: 'Open my plan' }),
      h('a', { class: 'ob-second', href: 'menu.html', text: 'Back to Menu' }),
      planningAid()
    ])])]);
  }

  var SCREENS = { mymap: mymap, done: done };
  function render() {
    if (st.screen === 'welcome') app.replaceChildren(h('div', { class: 'ob' }, [previewBanner(), welcome()]));
    else if (st.screen === 'form') { if (!st.formEl) st.formEl = formPage(); app.replaceChildren(st.formEl); }
    else app.replaceChildren(SCREENS[st.screen]());
    if (st.screen === 'welcome') document.title = (location.pathname.indexOf('/beta/') !== -1 ? 'BETA · ' : '') + 'Setup · Crossing';
  }
  // setup.html#draw (Draw a new route) or #draw=<id> (Make a copy to change), from the Where to sheet on
  // Live or the Plan page: open the drawing tool over the Setup page (routes step 4).
  var drawHash = /^#draw(?:=([^&]+))?$/.exec(location.hash || '');
  if (drawHash) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    st.screen = 'form'; render();
    st.drawFrom = drawHash[1] ? decodeURIComponent(drawHash[1]) : '';
    openMap();
  } else render();
})();
