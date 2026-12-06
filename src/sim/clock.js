export const DAY = 300;
export const DUSK = 210;

// Pure clock reading. `day` starts at 1, `frac` is the fraction of the day.
export function clockAt(time) {
  const into = ((time % DAY) + DAY) % DAY;
  return { day: Math.floor(time / DAY) + 1, night: into >= DUSK, frac: into / DAY };
}

// Advances the clock over [state.time, state.time + dt]. Call before `state.time`
// is advanced. `deaths` are this step's death events; they join `state.fallen`
// before any dusk in the same step reads it.
export function tickClock(state, dt, deaths = []) {
  const events = [];
  if (!state.fallen) state.fallen = [];
  for (const d of deaths) if (d.type === 'death') state.fallen.push(d.id);

  const from = state.time;
  const to = from + dt;
  const firstDay = Math.floor(from / DAY);
  const lastDay = Math.floor(to / DAY);
  for (let k = firstDay; k <= lastDay; k++) {
    const dusk = k * DAY + DUSK;
    const dawn = (k + 1) * DAY;
    if (from < dusk && dusk <= to) {
      events.push({ type: 'dusk', day: k + 1, fallen: state.fallen });
      state.fallen = [];
    }
    if (from < dawn && dawn <= to) events.push({ type: 'dawn', day: k + 1 });
  }
  return events;
}
