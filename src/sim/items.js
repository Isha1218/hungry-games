import { TERRAIN, ZONE } from './grid.js';

// What using each kind of item does. Stats cap at MAX_STAT.
export const ITEMS = {
  food: { stat: 'hunger', amount: 40 },
  medicine: { stat: 'health', amount: 35 },
  knife: { weapon: true },
  spear: { weapon: true },
  bow: { weapon: true },
};
const MAX_STAT = 100;
const PICKUP_RANGE = 1.5;
const CENTER_HALF = 4; // the stockpile is the middle 8×8 cells
const STOCKPILE = { food: 6, medicine: 4, knife: 4, spear: 3, bow: 3 };
const SCATTERED = { food: 100, medicine: 36, knife: 12, spear: 8, bow: 6 };
const DESERT_FOOD_WEIGHT = 0.2;
const OASIS_FOOD = 4;

// Places the stockpile around the horn, 4 food by the oasis, and the rest on dry
// cells elsewhere (food is rarer in the desert), at most one item per cell.
export function scatterItems(grid, rng) {
  const { size, cell, terrain, tree, zone } = grid;
  const center = [];
  const outside = [];
  const oasis = [];
  const inCenter = (c) => c >= size / 2 - CENTER_HALF && c < size / 2 + CENTER_HALF;
  const o = grid.features && grid.features.oasis;
  for (let i = 0; i < size * size; i++) {
    if ((terrain[i] !== TERRAIN.open && terrain[i] !== TERRAIN.grass) || tree[i]) continue;
    const cx = i % size;
    const cz = Math.floor(i / size);
    if (inCenter(cx) && inCenter(cz)) center.push(i);
    else if (o && Math.hypot(cx - o.x, cz - o.z) <= 7) oasis.push(i);
    else outside.push(i);
  }

  const items = [];
  const add = (kind, i) =>
    items.push({
      id: items.length,
      kind,
      x: ((i % size) + 0.5) * cell,
      z: (Math.floor(i / size) + 0.5) * cell,
    });
  const take = (cells) => cells.splice(Math.floor(rng() * cells.length), 1)[0];

  for (const [kind, count] of Object.entries(STOCKPILE)) {
    for (let n = 0; n < count; n++) add(kind, take(center));
  }
  for (let n = 0; n < OASIS_FOOD && oasis.length; n++) add('food', take(oasis));

  for (const [kind, count] of Object.entries(SCATTERED)) {
    const weights = outside.map((i) =>
      kind === 'food' && zone && zone[i] === ZONE.desert ? DESERT_FOOD_WEIGHT : 1);
    const used = new Set();
    for (let n = 0; n < count; n++) {
      let total = 0;
      for (let k = 0; k < weights.length; k++) total += weights[k];
      let r = rng() * total;
      let pick = weights.length - 1;
      for (let k = 0; k < weights.length; k++) {
        if (weights[k] === 0) continue;
        r -= weights[k];
        if (r < 0) { pick = k; break; }
      }
      weights[pick] = 0;
      used.add(pick);
      add(kind, outside[pick]);
    }
    // Drop used cells so later kinds don't share them.
    const keep = outside.filter((_, k) => !used.has(k));
    outside.length = 0;
    outside.push(...keep);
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
  if (ITEMS[item.kind].weapon && t.equip == null) t.equip = slot;
  return { type: 'pickup', id: t.id, item };
}

// Uses up the item in `slot` (0–3), even if the stat is already full.
export function useItem(t, slot) {
  const item = t.inv[slot];
  if (!t.alive || !item) return;
  const { stat, amount, weapon } = ITEMS[item.kind];
  if (weapon) {
    // Weapons are toggled, not used up.
    t.equip = t.equip === slot ? null : slot;
    return { type: 'equip', id: t.id, kind: item.kind, equipped: t.equip === slot };
  }
  t[stat] = Math.min(MAX_STAT, t[stat] + amount);
  t.inv[slot] = null;
  return { type: 'use', id: t.id, kind: item.kind };
}

const isOpen = (grid, cx, cz) =>
  cx >= 0 && cz >= 0 && cx < grid.size && cz < grid.size &&
  grid.terrain[cz * grid.size + cx] !== TERRAIN.water && !grid.tree[cz * grid.size + cx];

// Where a dropped item lands: the spot itself, or the centre of the nearest open cell.
function dropSpot(grid, x, z) {
  const clamp = (c) => Math.min(grid.size - 1, Math.max(0, c));
  const cx = clamp(Math.floor(x / grid.cell));
  const cz = clamp(Math.floor(z / grid.cell));
  if (isOpen(grid, cx, cz)) return { x, z };
  for (let r = 1; r < grid.size; r++) {
    let best = null;
    let bestD = Infinity;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r || !isOpen(grid, cx + dx, cz + dz)) continue;
        const px = (cx + dx + 0.5) * grid.cell;
        const pz = (cz + dz + 0.5) * grid.cell;
        const d = Math.hypot(px - x, pz - z);
        if (d < bestD) {
          bestD = d;
          best = { x: px, z: pz };
        }
      }
    }
    if (best) return best;
  }
  return { x, z };
}

// Drops every carried item where the tribute stands, as new items with fresh ids.
export function dropAll(t, state) {
  for (let i = 0; i < t.inv.length; i++) {
    const item = t.inv[i];
    if (!item) continue;
    const { x, z } = dropSpot(state.grid, t.pos.x, t.pos.z);
    state.items.push({ id: state.nextItemId++, kind: item.kind, x, z });
    t.inv[i] = null;
  }
  t.equip = null;
}
