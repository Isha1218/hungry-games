import { TERRAIN } from './grid.js';

// What using each kind of item does. Stats cap at MAX_STAT.
export const ITEMS = {
  food: { stat: 'hunger', amount: 40 },
  medicine: { stat: 'health', amount: 35 },
};
const MAX_STAT = 100;
const PICKUP_RANGE = 1.5;
const CENTER_HALF = 4; // the stockpile is the middle 8×8 cells
const STOCKPILE = { food: 6, medicine: 4 };
const SCATTERED = { food: 30, medicine: 12 };

// Places the stockpile in the center and the rest on open cells outside it,
// at most one item per cell.
export function scatterItems(grid, rng) {
  const { size, cell, terrain, tree } = grid;
  const center = [];
  const outside = [];
  const inCenter = (c) => c >= size / 2 - CENTER_HALF && c < size / 2 + CENTER_HALF;
  for (let i = 0; i < size * size; i++) {
    if (terrain[i] !== TERRAIN.open || tree[i]) continue;
    (inCenter(i % size) && inCenter(Math.floor(i / size)) ? center : outside).push(i);
  }

  const items = [];
  for (const [cells, counts] of [[center, STOCKPILE], [outside, SCATTERED]]) {
    for (const [kind, count] of Object.entries(counts)) {
      for (let n = 0; n < count; n++) {
        const [i] = cells.splice(Math.floor(rng() * cells.length), 1);
        items.push({
          id: items.length,
          kind,
          x: ((i % size) + 0.5) * cell,
          z: (Math.floor(i / size) + 0.5) * cell,
        });
      }
    }
  }
  return items;
}

// Moves the nearest item in range from `items` into the first free slot.
export function pickup(t, items) {
  const slot = t.inv.indexOf(null);
  if (!t.alive || slot === -1) return;
  let best = -1;
  let bestDistance = PICKUP_RANGE;
  items.forEach((item, i) => {
    const d = Math.hypot(item.x - t.pos.x, item.z - t.pos.z);
    if (d <= bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  if (best === -1) return;
  const [item] = items.splice(best, 1);
  t.inv[slot] = item;
  return { type: 'pickup', id: t.id, item };
}

// Uses up the item in `slot` (0–3), even if the stat is already full.
export function useItem(t, slot) {
  const item = t.inv[slot];
  if (!t.alive || !item) return;
  const { stat, amount } = ITEMS[item.kind];
  t[stat] = Math.min(MAX_STAT, t[stat] + amount);
  t.inv[slot] = null;
  return { type: 'use', id: t.id, kind: item.kind };
}
