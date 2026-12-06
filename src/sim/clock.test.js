import { describe, it, expect } from 'vitest';
import { clockAt, tickClock, DAY, DUSK } from './clock.js';

describe('clockAt', () => {
  it('reads day, night and frac', () => {
    expect(clockAt(0)).toEqual({ day: 1, night: false, frac: 0 });
    expect(clockAt(209).night).toBe(false);
    expect(clockAt(210).night).toBe(true);
    expect(clockAt(299).night).toBe(true);
    expect(clockAt(299).day).toBe(1);
    expect(clockAt(300)).toEqual({ day: 2, night: false, frac: 0 });
  });
});

describe('tickClock', () => {
  it('emits one dusk and one dawn per day, and fallen fills then clears', () => {
    const state = { time: 0, fallen: [] };
    const events = [];
    for (let i = 0; i < 2 * DAY * 20; i++) {
      const deaths = i === 100 ? [{ type: 'death', id: 5 }] : i === 5000 ? [{ type: 'death', id: 7 }] : [];
      events.push(...tickClock(state, 0.05, deaths));
      state.time += 0.05;
    }
    const dusks = events.filter((e) => e.type === 'dusk');
    const dawns = events.filter((e) => e.type === 'dawn');
    expect(dusks.map((e) => e.day)).toEqual([1, 2]);
    expect(dawns.map((e) => e.day)).toEqual([1, 2]);
    expect(dusks[0].fallen).toEqual([5]);
    expect(dusks[1].fallen).toEqual([7]);
    expect(state.fallen).toEqual([]);
  });

  it('includes a death from the dusk step itself', () => {
    const state = { time: DUSK - 0.05, fallen: [] };
    const ev = tickClock(state, 0.05, [{ type: 'death', id: 3 }]);
    expect(ev).toEqual([{ type: 'dusk', day: 1, fallen: [3] }]);
  });
});
