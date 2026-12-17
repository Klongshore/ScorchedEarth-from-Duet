// Computer players: how they pick a target, aim, choose a shell and shop.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./physics.js'), require('./weapons.js'), require('./game.js'));
  } else {
    const ns = (root.Crumble = root.Crumble || {});
    ns.ai = factory(ns.physics, ns.weapons, ns.game);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Physics, Weapons, Game) {
  'use strict';

  // angleNoise/powerNoise: how far off a shot drifts. windSense: how much wind they allow for.
  const PROFILES = {
    rookie: { label: 'Rookie', angleNoise: 9, powerNoise: 110, windSense: 0, target: 'random', smartWeapons: false, careful: false, learn: 0.8 },
    gunner: { label: 'Gunner', angleNoise: 5, powerNoise: 60, windSense: 0.5, target: 'nearest', smartWeapons: true, careful: false, learn: 0.65 },
    veteran: { label: 'Veteran', angleNoise: 2.5, powerNoise: 30, windSense: 1, target: 'weakest', smartWeapons: true, careful: true, learn: 0.5 },
    ace: { label: 'Ace', angleNoise: 1, powerNoise: 10, windSense: 1, target: 'best', smartWeapons: true, careful: true, learn: 0.4 },
  };

  const DAMAGE_KINDS = ['blast', 'scatter', 'roller', 'bouncer'];
  const SMART_ORDER = ['melon', 'scatter', 'acorn', 'berry', 'roller', 'pebble'];

  function profileOf(player) {
    return PROFILES[player.skill] || PROFILES.gunner;
  }

  function enemiesOf(g, player) {
    return g.players.filter((p) => p.alive && p.id !== player.id);
  }

  function chooseTarget(g, player, rng) {
    const enemies = enemiesOf(g, player);
    if (!enemies.length) return null;
    const prof = profileOf(player);
    const dist = (p) => Math.abs(p.x - player.x);
    if (prof.target === 'random') {
      // Rookies stick with their last target half the time.
      const last = enemies.find((e) => e.id === player.ai.targetId);
      if (last && rng.next() < 0.5) return last;
      return rng.pick(enemies);
    }
    if (prof.target === 'nearest') return enemies.slice().sort((a, b) => dist(a) - dist(b))[0];
    if (prof.target === 'weakest') {
      return enemies.slice().sort((a, b) => a.health + a.shield - (b.health + b.shield) || dist(a) - dist(b))[0];
    }
    // 'best': finish off whoever is closest to dying, weighing distance a little.
    return enemies
      .slice()
      .sort((a, b) => a.health + a.shield + dist(a) * 0.05 - (b.health + b.shield + dist(b) * 0.05))[0];
  }

  function chooseWeapon(g, player, rng, targetDistance) {
    const owned = Weapons.available(player).filter((id) => DAMAGE_KINDS.includes(Weapons.getWeapon(id).kind));
    const prof = profileOf(player);
    if (!prof.smartWeapons) return rng.pick(owned);
    for (const id of SMART_ORDER) {
      if (!owned.includes(id)) continue;
      const w = Weapons.getWeapon(id);
      // Don't lob a big blast at someone standing right beside you.
      if (targetDistance < w.radius + 40 && id !== 'pebble') continue;
      return id;
    }
    return 'pebble';
  }

  // Searches angles and powers for the shot that lands nearest the target.
  // Returns {angle, power, error, landing}.
  function solveShot(g, player, target, opts) {
    const o = opts || {};
    const windSense = o.windSense == null ? 1 : o.windSense;
    const careful = !!o.careful;
    const safeRadius = o.safeRadius || 30;
    const maxPower = Physics.maxPowerFor(player.health);
    const gravity = Game.gravityOf(g);
    const tanks = g.players;
    const right = target.x >= player.x;
    const lo = right ? 8 : 95;
    const hi = right ? 85 : 172;

    function evaluate(angle, power) {
      const m = Physics.muzzlePoint(player.x, player.y, angle);
      const r = Physics.simulateShot({
        terrain: g.terrain,
        x: m.x,
        y: m.y,
        angle,
        power,
        gravity,
        wind: g.wind * windSense,
        walls: g.settings.walls,
        tanks,
        ownerId: player.id,
        dt: 1 / 120,
      });
      let err;
      if (r.hit === 'tank' && r.tankId === target.id) err = 0;
      else if (r.hit === 'tank' && r.tankId !== player.id) err = 6;
      else if (r.hit === 'out' || r.hit === 'timeout') err = 5000;
      else err = Math.hypot(r.x - target.x, r.y - target.y);
      if (careful) {
        const self = Math.hypot(r.x - player.x, r.y - player.y);
        if (self < safeRadius || (r.hit === 'tank' && r.tankId === player.id)) err += 2000;
      }
      return { err, r };
    }

    let best = { angle: right ? 45 : 135, power: Math.min(500, maxPower), error: Infinity, landing: null };
    function consider(angle, power) {
      const res = evaluate(angle, power);
      if (res.err < best.error) best = { angle, power, error: res.err, landing: res.r };
    }

    for (let a = lo; a <= hi; a += 3) {
      for (let pw = 100; pw <= maxPower; pw += 50) consider(a, pw);
    }
    const a0 = best.angle;
    const p0 = best.power;
    for (let a = Math.max(lo, a0 - 3); a <= Math.min(hi, a0 + 3); a += 1) {
      for (let pw = Math.max(50, p0 - 50); pw <= Math.min(maxPower, p0 + 50); pw += 10) consider(a, pw);
    }
    return best;
  }

  // Works out the whole turn for a computer player without firing.
  function planShot(g, player) {
    const rng = g.rng;
    const prof = profileOf(player);
    const target = chooseTarget(g, player, rng);
    if (!target) return { angle: player.angle, power: player.power, weapon: 'pebble', targetId: null };
    if (player.ai.targetId === target.id) player.ai.shots += 1;
    else player.ai = { targetId: target.id, shots: 0 };

    const dist = Math.hypot(target.x - player.x, target.y - player.y);
    const weapon = chooseWeapon(g, player, rng, dist);
    const w = Weapons.getWeapon(weapon);
    const best = solveShot(g, player, target, {
      windSense: prof.windSense,
      careful: prof.careful,
      safeRadius: w.radius + 18,
    });

    // Each shot at the same target gets a little tighter, as if they were watching where it fell.
    const tighten = Math.max(0.2, Math.pow(prof.learn, player.ai.shots));
    const maxPower = Physics.maxPowerFor(player.health);
    const angle = Math.max(0, Math.min(180, best.angle + rng.gauss() * prof.angleNoise * tighten));
    const power = Math.max(60, Math.min(maxPower, best.power + rng.gauss() * prof.powerNoise * tighten));
    return {
      angle: Math.round(angle * 10) / 10,
      power: Math.round(power),
      weapon,
      targetId: target.id,
      error: best.error,
    };
  }

  // Plans and fires at once (the page animates the barrel first instead).
  function takeTurn(g) {
    const p = Game.current(g);
    const plan = planShot(g, p);
    p.angle = plan.angle;
    p.power = plan.power;
    Game.selectWeapon(g, plan.weapon);
    Game.fire(g);
    return plan;
  }

  const SHOPPING = {
    rookie: null, // buys whatever catches its eye
    gunner: ['acorn', 'shield', 'acorn', 'berry', 'chute'],
    veteran: ['shield', 'melon', 'scatter', 'acorn', 'chute', 'acorn', 'shield'],
    ace: ['shield', 'shield', 'melon', 'scatter', 'chute', 'melon', 'acorn', 'shield', 'scatter'],
  };

  // Spends a computer player's money between rounds. Returns the list of things bought.
  function shop(g, player) {
    const bought = [];
    const list = SHOPPING[player.skill];
    if (!list) {
      const options = Weapons.catalog()
        .map((c) => c.id)
        .filter((id) => id !== 'clod' && id !== 'burrower' && id !== 'fuel');
      for (let i = 0; i < 8; i++) {
        const id = g.rng.pick(options);
        if (Weapons.buy(player, id)) bought.push(id);
      }
      return bought;
    }
    for (let pass = 0; pass < 3; pass++) {
      for (const id of list) {
        if (Weapons.buy(player, id)) bought.push(id);
      }
    }
    return bought;
  }

  return { PROFILES, chooseTarget, chooseWeapon, solveShot, planShot, takeTurn, shop };
});
