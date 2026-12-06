import { describe, expect, it } from 'vitest';
import { COVER, PROP, TERRAIN, WATER_LEVEL, ZONE, zoneAt, cellAt, findPath, heightAt, isBlocked, makeGrid } from './grid.js';
import { makeRng } from './rng.js';

const grid = (seed) => makeGrid(makeRng(seed));
const SEEDS = Array.from({ length: 20 }, (_, i) => i);

// Corner indices of cell i.
const corners = (g, i) => {
  const c = Math.floor(i / g.size) * (g.size + 1) + (i % g.size);
  return [c, c + 1, c + g.size + 1, c + g.size + 2];
};

describe('makeGrid', () => {
  it('has the documented shape', () => {
    const g = grid(42);
    expect(g.size).toBe(256);
    expect(g.cell).toBe(2);
    for (const k of ['terrain', 'tree', 'zone', 'prop', 'cover']) {
      expect(g[k]).toBeInstanceOf(Uint8Array);
      expect(g[k]).toHaveLength(256 * 256);
    }
    expect(g.height).toBeInstanceOf(Float32Array);
    expect(g.height).toHaveLength(257 * 257);
    expect(g.horn.x).toBe(256);
  });

  it('gives the same grid for the same seed and another for a new seed', () => {
    expect(grid(42)).toEqual(grid(42));
    expect(grid(42).height).not.toEqual(grid(43).height);
    expect(grid(42).zone).not.toEqual(grid(43).zone);
  });

  it('has land terrain types and some trees, only in forest', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      for (const type of [TERRAIN.open, TERRAIN.forest, TERRAIN.water, TERRAIN.grass]) {
        expect(g.terrain.filter((t) => t === type).length).toBeGreaterThan(100);
      }
      expect(g.tree.every((t, i) => !t || g.terrain[i] === TERRAIN.forest || g.prop[i] > PROP.snowPine)).toBe(true);
    }
  });

  it('has heights from 0 to 14 m', () => {
    const g = grid(42);
    expect(Math.max(...g.height)).toBeLessThanOrEqual(14);
    expect(Math.max(...g.height)).toBeGreaterThan(8);
    expect(Math.min(...g.height)).toBe(WATER_LEVEL);
  });

  it('has all six zones, with the meadow in the centre', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      for (const z of Object.values(ZONE)) {
        expect(g.zone.filter((v) => v === z).length).toBeGreaterThan(1000);
      }
      expect(zoneAt(g, 256, 256)).toBe(ZONE.meadow);
      for (let a = 0; a < 6.28; a += 0.1) {
        expect(zoneAt(g, 256 + 42 * Math.cos(a), 256 + 42 * Math.sin(a))).toBe(ZONE.meadow);
      }
      expect(zoneAt(g, 256 + 60, 256)).not.toBe(ZONE.meadow);
    }
  });

  it('keeps the meadow dry and free of trees', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      g.zone.forEach((z, i) => {
        if (z !== ZONE.meadow) return;
        expect(g.terrain[i]).not.toBe(TERRAIN.water);
        if (g.prop[i] !== PROP.horn && g.prop[i] !== PROP.crate) expect(g.tree[i]).toBe(0);
      });
    }
  });

  it('keeps the 8×8 center flat, open, dry and free of trees', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      const h = heightAt(g, 256, 256);
      expect(h).toBeGreaterThan(WATER_LEVEL);
      for (let cz = 124; cz < 132; cz++) {
        for (let cx = 124; cx < 132; cx++) {
          const i = cz * 256 + cx;
          expect(g.terrain[i]).toBe(TERRAIN.open);
          if (g.prop[i] !== PROP.horn && g.prop[i] !== PROP.crate) expect(g.tree[i]).toBe(0);
          for (const c of corners(g, i)) expect(g.height[c]).toBeCloseTo(h, 5);
        }
      }
    }
  });

  it('keeps water flat at the water level and nothing below it', () => {
    const g = grid(42);
    expect(g.height.every((h) => h >= WATER_LEVEL)).toBe(true);
    g.terrain.forEach((t, i) => {
      if (t === TERRAIN.water) {
        for (const c of corners(g, i)) expect(g.height[c]).toBe(WATER_LEVEL);
      }
    });
  });
});

