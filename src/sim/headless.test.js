import { describe, expect, it } from 'vitest';
import { runMatch } from './match.js';

const WEAPONS = ['fists', 'knife', 'spear', 'bow'];

describe('headless matches', () => {
  it('50 seeded AI matches meet the pass bars', () => {
    const lengths = [];
    const causes = {};
    let kills = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const { state, events, minutes } = runMatch(seed);
      expect(events.filter((e) => e.type === 'win'), `seed ${seed} wins`).toHaveLength(1);
      lengths.push(minutes);
      for (const e of events) if (e.type === 'death') causes[e.cause] = (causes[e.cause] || 0) + 1;
      kills += state.tributes.reduce((s, t) => s + t.kills, 0);
    }
    lengths.sort((a, b) => a - b);
    const median = (lengths[24] + lengths[25]) / 2;
    const total = Object.values(causes).reduce((a, b) => a + b, 0);
    const weapon = WEAPONS.reduce((s, c) => s + (causes[c] || 0), 0);
    if (process.env.HEADLESS_LOG) console.log(median, causes, kills);
    expect(median).toBeGreaterThanOrEqual(8);
    expect(median).toBeLessThanOrEqual(30);
    expect(causes.platform || 0).toBe(0);
    expect(weapon / total).toBeGreaterThanOrEqual(0.5);
    expect((causes.starvation || 0) / total).toBeLessThanOrEqual(0.4);
    expect(kills).toBe(weapon);
  }, 290000);
});
