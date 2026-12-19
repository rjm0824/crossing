// ---------- "Show me around": a short tour of the app (Batch 6) ----------
// Five full-screen cards, one at a time: where things are in the app, for a
// captain who sets it up without RJ beside him. Cards work with no signal and
// with large text.
// Opened only from Menu → Show me around (RJ, Dec 18: not shown by itself after
// Setup; pop-up tips on the real screens come in a later step). Done or Skip
// goes back to Menu: a step back when it was opened from Menu (so the history
// is not Menu → Menu), else Menu in its place. Saves nothing on the phone.
// Undo: delete this file, tour.html and css/tour.css, and the Menu row.
var Tour = (function () {
  'use strict';
  var DONE = 'menu.html';   // where Done and Skip go

  var CARDS = [
    { title: 'Plan: should you go?', icon: 'call', text: [
      'The Plan tab gives the call for a day: GO, Crossable or No-go, from the seas and wind along your route.',
      'Under it, Departure times show the best times to leave. Tap a time to compare.',
      'It is a planning aid; you decide.'] },
    { title: 'Best day and more detail', icon: 'week', text: [
      'Best day this week shows the best day to leave for your trip.',
      'More detail, at the bottom of Plan, holds Get ready, Inside water, Fuel and arrival, and Check the sources.'] },
    { title: 'Live: start a trip', icon: 'start', text: [
      'When you leave, open the Live tab, check Where to and tap Start trip.',
      'Your first trip asks for an invite code: ask the person who invited you for yours. Try a practice trip first from Live or Menu: no code, nothing sent.',
      'Adjust this trip, under the button, changes the overdue time, when you left and your home port.'] },
    { title: 'During a trip', icon: 'bar', text: [
      'Two buttons stay at the bottom: Stop sharing, and Copy tracking link.',
      'Everything else, like "All good" to family or adding an hour, is in Trip tools.'] },
    { title: 'Family follow along', icon: 'family', text: [
      'Nobody gets the link by itself: you send it after you start. Once your trip has started, send your tracking link with Trip tools \u203a Send tracking link, or from the Family tab (Share again).',
      'The people who follow you need no app.'],
      aid: 'Planning aid, not for navigation. The captain decides.' }
  ];

  // How Done and Skip leave: 'back' when the page before was this app's Menu, else 'replace'.
  function leaveBy(referrer, origin) {
    var u;
    try { u = new URL(referrer); } catch (e) { return 'replace'; }
    return u.origin === origin && /(^|\/)menu\.html$/.test(u.pathname) ? 'back' : 'replace';
  }

  return { CARDS: CARDS, DONE: DONE, leaveBy: leaveBy };
})();
if (typeof module !== 'undefined') module.exports = Tour;

