import { describe, expect, it } from 'vitest';
import { COVER, PROP, SIZE } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { ruinSpots } from './ruins.js';

const { grid } = makeState(42);
const { walls, caves } = ruinSpots(grid);
const count = (arr, v) => arr.reduce((n, a) => n + (a === v ? 1 : 0), 0);

describe('ruinSpots', () => {
  it('has one wall per wall cell, all blocked', () => {
    expect(walls.length).toBe(count(grid.prop, PROP.wall));
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((w) => grid.tree[w.cz * SIZE + w.cx] === 1)).toBe(true);
  });
  it('has one cave per cave cell with blocked cliff sides', () => {
    expect(caves.length).toBe(count(grid.cover, COVER.cave));
    expect(caves.length).toBeGreaterThan(0);
    for (const c of caves) {
      expect(c.cliffs.length).toBeGreaterThanOrEqual(1);
      expect(c.open).not.toBeNull();
    }
  });
});
