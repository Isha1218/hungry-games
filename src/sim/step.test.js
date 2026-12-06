import { describe, expect, it } from 'vitest';
import { makeRng } from './rng.js';
import { makeState } from './state.js';
import { step } from './step.js';

const DT = 0.05;
const idle = { move: { x: 0, z: 0 }, sprint: false, jump: false, pickup: false, use: null };
const intents = (props) => ({ 0: { ...idle, ...props } });

// A state with one item of the given kind at the player's feet.
function withItem(kind) {
  const state = makeState(1);
  const [player] = state.tributes;
  const item = { id: 0, kind, x: player.pos.x, z: player.pos.z };
  state.items = [item];
  return { state, player, item };
}

describe('step', () => {
  it.each([
    ['idle intents', intents()],
    ['no intents', {}],
  ])('starves every tribute exactly once over 10000 steps with %s', (_, given) => {
    const state = makeState(1);
    const rng = makeRng(1);
    const events = [];
    for (let i = 0; i < 10000; i++) events.push(...step(state, given, rng, DT));
    const deaths = events.filter((e) => e.type === 'death');
    expect(deaths).toHaveLength(24);
    expect(deaths.map((e) => e.id).sort((a, b) => a - b)).toEqual([...Array(24).keys()]);
    expect(deaths.every((e) => e.cause === 'starvation' && e.source === null)).toBe(true);
    expect(state.time).toBeCloseTo(500);
  });

  it('moves a tribute by its intent', () => {
    const state = makeState(1);
    const [player] = state.tributes;
    const { x } = player.pos;
    step(state, intents({ move: { x: 1, z: 0 } }), makeRng(1), DT);
    expect(player.pos.x).toBeCloseTo(x + 4 * DT);
  });

  it('applies the sprint drain on the same step', () => {
    const state = makeState(1);
    step(state, intents({ move: { x: 1, z: 0 }, sprint: true }), makeRng(1), DT);
    expect(state.tributes[0].hunger).toBeCloseTo(100 - (200 / 360) * DT);
  });

  it('picks up and uses an item before hunger drains', () => {
    const { state, player, item } = withItem('food');
    player.hunger = 50;
    const events = step(state, intents({ pickup: true, use: 0 }), makeRng(1), DT);
    expect(events).toEqual([
      { type: 'pickup', id: 0, item },
      { type: 'use', id: 0, kind: 'food' },
    ]);
    expect(player.hunger).toBeCloseTo(90 - (100 / 360) * DT);
    expect(state.items).toEqual([]);
  });

  it('picks up after moving', () => {
    const { state, player, item } = withItem('food');
    item.x += 1.6; // out of range until this step's walk
    step(state, intents({ move: { x: 1, z: 0 }, pickup: true }), makeRng(1), 0.1);
    expect(player.inv[0]).toBe(item);
  });

  it('ignores the intent of a dead tribute', () => {
    const { state, player } = withItem('food');
    player.alive = false;
    const before = structuredClone(player);
    const given = intents({ move: { x: 1, z: 0 }, jump: true, pickup: true, use: 0 });
    expect(step(state, given, makeRng(1), DT)).toEqual([]);
    expect(player).toEqual(before);
    expect(state.items).toHaveLength(1);
  });
});

describe('all-bot matches', () => {
  it.each([1, 2, 3])('seed %i runs 20 sim minutes', async (seed) => {
    const { botIntent } = await import('./bots.js');
    const state = makeState(seed);
    const rng = makeRng(seed);
    const causes = ['starvation', 'platform', 'fists', 'knife', 'spear', 'bow'];
    const events = [];
    for (let i = 0; i < 24000; i++) {
      const given = {};
      for (const t of state.tributes) given[t.id] = botIntent(state, t, rng);
      events.push(...step(state, given, rng, DT));
    }
    expect(events.filter((e) => e.type === 'win').length).toBeLessThanOrEqual(1);
    const deaths = events.filter((e) => e.type === 'death');
    expect(deaths.length).toBeGreaterThan(0);
    expect(deaths.every((e) => causes.includes(e.cause))).toBe(true);
    for (const t of state.tributes) {
      expect(Number.isFinite(t.pos.x + t.pos.y + t.pos.z)).toBe(true);
    }
  }, 120000);
});
