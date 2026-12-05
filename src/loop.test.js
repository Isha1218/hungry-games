import { describe, expect, it, vi } from 'vitest';
import { STEP, makeFixedStep } from './loop.js';

describe('fixed step', () => {
  it('steps once per 50 ms and reports the leftover', () => {
    const tick = vi.fn();
    const advance = makeFixedStep(tick);
    expect(advance(0.02)).toBeCloseTo(0.4);
    expect(tick).not.toHaveBeenCalled();
    expect(advance(0.04)).toBeCloseTo(0.2);
    expect(tick.mock.calls).toEqual([[STEP]]);
  });

  it('clamps a long frame to 5 steps', () => {
    const tick = vi.fn();
    expect(makeFixedStep(tick)(10)).toBeCloseTo(0);
    expect(tick).toHaveBeenCalledTimes(5);
  });

  it('does not drift over many frames', () => {
    const tick = vi.fn();
    const advance = makeFixedStep(tick);
    for (let i = 0; i < 600; i++) advance(1 / 60);
    expect(tick).toHaveBeenCalledTimes(200);
  });
});
