// Destructible ground: one cell per pixel, 1 = dirt, 0 = air.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const ns = (root.Crumble = root.Crumble || {});
    ns.terrain = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STYLES = ['hills', 'crags', 'mesas', 'valley'];

  function createTerrain(width, height) {
    return {
      width,
      height,
      cells: new Uint8Array(width * height),
      version: 0,
      dirtyMin: width,
      dirtyMax: -1,
    };
  }

  function inBounds(t, x, y) {
    return x >= 0 && x < t.width && y >= 0 && y < t.height;
  }

  // The floor under the map counts as solid, so nothing falls forever.
  function isSolid(t, x, y) {
    x = Math.round(x);
    y = Math.round(y);
    if (y >= t.height) return true;
    if (x < 0 || x >= t.width || y < 0) return false;
    return t.cells[y * t.width + x] === 1;
  }

  function setSolid(t, x, y, solid) {
    if (!inBounds(t, x, y)) return;
    t.cells[y * t.width + x] = solid ? 1 : 0;
  }

  function markDirty(t, x0, x1) {
    t.dirtyMin = Math.max(0, Math.min(t.dirtyMin, Math.floor(x0)));
    t.dirtyMax = Math.min(t.width - 1, Math.max(t.dirtyMax, Math.ceil(x1)));
    t.version++;
  }

  // Row of the topmost dirt in a column, or the map height when the column is empty.
  function surfaceY(t, x) {
    x = Math.round(x);
    if (x < 0 || x >= t.width) return t.height;
    for (let y = 0; y < t.height; y++) {
      if (t.cells[y * t.width + x] === 1) return y;
    }
    return t.height;
  }

  // First dirt at or below row y in a column (useful inside tunnels and caves).
  function groundBelow(t, x, y) {
    x = Math.round(x);
    y = Math.max(0, Math.round(y));
    if (x < 0 || x >= t.width) return t.height;
    for (let row = y; row < t.height; row++) {
      if (t.cells[row * t.width + x] === 1) return row;
    }
    return t.height;
  }

  function fillFromHeights(t, heights) {
    t.cells.fill(0);
    for (let x = 0; x < t.width; x++) {
      const top = Math.max(0, Math.min(t.height, Math.round(heights[x])));
      for (let y = top; y < t.height; y++) t.cells[y * t.width + x] = 1;
    }
    t.version++;
    t.dirtyMin = t.width;
    t.dirtyMax = -1;
  }

  function smooth(heights, passes) {
    const n = heights.length;
    for (let p = 0; p < passes; p++) {
      const copy = heights.slice();
      for (let x = 0; x < n; x++) {
        const a = copy[Math.max(0, x - 1)];
        const b = copy[x];
        const c = copy[Math.min(n - 1, x + 1)];
        heights[x] = (a + b * 2 + c) / 4;
      }
    }
    return heights;
  }

  function midpointLine(width, rng, roughness, amplitude) {
    let size = 1;
    while (size < width) size *= 2;
    const pts = new Float32Array(size + 1);
    pts[0] = rng.range(-amplitude, amplitude) * 0.5;
    pts[size] = rng.range(-amplitude, amplitude) * 0.5;
    let step = size;
    let amp = amplitude;
    while (step > 1) {
      const half = step / 2;
      for (let i = half; i < size; i += step) {
        pts[i] = (pts[i - half] + pts[i + half]) / 2 + rng.range(-amp, amp);
      }
      amp *= roughness;
      step = half;
    }
    const out = new Float32Array(width);
    for (let x = 0; x < width; x++) out[x] = pts[Math.round((x / (width - 1)) * size)];
    return out;
  }

  function sineLine(width, rng, layers) {
    const out = new Float32Array(width);
    for (const [amp, minF, maxF] of layers) {
      const freq = rng.range(minF, maxF);
      const phase = rng.range(0, Math.PI * 2);
      for (let x = 0; x < width; x++) {
        out[x] += Math.sin((x / width) * Math.PI * 2 * freq + phase) * amp;
      }
    }
    return out;
  }

  // Builds a fresh landscape. The same seed always gives the same hills.
  function generate(t, rng, style) {
    const w = t.width;
    const h = t.height;
    const kind = STYLES.includes(style) ? style : rng.pick(STYLES);
    const base = h * rng.range(0.58, 0.66);
    let heights;
    if (kind === 'hills') {
      const wave = sineLine(w, rng, [
        [h * 0.13, 0.8, 1.8],
        [h * 0.06, 2.5, 4.5],
        [h * 0.025, 6, 10],
      ]);
      heights = Array.from(wave, (v) => base + v);
      smooth(heights, 2);
    } else if (kind === 'crags') {
      const line = midpointLine(w, rng, 0.58, h * 0.22);
      heights = Array.from(line, (v) => base + v);
      smooth(heights, 1);
    } else if (kind === 'mesas') {
      const wave = sineLine(w, rng, [
        [h * 0.16, 1, 2.2],
        [h * 0.06, 3, 5],
      ]);
      const step = h * 0.075;
      heights = Array.from(wave, (v) => base + Math.round(v / step) * step);
      smooth(heights, 6);
    } else {
      const wave = sineLine(w, rng, [
        [h * 0.04, 2, 4],
        [h * 0.02, 6, 11],
      ]);
      const depth = h * rng.range(0.2, 0.3);
      heights = Array.from(wave, (v, x) => {
        const u = (x / (w - 1)) * 2 - 1;
        return base - depth * 0.55 + depth * (1 - u * u) + v;
      });
      smooth(heights, 2);
    }
    const minTop = h * 0.22;
    const maxTop = h * 0.92;
    for (let x = 0; x < w; x++) heights[x] = Math.max(minTop, Math.min(maxTop, heights[x]));
    fillFromHeights(t, heights);
    return kind;
  }

  // Makes a level pad so a tank starts on flat ground. Returns the pad's surface row.
  function flattenPad(t, cx, halfWidth) {
    cx = Math.round(cx);
    const target = surfaceY(t, cx);
    for (let x = cx - halfWidth; x <= cx + halfWidth; x++) {
      if (x < 0 || x >= t.width) continue;
      for (let y = 0; y < t.height; y++) t.cells[y * t.width + x] = y >= target ? 1 : 0;
    }
    t.version++;
    return target;
  }

  function forCircle(t, cx, cy, r, fn) {
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(t.width - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(t.height - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy <= r2) fn(y * t.width + x);
      }
    }
    if (x1 >= x0) markDirty(t, x0, x1);
  }

  // Blows a round hole. Returns how many cells of dirt were removed.
  function carveCircle(t, cx, cy, r) {
    let removed = 0;
    forCircle(t, cx, cy, r, (i) => {
      if (t.cells[i] === 1) {
        t.cells[i] = 0;
        removed++;
      }
    });
    return removed;
  }

  // Drops a ball of dirt. Returns how many cells were added.
  function addCircle(t, cx, cy, r) {
    let added = 0;
    forCircle(t, cx, cy, r, (i) => {
      if (t.cells[i] === 0) {
        t.cells[i] = 1;
        added++;
      }
    });
    return added;
  }

  // Digs a straight tunnel of the given half width between two points.
  function carveTunnel(t, x0, y0, x1, y1, halfWidth) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / 2));
    let removed = 0;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      removed += carveCircle(t, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, halfWidth);
    }
    return removed;
  }

  // Lets loose dirt fall one row. Returns how many cells moved; 0 means everything has landed.
  function settleStep(t) {
    if (t.dirtyMax < t.dirtyMin) return 0;
    const w = t.width;
    const cells = t.cells;
    let moved = 0;
    let newMin = t.width;
    let newMax = -1;
    for (let x = t.dirtyMin; x <= t.dirtyMax; x++) {
      let colMoved = 0;
      for (let y = t.height - 2; y >= 0; y--) {
        const i = y * w + x;
        if (cells[i] === 1 && cells[i + w] === 0) {
          cells[i + w] = 1;
          cells[i] = 0;
          colMoved++;
        }
      }
      if (colMoved) {
        moved += colMoved;
        if (x < newMin) newMin = x;
        if (x > newMax) newMax = x;
      }
    }
    t.dirtyMin = newMin;
    t.dirtyMax = newMax;
    if (moved) t.version++;
    return moved;
  }

  function settleAll(t, maxSteps) {
    const limit = maxSteps || t.height + 2;
    let steps = 0;
    while (steps < limit && settleStep(t) > 0) steps++;
    return steps;
  }

  function countSolid(t) {
    let n = 0;
    for (let i = 0; i < t.cells.length; i++) n += t.cells[i];
    return n;
  }

  return {
    STYLES,
    createTerrain,
    isSolid,
    setSolid,
    markDirty,
    surfaceY,
    groundBelow,
    fillFromHeights,
    generate,
    flattenPad,
    carveCircle,
    addCircle,
    carveTunnel,
    settleStep,
    settleAll,
    countSolid,
  };
});
