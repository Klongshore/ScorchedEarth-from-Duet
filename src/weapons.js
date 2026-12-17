// The armoury and the general store.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const ns = (root.Crumble = root.Crumble || {});
    ns.weapons = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // kind decides what happens on landing:
  //   blast    explodes
  //   scatter  splits into seeds at the top of its arc
  //   roller   rolls downhill, then explodes
  //   bouncer  bounces a few times, then explodes
  //   dirt     drops a ball of dirt (no damage)
  //   burrow   digs a tunnel, then pops at the end
  const WEAPONS = [
    {
      id: 'pebble',
      name: 'Pebble Shot',
      kind: 'blast',
      price: 0,
      bundle: 0,
      radius: 18,
      damage: 34,
      size: 2.5,
      color: '#d9d2c3',
      blurb: 'Free and endless. A small pop.',
    },
    {
      id: 'acorn',
      name: 'Acorn Bomb',
      kind: 'blast',
      price: 1800,
      bundle: 5,
      radius: 30,
      damage: 55,
      size: 3.5,
      color: '#b9773d',
      blurb: 'A solid all-rounder.',
    },
    {
      id: 'melon',
      name: 'Meteor Melon',
      kind: 'blast',
      price: 6500,
      bundle: 2,
      radius: 58,
      damage: 85,
      size: 5,
      color: '#6fbf5a',
      blurb: 'Huge crater. Keep it away from yourself.',
    },
    {
      id: 'scatter',
      name: 'Seed Scatter',
      kind: 'scatter',
      price: 5200,
      bundle: 2,
      radius: 20,
      damage: 32,
      seeds: 5,
      spread: 55,
      size: 3.5,
      color: '#e7c65a',
      blurb: 'Splits into five seeds at the top of its arc.',
    },
    {
      id: 'roller',
      name: 'Pill Roller',
      kind: 'roller',
      price: 3200,
      bundle: 3,
      radius: 30,
      damage: 55,
      rollSpeed: 95,
      size: 4,
      color: '#8f97a6',
      blurb: 'Rolls downhill until it meets a wall or a beetle.',
    },
    {
      id: 'berry',
      name: 'Bouncing Berry',
      kind: 'bouncer',
      price: 2600,
      bundle: 3,
      radius: 26,
      damage: 50,
      bounces: 2,
      size: 3.5,
      color: '#c4456a',
      blurb: 'Bounces twice, then bursts.',
    },
    {
      id: 'clod',
      name: 'Dirt Clod',
      kind: 'dirt',
      price: 1600,
      bundle: 3,
      radius: 42,
      damage: 0,
      size: 4,
      color: '#8a6440',
      blurb: 'Drops a heap of dirt. Build a wall or bury a rival.',
    },
    {
      id: 'burrower',
      name: 'Burrower',
      kind: 'burrow',
      price: 2400,
      bundle: 3,
      radius: 14,
      damage: 30,
      tunnelLength: 120,
      tunnelWidth: 6,
      size: 3,
      color: '#d38b4a',
      blurb: 'Digs a long tunnel where it lands. Undermine a hill.',
    },
  ];

  const ITEMS = [
    {
      id: 'shield',
      name: 'Leaf Shield',
      price: 3500,
      amount: 50,
      max: 150,
      blurb: 'Soaks up 50 damage before your shell takes any. Holds up to 150.',
    },
    {
      id: 'chute',
      name: 'Dandelion Puff',
      price: 1200,
      amount: 2,
      max: 9,
      blurb: 'Two puffs. Each one stops all damage from one fall.',
    },
    {
      id: 'fuel',
      name: 'Nectar Flask',
      price: 1000,
      amount: 80,
      max: 400,
      blurb: 'Lets you crawl 80 steps along the ground (A and D keys).',
    },
  ];

  const byId = {};
  for (const w of WEAPONS) byId[w.id] = w;
  const itemById = {};
  for (const it of ITEMS) itemById[it.id] = it;

  function getWeapon(id) {
    return byId[id] || byId.pebble;
  }

  function getItem(id) {
    return itemById[id] || null;
  }

  function startingInventory() {
    const inv = {};
    for (const w of WEAPONS) inv[w.id] = w.id === 'pebble' ? Infinity : 0;
    return inv;
  }

  function hasAmmo(player, id) {
    return (player.inventory[id] || 0) > 0;
  }

  // Weapons this player can fire right now, in armoury order.
  function available(player) {
    return WEAPONS.filter((w) => hasAmmo(player, w.id)).map((w) => w.id);
  }

  function cycle(player, dir) {
    const list = available(player);
    let i = list.indexOf(player.weapon);
    if (i < 0) i = 0;
    i = (i + (dir < 0 ? -1 : 1) + list.length) % list.length;
    player.weapon = list[i];
    return player.weapon;
  }

  // Everything sold in the between-round shop.
  function catalog() {
    const list = [];
    for (const w of WEAPONS) {
      if (w.price > 0) list.push({ id: w.id, type: 'weapon', name: w.name, price: w.price, amount: w.bundle, blurb: w.blurb });
    }
    for (const it of ITEMS) {
      list.push({ id: it.id, type: 'item', name: it.name, price: it.price, amount: it.amount, blurb: it.blurb });
    }
    return list;
  }

  function owned(player, id) {
    if (byId[id]) return player.inventory[id] || 0;
    if (id === 'shield') return player.shield;
    if (id === 'chute') return player.chutes;
    if (id === 'fuel') return player.fuel;
    return 0;
  }

  // Why a purchase can't happen, or null when it can.
  function cannotBuy(player, id) {
    const w = byId[id];
    const it = itemById[id];
    if (!w && !it) return 'Unknown item';
    if (w && w.price === 0) return 'Always free';
    const price = w ? w.price : it.price;
    if (player.money < price) return 'Not enough money';
    if (it && owned(player, id) >= it.max) return 'Already full';
    return null;
  }

  function buy(player, id) {
    if (cannotBuy(player, id)) return false;
    const w = byId[id];
    if (w) {
      player.money -= w.price;
      player.inventory[id] = (player.inventory[id] || 0) + w.bundle;
      return true;
    }
    const it = itemById[id];
    player.money -= it.price;
    if (id === 'shield') player.shield = Math.min(it.max, player.shield + it.amount);
    if (id === 'chute') player.chutes = Math.min(it.max, player.chutes + it.amount);
    if (id === 'fuel') player.fuel = Math.min(it.max, player.fuel + it.amount);
    return true;
  }

  return {
    WEAPONS,
    ITEMS,
    getWeapon,
    getItem,
    startingInventory,
    hasAmmo,
    available,
    cycle,
    catalog,
    owned,
    cannotBuy,
    buy,
  };
});
