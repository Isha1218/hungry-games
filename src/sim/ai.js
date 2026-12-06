import { TERRAIN } from './grid.js';
import { ITEMS } from './items.js';
import { WEAPONS, weaponOf } from './combat.js';
import { clockAt } from './clock.js';

const SEEK = 30;
const FLEE_SEEN = 20;
const HIDE_RADIUS = 30;
const HIDE_CLEAR = 10;
const HIT_MEMORY = 5;
const NOISE = 0.05;
const HYSTERESIS = 0.1;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const living = (state) => state.tributes.filter((o) => o.alive);

// Perception range: 40 m by day, 20 m at night, doubled with 4 or fewer alive.
export function perceptionRange(state) {
  let R = clockAt(state.time).night ? 20 : 40;
  if (living(state).length <= 4) R *= 2;
  return R;
}

// Living tributes within range of t (no line of sight), nearest first.
export function perceive(state, t) {
  const R = perceptionRange(state);
  return state.tributes
    .filter((o) => o !== t && o.alive && dist(o.pos, t.pos) <= R)
    .map((o) => ({ o, d: dist(o.pos, t.pos) }))
    .sort((a, b) => a.d - b.d)
    .map((e) => e.o);
}

export function power(t) {
  const w = WEAPONS[weaponOf(t)];
  return (t.health * w.damage) / w.cooldown;
}

function nearestItem(state, t, test) {
  let best = null;
  let bestD = SEEK;
  for (const it of state.items) {
    if (!test(ITEMS[it.kind])) continue;
    const d = dist(it, t.pos);
    if (d <= bestD) {
      bestD = d;
      best = it;
    }
  }
  return best && { item: best, d: bestD };
}

// Nearest grass or forest cell within 30 m with nobody within 10 m, or null.
export function findHideSpot(state, t) {
  const { grid } = state;
  const { size, cell } = grid;
  const span = Math.ceil(HIDE_RADIUS / cell);
  const cx = Math.floor(t.pos.x / cell);
  const cz = Math.floor(t.pos.z / cell);
  const others = state.tributes.filter((o) => o !== t && o.alive);
  let best = null;
  let bestD = Infinity;
  for (let z = Math.max(0, cz - span); z <= Math.min(size - 1, cz + span); z++) {
    for (let x = Math.max(0, cx - span); x <= Math.min(size - 1, cx + span); x++) {
      const i = z * size + x;
      const ter = grid.terrain[i];
      if ((ter !== TERRAIN.grass && ter !== TERRAIN.forest) || grid.tree[i]) continue;
      const p = { x: (x + 0.5) * cell, z: (z + 0.5) * cell };
      const d = dist(p, t.pos);
      if (d > HIDE_RADIUS || d >= bestD) continue;
      if (others.some((o) => dist(o.pos, p) < HIDE_CLEAR)) continue;
      bestD = d;
      best = p;
    }
  }
  return best;
}

// Pure scores (no noise or hysteresis) for every action whose condition holds.
// `seen` is perceive(state, t). Returns [{kind, target, score}].
export function scoreActions(state, t, seen = perceive(state, t)) {
  const out = [];
  const h = t.health / 100;
  const f = t.hunger / 100;
  const { aggression: A, caution: C } = t.traits;
  const alive = living(state).length;
  const free = t.inv.includes(null);
  const add = (kind, target, score) => {
    if (score > 0) out.push({ kind, target, score });
  };

  const foodSlot = t.inv.findIndex((it) => it && it.kind === 'food');
  if (foodSlot !== -1 && f < 0.7) add('eat', foodSlot, 1.2 * (1 - f));
  const medSlot = t.inv.findIndex((it) => it && it.kind === 'medicine');
  if (medSlot !== -1 && h < 0.75) add('heal', medSlot, 1.3 * (1 - h));

  if (free) {
    if (!t.inv.some((it) => it && ITEMS[it.kind].weapon)) {
      const w = nearestItem(state, t, (i) => i.weapon);
      if (w) add('grabWeapon', w.item, 0.8 * (1 - w.d / SEEK));
    }
    const fd = nearestItem(state, t, (i) => i.stat === 'hunger');
    if (fd) add('grabFood', fd.item, (0.3 + 0.5 * (1 - f)) * (1 - fd.d / SEEK));
    const md = nearestItem(state, t, (i) => i.stat === 'health');
    if (md) add('grabMedicine', md.item, (0.2 + 0.6 * (1 - h)) * (1 - md.d / SEEK));
  }

  const R = perceptionRange(state);
  const mem = state.ai?.[t.id];
  const mine = power(t);
  for (const x of seen) {
    const d = dist(x.pos, t.pos);
    const r = mine / Math.max(power(x), 1e-9);
    const recent = mem?.hitAt != null && t.lastHitBy === x.id && state.time - mem.hitAt <= HIT_MEMORY;
    add(
      'fight',
      x,
      A * (Math.min(r, 2) / 2) * Math.max(0, 1 - d / R) * (1 + (24 - alive) / 24) + (recent ? 0.3 : 0),
    );
    if (d <= FLEE_SEEN) add('flee', x, C * (1 - h + Math.max(0, 1 - r)));
  }

  if (findHideSpot(state, t)) {
    const night = clockAt(state.time).night;
    add('hide', null, 0.15 + 0.35 * C + (night ? 0.25 : 0) - (alive <= 4 ? 0.3 : 0));
  }
  add('wander', null, 0.1);
  return out;
}

// Adds noise in [0, 0.05) and +0.1 for the current action, returns the best.
export function pickAction(state, t, scores, rng) {
  const cur = state.ai?.[t.id]?.action;
  let best = null;
  let bestScore = -Infinity;
  for (const s of scores) {
    const v = s.score + rng() * NOISE + (s.kind === cur ? HYSTERESIS : 0);
    if (v > bestScore) {
      bestScore = v;
      best = s;
    }
  }
  return best;
}