// ---------- The tour page (tour.html only) ----------
if (typeof document !== 'undefined') (function () {
  var root = document.getElementById('tour');
  if (!root) return;
  if (window.self === window.top) document.getElementById('previewBar').style.display = 'block';

  var NS = 'http://www.w3.org/2000/svg';
  // Small drawings in the app's own colours (look.css names).
  var ICONS = {
    call: '<circle cx="22" cy="32" r="14" fill="var(--gofill)"/><circle cx="50" cy="32" r="14" fill="var(--maybefill)"/><circle cx="78" cy="32" r="14" fill="var(--nofill)"/>' +
      '<rect x="8" y="54" width="22" height="8" rx="4" fill="var(--accent)"/><rect x="39" y="54" width="22" height="8" rx="4" fill="var(--edge)"/><rect x="70" y="54" width="22" height="8" rx="4" fill="var(--edge)"/>',
    week: '<rect x="8" y="10" width="84" height="54" rx="8" fill="none" stroke="var(--edge)" stroke-width="3"/><path d="M8 24 H92" stroke="var(--edge)" stroke-width="3"/>' +
      '<rect x="18" y="32" width="12" height="10" rx="2" fill="var(--edge)"/><rect x="36" y="32" width="12" height="10" rx="2" fill="var(--gofill)"/><rect x="54" y="32" width="12" height="10" rx="2" fill="var(--edge)"/><rect x="72" y="32" width="12" height="10" rx="2" fill="var(--edge)"/>' +
      '<rect x="18" y="48" width="12" height="10" rx="2" fill="var(--edge)"/><rect x="36" y="48" width="12" height="10" rx="2" fill="var(--edge)"/><rect x="54" y="48" width="12" height="10" rx="2" fill="var(--edge)"/>',
    start: '<rect x="10" y="40" width="80" height="22" rx="8" fill="var(--accent)"/><path d="M10 22 C30 6 62 30 90 12" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="6 6" stroke-linecap="round"/>' +
      '<circle cx="10" cy="22" r="5" fill="var(--edge)"/><circle cx="90" cy="12" r="5" fill="var(--edge)"/><rect x="34" y="48" width="32" height="6" rx="3" fill="var(--onaccent)"/>',
    bar: '<rect x="26" y="2" width="48" height="66" rx="8" fill="none" stroke="var(--edge)" stroke-width="3"/><rect x="31" y="44" width="18" height="8" rx="3" fill="var(--nofill)"/><rect x="51" y="44" width="18" height="8" rx="3" fill="var(--accent)"/>' +
      '<rect x="29" y="56" width="42" height="9" rx="2" fill="var(--bar)"/><circle cx="50" cy="24" r="6" fill="var(--gofill)"/>',
    family: '<path d="M50 62 C20 42 12 30 18 20 C24 10 40 10 50 24 C60 10 76 10 82 20 C88 30 80 42 50 62 Z" fill="var(--nofill)"/>' +
      '<path d="M36 34 H64" stroke="var(--onno)" stroke-width="4" stroke-linecap="round"/><circle cx="34" cy="34" r="4" fill="var(--onno)"/><circle cx="66" cy="34" r="4" fill="var(--onno)"/>'
  };

  var i = 0, n = Tour.CARDS.length;
  var card = document.getElementById('tourCard'), dots = document.getElementById('tourDots');
  var back = document.getElementById('tourBack'), fwd = document.getElementById('tourNext'), skip = document.getElementById('tourSkip');
  var count = document.getElementById('tourCount');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  for (var d = 0; d < n; d++) { var s = document.createElement('span'); s.className = 'tdot'; dots.appendChild(s); }

  function draw(dir) {
    var c = Tour.CARDS[i];
    var art = document.createElement('div'); art.className = 'tart'; art.setAttribute('aria-hidden', 'true');
    art.innerHTML = '<svg xmlns="' + NS + '" viewBox="0 0 100 70" width="120" height="84">' + ICONS[c.icon] + '</svg>';
    var h = document.createElement('h1'); h.id = 'tourTitle'; h.tabIndex = -1; h.textContent = c.title;
    var kids = [art, h];
    c.text.forEach(function (t) { var p = document.createElement('p'); p.textContent = t; kids.push(p); });
    if (c.aid) {
      var a = document.createElement('p'); a.className = 'taid';
      var b = document.createElement('b'); b.textContent = 'Planning aid, not for navigation.';
      a.appendChild(b); a.appendChild(document.createTextNode(' The captain decides.'));
      kids.push(a);
    }
    card.replaceChildren.apply(card, kids);
    card.scrollTop = 0;
    moreCue();
    if (dir && !reduce) { card.classList.remove('in-l', 'in-r'); void card.offsetWidth; card.classList.add(dir > 0 ? 'in-r' : 'in-l'); }
    count.textContent = 'Step ' + (i + 1) + ' of ' + n;
    Array.prototype.forEach.call(dots.children, function (x, k) { x.classList.toggle('on', k === i); });
    var hadFocus = document.activeElement === back;
    back.hidden = i === 0;
    fwd.textContent = i === n - 1 ? 'Done' : 'Next';
    if (hadFocus && back.hidden) fwd.focus();
    document.title = (location.pathname.indexOf('/next/') !== -1 ? 'PREVIEW · ' : '') + 'Show me around · Crossing';
  }
  // Large text: when the words scroll inside the card, say so until the end.
  function moreCue() {
    var m = document.getElementById('tourMore');
    if (m) m.hidden = !(card.scrollHeight > card.clientHeight + 2 && card.scrollTop + card.clientHeight < card.scrollHeight - 4);
  }
  card.addEventListener('scroll', moreCue);
  window.addEventListener('resize', moreCue);
  function go(dir) {
    var k = i + dir;
    if (k < 0) return;
    if (k >= n) { finish(); return; }
    i = k; draw(dir);
  }
  function finish() {
    if (Tour.leaveBy(document.referrer, location.origin) === 'back' && history.length > 1) history.back();
    else location.replace(Tour.DONE);
  }

  back.addEventListener('click', function () { go(-1); });
  fwd.addEventListener('click', function () { go(1); });
  skip.addEventListener('click', finish);
  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  });
  // Swipe left for the next card, right for the one before (the buttons stay).
  var x0 = null, y0 = 0;
  root.addEventListener('touchstart', function (e) { if (e.touches.length !== 1) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  root.addEventListener('touchend', function (e) {
    if (x0 == null) return;
    var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    go(dx < 0 ? 1 : -1);
  }, { passive: true });
  draw(0);
})();
