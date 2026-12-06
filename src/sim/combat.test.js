import { describe, expect, it } from 'vitest';
import { attack, damage, tickArrows, WEAPONS } from './combat.js';
import { makeState } from './state.js';
import { step } from './step.js';

function setup() {
  const state = makeState(1);
  state.phase = 'fight';
  state.tributes.forEach((t, i) => {
    t.pos.x = 10 + i * 5;
    t.pos.z = 10;
    t.pos.y = 0;
  });
  state.grid.tree.fill(0);
  return state;
}
const give = (t, kind) => {
  t.inv[0] = { id: 99, kind };
  t.equip = 0;
};
const place = (t, x, z) => {
  t.pos.x = x;
  t.pos.z = z;
};

describe('melee', () => {
  it('does weapon damage by kind', () => {
    for (const kind of ['fists', 'knife', 'spear']) {
      const s = setup();
      const [a, b] = s.tributes;
      place(a, 100, 100);
      place(b, 100, 101.2);
      if (kind !== 'fists') give(a, kind);
      const ev = attack(a, 0, s);
      expect(b.health).toBe(100 - WEAPONS[kind].damage);
      expect(ev[0]).toEqual({ type: 'attack', id: 0, weapon: kind });
      expect(b.lastHitBy).toBe(0);
    }
  });
  it('respects reach, cone, height', () => {
    const s = setup();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 100, 101.6);
    attack(a, 0, s);
    expect(b.health).toBe(100);
    a.cooldown = 0;
    place(b, 100, 101);
    attack(a, Math.PI / 4 + 0.1, s);
    expect(b.health).toBe(100);
    a.cooldown = 0;
    b.pos.y = 2;
    attack(a, 0, s);
    expect(b.health).toBe(100);
    a.cooldown = 0;
    b.pos.y = 1;
    attack(a, 0, s);
    expect(b.health).toBe(92);
  });
  it('hits the nearest and ignores cooldown and countdown', () => {
    const s = setup();
    const [a, b, c] = s.tributes;
    place(a, 100, 100);
    place(b, 100, 101.4);
    place(c, 100, 101);
    expect(attack(a, 0, s).length).toBe(2);
    expect(c.health).toBe(92);
    expect(b.health).toBe(100);
    expect(attack(a, 0, s)).toEqual([]);
    s.phase = 'countdown';
    a.cooldown = 0;
    expect(attack(a, 0, s)).toEqual([]);
  });
  it('credits kills and names the source', () => {
    const s = setup();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 100, 101);
    b.health = 5;
    const ev = step(s, { 0: { move: { x: 0, z: 0 }, attack: true, aim: 0 } }, null, 0.05);
    expect(ev).toContainEqual({ type: 'death', id: 1, cause: 'fists', source: 0 });
    expect(a.kills).toBe(1);
    expect(b.cause).toBe('fists');
  });
  it('credits a dead last attacker; starvation has no source', () => {
    const s = setup();
    const [a, b] = s.tributes;
    b.lastHitBy = 0;
    a.alive = false;
    place(a, 100, 100);
    place(b, 100, 101);
    const ev = damage(b, 100, 0, 'knife');
    expect(ev[1].source).toBe(0);
    const c = s.tributes[2];
    c.lastHitBy = 0;
    c.hunger = 0;
    c.health = 0.01;
    const ev2 = step(s, {}, null, 0.05);
    expect(ev2).toContainEqual({ type: 'death', id: 2, cause: 'starvation', source: null });
  });
  it('trades kill both in one step', () => {
    const s = setup();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 100, 101);
    a.health = b.health = 5;
    const atk = (aim) => ({ move: { x: 0, z: 0 }, attack: true, aim });
    step(s, { 0: atk(0), 1: atk(Math.PI) }, null, 0.05);
    expect(a.alive || b.alive).toBe(false);
    expect(a.kills).toBe(1);
    expect(b.kills).toBe(1);
  });
});

describe('arrows', () => {
  it('flies, hits, and kills at range', () => {
    const s = setup();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 100, 120);
    give(a, 'bow');
    attack(a, 0, s);
    expect(s.arrows.length).toBe(1);
    let ev = [];
    for (let i = 0; i < 20 && s.arrows.length; i++) ev.push(...tickArrows(s, 0.05));
    expect(b.health).toBe(70);
    expect(s.arrows.length).toBe(0);
    expect(ev[0]).toMatchObject({ type: 'hit', source: 0, weapon: 'bow' });
  });
  it('stops at 60 m and at trees, never hits shooter', () => {
    const s = setup();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 100, 170);
    give(a, 'bow');
    attack(a, 0, s);
    for (let i = 0; i < 40; i++) tickArrows(s, 0.05);
    expect(b.health).toBe(100);
    expect(s.arrows.length).toBe(0);
    a.cooldown = 0;
    place(b, 100, 130);
    const g = s.grid;
    g.tree[Math.floor(115 / g.cell) * g.size + Math.floor(100 / g.cell)] = 1;
    attack(a, 0, s);
    for (let i = 0; i < 40; i++) tickArrows(s, 0.05);
    expect(b.health).toBe(100);
    expect(a.health).toBe(100);
  });
  it('keeps flying when the target is dead', () => {
    const s = setup();
    const [a, b] = s.tributes;
    place(a, 100, 100);
    place(b, 100, 120);
    give(a, 'bow');
    attack(a, 0, s);
    b.alive = false;
    tickArrows(s, 0.05);
    expect(s.arrows.length).toBe(1);
  });
});

describe('step', () => {
  it('drops loot on death and declares one winner', () => {
    const s = setup();
    const [a, b] = s.tributes;
    for (const t of s.tributes.slice(2)) t.alive = false;
    place(a, 100, 100);
    place(b, 100, 101);
    b.inv[1] = { id: 5, kind: 'food' };
    b.health = 1;
    const n = s.items.length;
    const ev = step(s, { 0: { move: { x: 0, z: 0 }, attack: true, aim: 0 } }, null, 0.05);
    expect(s.items.length).toBe(n + 1);
    expect(b.inv[1]).toBe(null);
    expect(ev.filter((e) => e.type === 'win')).toEqual([{ type: 'win', id: 0 }]);
    expect(s.winner).toBe(0);
  });
});
