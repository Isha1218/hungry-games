import { cellAt } from './grid.js';

export const WEAPONS = {
  fists: { damage: 8, reach: 1.5, cooldown: 0.6 },
  knife: { damage: 25, reach: 1.8, cooldown: 0.5 },
  spear: { damage: 35, reach: 2.5, cooldown: 1.0 },
  bow: { damage: 30, cooldown: 1.2, speed: 40, range: 60 },
};
const CONE = Math.PI / 4;
const HEIGHT_REACH = 1.5;
const ARROW_HIT = 0.5;
const CHEST = 1.3;
const ARROW_SUBSTEP = 0.25;
const EPS = 1e-9;

export function weaponOf(t) {
  return t.equip != null && t.inv[t.equip] ? t.inv[t.equip].kind : 'fists';
}

// Applies a hit. Records the attacker and kills at 0 health, naming the
// attacker as source. The caller credits kills.
export function damage(t, amount, source, weapon) {
  if (!t.alive) return [];
  t.lastHitBy = source;
  t.health = Math.max(0, t.health - amount);
  const events = [{ type: 'hit', id: t.id, source, weapon, amount }];
  if (t.health <= EPS) {
    t.health = 0;
    t.alive = false;
    t.cause = weapon;
    events.push({ type: 'death', id: t.id, cause: weapon, source });
  }
  return events;
}

function credit(state, events) {
  for (const e of events) {
    if (e.type === 'death' && e.source != null) {
      const killer = state.tributes[e.source];
      if (killer) killer.kills++;
    }
  }
}

// Attacks toward yaw `aim`. Ignored during the countdown or a cooldown.
// A dead attacker is allowed so that same-step trades work; step filters.
export function attack(t, aim, state) {
  if (state.phase !== 'fight' || t.cooldown > EPS) return [];
  const weapon = weaponOf(t);
  const w = WEAPONS[weapon];
  t.cooldown = w.cooldown;
  const events = [{ type: 'attack', id: t.id, weapon }];
  const ax = Math.sin(aim);
  const az = Math.cos(aim);
  if (weapon === 'bow') {
    state.arrows.push({
      id: state.nextArrowId ?? 0,
      source: t.id,
      x: t.pos.x,
      y: t.pos.y + CHEST,
      z: t.pos.z,
      dx: ax,
      dz: az,
      travelled: 0,
    });
    state.nextArrowId = (state.nextArrowId ?? 0) + 1;
    return events;
  }
  let best = null;
  let bestD = Infinity;
  for (const o of state.tributes) {
    if (o === t || !o.alive) continue;
    const dx = o.pos.x - t.pos.x;
    const dz = o.pos.z - t.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > w.reach || Math.abs(o.pos.y - t.pos.y) > HEIGHT_REACH) continue;
    if (d > EPS) {
      const cos = (dx * ax + dz * az) / d;
      if (Math.acos(Math.min(1, Math.max(-1, cos))) > CONE + EPS) continue;
    }
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  if (best) {
    const hit = damage(best, w.damage, t.id, weapon);
    credit(state, hit);
    events.push(...hit);
  }
  return events;
}

// Flies every arrow; removes those that hit, strike a tree or run out of range.
export function tickArrows(state, dt) {
  const events = [];
  const { grid, arrows, tributes } = state;
  const { speed, range, damage: dmg } = WEAPONS.bow;
  const kept = [];
  for (const a of arrows) {
    let remaining = Math.min(speed * dt, range - a.travelled);
    let done = false;
    while (remaining > EPS && !done) {
      const s = Math.min(ARROW_SUBSTEP, remaining);
      a.x += a.dx * s;
      a.z += a.dz * s;
      a.travelled += s;
      remaining -= s;
      if (grid.tree[cellAt(grid, a.x, a.z)]) {
        done = true;
        break;
      }
      let target = null;
      let bestD = ARROW_HIT;
      for (const o of tributes) {
        if (!o.alive || o.id === a.source) continue;
        const d = Math.hypot(o.pos.x - a.x, o.pos.z - a.z);
        if (d <= bestD) {
          bestD = d;
          target = o;
        }
      }
      if (target) {
        const hit = damage(target, dmg, a.source, 'bow');
        credit(state, hit);
        events.push(...hit);
        done = true;
      }
    }
    if (!done && a.travelled < range - EPS) kept.push(a);
  }
  state.arrows = kept;
  return events;
}
