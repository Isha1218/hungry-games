import { ZONE } from './grid.js';

const COLD_FACTOR = 1.5; // snowy woods
const HUNGER_DRAIN = 100 / 360; // per second
const SPRINT_FACTOR = 2;
const STARVE_DAMAGE = 1; // health per second at 0 hunger

// Repeated small steps leave float residue just above zero.
const drain = (value, amount) => (value - amount > 1e-9 ? value - amount : 0);

// Drains hunger, twice as fast while t.sprinting is true, and starves the tribute at 0.
export function tickSurvival(t, dt) {
  if (!t.alive) return [];
  const events = [];
  const wasFed = t.hunger > 0;
  t.hunger = drain(t.hunger, HUNGER_DRAIN * (t.sprinting ? SPRINT_FACTOR : 1) * (t.zone === ZONE.snow ? COLD_FACTOR : 1) * dt);
  if (t.hunger > 0) return events;
  if (wasFed) events.push({ type: 'starving', id: t.id });
  t.health = drain(t.health, STARVE_DAMAGE * dt);
  if (t.health === 0) {
    t.alive = false;
    t.cause = 'starvation';
    events.push({ type: 'death', id: t.id, cause: t.cause, source: null });
  }
  return events;
}
