const test = require('node:test');
const assert = require('node:assert/strict');
const Weapons = require('../src/weapons.js');

function shopper(money) {
  return { money, inventory: Weapons.startingInventory(), shield: 0, chutes: 0, fuel: 0, weapon: 'pebble' };
}

test('every weapon has a unique id, a name and sensible numbers', () => {
  const ids = new Set();
  for (const w of Weapons.WEAPONS) {
    assert.ok(!ids.has(w.id));
    ids.add(w.id);
    assert.ok(w.name.length > 3);
    assert.ok(w.radius > 0);
    assert.ok(w.damage >= 0);
    if (w.id !== 'pebble') assert.ok(w.price > 0 && w.bundle > 0);
  }
});

test('beetles start with endless pebbles and nothing else', () => {
  const inv = Weapons.startingInventory();
  assert.equal(inv.pebble, Infinity);
  for (const w of Weapons.WEAPONS) if (w.id !== 'pebble') assert.equal(inv[w.id], 0);
});

test('the shop sells everything except pebbles', () => {
  const ids = Weapons.catalog().map((c) => c.id);
  assert.ok(!ids.includes('pebble'));
  assert.ok(ids.includes('melon'));
  assert.ok(ids.includes('shield'));
  assert.ok(ids.includes('chute'));
  assert.ok(ids.includes('fuel'));
});

test('buying a shell takes the price and adds a bundle', () => {
  const p = shopper(5000);
  assert.ok(Weapons.buy(p, 'acorn'));
  assert.equal(p.money, 5000 - Weapons.getWeapon('acorn').price);
  assert.equal(p.inventory.acorn, Weapons.getWeapon('acorn').bundle);
});

test('you cannot buy what you cannot afford', () => {
  const p = shopper(100);
  assert.equal(Weapons.cannotBuy(p, 'melon'), 'Not enough money');
  assert.equal(Weapons.buy(p, 'melon'), false);
  assert.equal(p.money, 100);
  assert.equal(p.inventory.melon, 0);
});

test('a leaf shield tops out at its limit', () => {
  const p = shopper(100000);
  const it = Weapons.getItem('shield');
  let n = 0;
  while (Weapons.buy(p, 'shield')) n++;
  assert.equal(p.shield, it.max);
  assert.equal(n, Math.ceil(it.max / it.amount));
  assert.equal(Weapons.cannotBuy(p, 'shield'), 'Already full');
});

test('puffs and nectar add to the right stock', () => {
  const p = shopper(10000);
  Weapons.buy(p, 'chute');
  Weapons.buy(p, 'fuel');
  assert.equal(p.chutes, 2);
  assert.equal(p.fuel, 80);
  assert.equal(Weapons.owned(p, 'chute'), 2);
  assert.equal(Weapons.owned(p, 'fuel'), 80);
});

test('unknown items and free pebbles cannot be bought', () => {
  const p = shopper(10000);
  assert.equal(Weapons.cannotBuy(p, 'laser'), 'Unknown item');
  assert.equal(Weapons.cannotBuy(p, 'pebble'), 'Always free');
});

test('weapon cycling skips shells you have none of and wraps around', () => {
  const p = shopper(0);
  p.inventory.acorn = 2;
  p.inventory.clod = 1;
  assert.equal(Weapons.cycle(p, 1), 'acorn');
  assert.equal(Weapons.cycle(p, 1), 'clod');
  assert.equal(Weapons.cycle(p, 1), 'pebble');
  assert.equal(Weapons.cycle(p, -1), 'clod');
});
