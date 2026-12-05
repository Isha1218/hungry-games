import { describe, expect, it } from 'vitest';
import { TERRAIN, cellAt, makeGrid } from './grid.js';
import { ITEMS, pickup, scatterItems, useItem } from './items.js';
import { makeRng } from './rng.js';

const scatter = (seed) => {
  const rng = makeRng(seed);
  const grid = makeGrid(rng);
  return { grid, items: scatterItems(grid, rng) };
};
const SEEDS = Array.from({ length: 20 }, (_, i) => i);
const inCenter = ({ x, z }) => x >= 120 && x < 136 && z >= 120 && z < 136;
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
  it('puts 6 food and 4 medicine in the center and 30 and 12 outside it', () => {
    for (const seed of SEEDS) {
      const { items } = scatter(seed);
      const center = items.filter(inCenter);
      const rest = items.filter((i) => !inCenter(i));
      expect([count(center, 'food'), count(center, 'medicine')]).toEqual([6, 4]);
      expect([count(rest, 'food'), count(rest, 'medicine')]).toEqual([30, 12]);
      expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    }
  });

  it('only uses open cells, never water or trees, one item per cell', () => {
    for (const seed of SEEDS) {
      const { grid, items } = scatter(seed);
      const cells = items.map((i) => cellAt(grid, i.x, i.z));
      for (const c of cells) {
        expect(grid.terrain[c]).toBe(TERRAIN.open);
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
