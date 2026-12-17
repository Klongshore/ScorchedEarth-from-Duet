const test = require('node:test');
const assert = require('node:assert/strict');
const Terrain = require('../src/terrain.js');
const { createRng } = require('../src/rng.js');

function flat(w, h, top) {
  const t = Terrain.createTerrain(w, h);
  Terrain.fillFromHeights(t, new Array(w).fill(top));
  return t;
}

function noFloatingDirt(t) {
  for (let x = 0; x < t.width; x++) {
    for (let y = 0; y < t.height - 1; y++) {
      if (Terrain.isSolid(t, x, y) && !Terrain.isSolid(t, x, y + 1)) return false;
    }
  }
  return true;
}

test('the same seed builds the same landscape', () => {
  const a = Terrain.createTerrain(300, 200);
  const b = Terrain.createTerrain(300, 200);
  Terrain.generate(a, createRng(99), 'crags');
  Terrain.generate(b, createRng(99), 'crags');
  assert.deepEqual(a.cells, b.cells);
});

test('a different seed builds a different landscape', () => {
  const a = Terrain.createTerrain(300, 200);
  const b = Terrain.createTerrain(300, 200);
  Terrain.generate(a, createRng(1), 'hills');
  Terrain.generate(b, createRng(2), 'hills');
  assert.notDeepEqual(a.cells, b.cells);
});

test('every landscape style leaves ground in every column, within sensible heights', () => {
  for (const style of Terrain.STYLES) {
    const t = Terrain.createTerrain(480, 270);
    const used = Terrain.generate(t, createRng(5), style);
    assert.equal(used, style);
    for (let x = 0; x < t.width; x++) {
      const top = Terrain.surfaceY(t, x);
      assert.ok(top >= t.height * 0.2 && top <= t.height * 0.93, `${style} column ${x} top ${top}`);
    }
    assert.ok(noFloatingDirt(t), `${style} starts settled`);
  }
});

test('a random style is picked when none is named', () => {
  const t = Terrain.createTerrain(200, 120);
  const used = Terrain.generate(t, createRng(3), null);
  assert.ok(Terrain.STYLES.includes(used));
});

test('the floor below the map counts as solid and the sides do not', () => {
  const t = Terrain.createTerrain(50, 50);
  assert.equal(Terrain.isSolid(t, 10, 50), true);
  assert.equal(Terrain.isSolid(t, -1, 49), false);
  assert.equal(Terrain.isSolid(t, 50, 49), false);
  assert.equal(Terrain.isSolid(t, 10, -5), false);
});

test('an explosion carves a round hole and reports the dirt removed', () => {
  const t = flat(200, 200, 100);
  const before = Terrain.countSolid(t);
  const removed = Terrain.carveCircle(t, 100, 100, 20);
  assert.ok(removed > 500 && removed < Math.PI * 20 * 20);
  assert.equal(Terrain.countSolid(t), before - removed);
  assert.equal(Terrain.isSolid(t, 100, 110), false);
  assert.equal(Terrain.isSolid(t, 100, 125), true);
  assert.equal(Terrain.isSolid(t, 130, 110), true);
});

test('carving air removes nothing', () => {
  const t = flat(100, 100, 80);
  assert.equal(Terrain.carveCircle(t, 50, 20, 10), 0);
});

test('a dirt ball adds dirt', () => {
  const t = flat(200, 200, 150);
  const added = Terrain.addCircle(t, 100, 100, 15);
  assert.ok(added > 600);
  assert.equal(Terrain.isSolid(t, 100, 100), true);
});

test('loose dirt falls one row per settle step', () => {
  const t = flat(10, 20, 15);
  Terrain.setSolid(t, 4, 5, true);
  Terrain.markDirty(t, 0, 9);
  const moved = Terrain.settleStep(t);
  assert.equal(moved, 1);
  assert.equal(Terrain.isSolid(t, 4, 5), false);
  assert.equal(Terrain.isSolid(t, 4, 6), true);
});

test('dirt left hanging over a crater falls until it rests on the ground', () => {
  const t = flat(200, 200, 60);
  // Undercut a slab: hollow out below row 90 so rows 60..89 float.
  for (let x = 80; x < 120; x++) for (let y = 90; y < 150; y++) Terrain.setSolid(t, x, y, false);
  Terrain.markDirty(t, 80, 119);
  const before = Terrain.countSolid(t);
  const steps = Terrain.settleAll(t);
  assert.ok(steps > 50, `took ${steps} steps`);
  assert.equal(Terrain.countSolid(t), before, 'falling keeps every grain');
  assert.ok(noFloatingDirt(t));
  assert.equal(Terrain.surfaceY(t, 100), 120);
  assert.equal(Terrain.surfaceY(t, 79), 60);
});

test('settling a calm map does nothing', () => {
  const t = flat(100, 100, 50);
  assert.equal(Terrain.settleStep(t), 0);
});

test('a tunnel opens a passage between two points', () => {
  const t = flat(200, 200, 50);
  Terrain.carveTunnel(t, 50, 100, 150, 140, 5);
  for (let i = 0; i <= 10; i++) {
    const x = 50 + i * 10;
    const y = 100 + i * 4;
    assert.equal(Terrain.isSolid(t, x, y), false, `tunnel open at ${x},${y}`);
  }
  assert.equal(Terrain.isSolid(t, 100, 100), true);
});

test('a pad under a beetle is flat', () => {
  const t = Terrain.createTerrain(300, 200);
  Terrain.generate(t, createRng(8), 'crags');
  const top = Terrain.flattenPad(t, 150, 12);
  for (let x = 138; x <= 162; x++) assert.equal(Terrain.surfaceY(t, x), top);
});

test('ground below finds the floor of a cave, not the roof', () => {
  const t = flat(100, 100, 20);
  for (let x = 40; x < 60; x++) for (let y = 50; y < 60; y++) Terrain.setSolid(t, x, y, false);
  assert.equal(Terrain.surfaceY(t, 50), 20);
  assert.equal(Terrain.groundBelow(t, 50, 52), 60);
});