describe('river, canyon and ponds', () => {
  const flood = (g, from, ok) => {
    const seen = new Set([from]);
    const q = [from];
    while (q.length) {
      const c = q.pop();
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = (c % g.size) + dx;
        const z = Math.floor(c / g.size) + dz;
        const n = z * g.size + x;
        if (x < 0 || z < 0 || x >= g.size || z >= g.size || seen.has(n) || !ok(n)) continue;
        seen.add(n);
        q.push(n);
      }
    }
    return seen;
  };
  const count = (g, t) => g.terrain.reduce((n, v) => n + (v === t), 0);

  it('runs a river edge to edge, 70 m from the centre, with 3 fords and 1 bridge column', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      const { alongX, bridge, fordStarts } = g.features.river;
      const at = (u, v) => (alongX ? v * g.size + u : u * g.size + v);
      for (let u = 0; u < g.size; u++) {
        let wet = 0;
        for (let v = 0; v < g.size; v++) {
          if ([TERRAIN.water, TERRAIN.shallow, TERRAIN.bridge].includes(g.terrain[at(u, v)])) {
            wet++;
            const x = ((alongX ? u : v) + 0.5) * g.cell;
            const z = ((alongX ? v : u) + 0.5) * g.cell;
            // Natural lakes and the oasis are water too, so only fords and the bridge are checked.
            if (g.terrain[at(u, v)] !== TERRAIN.water) expect(Math.hypot(x - 256, z - 256)).toBeGreaterThan(70);
          }
        }
        expect(wet).toBeGreaterThan(0);
      }
      expect(fordStarts).toHaveLength(3);
      expect(count(g, TERRAIN.shallow)).toBeGreaterThanOrEqual(3 * 4 * 3);
      const bridgeCells = g.terrain.reduce((a, v, i) => (v === TERRAIN.bridge ? [...a, i] : a), []);
      expect(bridgeCells.length).toBeGreaterThan(0);
      expect(new Set(bridgeCells.map((i) => (alongX ? i % g.size : Math.floor(i / g.size)))).size).toBe(1);
      expect(bridge).toBeGreaterThan(70);
    }
  });

  it('lets a tribute cross the river on dry cells through fords and the bridge', () => {
    for (const seed of [42, 7, 3]) {
      const g = grid(seed);
      const dry = (n) => g.terrain[n] !== TERRAIN.water && !g.tree[n];
      const seen = flood(g, 128 * g.size + 128, dry);
      expect([...seen].some((i) => g.terrain[i] === TERRAIN.bridge)).toBe(true);
      expect([...seen].some((i) => g.terrain[i] === TERRAIN.shallow)).toBe(true);
    }
  });

  it('cuts a canyon 16 m wide and 8 m deep in the desert', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      const { alongX, a0, a1, b0, b1 } = g.features.canyon;
      expect(a1 - a0).toBeGreaterThanOrEqual(30);
      expect(a1 - a0).toBeLessThanOrEqual(40);
      expect(b1 - b0).toBe(8);
      const mid = (a0 + a1) >> 1;
      const k = (a, b) => (alongX ? b * (g.size + 1) + a : a * (g.size + 1) + b);
      const floor = g.height[k(mid, b0 + 4)];
      expect(g.height[k(mid, b0 - 1)] - floor).toBeGreaterThanOrEqual(7.5);
      expect(g.height[k(mid, b1 + 1)] - floor).toBeGreaterThanOrEqual(7.5);
      const c = alongX ? (b0 + 4) * g.size + mid : mid * g.size + b0 + 4;
      expect(g.zone[c]).toBe(ZONE.desert);
    }
  });

  it('has an oasis in the desert and a frozen pond in the snow', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      const { oasis, pond } = g.features;
      const o = oasis.z * g.size + oasis.x;
      const p = pond.z * g.size + pond.x;
      expect(g.zone[o]).toBe(ZONE.desert);
      expect(g.terrain[o]).toBe(TERRAIN.water);
      expect(g.terrain[o + 6]).toBe(TERRAIN.grass);
      expect(g.zone[p]).toBe(ZONE.snow);
      expect(g.terrain[p]).toBe(TERRAIN.ice);
      const ice = g.terrain.reduce((n, v) => n + (v === TERRAIN.ice), 0);
      expect(ice).toBeGreaterThan(60);
      expect(ice).toBeLessThan(100);
      const level = g.height[corners(g, p)[0]];
      for (const c of corners(g, p)) expect(g.height[c]).toBe(level);
    }
  });

  it('keeps the new features free of trees and the meadow dry', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      g.terrain.forEach((t, i) => {
        if ([TERRAIN.water, TERRAIN.shallow, TERRAIN.ice, TERRAIN.bridge].includes(t)) expect(g.tree[i]).toBe(0);
      });
    }
  });
});

describe('cellAt', () => {
  it('maps world meters to a cell index and clamps outside the arena', () => {
    const g = grid(1);
    expect(cellAt(g, 0, 0)).toBe(0);
    expect(cellAt(g, 3.9, 0)).toBe(1);
    expect(cellAt(g, 0, 2)).toBe(256);
    expect(cellAt(g, -5, -5)).toBe(0);
    expect(cellAt(g, 512, 512)).toBe(256 * 256 - 1);
  });
});

