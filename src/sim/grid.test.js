import { describe, expect, it } from 'vitest';
import { TERRAIN, WATER_LEVEL, cellAt, findPath, heightAt, isBlocked, makeGrid } from './grid.js';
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
    expect(g.size).toBe(128);
    expect(g.cell).toBe(2);
    expect(g.terrain).toBeInstanceOf(Uint8Array);
    expect(g.terrain).toHaveLength(128 * 128);
    expect(g.tree).toBeInstanceOf(Uint8Array);
    expect(g.tree).toHaveLength(128 * 128);
    expect(g.height).toBeInstanceOf(Float32Array);
    expect(g.height).toHaveLength(129 * 129);
  });

  it('gives the same grid for the same seed and another for a new seed', () => {
    expect(grid(42)).toEqual(grid(42));
    expect(grid(42).height).not.toEqual(grid(43).height);
    expect(grid(42).terrain).not.toEqual(grid(43).terrain);
  });

  it('has all four terrain types and some trees, only in forest', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      for (const type of Object.values(TERRAIN)) {
        expect(g.terrain.filter((t) => t === type).length).toBeGreaterThan(100);
      }
      expect(g.tree.some((t) => t === 1)).toBe(true);
      expect(g.tree.every((t, i) => !t || g.terrain[i] === TERRAIN.forest)).toBe(true);
      expect(g.tree.filter((t) => t === 1).length).toBeLessThan(
        g.terrain.filter((t) => t === TERRAIN.forest).length,
      );
    }
  });

  it('keeps the 8×8 center flat, open, dry and free of trees', () => {
    for (const seed of SEEDS) {
      const g = grid(seed);
      const h = heightAt(g, 128, 128);
      expect(h).toBeGreaterThan(WATER_LEVEL);
      for (let cz = 60; cz < 68; cz++) {
        for (let cx = 60; cx < 68; cx++) {
          const i = cz * 128 + cx;
          expect(g.terrain[i]).toBe(TERRAIN.open);
          expect(g.tree[i]).toBe(0);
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

describe('cellAt', () => {
  it('maps world meters to a cell index and clamps outside the arena', () => {
    const g = grid(1);
    expect(cellAt(g, 0, 0)).toBe(0);
    expect(cellAt(g, 3.9, 0)).toBe(1);
    expect(cellAt(g, 0, 2)).toBe(128);
    expect(cellAt(g, -5, -5)).toBe(0);
    expect(cellAt(g, 256, 256)).toBe(128 * 128 - 1);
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
      const x = (i % 128) * 2 + 1;
      const z = Math.floor(i / 128) * 2 + 1;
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
