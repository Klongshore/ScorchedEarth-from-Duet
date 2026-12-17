// The rules: rounds, turns, firing, explosions, falling dirt and beetles, money and score.
// Nothing in here touches the page, so the whole game can run in tests.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./rng.js'), require('./terrain.js'), require('./physics.js'), require('./weapons.js'));
  } else {
    const ns = (root.Crumble = root.Crumble || {});
    ns.game = factory(ns.rng, ns.terrain, ns.physics, ns.weapons);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Rng, Terrain, Physics, Weapons) {
  'use strict';

  const PHYS_DT = 1 / 240;
  const SETTLE_ROWS_PER_SECOND = 420;
  const FALL_GRAVITY = 700;
  const SAFE_FALL = 14; // pixels a beetle can drop without harm
  const FALL_DAMAGE_PER_PIXEL = 0.7;
  const MONEY_PER_DAMAGE = 30;
  const SELF_DAMAGE_FINE = 15;
  const KILL_BONUS = 2500;
  const ROUND_WIN_BONUS = 5000;
  const ROUND_PAY = 1000;
  const KILL_POINTS = 50;
  const ROUND_WIN_POINTS = 100;
  const DEATH_BLAST = { radius: 26, damage: 25 };
  const WIND_LIMITS = { calm: 0, breezy: 28, gusty: 65 };
  const COLORS = ['#e8553f', '#3fa7e8', '#f2c230', '#7ad15a', '#c06be0', '#f08ac0', '#38d3c4', '#f5f0e6'];
  const SKILLS = ['rookie', 'gunner', 'veteran', 'ace'];

  const DEFAULTS = {
    width: 960,
    height: 540,
    rounds: 5,
    startMoney: 10000,
    wind: 'breezy',
    windShifts: true,
    gravity: 'normal',
    walls: 'open',
    terrain: 'random',
    seed: 1,
  };

  function createGame(options, playerDefs) {
    const settings = Object.assign({}, DEFAULTS, options || {});
    if (!Array.isArray(playerDefs) || playerDefs.length < 2) throw new Error('A game needs at least 2 players');
    if (playerDefs.length > 8) throw new Error('A game can have at most 8 players');
    const players = playerDefs.map((d, i) => ({
      id: i,
      name: (d.name || '').trim() || `Player ${i + 1}`,
      color: d.color || COLORS[i % COLORS.length],
      type: d.type === 'cpu' ? 'cpu' : 'human',
      skill: SKILLS.includes(d.skill) ? d.skill : 'gunner',
      money: settings.startMoney,
      score: 0,
      kills: 0,
      roundWins: 0,
      damageDealt: 0,
      inventory: Weapons.startingInventory(),
      shield: 0,
      chutes: 0,
      fuel: 0,
      health: 100,
      alive: true,
      x: 0,
      y: 0,
      angle: 60,
      power: 500,
      weapon: 'pebble',
      lastHitBy: null,
      falling: null,
      ai: { targetId: null, shots: 0 },
    }));
    return {
      settings,
      rng: Rng.createRng(settings.seed),
      players,
      round: 0,
      phase: 'setup',
      terrain: null,
      terrainStyle: null,
      wind: 0,
      turnIndex: 0,
      turnCount: 0,
      shooterId: null,
      projectiles: [],
      effects: [],
      events: [],
      acc: 0,
      settleAcc: 0,
      roundWinnerId: null,
      paused: false,
    };
  }

  function gravityOf(g) {
    return Physics.GRAVITY[g.settings.gravity] || Physics.GRAVITY.normal;
  }

  function emit(g, type, data) {
    g.events.push(Object.assign({ type }, data || {}));
    if (g.events.length > 200) g.events.splice(0, g.events.length - 200);
  }

  function takeEvents(g) {
    const out = g.events;
    g.events = [];
    return out;
  }

  function current(g) {
    return g.players[g.turnIndex];
  }

  function alivePlayers(g) {
    return g.players.filter((p) => p.alive);
  }

  function tanksOf(g) {
    return g.players;
  }

  function pickWind(g) {
    const limit = WIND_LIMITS[g.settings.wind] == null ? WIND_LIMITS.breezy : WIND_LIMITS[g.settings.wind];
    return Math.round(g.rng.range(-limit, limit));
  }

  function maxTurns(g) {
    return g.players.length * 15;
  }

  // Spreads beetles across the map on flat pads, in a shuffled order.
  function placeTanks(g) {
    const t = g.terrain;
    const n = g.players.length;
    const margin = 40;
    const slot = (t.width - margin * 2) / n;
    const order = g.rng.shuffle(g.players.map((p) => p.id));
    order.forEach((id, k) => {
      const p = g.players[id];
      const x = Math.round(margin + slot * (k + 0.5) + g.rng.range(-slot * 0.2, slot * 0.2));
      const top = Terrain.flattenPad(t, x, 14);
      p.x = x;
      p.y = top - Physics.TANK_HALF_HEIGHT;
      p.angle = x < t.width / 2 ? 60 : 120;
      p.power = 500;
    });
  }

  function startRound(g) {
    const s = g.settings;
    g.round++;
    g.terrain = Terrain.createTerrain(s.width, s.height);
    g.terrainStyle = Terrain.generate(g.terrain, g.rng, s.terrain === 'random' ? null : s.terrain);
    g.wind = pickWind(g);
    for (const p of g.players) {
      p.health = 100;
      p.alive = true;
      p.falling = null;
      p.lastHitBy = null;
      p.ai = { targetId: null, shots: 0 };
      if (!Weapons.hasAmmo(p, p.weapon)) p.weapon = 'pebble';
    }
    placeTanks(g);
    g.turnIndex = (g.round - 1) % g.players.length;
    g.turnCount = 0;
    g.shooterId = null;
    g.projectiles = [];
    g.effects = [];
    g.acc = 0;
    g.settleAcc = 0;
    g.roundWinnerId = null;
    g.phase = 'aim';
    emit(g, 'roundStart', { round: g.round });
    emit(g, 'turn', { playerId: current(g).id });
  }

  // ----- aiming -----

  function setAngle(g, angle) {
    const p = current(g);
    p.angle = Math.max(0, Math.min(180, angle));
    return p.angle;
  }

  function setPower(g, power) {
    const p = current(g);
    p.power = Math.max(0, Math.min(Physics.maxPowerFor(p.health), power));
    return p.power;
  }

  function cycleWeapon(g, dir) {
    return Weapons.cycle(current(g), dir);
  }

  function selectWeapon(g, id) {
    const p = current(g);
    if (Weapons.hasAmmo(p, id)) p.weapon = id;
    return p.weapon;
  }

  // Crawl one pixel left or right using nectar. Returns true when the beetle moved.
  function moveTank(g, dir) {
    if (g.phase !== 'aim') return false;
    const p = current(g);
    if (p.fuel < 1) return false;
    const t = g.terrain;
    const nx = p.x + (dir < 0 ? -1 : 1);
    if (nx < 8 || nx > t.width - 9) return false;
    const feet = Math.round(p.y + Physics.TANK_HALF_HEIGHT);
    const ground = Terrain.groundBelow(t, nx, feet - 5);
    if (ground < feet - 4) return false; // too steep to climb
    if (ground - feet > 30) return false; // won't walk off a cliff
    p.x = nx;
    p.y = ground - Physics.TANK_HALF_HEIGHT;
    p.fuel -= 1;
    emit(g, 'move', { playerId: p.id });
    return true;
  }

  // ----- firing -----

  function makeProjectile(def, x, y, vx, vy, ownerId) {
    return {
      weapon: def.id,
      kind: def.kind,
      x,
      y,
      vx,
      vy,
      ownerId,
      age: 0,
      bounces: 0,
      split: false,
      state: 'flying',
      dir: 1,
      rollTime: 0,
      done: false,
      trail: [],
    };
  }

  function fire(g) {
    if (g.phase !== 'aim') return false;
    const p = current(g);
    p.power = Math.min(p.power, Physics.maxPowerFor(p.health));
    let id = p.weapon;
    if (!Weapons.hasAmmo(p, id)) id = 'pebble';
    const def = Weapons.getWeapon(id);
    if (id !== 'pebble') p.inventory[id] -= 1;
    if (!Weapons.hasAmmo(p, p.weapon)) p.weapon = 'pebble';

    const t = g.terrain;
    const m = Physics.muzzlePoint(p.x, p.y, p.angle);
    // A buried barrel blasts its way out instead of exploding in your face.
    if (Terrain.isSolid(t, m.x, m.y)) {
      const a = (p.angle * Math.PI) / 180;
      Terrain.carveTunnel(t, p.x, p.y - 2, m.x + Math.cos(a) * 28, m.y - Math.sin(a) * 28, 4);
    }
    const v = Physics.launchVelocity(p.angle, p.power);
    g.projectiles.push(makeProjectile(def, m.x, m.y, v.vx, v.vy, p.id));
    g.shooterId = p.id;
    g.phase = 'flight';
    g.acc = 0;
    emit(g, 'fire', { playerId: p.id, weapon: id });
    return true;
  }

  // ----- damage -----

  function applyDamage(g, target, amount, attackerId) {
    if (!target.alive || amount <= 0) return 0;
    let dmg = Math.round(amount);
    if (dmg <= 0) return 0;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
      if (absorbed > 0) emit(g, 'shieldHit', { playerId: target.id, absorbed });
    }
    if (dmg <= 0) return 0;
    const before = target.health;
    target.health = Math.max(0, target.health - dmg);
    const taken = before - target.health;
    const attacker = attackerId == null ? null : g.players[attackerId];
    if (attacker && attacker !== target) {
      attacker.money += taken * MONEY_PER_DAMAGE;
      attacker.score += taken;
      attacker.damageDealt += taken;
      target.lastHitBy = attacker.id;
    } else if (attacker === target) {
      target.money = Math.max(0, target.money - taken * SELF_DAMAGE_FINE);
      target.score -= taken / 2;
      if (target.lastHitBy == null) target.lastHitBy = target.id;
    }
    g.effects.push({ type: 'text', x: target.x, y: target.y - 22, text: `-${taken}`, t: 0, dur: 1.1, color: '#ffd9c7' });
    emit(g, 'hurt', { playerId: target.id, amount: taken });
    return taken;
  }

  // Blows a hole and hurts every beetle in reach. Returns total damage dealt.
  function explode(g, x, y, radius, damage, ownerId) {
    Terrain.carveCircle(g.terrain, x, y, radius);
    let total = 0;
    if (damage > 0) {
      for (const p of g.players) {
        if (!p.alive) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        const amount = Physics.blastDamage(d, radius, damage);
        if (amount > 0) total += applyDamage(g, p, amount, ownerId);
      }
    }
    g.effects.push({ type: 'blast', x, y, r: radius, t: 0, dur: 0.5, blocking: true });
    emit(g, 'boom', { x, y, radius });
    return total;
  }

  // ----- what each shell does when it lands -----

  function splitScatter(g, proj, def) {
    proj.split = true;
    proj.done = true;
    const n = def.seeds || 5;
    for (let i = 0; i < n; i++) {
      const offset = (i - (n - 1) / 2) * (def.spread || 50);
      const child = makeProjectile(def, proj.x, proj.y, proj.vx + offset, proj.vy, proj.ownerId);
      child.kind = 'seed';
      child.age = proj.age;
      g.projectiles.push(child);
    }
    emit(g, 'split', { x: proj.x, y: proj.y });
  }

  function surfaceSlope(t, x) {
    const l = Terrain.surfaceY(t, x - 3);
    const r = Terrain.surfaceY(t, x + 3);
    return (r - l) / 6;
  }

  function impact(g, proj, what, prevX, prevY) {
    const def = Weapons.getWeapon(proj.weapon);
    const t = g.terrain;
    switch (proj.kind) {
      case 'roller':
        if (what === 'tank') break;
        proj.state = 'rolling';
        proj.x = Math.max(0, Math.min(t.width - 1, prevX));
        proj.y = Terrain.surfaceY(t, proj.x) - 1;
        {
          const l = Terrain.surfaceY(t, proj.x - 4);
          const r = Terrain.surfaceY(t, proj.x + 4);
          if (r > l) proj.dir = 1;
          else if (l > r) proj.dir = -1;
          else proj.dir = proj.vx >= 0 ? 1 : -1;
        }
        emit(g, 'roll', { x: proj.x, y: proj.y });
        return;
      case 'bouncer':
        if (what === 'terrain' && proj.bounces < (def.bounces || 2)) {
          proj.x = prevX;
          proj.y = prevY;
          const s = surfaceSlope(t, proj.x);
          const len = Math.hypot(s, 1);
          const nx = s / len;
          const ny = -1 / len;
          const dot = proj.vx * nx + proj.vy * ny;
          proj.vx = (proj.vx - 2 * dot * nx) * 0.68;
          proj.vy = (proj.vy - 2 * dot * ny) * 0.68;
          if (proj.vy > -40) proj.vy = -40; // always hop at least a little
          proj.bounces++;
          g.effects.push({ type: 'puff', x: proj.x, y: proj.y, r: 8, t: 0, dur: 0.3 });
          emit(g, 'bounce', { x: proj.x, y: proj.y });
          return;
        }
        break;
      case 'dirt':
        proj.done = true;
        Terrain.addCircle(t, proj.x, proj.y - def.radius * 0.3, def.radius);
        g.effects.push({ type: 'dirt', x: proj.x, y: proj.y - def.radius * 0.3, r: def.radius, t: 0, dur: 0.45, blocking: true });
        emit(g, 'thud', { x: proj.x, y: proj.y });
        return;
      case 'burrow':
        if (what === 'terrain') {
          proj.done = true;
          const sp = Math.hypot(proj.vx, proj.vy) || 1;
          let dx = proj.vx / sp;
          let dy = proj.vy / sp;
          if (dy < 0.35) {
            dy = 0.35;
            const l = Math.hypot(dx, dy);
            dx /= l;
            dy /= l;
          }
          const len = def.tunnelLength || 120;
          const ex = proj.x + dx * len;
          const ey = proj.y + dy * len;
          Terrain.carveTunnel(t, proj.x, proj.y, ex, ey, def.tunnelWidth || 6);
          g.effects.push({ type: 'tunnel', x: proj.x, y: proj.y, x2: ex, y2: ey, t: 0, dur: 0.4, blocking: true });
          emit(g, 'dig', { x: proj.x, y: proj.y });
          explode(g, ex, ey, def.radius, def.damage, proj.ownerId);
          return;
        }
        break;
      case 'scatter':
        // Hit something before reaching the top: burst as one seed.
        break;
      default:
        break;
    }
    proj.done = true;
    explode(g, proj.x, proj.y, def.radius, def.damage, proj.ownerId);
  }

  function stepRoller(g, proj, dt) {
    const def = Weapons.getWeapon(proj.weapon);
    const t = g.terrain;
    proj.rollTime += dt;
    let nx = proj.x + proj.dir * (def.rollSpeed || 90) * dt;
    if (nx < 0 || nx >= t.width) {
      if (g.settings.walls === 'bounce') {
        proj.dir = -proj.dir;
        nx = Math.max(0, Math.min(t.width - 1, nx));
      } else if (g.settings.walls === 'wrap') {
        nx = ((nx % t.width) + t.width) % t.width;
      } else {
        proj.done = true;
        emit(g, 'fizzle', {});
        return;
      }
    }
    const here = Terrain.surfaceY(t, proj.x);
    const ahead = Terrain.surfaceY(t, nx + proj.dir * 3);
    const blocked = ahead < here - 3;
    const ny = Terrain.surfaceY(t, nx) - 1;
    const hit = Physics.tankAt(nx, ny - 4, tanksOf(g), proj.ownerId, 1, 3);
    if (hit || blocked || proj.rollTime > 5) {
      proj.done = true;
      explode(g, proj.x, proj.y, def.radius, def.damage, proj.ownerId);
      return;
    }
    proj.x = nx;
    proj.y = ny;
    if (proj.trail.length > 30) proj.trail.shift();
    proj.trail.push({ x: proj.x, y: proj.y });
  }

  function stepProjectiles(g, dt) {
    const t = g.terrain;
    const gravity = gravityOf(g);
    const list = g.projectiles.slice();
    for (const proj of list) {
      if (proj.done) continue;
      proj.age += dt;
      if (proj.state === 'rolling') {
        stepRoller(g, proj, dt);
        continue;
      }
      const px = proj.x;
      const py = proj.y;
      Physics.stepBody(proj, dt, gravity, g.wind);
      if (proj.trail.length > 40) proj.trail.shift();
      if (Math.round(proj.age / dt) % 3 === 0) proj.trail.push({ x: proj.x, y: proj.y });
      const wall = Physics.applyWalls(proj, t.width, g.settings.walls);
      if (wall === 'out') {
        proj.done = true;
        emit(g, 'fizzle', {});
        continue;
      }
      if (wall === 'bounce') emit(g, 'bounce', { x: proj.x, y: proj.y });
      if (proj.kind === 'scatter' && !proj.split && proj.vy > 0) {
        splitScatter(g, proj, Weapons.getWeapon(proj.weapon));
        continue;
      }
      const hitTank = Physics.tankAt(proj.x, proj.y, tanksOf(g), proj.ownerId, proj.age);
      if (hitTank) {
        impact(g, proj, 'tank', px, py);
        continue;
      }
      if (Terrain.isSolid(t, proj.x, proj.y)) {
        impact(g, proj, 'terrain', px, py);
        continue;
      }
      if (proj.age > 25) proj.done = true;
    }
    g.projectiles = g.projectiles.filter((p) => !p.done);
  }

  // ----- falling -----

  function supported(t, p) {
    const feet = Math.round(p.y + Physics.TANK_HALF_HEIGHT);
    for (let dx = -5; dx <= 5; dx++) {
      if (Terrain.isSolid(t, p.x + dx, feet)) return true;
    }
    return false;
  }

  // Moves falling beetles. Returns true while any beetle is still in the air.
  function stepFalls(g, dt) {
    const t = g.terrain;
    let anyFalling = false;
    for (const p of g.players) {
      if (!p.alive) continue;
      if (!p.falling) {
        if (supported(t, p)) continue;
        p.falling = { startY: p.y, vy: 0 };
      }
      anyFalling = true;
      const f = p.falling;
      f.vy += FALL_GRAVITY * dt;
      let move = f.vy * dt;
      while (move > 0) {
        const stepPx = Math.min(1, move);
        p.y += stepPx;
        move -= stepPx;
        if (supported(t, p)) {
          p.y = Math.round(p.y);
          landTank(g, p);
          break;
        }
      }
    }
    return anyFalling && g.players.some((p) => p.alive && p.falling);
  }

  function landTank(g, p) {
    const drop = p.y - p.falling.startY;
    p.falling = null;
    if (drop <= SAFE_FALL) return;
    if (p.chutes > 0) {
      p.chutes -= 1;
      emit(g, 'chute', { playerId: p.id });
      g.effects.push({ type: 'text', x: p.x, y: p.y - 22, text: 'puff!', t: 0, dur: 1, color: '#fffbe0' });
      return;
    }
    const attacker = g.shooterId != null && g.shooterId !== p.id ? g.shooterId : p.id;
    applyDamage(g, p, (drop - SAFE_FALL) * FALL_DAMAGE_PER_PIXEL, attacker);
    emit(g, 'land', { playerId: p.id, drop });
  }

  // ----- turn and round flow -----

  function resolveDeaths(g) {
    const dying = g.players.filter((p) => p.alive && p.health <= 0);
    for (const p of dying) {
      p.alive = false;
      p.falling = null;
      const killer = p.lastHitBy != null && p.lastHitBy !== p.id ? g.players[p.lastHitBy] : null;
      if (killer) {
        killer.kills += 1;
        killer.money += KILL_BONUS;
        killer.score += KILL_POINTS;
      }
      emit(g, 'death', { playerId: p.id, killerId: killer ? killer.id : null });
      g.effects.push({ type: 'text', x: p.x, y: p.y - 30, text: 'Crunched!', t: 0, dur: 1.4, color: '#ffffff' });
    }
    for (const p of dying) explode(g, p.x, p.y, DEATH_BLAST.radius, DEATH_BLAST.damage, p.id);
    return dying.length;
  }

  function endRound(g, winner) {
    if (winner) {
      winner.roundWins += 1;
      winner.money += ROUND_WIN_BONUS;
      winner.score += ROUND_WIN_POINTS;
    }
    for (const p of g.players) p.money += ROUND_PAY;
    g.roundWinnerId = winner ? winner.id : null;
    g.phase = 'roundOver';
    emit(g, 'roundOver', { winnerId: g.roundWinnerId });
  }

  function nextTurn(g) {
    const n = g.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (g.turnIndex + k) % n;
      if (g.players[i].alive) {
        g.turnIndex = i;
        break;
      }
    }
    g.turnCount++;
    if (g.settings.windShifts && g.settings.wind !== 'calm') {
      const limit = WIND_LIMITS[g.settings.wind] || WIND_LIMITS.breezy;
      g.wind = Math.round(Math.max(-limit, Math.min(limit, g.wind + g.rng.range(-6, 6))));
    }
    const p = current(g);
    p.power = Math.min(p.power, Physics.maxPowerFor(p.health));
    g.shooterId = null;
    g.phase = 'aim';
    emit(g, 'turn', { playerId: p.id });
  }

  function endShot(g) {
    if (resolveDeaths(g) > 0) {
      g.phase = 'flight'; // let death blasts play out, then settle again
      return;
    }
    const alive = alivePlayers(g);
    if (alive.length <= 1) return endRound(g, alive[0] || null);
    if (g.turnCount + 1 >= maxTurns(g)) return endRound(g, null);
    nextTurn(g);
  }

  function updateEffects(g, dt) {
    for (const e of g.effects) e.t += dt;
    g.effects = g.effects.filter((e) => e.t < e.dur);
  }

  function blockingEffects(g) {
    return g.effects.some((e) => e.blocking);
  }

  // Moves the game forward by dt seconds.
  function update(g, dt) {
    if (g.paused) return;
    dt = Math.min(Math.max(dt, 0), 0.1);
    updateEffects(g, dt);
    if (g.phase === 'flight') {
      g.acc += dt;
      while (g.acc >= PHYS_DT && g.projectiles.length) {
        g.acc -= PHYS_DT;
        stepProjectiles(g, PHYS_DT);
      }
      if (!g.projectiles.length && !blockingEffects(g)) {
        g.phase = 'settle';
        g.settleAcc = 0;
        g.acc = 0;
      }
    } else if (g.phase === 'settle') {
      g.settleAcc += dt * SETTLE_ROWS_PER_SECOND;
      let moved = 0;
      let rows = 0;
      while (g.settleAcc >= 1) {
        g.settleAcc -= 1;
        rows++;
        moved = Terrain.settleStep(g.terrain);
        if (!moved) {
          g.settleAcc = 0;
          break;
        }
      }
      let falling = false;
      const sub = 4;
      for (let i = 0; i < sub; i++) falling = stepFalls(g, dt / sub) || falling;
      const dirtCalm = rows === 0 ? g.terrain.dirtyMax < g.terrain.dirtyMin : !moved;
      if (dirtCalm && !falling && !g.players.some((p) => p.alive && p.falling)) endShot(g);
    }
  }

  // Runs the game until it needs a decision (aim, round over) or the step limit is hit.
  function runUntilIdle(g, maxSeconds) {
    const limit = (maxSeconds || 120) * 60;
    for (let i = 0; i < limit; i++) {
      if (g.phase !== 'flight' && g.phase !== 'settle') return true;
      update(g, 1 / 60);
    }
    return false;
  }

  function isLastRound(g) {
    return g.round >= g.settings.rounds;
  }

  // After the round-over screen: on to the shop, or the final scores.
  function finishRound(g) {
    if (g.phase !== 'roundOver') return g.phase;
    g.phase = isLastRound(g) ? 'gameOver' : 'shop';
    return g.phase;
  }

  function standings(g) {
    return g.players
      .slice()
      .sort((a, b) => b.score - a.score || b.roundWins - a.roundWins || b.kills - a.kills || a.id - b.id);
  }

  return {
    PHYS_DT,
    COLORS,
    SKILLS,
    DEFAULTS,
    WIND_LIMITS,
    MONEY_PER_DAMAGE,
    KILL_BONUS,
    ROUND_WIN_BONUS,
    ROUND_PAY,
    SAFE_FALL,
    createGame,
    startRound,
    current,
    alivePlayers,
    setAngle,
    setPower,
    cycleWeapon,
    selectWeapon,
    moveTank,
    fire,
    applyDamage,
    explode,
    update,
    runUntilIdle,
    finishRound,
    isLastRound,
    standings,
    takeEvents,
    maxTurns,
    gravityOf,
  };
});
