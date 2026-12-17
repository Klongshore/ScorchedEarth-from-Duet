const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('../src/game.js');
const Terrain = require('../src/terrain.js');
const Physics = require('../src/physics.js');
const AI = require('../src/ai.js');
const { flatGame, settle } = require('./helpers.js');

function supportedOnGround(g, p) {
  const feet = Math.round(p.y + Physics.TANK_HALF_HEIGHT);
  for (let dx = -5; dx <= 5; dx++) if (Terrain.isSolid(g.terrain, p.x + dx, feet)) return true;
  return false;
}

test('a game needs between 2 and 8 players', () => {
  assert.throws(() => Game.createGame({}, [{ name: 'Solo' }]));
  assert.throws(() => Game.createGame({}, new Array(9).fill({})));
  const g = Game.createGame({}, [{}, {}]);
  assert.equal(g.players.length, 2);
  assert.equal(g.players[0].name, 'Player 1');
  assert.equal(g.players[0].money, Game.DEFAULTS.startMoney);
  assert.equal(g.phase, 'setup');
});

test('unknown player types and skills fall back to sensible ones', () => {
  const g = Game.createGame({}, [{ type: 'robot', skill: 'godlike' }, { type: 'cpu', skill: 'ace' }]);
  assert.equal(g.players[0].type, 'human');
  assert.equal(g.players[0].skill, 'gunner');
  assert.equal(g.players[1].type, 'cpu');
  assert.equal(g.players[1].skill, 'ace');
});

test('a new round puts every beetle on solid ground, spread out, at full health', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = Game.createGame({ seed }, [{}, {}, {}, {}, {}, {}]);
    Game.startRound(g);
    assert.equal(g.phase, 'aim');
    assert.equal(g.round, 1);
    const xs = g.players.map((p) => p.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 60, `seed ${seed} gap ${xs[i] - xs[i - 1]}`);
    for (const p of g.players) {
      assert.equal(p.health, 100);
      assert.ok(p.alive);
      assert.ok(supportedOnGround(g, p), `seed ${seed} player ${p.id} on ground`);
      assert.ok(!Terrain.isSolid(g.terrain, p.x, p.y - 2), 'not buried');
    }
  }
});

test('the first shooter rotates each round', () => {
  const g = Game.createGame({ seed: 3 }, [{}, {}, {}]);
  Game.startRound(g);
  assert.equal(g.turnIndex, 0);
  Game.startRound(g);
  assert.equal(g.turnIndex, 1);
  Game.startRound(g);
  assert.equal(g.turnIndex, 2);
});

test('angle is kept between 0 and 180 and power is capped by health', () => {
  const g = flatGame([200, 700]);
  assert.equal(Game.setAngle(g, 200), 180);
  assert.equal(Game.setAngle(g, -5), 0);
  g.players[0].health = 40;
  assert.equal(Game.setPower(g, 1000), Physics.maxPowerFor(40));
  assert.equal(Game.setPower(g, -10), 0);
});

test('firing uses up a bought shell but pebbles never run out', () => {
  const g = flatGame([200, 700]);
  const p = g.players[0];
  p.inventory.acorn = 2;
  p.weapon = 'acorn';
  assert.ok(Game.fire(g));
  assert.equal(g.phase, 'flight');
  assert.equal(p.inventory.acorn, 1);
  assert.equal(g.projectiles[0].weapon, 'acorn');
  assert.equal(Game.fire(g), false, 'cannot fire twice in one turn');
  settle(g);
  const q = g.players[1];
  q.weapon = 'pebble';
  Game.fire(g);
  assert.equal(q.inventory.pebble, Infinity);
});

test('choosing a shell you have none of fires a pebble instead', () => {
  const g = flatGame([200, 700]);
  g.players[0].weapon = 'melon';
  Game.fire(g);
  assert.equal(g.projectiles[0].weapon, 'pebble');
});

test('after a shot the turn passes to the next beetle', () => {
  const g = flatGame([150, 450, 800]);
  Game.setAngle(g, 90);
  Game.setPower(g, 300);
  Game.fire(g);
  assert.ok(settle(g));
  assert.equal(g.phase, 'aim');
  assert.equal(Game.current(g).id, 1);
  assert.equal(g.turnCount, 1);
});

