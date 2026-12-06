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
      expect(Math.hypot(t.platform.x - 128, t.platform.z - 128)).toBeCloseTo(14);
      expect(t.pos.x).toBe(t.platform.x);
      const cell = Math.floor(t.platform.z / 2) * 128 + Math.floor(t.platform.x / 2);
      expect(grid.terrain[cell]).toBe(0);
      expect(grid.tree[cell]).toBe(0);
    });
    for (let d = 1; d <= 12; d++) expect(tributes.filter((t) => t.district === d)).toHaveLength(2);
    expect(tributes[0].district).toBe(1);
  });

  it('faces the centre', () => {
    for (const t of makeState(42).tributes) {
      const ahead = { x: t.pos.x + Math.sin(t.yaw), z: t.pos.z + Math.cos(t.yaw) };
      expect(Math.hypot(ahead.x - 128, ahead.z - 128)).toBeLessThan(13.1);
    }
  });

  it('scatters the same items for the same seed', () => {
    const { items } = makeState(42);
    expect(items).toHaveLength(75);
    expect(items).toEqual(makeState(42).items);
  });

  it('builds the grid from the seed and stands the player on it', () => {
    const { grid, tributes } = makeState(42);
    expect(grid).toEqual(makeState(42).grid);
    const { x, y, z } = tributes[0].pos;
    expect(y).toBe(heightAt(grid, x, z));
  });
});
