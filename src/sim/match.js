import { makeRng } from './rng.js';
import { makeState } from './state.js';
import { step } from './step.js';
import { aiIntent } from './ai.js';

const DT = 0.05;
const MAX_STEPS = 60 * 60 * 20;

// Runs one all-AI match to its end (or 60 sim minutes).
export function runMatch(seed) {
  const state = makeState(seed);
  const rng = makeRng(seed);
  const events = [];
  for (let n = 0; n < MAX_STEPS && state.winner == null; n++) {
    const given = {};
    for (const t of state.tributes) if (t.alive) given[t.id] = aiIntent(state, t, rng);
    events.push(...step(state, given, rng, DT));
    if (state.tributes.every((t) => !t.alive)) break;
  }
  return { state, events, minutes: state.time / 60 };
}
