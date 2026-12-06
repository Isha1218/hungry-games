import { describe, expect, it } from 'vitest';
import { tickCountdown } from './countdown.js';
import { makeRng } from './rng.js';
import { makeState } from './state.js';
import { step } from './step.js';

const DT = 0.05;
const idle = { move: { x: 0, z: 0 }, sprint: false, jump: false, pickup: false, use: null };

describe('countdown', () => {
  it('flips to fight at 10 s with one go event', () => {
    const state = makeState(1);
    const rng = makeRng(1);
    const events = [];
    for (let i = 0; i < 199; i++) events.push(...step(state, {}, rng, DT));
    expect(state.phase).toBe('countdown');
    events.push(...step(state, {}, rng, DT));
    expect(state.phase).toBe('fight');
    expect(events.filter((e) => e.type === 'go')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'countdown').map((e) => e.left)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(events.some((e) => e.type === 'death')).toBe(false);
  });

  it('kills a tribute that moves off its platform', () => {
    const state = makeState(1);
    const rng = makeRng(1);
    const move = { ...idle, move: { x: 1, z: 0 } };
    const events = [];
    for (let i = 0; i < 20; i++) events.push(...step(state, { 0: move }, rng, DT));
    const deaths = events.filter((e) => e.type === 'death');
    expect(deaths).toEqual([{ type: 'death', id: 0, cause: 'platform', source: null }]);
    expect(state.tributes[0].alive).toBe(false);
  });

  it('is safe to jump in place', () => {
    const state = makeState(1);
    const rng = makeRng(1);
    for (let i = 0; i < 20; i++) step(state, { 0: { ...idle, jump: true } }, rng, DT);
    expect(state.tributes[0].alive).toBe(true);
  });

  it('is safe to move after the flip', () => {
    const state = makeState(1);
    const rng = makeRng(1);
    for (let i = 0; i < 200; i++) step(state, {}, rng, DT);
    for (let i = 0; i < 40; i++) step(state, { 0: { ...idle, move: { x: 1, z: 0 } } }, rng, DT);
    expect(state.tributes[0].alive).toBe(true);
    expect(tickCountdown(state, DT)).toEqual([]);
  });
});