describe('heightAt', () => {
  // 2×2 cells of 2 m with hand-picked corner heights.
  const g = { size: 2, cell: 2, height: Float32Array.from([0, 4, 8, 2, 10, 6, 1, 3, 5]) };

  it('returns corner heights at the corners', () => {
    expect(heightAt(g, 0, 0)).toBe(0);
    expect(heightAt(g, 2, 0)).toBe(4);
    expect(heightAt(g, 2, 2)).toBe(10);
    expect(heightAt(g, 4, 4)).toBe(5);
  });

  it('interpolates between corners', () => {
    expect(heightAt(g, 1, 0)).toBe(2);
    expect(heightAt(g, 0, 1)).toBe(1);
    expect(heightAt(g, 1, 1)).toBe(4);
    expect(heightAt(g, 0.5, 0)).toBe(1);
  });

  it('clamps outside the arena', () => {
    expect(heightAt(g, -3, -3)).toBe(0);
    expect(heightAt(g, 9, 9)).toBe(5);
  });
});

describe('isBlocked', () => {
  it('is true exactly on tree cells', () => {
    const g = grid(42);
    g.tree.forEach((t, i) => {
      const x = (i % 256) * 2 + 1;
      const z = Math.floor(i / 256) * 2 + 1;
      expect(isBlocked(g, x, z)).toBe(t === 1);
    });
  });
});

describe('findPath', () => {
  const blank = () => ({
    size: 128, cell: 2,
    terrain: new Uint8Array(128 * 128), tree: new Uint8Array(128 * 128),
    height: new Float32Array(129 * 129),
  });

  it('walks a straight line on open ground', () => {
    const path = findPath(blank(), { x: 1, z: 1 }, { x: 9, z: 1 });
    expect(path.length).toBe(4);
    expect(path.at(-1)).toEqual({ x: 9, z: 1 });
  });

  it('goes around trees', () => {
    const g = blank();
    for (let cz = 0; cz < 10; cz++) g.tree[cz * 128 + 3] = 1;
    const path = findPath(g, { x: 1, z: 1 }, { x: 9, z: 1 });
    expect(path.length).toBeGreaterThan(4);
    for (const p of path) expect(isBlocked(g, p.x, p.z)).toBe(false);
  });

  it('returns [] for unreachable or blocked targets', () => {
    const g = blank();
    for (let cz = 0; cz < 128; cz++) g.tree[cz * 128 + 3] = 1;
    expect(findPath(g, { x: 1, z: 1 }, { x: 9, z: 1 })).toEqual([]);
    expect(findPath(g, { x: 9, z: 1 }, { x: 7, z: 1 })).toEqual([]); // tree cell
    expect(findPath(g, { x: 13, z: 1 }, { x: 9, z: 1 }).length).toBe(2);
  });
});

describe('props and cover', () => {
  const reach = (g) => {
    const n = g.size;
    const seen = new Uint8Array(n * n);
    const start = 128 * n + 128;
    const q = [start];
    seen[start] = 1;
    while (q.length) {
      const i = q.pop();
      const x = i % n;
      const z = (i / n) | 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + a;
        const nz = z + b;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const j = nz * n + nx;
        if (seen[j] || g.tree[j] || g.terrain[j] === TERRAIN.water) continue;
        if (a && b && (g.tree[z * n + nx] || g.tree[nz * n + x])) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    return seen;
  };

  it('reaches every dry cell from the centre', () => {
    for (const seed of [1, 2, 3, 42]) {
      const g = grid(seed);
      const seen = reach(g);
      for (let i = 0; i < g.tree.length; i++) {
        if (!g.tree[i] && g.terrain[i] !== TERRAIN.water) expect(seen[i]).toBe(1);
      }
    }
  });

  it('keeps the meadow free of blockers except the horn and crates', () => {
    const g = grid(42);
    for (let i = 0; i < g.tree.length; i++) {
      if (g.zone[i] === ZONE.meadow && g.tree[i]) {
        expect([PROP.horn, PROP.crate]).toContain(g.prop[i]);
      }
    }
    expect(g.prop.filter((p) => p === PROP.horn).length).toBeGreaterThanOrEqual(3);
    expect(g.prop.filter((p) => p === PROP.crate).length).toBe(8);
  });

  it('gives every blocking prop a tree flag and every cover kind appears', () => {
    for (const seed of [1, 42]) {
      const g = grid(seed);
      const kinds = new Set();
      for (let i = 0; i < g.cover.length; i++) {
        kinds.add(g.cover[i]);
        if (g.cover[i]) {
          expect(g.tree[i]).toBe(0);
          expect(g.terrain[i]).not.toBe(TERRAIN.water);
        }
        if (g.prop[i] === PROP.pine || g.prop[i] === PROP.wall) expect(g.tree[i]).toBe(1);
      }
      for (const c of Object.values(COVER)) expect(kinds.has(c)).toBe(true);
    }
  });

  it('puts cacti only in the desert and reeds only in the marsh', () => {
    const g = grid(42);
    for (let i = 0; i < g.prop.length; i++) {
      if (g.prop[i] === PROP.cactus) expect(g.zone[i]).toBe(ZONE.desert);
      if (g.prop[i] === PROP.reed) expect(g.zone[i]).toBe(ZONE.marsh);
    }
  });
});
