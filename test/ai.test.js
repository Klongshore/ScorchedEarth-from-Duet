const test = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../src/ai.js');
const Game = require('../src/game.js');
const Weapons = require('../src/weapons.js');
const { flatGame, settle } = require('./helpers.js');

test('with perfect aim the solver finds a shot that lands on the target', () => {
  const g = flatGame([150, 700]);
  const best = AI.solveShot(g, g.players[0], g.players[1], { windSense: 1 });
  assert.ok(best.error < 12, `missed by ${best.error}`);
});

test('the solver aims left when the target is on the left', () => {
  const g = flatGame([800, 200]);
  const best = AI.solveShot(g, g.players[0], g.players[1], {});
  assert.ok(best.angle > 90);
});

test('allowing for wind lands closer than ignoring it', () => {
  const Terrain = require('../src/terrain.js');
  const Physics = require('../src/physics.js');
  let awareTotal = 0;
  let blindTotal = 0;
  for (const wind of [-60, -35, 35, 60]) {
    for (const tx of [600, 750, 880]) {
      const g = flatGame([120, tx], { windValue: wind });
      // A tall ridge in the middle forces a high lob, where wind matters.
      for (let x = 300; x < 340; x++) for (let y = 120; y < 420; y++) Terrain.setSolid(g.terrain, x, y, true);
      const p = g.players[0];
      const realMiss = (plan) => {
        const m = Physics.muzzlePoint(p.x, p.y, plan.angle);
        const r = Physics.simulateShot({ terrain: g.terrain, x: m.x, y: m.y, angle: plan.angle, power: plan.power, wind: g.wind, tanks: g.players, ownerId: 0 });
        return r.hit === 'tank' && r.tankId === 1 ? 0 : Math.min(800, Math.abs(r.x - tx));
      };
      awareTotal += realMiss(AI.solveShot(g, p, g.players[1], { windSense: 1 }));
      blindTotal += realMiss(AI.solveShot(g, p, g.players[1], { windSense: 0 }));
    }
  }
  assert.ok(awareTotal < 60, `aware missed ${awareTotal} in total`);
  assert.ok(blindTotal > awareTotal + 100, `blind ${blindTotal} vs aware ${awareTotal}`);
});

test('the solver shoots over a hill in the way', () => {
  const Terrain = require('../src/terrain.js');
  const g = flatGame([150, 700]);
  for (let x = 380; x < 440; x++) for (let y = 220; y < 420; y++) Terrain.setSolid(g.terrain, x, y, true);
  const best = AI.solveShot(g, g.players[0], g.players[1], {});
  assert.ok(best.error < 15, `missed by ${best.error}`);
});

function averageMiss(skill) {
  let total = 0;
  const runs = 14;
  for (let seed = 1; seed <= runs; seed++) {
    const g = flatGame([150, 720], { seed, windValue: 30, players: [{ type: 'cpu', skill }, {}] });
    const plan = AI.planShot(g, g.players[0]);
    const Physics = require('../src/physics.js');
    const p = g.players[0];
    const m = Physics.muzzlePoint(p.x, p.y, plan.angle);
    const r = Physics.simulateShot({ terrain: g.terrain, x: m.x, y: m.y, angle: plan.angle, power: plan.power, wind: g.wind, tanks: g.players, ownerId: 0 });
    total += r.hit === 'tank' && r.tankId === 1 ? 0 : Math.min(600, Math.abs(r.x - 720));
  }
  return total / runs;
}

test('aces shoot straighter than rookies', () => {
  const ace = averageMiss('ace');
  const vet = averageMiss('veteran');
  const rookie = averageMiss('rookie');
  assert.ok(ace < vet, `ace ${ace} vs veteran ${vet}`);
  assert.ok(vet < rookie, `veteran ${vet} vs rookie ${rookie}`);
});

