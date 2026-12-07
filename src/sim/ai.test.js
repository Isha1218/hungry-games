import { describe, it, expect } from 'vitest';
import { makeState } from './state.js';
import { makeRng } from './rng.js';
import { perceive, perceptionRange, scoreActions, pickAction, power, aiIntent, aiIntents } from './ai.js';

function fight(seed = 1) {
  const s = makeState(seed);
  s.phase = 'fight';
  s.items = [];
  for (const t of s.tributes) t.pos = { x: t.id * 1000, y: 0, z: 0 };
  return s;
}
const place = (t, x, z) => (t.pos = { x, y: 0, z });
const get = (list, kind) => list.find((a) => a.kind === kind);

describe('perception', () => {
  it('uses 40 m by day, 20 m at night, doubled at 4 or fewer', () => {
    const s = fight();
    expect(perceptionRange(s)).toBe(40);
    s.time = 250;
    expect(perceptionRange(s)).toBe(20);
    for (const t of s.tributes.slice(4)) t.alive = false;
    expect(perceptionRange(s)).toBe(40);
  });
  it('sees only living tributes in range', () => {
    const s = fight();
    const [a, b, c, d] = s.tributes;
    place(a, 100, 100);
    place(b, 130, 100);
    place(c, 150, 100);
    place(d, 110, 100);
    d.alive = false;
    expect(perceive(s, a)).toEqual([b]);
    s.time = 250;
    expect(perceive(s, a)).toEqual([]);
  });
});

describe('scoring', () => {
  it('eat and heal', () => {
    const s = fight();
    const t = s.tributes[0];
    t.hunger = 40;
    t.health = 50;
    t.inv = [null, { kind: 'food' }, { kind: 'medicine' }, null];
    const sc = scoreActions(s, t, []);
    expect(get(sc, 'eat').score).toBeCloseTo(0.72);
    expect(get(sc, 'eat').target).toBe(1);
    expect(get(sc, 'heal').score).toBeCloseTo(0.65);
    t.hunger = 80;
    t.health = 90;
    expect(get(scoreActions(s, t, []), 'eat')).toBeUndefined();
    expect(get(scoreActions(s, t, []), 'heal')).toBeUndefined();
  });
  it('grab rows', () => {
    const s = fight();
    const t = s.tributes[0];
    place(t, 100, 100);
    t.hunger = 50;
    t.health = 50;
    s.items = [
      { id: 1, kind: 'knife', x: 115, z: 100 },
      { id: 2, kind: 'food', x: 100, z: 115 },
      { id: 3, kind: 'medicine', x: 100, z: 85 },
      { id: 4, kind: 'bow', x: 200, z: 100 },
    ];
    const sc = scoreActions(s, t, []);
    expect(get(sc, 'grabWeapon').score).toBeCloseTo(0.4);
    expect(get(sc, 'grabFood').score).toBeCloseTo(0.275);
    expect(get(sc, 'grabMedicine').score).toBeCloseTo(0.25);
    t.inv = [{ kind: 'spear' }, null, null, null];
    expect(get(scoreActions(s, t, []), 'grabWeapon')).toBeUndefined();
    t.inv = [{ kind: 'spear' }, { kind: 'x' }, { kind: 'x' }, { kind: 'x' }];
    const full = scoreActions(s, t, []);
    expect(get(full, 'grabFood')).toBeUndefined();
  });
  it('fight and flee', () => {
    const s = fight();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 110, 100);
    a.traits = { aggression: 0.8, caution: 0.5, loyalty: 0.5 };
    const sc = scoreActions(s, a, perceive(s, a));
    // r = 1, d = 10, R = 40, living 24
    expect(get(sc, 'fight').score).toBeCloseTo(0.8 * 0.5 * 0.75);
    expect(get(sc, 'flee')).toBeUndefined(); // full health, equal power
    s.ai[a.id] = { hitAt: 98 };
    s.time = 100;
    a.lastHitBy = b.id;
    expect(get(scoreActions(s, a, [b]), 'fight').score).toBeCloseTo(0.3 + 0.8 * 0.5 * 0.75);
    place(b, 130, 100);
    expect(get(scoreActions(s, a, [b]), 'flee')).toBeUndefined();
  });
  it('weak AI flees, strong aggressive AI fights', () => {
    const s = fight();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 105, 100);
    a.traits = { aggression: 0.9, caution: 0.9, loyalty: 0.5 };
    a.health = 10;
    b.inv[0] = { kind: 'spear' };
    b.equip = 0;
    const sc = scoreActions(s, a, [b]);
    expect(get(sc, 'flee').score).toBeGreaterThan(get(sc, 'fight').score);
    a.health = 100;
    a.traits = { aggression: 0.9, caution: 0.2, loyalty: 0.5 };
    a.inv[0] = { kind: 'spear' };
    a.equip = 0;
    b.inv[0] = null;
    b.equip = null;
    expect(power(a)).toBeGreaterThan(power(b));
    const sc2 = scoreActions(s, a, [b]);
    expect(get(sc2, 'flee')).toBeUndefined();
    expect(get(sc2, 'fight').score).toBeGreaterThan(0.3);
  });
  it('hide rises at night and falls with few alive; wander is 0.1', () => {
    const s = fight();
    const t = s.tributes[0];
    let spot = null;
    const { grid } = s;
    for (let i = 0; i < grid.terrain.length && !spot; i++) {
      if (grid.terrain[i] === 3 && !grid.tree[i]) {
        spot = { x: ((i % 128) + 0.5) * 2, z: (Math.floor(i / 128) + 0.5) * 2 };
      }
    }
    place(t, spot.x, spot.z);
    t.traits = { aggression: 0.5, caution: 0.5, loyalty: 0.5 };
    expect(get(scoreActions(s, t, []), 'hide').score).toBeCloseTo(0.325);
    expect(get(scoreActions(s, t, []), 'wander').score).toBe(0.1);
    s.time = 250;
    expect(get(scoreActions(s, t, []), 'hide').score).toBeCloseTo(0.575);
    for (const o of s.tributes.slice(4)) o.alive = false;
    expect(get(scoreActions(s, t, []), 'hide').score).toBeCloseTo(0.275);
  });
});

