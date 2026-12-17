// Flight of shells: gravity, wind, walls and what a shell hits.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./terrain.js'));
  } else {
    const ns = (root.Crumble = root.Crumble || {});
    ns.physics = factory(ns.terrain);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Terrain) {
  'use strict';

  const GRAVITY = { low: 180, normal: 300, high: 440 };
  const MAX_SPEED = 720; // pixels per second at power 1000
  const MAX_POWER = 1000;
  const TANK_RADIUS = 11;
  const TANK_HALF_HEIGHT = 6; // tank centre sits this far above the ground it rests on
  const BARREL_LENGTH = 16;
  const OWN_TANK_GRACE = 0.25; // seconds a new shell ignores the tank that fired it

  function toRadians(deg) {
    return (deg * Math.PI) / 180;
  }

  // Angle 0 points right, 90 straight up, 180 left. Screen y grows downward.
  function launchVelocity(angleDeg, power, maxSpeed) {
    const speed = (Math.max(0, power) / MAX_POWER) * (maxSpeed || MAX_SPEED);
    const a = toRadians(angleDeg);
    return { vx: Math.cos(a) * speed, vy: -Math.sin(a) * speed };
  }

  function muzzlePoint(x, y, angleDeg) {
    const a = toRadians(angleDeg);
    return { x: x + Math.cos(a) * BARREL_LENGTH, y: y - 2 - Math.sin(a) * BARREL_LENGTH };
  }

  // Wind is a sideways push in pixels per second squared.
  function stepBody(body, dt, gravity, wind) {
    body.vx += (wind || 0) * dt;
    body.vy += gravity * dt;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
  }

  // Returns 'out' when an open edge swallows the shell, otherwise null.
  function applyWalls(body, width, mode) {
    if (body.x >= 0 && body.x < width) return null;
    if (mode === 'bounce') {
      if (body.x < 0) body.x = -body.x;
      else body.x = 2 * (width - 1) - body.x;
      body.vx = -body.vx * 0.8;
      return 'bounce';
    }
    if (mode === 'wrap') {
      body.x = ((body.x % width) + width) % width;
      return 'wrap';
    }
    return 'out';
  }

  // Which tank (if any) is at a point. tanks: [{id, x, y, alive}]
  function tankAt(x, y, tanks, ownerId, age, extra) {
    const r = TANK_RADIUS + (extra || 0);
    for (const t of tanks) {
      if (!t.alive) continue;
      if (t.id === ownerId && age < OWN_TANK_GRACE) continue;
      const dx = x - t.x;
      const dy = y - t.y;
      if (dx * dx + dy * dy <= r * r) return t;
    }
    return null;
  }

  // Flies one plain shell to where it lands, without changing anything.
  // Used by the computer players to plan and by tests.
  function simulateShot(opts) {
    const terrain = opts.terrain;
    const dt = opts.dt || 1 / 120;
    const maxTime = opts.maxTime || 14;
    const gravity = opts.gravity == null ? GRAVITY.normal : opts.gravity;
    const wind = opts.wind || 0;
    const tanks = opts.tanks || [];
    const v = launchVelocity(opts.angle, opts.power, opts.maxSpeed);
    const body = { x: opts.x, y: opts.y, vx: v.vx, vy: v.vy };
    const path = opts.recordPath ? [] : null;
    for (let t = dt; t <= maxTime; t += dt) {
      stepBody(body, dt, gravity, wind);
      if (applyWalls(body, terrain.width, opts.walls || 'open') === 'out') {
        return { hit: 'out', x: body.x, y: body.y, time: t, path };
      }
      if (path) path.push({ x: body.x, y: body.y });
      const tank = tankAt(body.x, body.y, tanks, opts.ownerId, t);
      if (tank) return { hit: 'tank', tankId: tank.id, x: body.x, y: body.y, time: t, path };
      if (Terrain.isSolid(terrain, body.x, body.y)) {
        return { hit: 'terrain', x: body.x, y: body.y, time: t, path };
      }
    }
    return { hit: 'timeout', x: body.x, y: body.y, time: maxTime, path };
  }

  // Damage from a blast falls off from the full amount at the middle to nothing at the edge.
  function blastDamage(distance, radius, maxDamage) {
    const d = Math.max(0, distance - TANK_RADIUS * 0.6);
    if (d >= radius) return 0;
    return maxDamage * (1 - d / radius);
  }

  // Health limits how hard a tank can fire.
  function maxPowerFor(health) {
    return Math.round(100 + Math.max(0, Math.min(100, health)) * 9);
  }

  return {
    GRAVITY,
    MAX_SPEED,
    MAX_POWER,
    TANK_RADIUS,
    TANK_HALF_HEIGHT,
    BARREL_LENGTH,
    OWN_TANK_GRACE,
    launchVelocity,
    muzzlePoint,
    stepBody,
    applyWalls,
    tankAt,
    simulateShot,
    blastDamage,
    maxPowerFor,
  };
});
