// Builds beta/js/tide-stations.js from NOAA's list of tide prediction stations
// (routes step 4b: the automatic start tide). Run once, and again only to refresh:
//   node tools/make-tide-stations.mjs            (downloads the list)
//   node tools/make-tide-stations.mjs stations.json   (uses a saved copy)
// Keeps stations between 20 and 32 N and 84 and 72 W (Florida, the Bahamas and nearby).
import { readFileSync, writeFileSync } from 'node:fs';
const LIST_URL = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions';
const src = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : await (await fetch(LIST_URL)).json();
// "GOVERNMENT CUT, MIAMI HARBOR ENTRANCE" reads better as "Government Cut, Miami Harbor Entrance".
const tidy = n => (n === n.toUpperCase() ? n.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : n).replace(/\s+/g, ' ').trim();
const rows = src.stations
  .filter(s => s.lat >= 20 && s.lat <= 32 && s.lng >= -84 && s.lng <= -72 && /^[A-Z0-9]{5,10}$/.test(s.id))
  .map(s => [s.id, tidy(s.name), Math.round(s.lat * 1e4) / 1e4, Math.round(s.lng * 1e4) / 1e4])
  .sort((a, b) => a[0] < b[0] ? -1 : 1);
const body = `// ---------- NOAA tide stations near our waters (routes step 4b: the automatic start tide) ----------
// Made by tools/make-tide-stations.mjs from NOAA's station list (${new Date().toISOString().slice(0, 10)}, ${rows.length} stations,
// 20 to 32 N, 84 to 72 W). Built in, so finding the nearest station works with no signal.
// [id, name, lat, lon]. Planning aid, not for navigation.
var TIDE_STATIONS = ${JSON.stringify(rows).replace(/\],\[/g, '],\n[')};
`;
writeFileSync(new URL('../beta/js/tide-station-list.js', import.meta.url), body);
console.log('wrote', rows.length, 'stations');