test('a direct hit hurts the target and pays the shooter', () => {
  const g = flatGame([200, 700]);
  const [a, b] = g.players;
  const dealt = Game.explode(g, b.x, b.y, 30, 55, a.id);
  assert.ok(dealt >= 50);
  assert.equal(b.health, 100 - dealt);
  assert.equal(a.money, Game.DEFAULTS.startMoney + dealt * Game.MONEY_PER_DAMAGE);
  assert.equal(a.score, dealt);
  assert.equal(b.lastHitBy, a.id);
});

test('a blast that misses by a mile hurts nobody but still digs a crater', () => {
  const g = flatGame([200, 700]);
  const before = Terrain.countSolid(g.terrain);
  assert.equal(Game.explode(g, 450, 420, 30, 55, 0), 0);
  assert.ok(Terrain.countSolid(g.terrain) < before);
});

test('hurting yourself costs money and points', () => {
  const g = flatGame([200, 700]);
  const a = g.players[0];
  const dealt = Game.explode(g, a.x + 10, a.y, 30, 55, a.id);
  assert.ok(dealt > 0);
  assert.ok(a.money < Game.DEFAULTS.startMoney);
  assert.ok(a.score < 0);
});

test('a leaf shield soaks up damage before health', () => {
  const g = flatGame([200, 700]);
  const b = g.players[1];
  b.shield = 30;
  Game.applyDamage(g, b, 50, 0);
  assert.equal(b.shield, 0);
  assert.equal(b.health, 80);
  b.shield = 100;
  Game.applyDamage(g, b, 40, 0);
  assert.equal(b.shield, 60);
  assert.equal(b.health, 80);
});

test('digging out the ground under a beetle makes it fall and get hurt', () => {
  const g = flatGame([200, 700]);
  const b = g.players[1];
  g.shooterId = 0;
  Terrain.carveTunnel(g.terrain, b.x, b.y + 6, b.x, b.y + 90, 20);
  g.phase = 'settle';
  settle(g);
  assert.ok(b.y > 480, `fell to ${b.y}`);
  assert.ok(b.health < 100);
  assert.ok(g.players[0].score > 0, 'the shooter gets credit for the fall');
});

test('a dandelion puff makes a fall harmless', () => {
  const g = flatGame([200, 700]);
  const b = g.players[1];
  b.chutes = 1;
  Terrain.carveTunnel(g.terrain, b.x, b.y + 6, b.x, b.y + 90, 20);
  g.phase = 'settle';
  settle(g);
  assert.ok(b.y > 480);
  assert.equal(b.health, 100);
  assert.equal(b.chutes, 0);
});

test('a short drop does no harm', () => {
  const g = flatGame([200, 700]);
  const b = g.players[1];
  const startY = b.y;
  Terrain.carveCircle(g.terrain, b.x, b.y - 6, 20);
  g.phase = 'settle';
  settle(g);
  assert.ok(b.y > startY, 'it dropped a little');
  assert.equal(b.health, 100);
});

test('knocking out a beetle gives a kill bonus, and the last beetle standing wins the round', () => {
  const g = flatGame([200, 700]);
  const [a, b] = g.players;
  b.health = 10;
  g.shooterId = a.id;
  Game.explode(g, b.x, b.y, 30, 55, a.id);
  g.phase = 'flight';
  settle(g);
  assert.equal(b.alive, false);
  assert.equal(a.kills, 1);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.roundWinnerId, a.id);
  assert.equal(a.roundWins, 1);
  assert.ok(a.money >= Game.DEFAULTS.startMoney + Game.KILL_BONUS + Game.ROUND_WIN_BONUS + Game.ROUND_PAY);
  assert.equal(b.money, Game.DEFAULTS.startMoney + Game.ROUND_PAY);
});

test('a dying beetle bursts and can take a neighbour with it', () => {
  const g = flatGame([200, 215, 800]);
  const [a, b, c] = g.players;
  b.health = 5;
  a.health = 10;
  Game.explode(g, b.x + 8, b.y, 14, 20, c.id);
  g.phase = 'flight';
  settle(g);
  assert.equal(b.alive, false);
  assert.equal(a.alive, false, 'caught in the burst');
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.roundWinnerId, c.id);
});

