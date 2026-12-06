import { findPath, TERRAIN } from './grid.js';
import { ITEMS } from './items.js';
import { WEAPONS, weaponOf } from './combat.js';

const WEAPON_SEEK = 30;
const CHASE = 40;
const WAYPOINT = 1;
const GRAB = 1.2;
const DIRECT = 6; // within this range of the target, walk straight at it
const BOW_RANGE = 25;
const SPREAD = 0.1;

const idle = () => ({ move: { x: 0, z: 0 }, sprint: false, jump: false, pickup: false, use: null, attack: false });

function memOf(state, id) {
  state.botMem ??= {};
  return (state.botMem[id] ??= { path: [], goal: null, tick: -1 });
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

// Walks toward (x, z) along an A* path replanned once a second (staggered by id)
// or whenever the goal changes. Returns false when there is nowhere to walk.
function walk(state, t, mem, goal, intent) {
  const tick = Math.floor(state.time + t.id / 24);
  if (!mem.goal || mem.goal.key !== goal.key || mem.tick !== tick) {
    mem.tick = tick;
    mem.goal = { key: goal.key };
    mem.path = findPath(state.grid, t.pos, goal);
  }
  while (mem.path.length && Math.hypot(mem.path[0].x - t.pos.x, mem.path[0].z - t.pos.z) < WAYPOINT) {
    mem.path.shift();
  }
  let next = mem.path[0];
  // Same cell as the goal: no path, so walk straight there.
  if (!next && Math.hypot(goal.x - t.pos.x, goal.z - t.pos.z) < 4 && goal.key[0] !== 'w') next = goal;
  if (!next) return false;
  face(t, next, intent);
  return true;
}

function face(t, to, intent) {
  const dx = to.x - t.pos.x;
  const dz = to.z - t.pos.z;
  const d = Math.hypot(dx, dz);
  if (d > 1e-9) intent.move = { x: dx / d, z: dz / d };
}

// The intent of one tribute, as a bot would play it.
export function botIntent(state, t, rng) {
  const intent = idle();
  if (!t.alive || state.phase !== 'fight') return intent;
  const mem = memOf(state, t.id);

  // 2. Eat or heal.
  const want = t.hunger < 40 ? 'food' : t.health < 40 ? 'medicine' : null;
  if (want) {
    const slot = t.inv.findIndex((it) => it && it.kind === want);
    if (slot !== -1) {
      intent.use = slot;
      return intent;
    }
  }

  // 3. Fetch a weapon.
  if (!t.inv.some((it) => it && ITEMS[it.kind].weapon) && t.inv.includes(null)) {
    let best = null;
    let bestD = WEAPON_SEEK;
    for (const it of state.items) {
      if (!ITEMS[it.kind].weapon) continue;
      const d = Math.hypot(it.x - t.pos.x, it.z - t.pos.z);
      if (d <= bestD) {
        bestD = d;
        best = it;
      }
    }
    if (best) {
      if (bestD <= GRAB) intent.pickup = true;
      else walk(state, t, mem, { x: best.x, z: best.z, key: `i${best.id}` }, intent);
      return intent;
    }
  }

  // 4. Chase and attack the nearest living tribute.
  let target = null;
  let targetD = CHASE;
  for (const o of state.tributes) {
    if (o === t || !o.alive) continue;
    const d = Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z);
    if (d <= targetD) {
      targetD = d;
      target = o;
    }
  }
  if (target) {
    const weapon = weaponOf(t);
    const reach = weapon === 'bow' ? BOW_RANGE : WEAPONS[weapon].reach - 0.2;
    const yaw = Math.atan2(target.pos.x - t.pos.x, target.pos.z - t.pos.z);
    intent.aim = weapon === 'bow' ? yaw + (rng() * 2 - 1) * SPREAD : yaw;
    if (targetD <= reach) intent.attack = true;
    if (targetD > reach) {
      if (targetD <= DIRECT) face(t, target.pos, intent);
      else walk(state, t, mem, { x: target.pos.x, z: target.pos.z, key: `t${target.id}` }, intent);
    }
    return intent;
  }

  // 5. Wander.
  if (!mem.wander || !walk(state, t, mem, mem.wander, intent)) {
    const cell = randomDryCell(state.grid, rng);
    mem.wander = cell && { ...cell, key: `w${cell.x},${cell.z}` };
    if (mem.wander) walk(state, t, mem, mem.wander, intent);
  }
  return intent;
}

// Intents for every tribute id except the player's.
export function botIntents(state, rng) {
  const out = {};
  for (const t of state.tributes) if (t.id !== 0) out[t.id] = botIntent(state, t, rng);
  return out;
}
