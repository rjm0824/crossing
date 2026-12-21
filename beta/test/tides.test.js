// The automatic start tide (routes step 4b). Run: node --test beta/test/tides.test.js
const test = require('node:test');
const assert = require('node:assert');
const TS = require('../js/tide-stations.js');

test('nearest finds Port of Palm Beach for Palm Beach Inlet', () => {
  const s = TS.nearest(26.7722, -80.0301);
  assert.strictEqual(s.id, '8722588');
  assert.strictEqual(s.name, 'Port of Palm Beach');
  assert.ok(s.nm < 2, String(s.nm));
});
test('nearest finds Government Cut for Government Cut', () => {
  assert.strictEqual(TS.nearest(25.7625, -80.1265).id, '8723178');
});
test('nearest returns null 15 nm offshore with maxNm 10', () => {
  // 15 nm east of the Palm Beach coast, in the Gulf Stream.
  assert.strictEqual(TS.nearest(26.70, -79.72, 10), null);
});
test('the start tide words for station, model and neither', () => {
  assert.deepStrictEqual(TS.startText('Palm Beach Inlet', { station: { name: 'Port of Palm Beach', nm: 1.2 } }),
    { title: 'PORT OF PALM BEACH TIDE', line: 'Port of Palm Beach tide (NOAA station, 1 nm away)' });
  assert.deepStrictEqual(TS.startText('Alice Town', { model: true }),
    { title: 'ALICE TOWN TIDE (MODEL)', line: 'Alice Town (model estimate)' });
  assert.deepStrictEqual(TS.startText('Alice Town', {}), { title: '', line: 'Tide not available for Alice Town' });
});
test('the built-in list covers our waters and has no duplicate ids', () => {
  const ids = new Set();
  const ctx = {};
  new Function('ctx', require('fs').readFileSync(require('path').join(__dirname, '..', 'js', 'tide-station-list.js'), 'utf8') + '\nctx.l = TIDE_STATIONS;')(ctx);
  ctx.l.forEach(s => { assert.ok(!ids.has(s[0]), s[0]); ids.add(s[0]); assert.ok(s[2] >= 20 && s[2] <= 32 && s[3] >= -84 && s[3] <= -72, s.join()); });
  assert.ok(ctx.l.length > 300);
});
