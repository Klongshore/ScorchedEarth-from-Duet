const Game = require('../src/game.js');
const Terrain = require('../src/terrain.js');
const Physics = require('../src/physics.js');

// A game on dead-flat ground with beetles where we want them, so results are predictable.
function flatGame(xs, opts) {
  const o = Object.assign({ seed: 42, wind: 'calm', rounds: 3 }, opts || {});
  const defs = xs.map((x, i) => Object.assign({ name: `P${i + 1}`, type: 'human' }, (o.players || [])[i] || {}));
  const g = Game.createGame(o, defs);
  Game.startRound(g);
  const groundY = o.groundY || 420;
  Terrain.fillFromHeights(g.terrain, new Array(g.terrain.width).fill(groundY));
  g.wind = o.windValue || 0;
  xs.forEach((x, i) => {
    const p = g.players[i];
    p.x = x;
    p.y = groundY - Physics.TANK_HALF_HEIGHT;
  });
  g.turnIndex = 0;
  return g;
}

function settle(g) {
  return Game.runUntilIdle(g, 120);
}

module.exports = { flatGame, settle };