test('when everyone is knocked out at once the round has no winner', () => {
  const g = flatGame([200, 215]);
  g.players.forEach((p) => (p.health = 1));
  Game.explode(g, 207, 414, 30, 50, 0);
  g.phase = 'flight';
  settle(g);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.roundWinnerId, null);
});

test('a round that drags on ends in a draw', () => {
  const g = flatGame([200, 700]);
  g.turnCount = Game.maxTurns(g) - 1;
  Game.setAngle(g, 90);
  Game.setPower(g, 200);
  Game.fire(g);
  settle(g);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.roundWinnerId, null);
});

test('seed scatter splits into five seeds at the top of its arc', () => {
  const g = flatGame([200, 800]);
  const p = g.players[0];
  p.inventory.scatter = 1;
  p.weapon = 'scatter';
  Game.setAngle(g, 60);
  Game.setPower(g, 600);
  Game.fire(g);
  let most = 0;
  for (let i = 0; i < 600 && g.phase === 'flight'; i++) {
    Game.update(g, 1 / 60);
    most = Math.max(most, g.projectiles.length);
  }
  assert.equal(most, 5);
});

test('a dirt clod piles up new ground', () => {
  const g = flatGame([200, 800]);
  const p = g.players[0];
  p.inventory.clod = 1;
  p.weapon = 'clod';
  Game.setAngle(g, 45);
  Game.setPower(g, 500);
  const before = Terrain.countSolid(g.terrain);
  Game.fire(g);
  settle(g);
  assert.ok(Terrain.countSolid(g.terrain) > before + 1000);
  assert.equal(g.players[1].health, 100);
});

test('a burrower digs a long tunnel into the ground', () => {
  const g = flatGame([200, 800]);
  const p = g.players[0];
  p.inventory.burrower = 1;
  p.weapon = 'burrower';
  Game.setAngle(g, 45);
  Game.setPower(g, 500);
  const before = Terrain.countSolid(g.terrain);
  Game.fire(g);
  for (let i = 0; i < 600 && g.phase === 'flight'; i++) Game.update(g, 1 / 60);
  const removed = before - Terrain.countSolid(g.terrain);
  assert.ok(removed > 1200, `removed ${removed}`);
});

test('a pill roller keeps rolling down a slope before it bursts', () => {
  const g = flatGame([60, 900]);
  // A long slope falling away to the right.
  const heights = [];
  for (let x = 0; x < g.terrain.width; x++) heights.push(x < 100 ? 300 : 300 + (x - 100) * 0.25);
  Terrain.fillFromHeights(g.terrain, heights);
  g.players[0].y = 300 - Physics.TANK_HALF_HEIGHT;
  g.players[1].y = heights[900] - Physics.TANK_HALF_HEIGHT;
  const p = g.players[0];
  p.inventory.roller = 1;
  p.weapon = 'roller';
  Game.setAngle(g, 60);
  Game.setPower(g, 350);
  Game.fire(g);
  let rolledFrom = null;
  let lastX = null;
  for (let i = 0; i < 900 && g.projectiles.length; i++) {
    Game.update(g, 1 / 60);
    const proj = g.projectiles[0];
    if (proj && proj.state === 'rolling') {
      if (rolledFrom == null) rolledFrom = proj.x;
      lastX = proj.x;
    }
  }
  assert.ok(rolledFrom != null, 'it rolled');
  assert.ok(lastX - rolledFrom > 100, `rolled ${lastX - rolledFrom}px downhill`);
});

test('a bouncing berry bounces before it bursts', () => {
  const g = flatGame([200, 900]);
  const p = g.players[0];
  p.inventory.berry = 1;
  p.weapon = 'berry';
  Game.setAngle(g, 50);
  Game.setPower(g, 450);
  Game.fire(g);
  let bounces = 0;
  for (let i = 0; i < 900 && g.phase === 'flight'; i++) {
    Game.update(g, 1 / 60);
    bounces += Game.takeEvents(g).filter((e) => e.type === 'bounce').length;
  }
  assert.equal(bounces, 2);
});

