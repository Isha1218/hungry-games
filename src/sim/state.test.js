import { describe, expect, it } from 'vitest';
import { heightAt } from './grid.js';
import { makeState } from './state.js';

describe('makeState', () => {
  it('returns one living tribute with full stats and 4 empty slots', () => {
    const state = makeState(42);
    expect(state.tributes).toHaveLength(1);
    expect(state.tributes[0]).toMatchObject({
      health: 100,
      hunger: 100,
      inv: [null, null, null, null],
      alive: true,
      cause: null,
    });
    expect(state.time).toBe(0);
  });

  it('scatters the same items for the same seed', () => {
    const { items } = makeState(42);
    expect(items).toHaveLength(52);
    expect(items).toEqual(makeState(42).items);
  });

  it('builds the grid from the seed and stands the player on it', () => {
    const { grid, tributes } = makeState(42);
    expect(grid).toEqual(makeState(42).grid);
    const { x, y, z } = tributes[0].pos;
    expect(y).toBe(heightAt(grid, x, z));
  });
});
