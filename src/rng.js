// Seeded random numbers, so a game (and every test) can be replayed exactly.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const ns = (root.Crumble = root.Crumble || {});
    ns.rng = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createRng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    function next() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      next,
      range(min, max) {
        return min + (max - min) * next();
      },
      int(min, max) {
        return Math.floor(min + (max - min + 1) * next());
      },
      pick(list) {
        return list[Math.floor(next() * list.length)];
      },
      // Roughly normal, mean 0 and spread 1.
      gauss() {
        let u = 0;
        let v = 0;
        while (u === 0) u = next();
        while (v === 0) v = next();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
      },
      shuffle(list) {
        const out = list.slice();
        for (let i = out.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const tmp = out[i];
          out[i] = out[j];
          out[j] = tmp;
        }
        return out;
      },
    };
  }

  return { createRng };
});