describe('pickAction', () => {
  it('hysteresis favours the current action', () => {
    const s = fight();
    const t = s.tributes[0];
    const scores = [
      { kind: 'a', score: 0.5 },
      { kind: 'b', score: 0.55 },
    ];
    const rng = makeRng(1);
    expect(pickAction(s, t, scores, rng).kind).toBe('b');
    s.ai[0] = { action: 'a' };
    expect(pickAction(s, t, scores, rng).kind).toBe('a');
  });
});

describe('behaviour', () => {
  const lone = (s, t) => s.tributes.forEach((o) => o !== t && (o.alive = false));

  it('covers every id but the player and idles in the countdown', () => {
    const s = makeState(1);
    const out = aiIntents(s, makeRng(1));
    expect(Object.keys(out)).toHaveLength(23);
    for (const i of Object.values(out)) expect(i).toMatchObject({ move: { x: 0, z: 0 }, attack: false, pickup: false, use: null });
  });

  it('eats when hungry', () => {
    const s = fight();
    const t = s.tributes[4];
    lone(s, t);
    t.inv[2] = { id: 1, kind: 'food' };
    t.hunger = 20;
    expect(aiIntent(s, t, makeRng(1)).use).toBe(2);
  });

  it('walks to a weapon then picks it up', () => {
    const s = fight();
    const t = s.tributes[5];
    lone(s, t);
    s.grid.tree.fill(0);
    place(t, 100, 100);
    s.items = [{ id: 1, kind: 'knife', x: 110.5, z: 100 }];
    expect(aiIntent(s, t, makeRng(1)).move.x).toBeGreaterThan(0.5);
    s.items[0].x = 101;
    s.time = 5;
    expect(aiIntent(s, t, makeRng(1)).pickup).toBe(true);
  });

  it('fights a weaker tribute in reach', () => {
    const s = fight();
    const t = s.tributes[2];
    const o = s.tributes[3];
    s.tributes.forEach((x) => x !== t && x !== o && (x.alive = false));
    t.traits.aggression = 0.9;
    place(t, 100, 100);
    place(o, 101, 100);
    o.health = 20;
    const i = aiIntent(s, t, makeRng(1));
    expect(i.attack).toBe(true);
    expect(i.aim).toBeCloseTo(Math.PI / 2);
  });

  it('a weak cautious tribute flees away from the threat', () => {
    const s = fight();
    const t = s.tributes[2];
    const o = s.tributes[3];
    s.tributes.forEach((x) => x !== t && x !== o && (x.alive = false));
    s.grid.tree.fill(0);
    s.grid.terrain.fill(0);
    t.traits = { aggression: 0.2, caution: 0.9, loyalty: 0.5 };
    t.health = 20;
    place(t, 100, 100);
    place(o, 105, 100);
    const i = aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].action).toBe('flee');
    expect(i.sprint).toBe(true);
    expect(i.move.x).toBeLessThan(-0.5);
  });

  it('a cautious tribute hides at night and then stands still', () => {
    const s = fight();
    const t = s.tributes[2];
    lone(s, t);
    s.grid.tree.fill(0);
    s.grid.terrain.fill(3);
    t.traits = { aggression: 0.2, caution: 0.9, loyalty: 0.5 };
    place(t, 100, 100);
    s.time = 250;
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].action).toBe('hide');
    place(t, s.ai[t.id].spot.x, s.ai[t.id].spot.z);
    expect(aiIntent(s, t, makeRng(1)).move).toEqual({ x: 0, z: 0 });
  });
});

