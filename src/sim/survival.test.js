import { describe, expect, it } from 'vitest';
import { makeState } from './state.js';
import { tickSurvival } from './survival.js';

const DT = 0.05;
const player = (props) => Object.assign(makeState(1).tributes[0], props);

// Ticks for the given seconds and returns every event.
function run(t, seconds) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...tickSurvival(t, DT));
  return events;
}

describe('tickSurvival', () => {
  it.each([
    ['idle', false, 360],
    ['sprinting', true, 180],
  ])('empties hunger on time when %s', (_, sprinting, seconds) => {
    const t = player({ sprinting });
    expect(run(t, seconds - 1)).toEqual([]);
    expect(t.hunger).toBeGreaterThan(0);
    expect(run(t, 1)).toEqual([{ type: 'starving', id: t.id }]);
    expect(t.hunger).toBe(0);
  });

  it('leaves health alone while there is hunger left', () => {
    const t = player();
    run(t, 359);
    expect(t.health).toBe(100);
  });

  it('takes 1 health per second at 0 hunger', () => {
    const t = player({ hunger: 0 });
    run(t, 10);
    expect(t.health).toBeCloseTo(90);
    expect(t.hunger).toBe(0);
  });

  it('fires death once with cause starvation', () => {
    const t = player({ hunger: 0 });
    const events = run(t, 150);
    expect(events).toEqual([{ type: 'death', id: t.id, cause: 'starvation', source: null }]);
    expect(t).toMatchObject({ alive: false, cause: 'starvation', health: 0 });
  });

  it('kills an idle tribute at about 460 s', () => {
    const t = player();
    run(t, 459);
    expect(t.alive).toBe(true);
    run(t, 2);
    expect(t.alive).toBe(false);
  });
});

describe('cold', () => {
  it('drains hunger x1.5 in the snow zone', () => {
    const t = player({ zone: 2 });
    run(t, 240);
    expect(t.hunger).toBeCloseTo(0, 5);
  });
});
