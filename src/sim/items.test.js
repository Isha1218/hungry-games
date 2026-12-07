import { describe, expect, it } from 'vitest';
import { TERRAIN, ZONE, cellAt, makeGrid } from './grid.js';
import { ITEMS, dropAll, pickup, scatterItems, useItem } from './items.js';
import { makeRng } from './rng.js';

const scatter = (seed) => {
  const rng = makeRng(seed);
  const grid = makeGrid(rng);
  return { grid, items: scatterItems(grid, rng) };
};
const SEEDS = Array.from({ length: 20 }, (_, i) => i);
const inCenter = ({ x, z }) => x >= 248 && x < 264 && z >= 248 && z < 264;
const count = (items, kind) => items.filter((i) => i.kind === kind).length;

const tribute = (over) => ({
  id: 7,
  pos: { x: 10, y: 0, z: 10 },
  health: 50,
  hunger: 50,
  inv: [null, null, null, null],
  alive: true,
  ...over,
});
const food = (id, x, z = 10) => ({ id, kind: 'food', x, z });

describe('scatterItems', () => {
  it('puts the stockpile in the centre and the new counts outside it', () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const { grid, items } = scatter(seed);
      const center = items.filter(inCenter);
      const rest = items.filter((i) => !inCenter(i));
      expect([count(center, 'food'), count(center, 'medicine')]).toEqual([6, 4]);
      const oasisFood = grid.features.oasis ? 4 : 0;
      expect(count(rest, 'food')).toBe(100 + oasisFood);
      expect([count(rest, 'medicine'), count(rest, 'knife'), count(rest, 'spear'), count(rest, 'bow')])
        .toEqual([36, 12, 8, 6]);
      expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    }
  });

  it('keeps the desert under 10% of scattered food and fills the oasis', () => {
    let desertFood = 0;
    let allFood = 0;
    for (const seed of SEEDS.slice(0, 6)) {
      const { grid, items } = scatter(seed);
      const o = grid.features.oasis;
      const near = (i) => o && Math.hypot(i.x / 2 - o.x - 0.5, i.z / 2 - o.z - 0.5) <= 7;
      const foods = items.filter((i) => i.kind === 'food' && !inCenter(i));
      expect(foods.filter(near).length).toBe(o ? 4 : 0);
      const scattered = foods.filter((i) => !near(i));
      const desert = scattered.filter((i) => grid.zone[cellAt(grid, i.x, i.z)] === ZONE.desert);
      desertFood += desert.length;
      allFood += scattered.length;
    }
    expect(desertFood).toBeLessThan(allFood * 0.1);
  });

  it('never uses water or blocked cells, one item per cell', () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const { grid, items } = scatter(seed);
      const cells = items.map((i) => cellAt(grid, i.x, i.z));
      for (const c of cells) {
        expect([TERRAIN.open, TERRAIN.grass]).toContain(grid.terrain[c]);
        expect(grid.tree[c]).toBe(0);
      }
      expect(new Set(cells).size).toBe(items.length);
    }
  });

  it('gives the same items for the same seed', () => {
    expect(scatter(42).items).toEqual(scatter(42).items);
    expect(scatter(42).items).not.toEqual(scatter(43).items);
  });
});

describe('pickup', () => {
  it('takes the nearest item in range into the first free slot', () => {
    const t = tribute({ inv: [food(9, 0), null, null, null] });
    const items = [food(1, 11.4), food(2, 10.5), food(3, 11)];
    expect(pickup(t, items)).toEqual({ type: 'pickup', id: 7, item: food(2, 10.5) });
    expect(t.inv[1]).toEqual(food(2, 10.5));
    expect(items.map((i) => i.id)).toEqual([1, 3]);
  });

  it('reaches 1.5 m and no further, ignoring height', () => {
    const far = [food(1, 11.51), food(2, 11.1, 11.1)];
    expect(pickup(tribute(), far)).toBeUndefined();
    expect(far).toHaveLength(2);
    const high = tribute({ pos: { x: 10, y: 5, z: 10 } });
    expect(pickup(high, [food(3, 11.5)])).toBeDefined();
  });

  it('changes nothing with full slots', () => {
    const inv = [1, 2, 3, 4].map((id) => food(id, 0));
    const t = tribute({ inv: [...inv] });
    const items = [food(5, 10)];
    expect(pickup(t, items)).toBeUndefined();
    expect(t.inv).toEqual(inv);
    expect(items).toHaveLength(1);
  });

  it('does nothing for a dead tribute', () => {
    const items = [food(1, 10)];
    expect(pickup(tribute({ alive: false }), items)).toBeUndefined();
    expect(items).toHaveLength(1);
  });
});