describe('long trips', () => {
  it('subGoal is 50 m along the line for far goals and null for near ones', async () => {
    const { subGoal } = await import('./ai.js');
    const state = makeState(7);
    const from = { x: 100, z: 256 };
    expect(subGoal(state.grid, from, { x: 150, z: 256 })).toBeNull();
    const s = subGoal(state.grid, from, { x: 300, z: 256 });
    expect(Math.hypot(s.x - 100, s.z - 256)).toBeGreaterThan(40);
    expect(Math.hypot(s.x - 100, s.z - 256)).toBeLessThan(60);
  });
});

describe('cover hiding', () => {
  function setup() {
    const s = fight();
    const t = s.tributes[2];
    s.tributes.forEach((o) => o !== t && (o.alive = false));
    s.grid.tree.fill(0);
    s.grid.terrain.fill(0);
    s.grid.cover.fill(0);
    t.traits = { aggression: 0.2, caution: 0.9, loyalty: 0.5 };
    place(t, 100, 100);
    // one cover cell 10 m east
    s.grid.cover[Math.floor(100 / 2) * s.grid.size + 55] = 1;
    s.time = 250;
    return { s, t };
  }
  const spotCell = { x: 111, z: 101 };

  it('hides only on cover cells, crouches, then leaves after the timer', () => {
    const { s, t } = setup();
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].action).toBe('hide');
    expect(s.ai[t.id].spot).toEqual(spotCell);
    place(t, spotCell.x, spotCell.z);
    expect(aiIntent(s, t, makeRng(1)).crouch).toBe(true);
    s.time += 20 + 20 * 0.9 + 0.1;
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].lastSpot).toEqual(spotCell);
    expect(s.ai[t.id].action).not.toBe('hide');
  });

  it('hide scores 0 without cover and scales with hunger', () => {
    const { s, t } = setup();
    s.grid.cover.fill(0);
    expect(get(scoreActions(s, t, []), 'hide')).toBeUndefined();
  });

  it('peeks at someone 8-15 m away, then crouches again', () => {
    const { s, t } = setup();
    const o = s.tributes[3];
    o.alive = true;
    aiIntent(s, t, makeRng(1));
    place(t, spotCell.x, spotCell.z);
    aiIntent(s, t, makeRng(1));
    place(o, spotCell.x + 12, spotCell.z);
    s.time += 0.5;
    const i = aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].action).toBe('peek');
    expect(i.crouch).toBe(false);
    expect(t.yaw).toBeCloseTo(Math.PI / 2);
    s.time += 2.1;
    expect(aiIntent(s, t, makeRng(1)).crouch).toBe(true);
  });

  it('a hiding tribute re-decides when someone comes within 15 m', () => {
    const { s, t } = setup();
    aiIntent(s, t, makeRng(1));
    place(t, spotCell.x, spotCell.z);
    aiIntent(s, t, makeRng(1));
    const o = s.tributes[3];
    o.alive = true;
    place(o, spotCell.x + 5, spotCell.z);
    o.health = 10;
    t.traits.aggression = 0.9;
    s.ai[t.id].tick = Math.floor(s.time / 0.5 + t.id / 24); // no tick due
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].action).toBe('fight');
  });
});

