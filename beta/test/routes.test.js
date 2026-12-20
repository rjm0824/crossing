// Route model tests (routes design, build step 1). Run: node --test beta/test/routes.test.js
const test = require('node:test');
const assert = require('node:assert');
const RL = require('../js/route-line.js');

test('lengthNm: one degree of latitude is about 60 nm', () => {
  assert.ok(Math.abs(RL.lengthNm([[26, -80], [27, -80]]) - 60) < 0.2);
});
test('thin keeps ends and fits the count', () => {
  const line = Array.from({ length: 3000 }, (_, i) => [26 + i * 0.0003, -80 + Math.sin(i / 50) * 0.01]);
  const out = RL.thin(line, 1000);
  assert.ok(out.length <= 1000 && out.length >= 2);
  assert.deepStrictEqual(out[0], line[0]);
  assert.deepStrictEqual(out[out.length - 1], line[2999]);
});
test('thin leaves short lines alone', () => {
  const line = [[26, -80], [26.1, -79.9], [26.2, -79.8]];
  assert.deepStrictEqual(RL.thin(line, 300), line);
});
test('thin copes with a loop and repeated points (Review Focus 3)', () => {
  const loop = [[26, -80], [26, -80], [26.01, -80], [26.01, -79.99], [26, -79.99], [26, -80]];
  const out = RL.thin(RL.dedupe(loop), 3);
  assert.ok(out.length >= 2 && out.length <= 3);
});
test('encode and decode round-trip at 5 decimals', () => {
  const line = [[26.77221, -80.03012], [26.8, -79.5], [26.77, -77.33]];
  assert.deepStrictEqual(RL.decode(RL.encode(line)), line);
  assert.strictEqual(RL.encode([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]), '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
});
test('dedupe drops bad and repeated points', () => {
  assert.deepStrictEqual(RL.dedupe([[26, -80], [26, -80], [91, 0], [NaN, 1], [26.1, -80]]), [[26, -80], [26.1, -80]]);
});
