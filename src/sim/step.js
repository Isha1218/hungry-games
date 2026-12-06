import { pickup, useItem, dropAll } from './items.js';
import { attack, tickArrows } from './combat.js';
import { tickClock } from './clock.js';
import { tickCountdown } from './countdown.js';
import { moveTribute } from './movement.js';
import { tickSurvival } from './survival.js';

const IDLE = { move: { x: 0, z: 0 }, sprint: false, jump: false, pickup: false, use: null };

// Advances the simulation by dt seconds and returns what happened. `intents`
// is keyed by tribute id; a tribute without one stands idle. `rng` is unused
// until a phase needs chance.
export function step(state, intents, rng, dt) {
  const { grid, tributes, items } = state;
  const events = [];
  const add = (event) => event && events.push(event);
  const intentOf = (t) => intents[t.id] ?? IDLE;

  events.push(...tickCountdown(state, dt));
  for (const t of tributes) moveTribute(t, intentOf(t), grid, dt);
  for (const t of tributes) {
    const intent = intentOf(t);
    if (intent.pickup) add(pickup(t, items));
    if (intent.use !== null) add(useItem(t, intent.use));
  }
  const attackers = tributes.filter((t) => t.alive);
  for (const t of tributes) t.cooldown = Math.max(0, t.cooldown - dt);
  for (const t of attackers) {
    const intent = intentOf(t);
    if (intent.attack) events.push(...attack(t, intent.aim ?? t.yaw, state));
  }
  events.push(...tickArrows(state, dt));
  for (const t of tributes) events.push(...tickSurvival(t, dt));
  for (const t of tributes) if (!t.alive && (t.inv.some(Boolean) || t.equip != null)) dropAll(t, state);

  events.push(...tickClock(state, dt, events.filter((e) => e.type === 'death')));

  if (state.phase === 'fight' && state.winner === null) {
    const living = tributes.filter((t) => t.alive);
    if (living.length === 1) {
      state.winner = living[0].id;
      events.push({ type: 'win', id: state.winner });
    }
  }

  state.time += dt;
  return events;
}