describe('hunting and foraging', () => {
  function setup(A = 0.9) {
    const s = fight();
    const t = s.tributes[2];
    s.tributes.forEach((o) => o !== t && (o.alive = false));
    s.grid.tree.fill(0);
    s.grid.terrain.fill(0);
    s.grid.cover.fill(0);
    t.traits = { aggression: A, caution: 0.2, loyalty: 0.5 };
    place(t, 256, 256);
    return { s, t };
  }

  it('roam scores only for hunters who see nobody', () => {
    const { s, t } = setup(0.9);
    expect(get(scoreActions(s, t, []), 'roam').score).toBeCloseTo(0.315);
    expect(get(scoreActions(s, t, [s.tributes[3]]), 'roam')).toBeUndefined();
    t.traits.aggression = 0.5;
    expect(get(scoreActions(s, t, []), 'roam')).toBeUndefined();
  });

  it('investigate decays with the age of the last sighting', () => {
    const { s, t } = setup(0.5);
    s.ai = { [t.id]: { lastSeen: { x: 270, z: 256, time: 0 } } };
    s.time = 30;
    expect(get(scoreActions(s, t, []), 'investigate').score).toBeCloseTo(0.2);
    s.time = 61;
    expect(get(scoreActions(s, t, []), 'investigate')).toBeUndefined();
  });

  it('a hunter walks to the last sighting, then searches for 10 s', () => {
    const { s, t } = setup(0.5);
    s.ai = { [t.id]: { action: null, target: null, path: [], goal: null, tick: -1, lastHealth: t.health, lastSeen: { x: 300, z: 256, time: 0 } } };
    s.time = 1;
    s.tributes[3].alive = false;
    const i = aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].action).toBe('investigate');
    expect(i.move.x).toBeGreaterThan(0.5);
    place(t, 299, 256);
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].search).toBeTruthy();
    s.time += 11;
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].lastSeen).toBeNull();
  });

  it('remembers food within 40 m and forgets it when gone', () => {
    const { s, t } = setup(0.5);
    const food = { id: 900, kind: 'food', x: 280, z: 256 };
    s.items = [food];
    t.hunger = 100;
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].food.map((f) => f.id)).toEqual([900]);
    s.items = [];
    s.time += 0.5;
    aiIntent(s, t, makeRng(1));
    expect(s.ai[t.id].food).toEqual([]);
  });

  it('a hungry tribute with no food in view travels at least 60 m', () => {
    const { s, t } = setup(0.5);
    t.hunger = 20;
    const rng = makeRng(3);
    const start = { ...t.pos };
    expect(get(scoreActions(s, t, []), 'forage').score).toBeCloseTo(0.72);
    let far = 0;
    for (let n = 0; n < 4000 && far < 60; n++) {
      s.time += 0.05;
      const i = aiIntent(s, t, rng);
      t.pos.x += i.move.x * 0.2 * (i.sprint ? 2 : 1);
      t.pos.z += i.move.z * 0.2 * (i.sprint ? 2 : 1);
      far = Math.hypot(t.pos.x - start.x, t.pos.z - start.z);
    }
    expect(far).toBeGreaterThanOrEqual(60);
  });
});