describe('useItem', () => {
  const holding = (kind, over) => tribute({ inv: [null, { id: 1, kind }, null, null], ...over });

  it('defines the food and medicine effects', () => {
    expect(ITEMS.food).toEqual({ stat: 'hunger', amount: 40 });
    expect(ITEMS.medicine).toEqual({ stat: 'health', amount: 35 });
  });

  it('food adds 40 hunger and empties the slot', () => {
    const t = holding('food');
    expect(useItem(t, 1)).toEqual({ type: 'use', id: 7, kind: 'food' });
    expect([t.hunger, t.health]).toEqual([90, 50]);
    expect(t.inv[1]).toBeNull();
  });

  it('medicine adds 35 health', () => {
    const t = holding('medicine');
    useItem(t, 1);
    expect([t.hunger, t.health]).toEqual([50, 85]);
  });

  it('caps at 100 and still uses up the item', () => {
    for (const [kind, stat] of [['food', 'hunger'], ['medicine', 'health']]) {
      for (const start of [80, 100]) {
        const t = holding(kind, { [stat]: start });
        expect(useItem(t, 1)).toBeDefined();
        expect(t[stat]).toBe(100);
        expect(t.inv[1]).toBeNull();
      }
    }
  });

  it('does nothing on an empty or missing slot, or when dead', () => {
    const t = tribute();
    expect(useItem(t, 0)).toBeUndefined();
    expect(useItem(t, 4)).toBeUndefined();
    const dead = holding('food', { alive: false });
    expect(useItem(dead, 1)).toBeUndefined();
    expect(dead.hunger).toBe(50);
    expect(dead.inv[1]).not.toBeNull();
  });
});

describe('weapons', () => {
  const weapon = (id, kind, x = 10) => ({ id, kind, x, z: 10 });

  it('scatters the weapon counts', () => {
    for (const seed of SEEDS.slice(0, 5)) {
      const { items } = scatter(seed);
      const center = items.filter(inCenter);
      const rest = items.filter((i) => !inCenter(i));
      expect(['knife', 'spear', 'bow'].map((k) => count(center, k))).toEqual([4, 3, 3]);
      expect(['knife', 'spear', 'bow'].map((k) => count(rest, k))).toEqual([12, 8, 6]);
    }
  });

  it('equips the first weapon picked up, not later ones', () => {
    const t = tribute({ equip: null });
    pickup(t, [weapon(1, 'knife')]);
    expect(t.equip).toBe(0);
    pickup(t, [weapon(2, 'bow')]);
    expect(t.equip).toBe(0);
  });

  it('does not equip food', () => {
    const t = tribute({ equip: null });
    pickup(t, [food(1, 10)]);
    expect(t.equip).toBeNull();
  });

  it('use equips, switches and unequips without consuming', () => {
    const t = tribute({ equip: null, inv: [weapon(1, 'knife'), weapon(2, 'spear'), null, null] });
    expect(useItem(t, 0)).toMatchObject({ type: 'equip', equipped: true });
    expect(t.equip).toBe(0);
    useItem(t, 1);
    expect(t.equip).toBe(1);
    expect(useItem(t, 1)).toMatchObject({ equipped: false });
    expect(t.equip).toBeNull();
    expect(t.inv[0]).not.toBeNull();
    expect(t.inv[1]).not.toBeNull();
  });
});

describe('dropAll', () => {
  it('drops everything with unique new ids and clears equip', () => {
    const { grid, items } = scatter(1);
    const state = { grid, items, nextItemId: items.length };
    const before = items.length;
    const t = tribute({
      pos: { x: 128, y: 0, z: 128 },
      equip: 0,
      inv: [{ id: 1, kind: 'knife' }, { id: 2, kind: 'food' }, null, { id: 3, kind: 'bow' }],
    });
    dropAll(t, state);
    expect(t.inv).toEqual([null, null, null, null]);
    expect(t.equip).toBeNull();
    expect(items).toHaveLength(before + 3);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(state.nextItemId).toBe(before + 3);
  });

  it('moves drops off tree and water cells', () => {
    const { grid, items } = scatter(1);
    const water = grid.terrain.indexOf(TERRAIN.water);
    const x = ((water % grid.size) + 0.5) * grid.cell;
    const z = (Math.floor(water / grid.size) + 0.5) * grid.cell;
    const state = { grid, items: [], nextItemId: 100 };
    dropAll(tribute({ pos: { x, y: 0, z }, inv: [{ id: 1, kind: 'food' }, null, null, null] }), state);
    const c = cellAt(grid, state.items[0].x, state.items[0].z);
    expect(grid.terrain[c]).not.toBe(TERRAIN.water);
    expect(grid.tree[c]).toBe(0);
  });
});
