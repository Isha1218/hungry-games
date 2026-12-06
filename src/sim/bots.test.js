import { describe, expect, it } from 'vitest';
import { botIntent, botIntents } from './bots.js';
import { makeRng } from './rng.js';
import { makeState } from './state.js';

function fight(seed = 1) {
  const state = makeState(seed);
  state.phase = 'fight';
  state.items = [];
  return state;
}

describe('bots', () => {
  it('covers every id but the player', () => {
    const out = botIntents(fight(), makeRng(1));
    expect(Object.keys(out)).toHaveLength(23);
    expect(out[0]).toBeUndefined();
  });

  it('idles during the countdown', () => {
    const state = makeState(1);
    for (const i of Object.values(botIntents(state, makeRng(1)))) {
      expect(i).toMatchObject({ move: { x: 0, z: 0 }, attack: false, pickup: false, use: null });
    }
  });

  it('goes for a nearby weapon, then picks it up', () => {
    const state = fight();
    const t = state.tributes[5];
    state.tributes.forEach((o) => o !== t && (o.alive = false));
    state.grid.tree.fill(0);
    state.items = [{ id: 1, kind: 'knife', x: t.pos.x + 10.5, z: t.pos.z }];
    const i = botIntent(state, t, makeRng(1));
    expect(i.move.x).toBeGreaterThan(0.5);
    state.items[0].x = t.pos.x + 1;
    expect(botIntent(state, t, makeRng(1)).pickup).toBe(true);
  });

  it('chases a tribute and attacks in reach', () => {
    const state = fight();
    const t = state.tributes[2];
    const o = state.tributes[3];
    state.tributes.forEach((x) => x !== t && x !== o && (x.alive = false));
    o.pos.x = t.pos.x + 5;
    o.pos.z = t.pos.z;
    const far = botIntent(state, t, makeRng(1));
    expect(far.attack).toBe(false);
    expect(far.move.x).toBeGreaterThan(0.9);
    o.pos.x = t.pos.x + 1;
    const near = botIntent(state, t, makeRng(1));
    expect(near.attack).toBe(true);
    expect(near.aim).toBeCloseTo(Math.PI / 2);
  });

  it('eats when hungry and heals when hurt', () => {
    const state = fight();
    const t = state.tributes[4];
    t.inv[2] = { id: 1, kind: 'food' };
    t.hunger = 30;
    expect(botIntent(state, t, makeRng(1)).use).toBe(2);
    t.hunger = 90;
    t.inv[1] = { id: 2, kind: 'medicine' };
    t.health = 30;
    expect(botIntent(state, t, makeRng(1)).use).toBe(1);
  });

  it('wanders when alone', () => {
    const state = fight();
    state.tributes.forEach((x) => x.id !== 6 && (x.alive = false));
    const i = botIntent(state, state.tributes[6], makeRng(3));
    expect(Math.hypot(i.move.x, i.move.z)).toBeGreaterThan(0.9);
  });
});
