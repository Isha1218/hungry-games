import { describe, expect, it } from 'vitest';
import { makeRng } from './rng.js';

const take = (seed, n = 20) => {
  const rng = makeRng(seed);
  return Array.from({ length: n }, rng);
};

describe('makeRng', () => {
  it('gives the same sequence for the same seed', () => {
    expect(take(42)).toEqual(take(42));
  });

  it('gives different sequences for different seeds', () => {
    expect(take(42)).not.toEqual(take(43));
  });

  it('stays in [0,1)', () => {
    for (const v of take(7, 1000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('treats a numeric string as that number', () => {
    expect(take('42')).toEqual(take(42));
  });

  it('hashes a non-numeric string seed', () => {
    expect(take('district')).toEqual(take('district'));
    expect(take('district')).not.toEqual(take('arena'));
  });
});
