export const PLATFORM_RADIUS = 1;
export const COUNTDOWN_TIME = 10;

// Runs the countdown: kills tributes who stepped off their platform, counts
// down, and flips the phase to 'fight' when time is up. No-op after that.
export function tickCountdown(state, dt) {
  if (state.phase !== 'countdown') return [];
  const events = [];
  for (const t of state.tributes) {
    if (!t.alive) continue;
    const dx = t.pos.x - t.platform.x;
    const dz = t.pos.z - t.platform.z;
    if (Math.hypot(dx, dz) > PLATFORM_RADIUS) {
      t.alive = false;
      t.health = 0;
      t.cause = 'platform';
      events.push({ type: 'death', id: t.id, cause: 'platform', source: null });
    }
  }
  const before = Math.ceil(state.countdown - 1e-9);
  state.countdown = Math.max(0, state.countdown - dt);
  if (state.countdown <= 1e-9) {
    state.countdown = 0;
    state.phase = 'fight';
    events.push({ type: 'go' });
  } else {
    const after = Math.ceil(state.countdown - 1e-9);
    if (after !== before) events.push({ type: 'countdown', left: after });
  }
  return events;
}
