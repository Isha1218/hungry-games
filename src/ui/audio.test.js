import { describe, expect, it } from 'vitest';
import { cannonTimes, makeAudio } from './audio.js';

describe('cannonTimes', () => {
  it('plays the first at once and the rest 0.6 s apart', () => {
    const t = cannonTimes(10, 3, -Infinity);
    expect(t[0]).toBe(10);
    expect(t[1]).toBeCloseTo(10.6);
    expect(t[2]).toBeCloseTo(11.2);
  });
  it('queues after a recent boom', () => {
    expect(cannonTimes(10, 1, 9.8)[0]).toBeCloseTo(10.4);
  });
  it('does not go back in time', () => {
    expect(cannonTimes(10, 1, 2)[0]).toBe(10);
  });
});

describe('makeAudio', () => {
  it('does nothing without an AudioContext', () => {
    const a = makeAudio(undefined);
    expect(() => { a.resume(); a.cannon(); }).not.toThrow();
  });
  it('does nothing while suspended', () => {
    let made = 0;
    class Ctx { state = 'suspended'; constructor() { made++; } resume() {} createOscillator() { throw new Error('no'); } }
    const a = makeAudio(Ctx);
    a.resume();
    expect(made).toBe(1);
    expect(() => a.cannon()).not.toThrow();
  });
});
