import { findPath, TERRAIN, ZONE } from './grid.js';
import { ITEMS } from './items.js';
import { WEAPONS, weaponOf } from './combat.js';
import { clockAt } from './clock.js';

const SEEK = 30;
const FLEE_SEEN = 20;
const HIDE_RADIUS = 30;
const HIDE_CLEAR = 10;
const HIDE_FAR = 15;
const HIDE_COOL = 30;
const NEAR_COVER = 15;
const PEEK_TIME = 2;
const PEEK_COOL = 6;
const HIT_MEMORY = 5;
const FOOD_MEMORY = 40;
const LAST_SEEN_MAX = 60;
const SEARCH_RADIUS = 15;
const SEARCH_TIME = 10;
const ARRIVE = 3;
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

// Nearest free cover cell within 30 m, at least 15 m from the last hiding spot, with
// nobody within 10 m. Returns the cell centre or null.
export function findHideSpot(state, t) {
  const { grid } = state;
  if (!grid.cover) return null;
  const { size, cell } = grid;
  const span = Math.ceil(HIDE_RADIUS / cell);
  const cx = Math.floor(t.pos.x / cell);
  const cz = Math.floor(t.pos.z / cell);
  const last = state.ai?.[t.id]?.lastSpot;
  const others = state.tributes.filter((o) => o !== t && o.alive);
  let best = null;
  let bestD = Infinity;
  for (let z = Math.max(0, cz - span); z <= Math.min(size - 1, cz + span); z++) {
    for (let x = Math.max(0, cx - span); x <= Math.min(size - 1, cx + span); x++) {
      const i = z * size + x;
      if (!grid.cover[i] || grid.tree[i] || grid.terrain[i] === TERRAIN.water) continue;
      const p = { x: (x + 0.5) * cell, z: (z + 0.5) * cell };
      const d = dist(p, t.pos);
      if (d > HIDE_RADIUS || d >= bestD) continue;
      if (last && dist(p, last) < HIDE_FAR) continue;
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

  const hiding = mem?.action === 'hide' || mem?.action === 'peek';
  if (hiding || findHideSpot(state, t)) {
    const night = clockAt(state.time).night;
    const cool = mem?.hideCool != null && state.time - mem.hideCool < HIDE_COOL ? 0.4 : 0;
    const base = 0.15 + 0.35 * C + (night ? 0.25 : 0) - (alive <= 4 ? 0.3 : 0);
    add('hide', null, base * Math.min(1, f / 0.5) - cool);
  }
  if (hiding && !(mem.peekCool != null && state.time - mem.peekCool < PEEK_COOL)) {
    const x = seen.find((o) => dist(o.pos, t.pos) >= 8 && dist(o.pos, t.pos) <= 15);
    if (x) add('peek', x, 0.3 + 0.3 * C);
  }
  if (seen.length === 0) {
    const ls = mem?.lastSeen;
    if (ls) {
      const age = state.time - ls.time;
      if (age < LAST_SEEN_MAX) add('investigate', null, 0.8 * A * (1 - age / LAST_SEEN_MAX));
    }
    if (A >= 0.6) add('roam', null, 0.35 * A);
  }
  if (!t.inv.some((it) => it && it.kind === 'food') && f < 0.6 && !nearestItem(state, t, (i) => i.stat === 'hunger')) {
    add('forage', null, 0.9 * (1 - f));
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

// ---- Actions to intents ----

const DECIDE = 0.5;
const WAYPOINT = 1;
const GRAB = 1.2;
const DIRECT = 6;
const BOW_RANGE = 25;
const SPREAD = 0.1;
const SPRINT_MAX = 15;
const FLEE_DIST = 30;

const idle = () => ({ move: { x: 0, z: 0 }, sprint: false, jump: false, pickup: false, use: null, attack: false, crouch: false });

function face(t, to, intent) {
  const dx = to.x - t.pos.x;
  const dz = to.z - t.pos.z;
  const d = Math.hypot(dx, dz);
  if (d > 1e-9) intent.move = { x: dx / d, z: dz / d };
}

function isDry(grid, x, z) {
  const { size, cell } = grid;
  if (x < 0 || z < 0 || x >= size * cell || z >= size * cell) return false;
  const i = Math.floor(z / cell) * size + Math.floor(x / cell);
  return grid.terrain[i] !== TERRAIN.water && !grid.tree[i];
}

function randomDryCell(grid, rng) {
  for (let n = 0; n < 50; n++) {
    const i = Math.floor(rng() * grid.size * grid.size);
    if (grid.terrain[i] !== TERRAIN.water && !grid.tree[i]) {
      return { x: ((i % grid.size) + 0.5) * grid.cell, z: (Math.floor(i / grid.size) + 0.5) * grid.cell };
    }
  }
  return null;
}

// A dry cell about 30 m directly away from the threat, or null.
function fleeSpot(state, t, from) {
  const { grid } = state;
  const base = Math.atan2(t.pos.x - from.x, t.pos.z - from.z);
  for (const dist of [FLEE_DIST, 20, 10]) {
    for (let k = 0; k <= 6; k++) {
      for (const sign of k === 0 ? [1] : [1, -1]) {
        const a = base + sign * k * (Math.PI / 6);
        const x = Math.min(Math.max(t.pos.x + Math.sin(a) * dist, 0), grid.size * grid.cell - 0.01);
        const z = Math.min(Math.max(t.pos.z + Math.cos(a) * dist, 0), grid.size * grid.cell - 0.01);
        if (isDry(grid, x, z)) return { x, z };
      }
    }
  }
  return null;
}

// A dry cell between min and max metres away (not desert when noDesert), or null.
function tripSpot(state, t, min, max, noDesert, rng) {
  const { grid } = state;
  const limit = grid.size * grid.cell;
  for (let n = 0; n < 40; n++) {
    const a = rng() * Math.PI * 2;
    const d = min + rng() * (max - min);
    const x = t.pos.x + Math.sin(a) * d;
    const z = t.pos.z + Math.cos(a) * d;
    if (x < 0 || z < 0 || x >= limit || z >= limit || !isDry(grid, x, z)) continue;
    if (noDesert && grid.zone && grid.zone[Math.floor(z / grid.cell) * grid.size + Math.floor(x / grid.cell)] === ZONE.desert) continue;
    return { x, z, key: `w${x.toFixed(1)},${z.toFixed(1)}` };
  }
  return null;
}

// Remember food within 40 m, forget remembered food found gone, note the last sighting.
function updateMemory(state, t, mem, seen) {
  const ids = new Set(state.items.map((i) => i.id));
  const food = (mem.food ?? []).filter((f) => ids.has(f.id) || dist(f, t.pos) > FOOD_MEMORY);
  for (const it of state.items) {
    if (ITEMS[it.kind].stat === 'hunger' && dist(it, t.pos) <= FOOD_MEMORY && !food.some((f) => f.id === it.id)) {
      food.push({ id: it.id, x: it.x, z: it.z });
    }
  }
  mem.food = food;
  if (seen.length) mem.lastSeen = { x: seen[0].pos.x, z: seen[0].pos.z, time: state.time };
}

const FAR = 60;
const SUB = 50;

// Goals over 60 m away get a sub-goal 50 m along the straight line, moved to the
// nearest dry cell if needed. Returns null when no sub-goal is needed or none is dry.
export function subGoal(grid, from, goal) {
  const d = Math.hypot(goal.x - from.x, goal.z - from.z);
  if (d <= FAR) return null;
  const max = grid.size * grid.cell - 0.01;
  const x0 = Math.min(Math.max(from.x + ((goal.x - from.x) / d) * SUB, 0), max);
  const z0 = Math.min(Math.max(from.z + ((goal.z - from.z) / d) * SUB, 0), max);
  for (let r = 0; r <= 8; r++) {
    let best = null;
    let bd = Infinity;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = x0 + dx * grid.cell;
        const z = z0 + dz * grid.cell;
        if (!isDry(grid, x, z)) continue;
        const dd = dx * dx + dz * dz;
        if (dd < bd) { bd = dd; best = { x, z }; }
      }
    }
    if (best) return best;
  }
  return null;
}

// Walks toward goal along an A* path (replanned once a second or on a new goal).
// Returns false when there is nowhere to walk.
function walk(state, t, mem, goal, intent) {
  const stamp = Math.floor(state.time + t.id / 24);
  if (!mem.goal || mem.goal.key !== goal.key || mem.planned !== stamp) {
    mem.planned = stamp;
    mem.goal = { x: goal.x, z: goal.z, key: goal.key };
    mem.path = findPath(state.grid, t.pos, subGoal(state.grid, t.pos, goal) ?? goal);
  }
  while (mem.path.length && Math.hypot(mem.path[0].x - t.pos.x, mem.path[0].z - t.pos.z) < WAYPOINT) {
    mem.path.shift();
  }
  let next = mem.path[0];
  if (!next && Math.hypot(goal.x - t.pos.x, goal.z - t.pos.z) < 4 && goal.key[0] !== 'w') next = goal;
  if (!next) return false;
  face(t, next, intent);
  return true;
}

function leaveHide(state, mem) {
  if (mem.spot) mem.lastSpot = mem.spot;
  mem.hideCool = state.time;
  mem.hideUntil = null;
  mem.spot = null;
}

function decide(state, t, mem, rng, seen) {
  const scores = scoreActions(state, t, seen);
  const pick = pickAction(state, t, scores, rng);
  const was = mem.action === 'hide' || mem.action === 'peek';
  const stays = pick && (pick.kind === 'hide' || pick.kind === 'peek');
  if (was && !stays) leaveHide(state, mem);
  const keep = was && stays ? mem.spot : null;
  if (pick?.kind === 'peek' && mem.action !== 'peek') mem.peekUntil = state.time + PEEK_TIME;
  if (pick?.kind !== mem.action) {
    mem.trip = null;
    mem.search = null;
  }
  mem.action = pick ? pick.kind : null;
  mem.target = pick ? pick.target : null;
  mem.path = [];
  mem.goal = null;
  mem.spot = keep;
  if (pick?.kind === 'hide' && keep) return;
  if (pick?.kind === 'flee') mem.spot = fleeSpot(state, t, pick.target.pos);
  if (pick?.kind === 'hide') mem.spot = findHideSpot(state, t);
  if (pick?.kind === 'hide' && !mem.spot) mem.action = null;
}

// The intent of one tribute: re-decide on a 0.5 s tick, then carry out the action.
export function aiIntent(state, t, rng) {
  const intent = idle();
  if (!t.alive || state.phase !== 'fight') return intent;
  state.ai ??= {};
  const mem = (state.ai[t.id] ??= { action: null, target: null, path: [], goal: null, tick: -1, lastHealth: t.health });

  if (t.health < mem.lastHealth) mem.hitAt = state.time;
  const hurt = t.health < mem.lastHealth;
  mem.lastHealth = t.health;
  const tick = Math.floor(state.time / DECIDE + t.id / 24);
  const targetGone = (mem.action === 'fight' || mem.action === 'flee') && !mem.target?.alive;
  const crowded =
    mem.action === 'hide' &&
    state.tributes.some((o) => o !== t && o.alive && dist(o.pos, t.pos) < NEAR_COVER);
  if (hurt || crowded || tick !== mem.tick || !mem.action || targetGone) {
    mem.tick = tick;
    const seen = perceive(state, t);
    updateMemory(state, t, mem, seen);
    decide(state, t, mem, rng, seen);
  }

  switch (mem.action) {
    case 'eat':
    case 'heal': {
      const kind = mem.action === 'eat' ? 'food' : 'medicine';
      if (t.inv[mem.target]?.kind === kind) intent.use = mem.target;
      mem.action = null; // one-shot: decide again next step
      break;
    }
    case 'grabWeapon':
    case 'grabFood':
    case 'grabMedicine': {
      const it = mem.target;
      if (!it || !state.items.includes(it) || !t.inv.includes(null)) {
        mem.action = null;
        break;
      }
      if (Math.hypot(it.x - t.pos.x, it.z - t.pos.z) <= GRAB) intent.pickup = true;
      else if (!walk(state, t, mem, { x: it.x, z: it.z, key: `i${it.id}` }, intent)) mem.action = null;
      break;
    }
    case 'fight': {
      const x = mem.target;
      const d = Math.hypot(x.pos.x - t.pos.x, x.pos.z - t.pos.z);
      const weapon = weaponOf(t);
      const reach = weapon === 'bow' ? BOW_RANGE : WEAPONS[weapon].reach - 0.2;
      const yaw = Math.atan2(x.pos.x - t.pos.x, x.pos.z - t.pos.z);
      intent.aim = weapon === 'bow' ? yaw + (rng() * 2 - 1) * SPREAD : yaw;
      // Reaction stagger: of two duellists the lower id swings on even steps and the other on
      // odd steps, so they never trade killing blows in the same step.
      if (d <= reach) intent.attack = Math.round(state.time / 0.05) % 2 === (t.id < x.id ? 0 : 1);
      else {
        if (d <= DIRECT) face(t, x.pos, intent);
        else walk(state, t, mem, { x: x.pos.x, z: x.pos.z, key: `t${x.id}` }, intent);
        if (d <= SPRINT_MAX) intent.sprint = true;
      }
      break;
    }
    case 'flee': {
      const x = mem.target;
      if (Math.hypot(x.pos.x - t.pos.x, x.pos.z - t.pos.z) > FLEE_DIST || !mem.spot) {
        mem.action = null;
        break;
      }
      intent.sprint = walk(state, t, mem, { ...mem.spot, key: 'w-flee' }, intent);
      if (!intent.sprint) mem.action = null;
      break;
    }
    case 'hide': {
      if (!mem.spot) {
        mem.action = null;
        break;
      }
      if (Math.hypot(mem.spot.x - t.pos.x, mem.spot.z - t.pos.z) > WAYPOINT) {
        if (!walk(state, t, mem, { ...mem.spot, key: 'w-hide' }, intent)) {
          leaveHide(state, mem);
          mem.action = null;
        }
        break;
      }
      mem.hideUntil ??= state.time + 20 + 20 * t.traits.caution;
      if (state.time >= mem.hideUntil) {
        leaveHide(state, mem);
        mem.action = null;
      } else intent.crouch = true;
      break;
    }
    case 'peek': {
      const x = mem.target;
      if (state.time >= mem.peekUntil || !x?.alive) {
        mem.peekCool = state.time;
        mem.action = 'hide';
        intent.crouch = true;
        break;
      }
      t.yaw = Math.atan2(x.pos.x - t.pos.x, x.pos.z - t.pos.z);
      break;
    }
    case 'investigate': {
      const ls = mem.lastSeen;
      if (!ls) {
        mem.action = null;
        break;
      }
      if (!mem.search && Math.hypot(ls.x - t.pos.x, ls.z - t.pos.z) > ARRIVE) {
        if (!walk(state, t, mem, { x: ls.x, z: ls.z, key: `w${ls.x.toFixed(1)},${ls.z.toFixed(1)}` }, intent)) {
          mem.lastSeen = null;
          mem.action = null;
        }
        break;
      }
      mem.search ??= { until: state.time + SEARCH_TIME, point: null };
      if (state.time >= mem.search.until) {
        mem.lastSeen = null;
        mem.search = null;
        mem.action = null;
        break;
      }
      const p = mem.search.point;
      if (!p || Math.hypot(p.x - t.pos.x, p.z - t.pos.z) < ARRIVE || !walk(state, t, mem, p, intent)) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * SEARCH_RADIUS;
        const x = ls.x + Math.sin(a) * d;
        const z = ls.z + Math.cos(a) * d;
        mem.search.point = isDry(state.grid, x, z) ? { x, z, key: `w${x.toFixed(1)},${z.toFixed(1)}` } : null;
      }
      break;
    }
    case 'roam':
    case 'forage': {
      if (mem.action === 'forage') {
        let best = null;
        let bd = Infinity;
        for (const f of mem.food ?? []) {
          const d = dist(f, t.pos);
          if (d < bd) { bd = d; best = f; }
        }
        if (best) mem.trip = { x: best.x, z: best.z, key: `w${best.id}` };
        else if (!mem.trip) mem.trip = tripSpot(state, t, 60, 150, true, rng);
      } else if (!mem.trip) mem.trip = tripSpot(state, t, 60, 120, false, rng);
      if (!mem.trip || Math.hypot(mem.trip.x - t.pos.x, mem.trip.z - t.pos.z) < ARRIVE || !walk(state, t, mem, mem.trip, intent)) {
        mem.trip = null;
        mem.action = null;
      }
      break;
    }
    case 'wander': {
      if (!mem.wander || !walk(state, t, mem, mem.wander, intent)) {
        const cell = randomDryCell(state.grid, rng);
        mem.wander = cell && { ...cell, key: `w${cell.x},${cell.z}` };
        if (mem.wander) walk(state, t, mem, mem.wander, intent);
      }
      break;
    }
    default:
  }
  return intent;
}

// Intents for every tribute id except the player's.
export function aiIntents(state, rng) {
  const out = {};
  for (const t of state.tributes) if (t.id !== 0) out[t.id] = aiIntent(state, t, rng);
  return out;
}
