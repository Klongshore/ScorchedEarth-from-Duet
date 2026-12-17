const test = require('node:test');
const assert = require('node:assert/strict');
const { createRng } = require('../src/rng.js');

test('the same seed gives the same numbers', () => {
  const a = createRng(123);
  const b = createRng(123);
  for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
});

test('numbers stay in range', () => {
  const r = createRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = r.next();
    assert.ok(v >= 0 && v < 1);
    const n = r.int(3, 6);
    assert.ok(n >= 3 && n <= 6 && Number.isInteger(n));
  }
});

test('shuffle keeps every item', () => {
  const r = createRng(9);
  const out = r.shuffle([1, 2, 3, 4, 5, 6]);
  assert.deepEqual(out.slice().sort(), [1, 2, 3, 4, 5, 6]);
});