test('computer players remember their target and tighten their aim', () => {
  const g = flatGame([150, 700], { players: [{ type: 'cpu', skill: 'gunner' }, {}] });
  const p = g.players[0];
  AI.planShot(g, p);
  assert.equal(p.ai.targetId, 1);
  assert.equal(p.ai.shots, 0);
  AI.planShot(g, p);
  assert.equal(p.ai.shots, 1);
});

test('nearest-target players go for the closest enemy, weakest-target players for the most hurt', () => {
  const g = flatGame([100, 300, 850], { players: [{ type: 'cpu', skill: 'gunner' }, {}, {}] });
  assert.equal(AI.chooseTarget(g, g.players[0], g.rng).id, 1);
  g.players[0].skill = 'veteran';
  g.players[2].health = 20;
  assert.equal(AI.chooseTarget(g, g.players[0], g.rng).id, 2);
});

test('computer players never aim at the knocked-out', () => {
  const g = flatGame([100, 300, 850], { players: [{ type: 'cpu', skill: 'gunner' }, {}, {}] });
  g.players[1].alive = false;
  for (let i = 0; i < 10; i++) assert.equal(AI.chooseTarget(g, g.players[0], g.rng).id, 2);
});

test('smart players use their best shell but not a big one at point-blank range', () => {
  const g = flatGame([100, 800], { players: [{ type: 'cpu', skill: 'ace' }, {}] });
  const p = g.players[0];
  p.inventory.melon = 1;
  p.inventory.acorn = 3;
  assert.equal(AI.chooseWeapon(g, p, g.rng, 500), 'melon');
  assert.equal(AI.chooseWeapon(g, p, g.rng, 80), 'acorn');
  assert.equal(AI.chooseWeapon(g, p, g.rng, 20), 'pebble');
});

test('computer players never pick dirt or burrowers to attack with', () => {
  const g = flatGame([100, 800], { players: [{ type: 'cpu', skill: 'rookie' }, {}] });
  const p = g.players[0];
  p.inventory.clod = 3;
  p.inventory.burrower = 3;
  for (let i = 0; i < 20; i++) assert.equal(AI.chooseWeapon(g, p, g.rng, 500), 'pebble');
});

test('a careful player will not drop a shell on itself', () => {
  const g = flatGame([400, 430], { players: [{ type: 'cpu', skill: 'ace' }, {}] });
  const best = AI.solveShot(g, g.players[0], g.players[1], { careful: true, safeRadius: 40 });
  assert.ok(best.error < 2000, 'found something that is not suicide');
  const land = best.landing;
  assert.ok(Math.hypot(land.x - 400, land.y - 414) >= 40 || (land.hit === 'tank' && land.tankId === 1));
});

test('a computer turn fires and the game moves on', () => {
  const g = flatGame([150, 700], { players: [{ type: 'cpu', skill: 'ace' }, {}] });
  const plan = AI.takeTurn(g);
  assert.equal(plan.targetId, 1);
  assert.equal(g.phase, 'flight');
  settle(g);
  assert.ok(g.players[1].health < 100, 'an ace hits a sitting target on flat ground');
});

test('computer shopping spends money without going below zero', () => {
  for (const skill of Game.SKILLS) {
    const g = flatGame([150, 700], { players: [{ type: 'cpu', skill }, {}] });
    const p = g.players[0];
    p.money = 20000;
    const bought = AI.shop(g, p);
    assert.ok(bought.length > 0, `${skill} bought something`);
    assert.ok(p.money >= 0 && p.money < 20000);
  }
});

test('veterans and aces buy a leaf shield first', () => {
  for (const skill of ['veteran', 'ace']) {
    const g = flatGame([150, 700], { players: [{ type: 'cpu', skill }, {}] });
    const p = g.players[0];
    p.money = Weapons.getItem('shield').price;
    AI.shop(g, p);
    assert.equal(p.shield, Weapons.getItem('shield').amount);
  }
});
