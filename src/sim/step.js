import { pickup, useItem } from './items.js';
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
  for (const t of tributes) events.push(...tickSurvival(t, dt));

  state.time += dt;
  return events;
}
