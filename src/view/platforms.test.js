import { describe, expect, it } from 'vitest';
import { makeState } from '../sim/state.js';
import { makePlatforms } from './platforms.js';

describe('makePlatforms', () => {
  it('puts one disc at each platform position', () => {
    const state = makeState(42);
    const group = makePlatforms(state.grid, state.tributes);
    expect(group.children).toHaveLength(24);
    group.children.forEach((disc, i) => {
      expect(disc.position.x).toBe(state.tributes[i].platform.x);
      expect(disc.position.z).toBe(state.tributes[i].platform.z);
    });
  });
});
