import { describe, expect, it } from 'vitest';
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
    expect(state.items).toEqual([]);
  });
});
