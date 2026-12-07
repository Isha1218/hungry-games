import { describe, expect, it } from 'vitest';
import { ZONE } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { zoneWeights } from './zones.js';

const { grid } = makeState(42);

describe('zoneWeights', () => {
  const w = zoneWeights(grid);
  it('gives 6 weights per corner that sum to 1', () => {
    expect(w).toHaveLength((grid.size + 1) ** 2 * 6);
    for (let i = 0; i < w.length; i += 6) {
      let s = 0;
      for (let k = 0; k < 6; k++) {
        expect(w[i + k]).toBeGreaterThanOrEqual(0);
        s += w[i + k];
      }
      expect(s).toBeCloseTo(1);
    }
  });
  it('is pure in the zone interior and mixed at a border', () => {
    const corners = grid.size + 1;
    const mid = (128 * corners + 128) * 6;
    expect(w[mid + ZONE.meadow]).toBeCloseTo(1);
    let mixed = 0;
    for (let i = 0; i < w.length; i += 6) if (Math.max(...w.slice(i, i + 6)) < 0.9) mixed++;
    expect(mixed).toBeGreaterThan(100);
  });
  it('treats a grid without zones as meadow', () => {
    const g = { size: 2, zone: undefined };
    expect([...zoneWeights(g).slice(0, 6)]).toEqual([1, 0, 0, 0, 0, 0]);
  });
});
