import { describe, expect, it } from 'vitest';
import { heightAt } from './grid.js';
import { makeState } from './state.js';

describe('makeState', () => {
  it('returns living tributes with full stats and 4 empty slots', () => {
    const state = makeState(42);
    expect(state.tributes[0]).toMatchObject({
      health: 100,
      hunger: 100,
      inv: [null, null, null, null],
      alive: true,
      cause: null,
      equip: null,
      cooldown: 0,
      kills: 0,
      lastHitBy: null,
    });
    expect(state).toMatchObject({ time: 0, phase: 'countdown', countdown: 10, arrows: [], winner: null });
    expect(state.nextItemId).toBe(state.items.length);
  });

  it.each([1, 7, 42, 99])('builds 24 tributes, 2 per district, on a 14 m ring (seed %i)', (seed) => {
    const { tributes, grid } = makeState(seed);
    expect(tributes).toHaveLength(24);
    tributes.forEach((t, i) => {
      expect(t.id).toBe(i);
      expect(t.district).toBe(Math.floor(i / 2) + 1);
      expect(Math.hypot(t.platform.x - 256, t.platform.z - 256)).toBeCloseTo(14);
      expect(t.pos.x).toBe(t.platform.x);
      const cell = Math.floor(t.platform.z / 2) * 256 + Math.floor(t.platform.x / 2);
      expect(grid.terrain[cell]).toBe(0);
      expect(grid.tree[cell]).toBe(0);
    });
    for (let d = 1; d <= 12; d++) expect(tributes.filter((t) => t.district === d)).toHaveLength(2);
    expect(tributes[0].district).toBe(1);
  });

  it('faces the centre', () => {
    for (const t of makeState(42).tributes) {
      const ahead = { x: t.pos.x + Math.sin(t.yaw), z: t.pos.z + Math.cos(t.yaw) };
      expect(Math.hypot(ahead.x - 256, ahead.z - 256)).toBeLessThan(13.1);
    }
  });

  it('scatters the same items for the same seed', () => {
    const { items } = makeState(42);
    expect(items.length).toBeGreaterThanOrEqual(182);
    expect(items).toEqual(makeState(42).items);
  });

  it('builds the grid from the seed and stands the player on it', () => {
    const { grid, tributes } = makeState(42);
    expect(grid).toEqual(makeState(42).grid);
    const { x, y, z } = tributes[0].pos;
    expect(y).toBe(heightAt(grid, x, z));
  });
});

describe('makeState names, gender and traits', () => {
  it('gives each district one boy and one girl, player is a boy', () => {
    const { tributes } = makeState(42);
    expect(tributes[0].gender).toBe('boy');
    for (let d = 1; d <= 12; d++) {
      const g = tributes.filter((t) => t.district === d).map((t) => t.gender).sort();
      expect(g).toEqual(['boy', 'girl']);
    }
    expect(new Set(tributes.map((t) => t.name)).size).toBe(24);
  });

  it('has traits in range and fresh fallen/ai fields', () => {
    const state = makeState(7);
    for (const t of state.tributes) {
      for (const k of ['aggression', 'caution', 'loyalty']) {
        expect(t.traits[k]).toBeGreaterThanOrEqual(0.2);
        expect(t.traits[k]).toBeLessThan(0.9);
      }
    }
    expect(state.fallen).toEqual([]);
    expect(state.ai).toEqual({});
  });

  it('leaves the grid and items as the main rng produced them', async () => {
    const { makeGrid } = await import('./grid.js');
    const { scatterItems } = await import('./items.js');
    const { makeRng } = await import('./rng.js');
    const rng = makeRng(42);
    const grid = makeGrid(rng);
    const state = makeState(42);
    expect(Array.from(state.grid.height)).toEqual(Array.from(grid.height));
    // Platform clearing happens before scatter, so only the rng stream is shared.
    expect(state.items.length).toBe(scatterItems(state.grid, makeRng(0)).length);
    expect(makeState(42).items).toEqual(state.items);
  });
});
