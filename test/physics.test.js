const test = require('node:test');
const assert = require('node:assert/strict');
const Physics = require('../src/physics.js');
const Terrain = require('../src/terrain.js');

function flat(w, h, top) {
  const t = Terrain.createTerrain(w, h);
  Terrain.fillFromHeights(t, new Array(w).fill(top));
  return t;
}

test('angle 0 fires right, 90 straight up, 180 left', () => {
  const r = Physics.launchVelocity(0, 1000);
  assert.ok(Math.abs(r.vx - Physics.MAX_SPEED) < 1e-6);
  assert.ok(Math.abs(r.vy) < 1e-6);
  const up = Physics.launchVelocity(90, 500);
  assert.ok(Math.abs(up.vx) < 1e-6);
  assert.ok(Math.abs(up.vy + Physics.MAX_SPEED / 2) < 1e-6);
  const l = Physics.launchVelocity(180, 1000);
  assert.ok(l.vx < 0);
});

test('with no wind a shell lands where the range formula says', () => {
  const t = flat(4000, 1200, 1000);
  const angle = 45;
  const power = 600;
  const g = 300;
  const v = (power / 1000) * Physics.MAX_SPEED;
  const expected = (v * v * Math.sin((2 * angle * Math.PI) / 180)) / g;
  const r = Physics.simulateShot({ terrain: t, x: 100, y: 999, angle, power, gravity: g, dt: 1 / 480 });
  assert.equal(r.hit, 'terrain');
  const got = r.x - 100;
  assert.ok(Math.abs(got - expected) / expected < 0.02, `expected ${expected.toFixed(0)} got ${got.toFixed(0)}`);
});

test('a tailwind carries a shell further and a headwind cuts it short', () => {
  const t = flat(3000, 800, 700);
  const base = { terrain: t, x: 200, y: 699, angle: 50, power: 550, gravity: 300 };
  const calm = Physics.simulateShot(base);
  const tail = Physics.simulateShot(Object.assign({ wind: 40 }, base));
  const head = Physics.simulateShot(Object.assign({ wind: -40 }, base));
  assert.ok(tail.x > calm.x + 50);
  assert.ok(head.x < calm.x - 50);
});

test('stronger gravity shortens a shot', () => {
  const t = flat(3000, 800, 700);
  const base = { terrain: t, x: 200, y: 699, angle: 50, power: 550 };
  const low = Physics.simulateShot(Object.assign({ gravity: Physics.GRAVITY.low }, base));
  const high = Physics.simulateShot(Object.assign({ gravity: Physics.GRAVITY.high }, base));
  assert.ok(low.x > high.x);
});

test('open edges lose the shell, bouncy walls send it back, wrapping brings it round', () => {
  const body = { x: -3, y: 50, vx: -100, vy: 0 };
  assert.equal(Physics.applyWalls(Object.assign({}, body), 100, 'open'), 'out');
  const b = Object.assign({}, body);
  assert.equal(Physics.applyWalls(b, 100, 'bounce'), 'bounce');
  assert.ok(b.x >= 0 && b.vx > 0);
  const w = Object.assign({}, body);
  assert.equal(Physics.applyWalls(w, 100, 'wrap'), 'wrap');
  assert.ok(w.x > 90 && w.x < 100);
  assert.equal(Physics.applyWalls({ x: 50, y: 0, vx: 0, vy: 0 }, 100, 'open'), null);
});

test('a shot off the edge of an open map reports out', () => {
  const t = flat(300, 300, 280);
  const r = Physics.simulateShot({ terrain: t, x: 250, y: 270, angle: 10, power: 900 });
  assert.equal(r.hit, 'out');
});

test('a shell ignores its own beetle just after firing but not other beetles', () => {
  const tanks = [
    { id: 0, x: 100, y: 100, alive: true },
    { id: 1, x: 200, y: 100, alive: true },
  ];
  assert.equal(Physics.tankAt(100, 100, tanks, 0, 0.05), null);
  assert.equal(Physics.tankAt(100, 100, tanks, 0, 1).id, 0);
  assert.equal(Physics.tankAt(203, 98, tanks, 0, 0.05).id, 1);
  tanks[1].alive = false;
  assert.equal(Physics.tankAt(203, 98, tanks, 0, 0.05), null);
});

test('a beetle standing in the path stops the shell', () => {
  const t = flat(1000, 600, 500);
  const tanks = [{ id: 1, x: 300, y: 494, alive: true }];
  const r = Physics.simulateShot({ terrain: t, x: 100, y: 490, angle: 5, power: 700, tanks, ownerId: 0 });
  assert.equal(r.hit, 'tank');
  assert.equal(r.tankId, 1);
});

test('a hill in the way stops the shell', () => {
  const t = flat(1000, 600, 500);
  for (let x = 200; x < 220; x++) for (let y = 300; y < 500; y++) Terrain.setSolid(t, x, y, true);
  const r = Physics.simulateShot({ terrain: t, x: 100, y: 490, angle: 10, power: 700 });
  assert.equal(r.hit, 'terrain');
  assert.ok(r.x >= 199 && r.x < 206);
});

test('blast damage is strongest in the middle and gone past the edge', () => {
  const full = Physics.blastDamage(0, 30, 60);
  const mid = Physics.blastDamage(20, 30, 60);
  const edge = Physics.blastDamage(40, 30, 60);
  assert.equal(full, 60);
  assert.ok(mid > 0 && mid < full);
  assert.equal(edge, 0);
  let last = Infinity;
  for (let d = 0; d < 45; d += 3) {
    const v = Physics.blastDamage(d, 30, 60);
    assert.ok(v <= last);
    last = v;
  }
});

test('a hurt beetle cannot fire as hard', () => {
  assert.equal(Physics.maxPowerFor(100), 1000);
  assert.equal(Physics.maxPowerFor(50), 550);
  assert.equal(Physics.maxPowerFor(0), 100);
  assert.equal(Physics.maxPowerFor(140), 1000);
});

test('the muzzle sits at the end of the barrel', () => {
  const m = Physics.muzzlePoint(100, 100, 0);
  assert.ok(Math.abs(m.x - (100 + Physics.BARREL_LENGTH)) < 1e-9);
  const up = Physics.muzzlePoint(100, 100, 90);
  assert.ok(up.y < 100 - Physics.BARREL_LENGTH + 1e-9);
});
