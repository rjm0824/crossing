// ---------- The route the Plan page plans (MVP row 9) ----------
// Plan page only, after mysetup.js. For the Abaco route (or no setup) it hands
// back the very same points, distances and names as today (settings.js and
// helpers.js, read only: the Live screen uses them and is frozen until after
// the crossing). For another route it builds them from the route's points and
// its own line (routes step 2; straight lines when it has none), Stream marks as the no-north-wind rule, and
// the order reversed for the trip home.
function buildRoute() {
  const r = MY.route;
  if (!r || r.id === 'abaco') {
    return { abaco: true, id: 'abaco', name: r ? r.name : 'West Palm → Abaco via Green Turtle',
      wp: WP, track: TRACK, cum: cum, totalNm: TOTAL_NM, orig: ORIG, dest: DEST };
  }
  let wp = r.points.map(p => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon, ocean: !!p.stream }));
  if (HOME) wp = wp.slice().reverse();
  // The route's own line when it has one (routes step 2), else straight lines between its points.
  let track = Array.isArray(r.track) && r.track.length >= 2 ? r.track.map(p => ({ lat: p.lat, lon: p.lon })) : wp.map(p => ({ lat: p.lat, lon: p.lon }));
  if (HOME && Array.isArray(r.track) && r.track.length >= 2) track.reverse();
  // Distance along the line to each point: the nearest line spot, never going back.
  const along = [0];
  for (let j = 1; j < track.length; j++) along.push(along[j - 1] + nm(track[j - 1], track[j]));
  let from = 0;
  const c = wp.map((p, i) => {
    if (i === 0) return 0;
    if (i === wp.length - 1) return along[along.length - 1];
    let b = from, bd = 1e9;
    for (let j = from; j < track.length; j++) { const d = nm(p, track[j]); if (d < bd) { bd = d; b = j; } }
    from = b;
    return along[b];
  });
  return { abaco: false, id: r.id, name: r.name, wp, track, cum: c, totalNm: along[along.length - 1],
    orig: wp[0].name, dest: wp[wp.length - 1].name };
}
const RT = buildRoute();   // the Setup page refreshes it with Object.assign(RT, buildRoute())
// Route names can be typed by the captain, so any name going into page code
// is shown as plain text. (Abaco's fixed names have no special characters,
// so its page is unchanged.)
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