test('a beetle buried in dirt can still fire its way out', () => {
  const g = flatGame([200, 800]);
  const p = g.players[0];
  Terrain.addCircle(g.terrain, p.x, p.y - 10, 25);
  Game.setAngle(g, 60);
  Game.setPower(g, 500);
  Game.fire(g);
  let maxY = Infinity;
  for (let i = 0; i < 120 && g.projectiles.length; i++) {
    Game.update(g, 1 / 60);
    if (g.projectiles[0]) maxY = Math.min(maxY, g.projectiles[0].y);
  }
  assert.ok(maxY < p.y - 60, 'the shell got clear of the dirt');
  assert.equal(p.health, 100);
});

test('nectar lets a beetle crawl, and it stops when the flask is empty', () => {
  const g = flatGame([200, 800]);
  const p = g.players[0];
  assert.equal(Game.moveTank(g, 1), false);
  p.fuel = 3;
  assert.ok(Game.moveTank(g, 1));
  assert.ok(Game.moveTank(g, 1));
  assert.ok(Game.moveTank(g, -1));
  assert.equal(Game.moveTank(g, 1), false);
  assert.equal(p.x, 201);
  assert.equal(p.fuel, 0);
});

test('a beetle cannot crawl up a cliff', () => {
  const g = flatGame([200, 800]);
  const p = g.players[0];
  p.fuel = 10;
  for (let x = 203; x < 260; x++) for (let y = 380; y < 420; y++) Terrain.setSolid(g.terrain, x, y, true);
  let moves = 0;
  while (Game.moveTank(g, 1)) moves++;
  assert.ok(moves <= 2);
});

test('after the last round the game is over; before it, the shop opens', () => {
  const g = flatGame([200, 700], { rounds: 2 });
  g.phase = 'roundOver';
  assert.equal(Game.finishRound(g), 'shop');
  Game.startRound(g);
  g.phase = 'roundOver';
  assert.equal(Game.finishRound(g), 'gameOver');
});

test('standings rank by score, then round wins', () => {
  const g = Game.createGame({}, [{}, {}, {}]);
  g.players[0].score = 50;
  g.players[1].score = 120;
  g.players[2].score = 120;
  g.players[2].roundWins = 1;
  assert.deepEqual(Game.standings(g).map((p) => p.id), [2, 1, 0]);
});

test('a whole game between computer players finishes with final standings', () => {
  const g = Game.createGame({ seed: 21, rounds: 3, wind: 'gusty', walls: 'bounce' }, [
    { type: 'cpu', skill: 'ace' },
    { type: 'cpu', skill: 'veteran' },
    { type: 'cpu', skill: 'gunner' },
    { type: 'cpu', skill: 'rookie' },
  ]);
  Game.startRound(g);
  let shots = 0;
  while (g.phase !== 'gameOver' && shots < 1000) {
    if (g.phase === 'aim') {
      AI.takeTurn(g);
      shots++;
      assert.ok(settle(g), 'every shot settles');
    } else if (g.phase === 'roundOver') {
      Game.finishRound(g);
    } else if (g.phase === 'shop') {
      for (const p of g.players) AI.shop(g, p);
      Game.startRound(g);
    }
  }
  assert.equal(g.phase, 'gameOver');
  assert.equal(g.round, 3);
  const table = Game.standings(g);
  assert.equal(table.length, 4);
  for (let i = 1; i < table.length; i++) assert.ok(table[i - 1].score >= table[i].score);
  assert.ok(g.players.every((p) => p.money >= 0));
});

test('wrap-around edges bring a shell back on the other side', () => {
  const g = flatGame([900, 300], { walls: 'wrap' });
  Game.setAngle(g, 30);
  Game.setPower(g, 520);
  Game.fire(g);
  let wrapped = false;
  for (let i = 0; i < 600 && g.projectiles.length; i++) {
    Game.update(g, 1 / 60);
    const pr = g.projectiles[0];
    if (pr && pr.x < 400) wrapped = true;
  }
  assert.ok(wrapped);
});
