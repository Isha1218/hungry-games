import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ATTACK_CLIPS, CLIPS, locomotionWeights, makeAnimator, pickState } from './animation.js';

const DT = 1 / 60;
const DURATIONS = { Walk_Loop: 4 / 3, Jog_Fwd_Loop: 0.93, Sprint_Loop: 2 / 3, Jump_Start: 4 / 3 };

describe('pickState', () => {
  const tribute = (alive, onGround) => ({ alive, onGround });

  it('checks dead, then air, then swim, then ground', () => {
    expect(pickState(tribute(false, false), true)).toBe('dead');
    expect(pickState(tribute(false, true), false)).toBe('dead');
    expect(pickState(tribute(true, false), true)).toBe('air');
    expect(pickState(tribute(true, true), true)).toBe('swim');
    expect(pickState(tribute(true, true), false)).toBe('ground');
    expect(pickState({ alive: true, onGround: true, crouching: true }, false)).toBe('crouch');
    expect(pickState({ alive: true, onGround: true, crouching: true }, true)).toBe('swim');
    expect(pickState({ alive: true, onGround: false, crouching: true }, false)).toBe('air');
  });
});

describe('locomotionWeights', () => {
  const points = { Idle_Loop: 0, Walk_Loop: 1.5, Jog_Fwd_Loop: 4, Sprint_Loop: 7 };

  it('is all one clip at each speed point', () => {
    for (const [name, speed] of Object.entries(points)) {
      const weights = locomotionWeights(speed);
      for (const clip of Object.keys(points)) expect(weights[clip]).toBe(clip === name ? 1 : 0);
    }
  });

  it('sums to 1 and blends only neighbouring points', () => {
    for (let speed = 0; speed <= 9; speed += 0.1) {
      const values = Object.values(locomotionWeights(speed));
      expect(values.reduce((a, b) => a + b)).toBeCloseTo(1);
      expect(values.every((w) => w >= 0 && w <= 1)).toBe(true);
      const used = values.flatMap((w, i) => (w > 0 ? [i] : []));
      expect(used.at(-1) - used[0]).toBeLessThanOrEqual(1);
    }
    expect(locomotionWeights(2.75)).toMatchObject({ Walk_Loop: 0.5, Jog_Fwd_Loop: 0.5 });
  });

  it('stays on the end clips beyond the points', () => {
    expect(locomotionWeights(-1).Idle_Loop).toBe(1);
    expect(locomotionWeights(20).Sprint_Loop).toBe(1);
  });
});

describe('makeAnimator', () => {
  function setup() {
    const model = new THREE.Group();
    const group = new THREE.Group().add(model);
    const mixer = new THREE.AnimationMixer(model);
    const clips = [...CLIPS, ...Object.values(ATTACK_CLIPS)].map((name) => new THREE.AnimationClip(name, DURATIONS[name] ?? 1.25, []));
    const animator = makeAnimator({ group, mixer, clips });
    const action = (name) => mixer.clipAction(clips.find((c) => c.name === name));
    const weight = (name) => action(name).getEffectiveWeight();
    const tribute = { alive: true, onGround: true };
    let inWater = false;
    // The crossfaded weights: the four gaits as one, then each other clip.
    const fades = () => {
      const [idle, walk, jog, sprint, ...singles] = CLIPS.map(weight);
      return [idle + walk + jog + sprint, ...singles];
    };
    let before = fades();

    // Runs for `seconds` at `speed`, checking every frame that no crossfade jumps.
    function run(seconds, { speed = 0, water = inWater, ...changes } = {}) {
      Object.assign(tribute, changes);
      inWater = water;
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        group.position.x += speed * DT;
        animator.update(tribute, inWater, DT);
        const after = fades();
        expect(after.reduce((a, b) => a + b)).toBeCloseTo(1);
        after.forEach((w, j) => expect(Math.abs(w - before[j])).toBeLessThan(DT / 0.2 + 1e-6));
        before = after;
      }
    }
    return { run, weight, action, model, group, animator, tribute };
  }

  it('idles at first, however far the first position is', () => {
    const { weight, group, animator, tribute } = setup();
    group.position.set(128, 5, 128);
    animator.update(tribute, false, DT);
    animator.update(tribute, false, DT);
    expect(weight('Idle_Loop')).toBe(1);
  });

  it('blends by smoothed horizontal speed', () => {
    const { run, weight } = setup();
    run(DT);
    run(0.15, { speed: 4 });
    // After one time constant the speed is about 4 × (1 - 1/e) = 2.5 m/s.
    expect(weight('Walk_Loop')).toBeGreaterThan(0.4);
    expect(weight('Jog_Fwd_Loop')).toBeGreaterThan(0.2);
    run(1.5, { speed: 4 });
    expect(weight('Jog_Fwd_Loop')).toBeCloseTo(1, 2);
    run(1.5, { speed: 7 });
    expect(weight('Sprint_Loop')).toBeCloseTo(1, 2);
  });

  it('scales the gaits with speed and keeps their feet in step', () => {
    const { run, action } = setup();
    run(2, { speed: 8 });
    expect(action('Sprint_Loop').timeScale).toBeCloseTo(8 / 7, 2);
    run(2, { speed: 3 });
    const phase = (name) => action(name).time / action(name).getClip().duration;
    const apart = (a, b) => Math.abs(((a - b + 1.5) % 1) - 0.5);
    expect(apart(phase('Walk_Loop'), phase('Jog_Fwd_Loop'))).toBeCloseTo(0);
    expect(apart(phase('Walk_Loop'), phase('Sprint_Loop'))).toBeCloseTo(0);
  });

  it('plays jump start, loop and land through a standing jump, then idles', () => {
    const { run, weight } = setup();
    run(0.5);
    run(0.3, { onGround: false });
    expect(weight('Jump_Start')).toBe(1);
    run(0.35);
    expect(weight('Jump_Loop')).toBe(1);
    run(0.3, { onGround: true });
    expect(weight('Jump_Land')).toBe(1);
    run(1);
    expect(weight('Idle_Loop')).toBe(1);
  });

  it('restarts the jump clips on a second jump', () => {
    const { run, action } = setup();
    run(0.65, { onGround: false });
    run(0.5, { onGround: true });
    run(DT, { onGround: false });
    expect(action('Jump_Start').time).toBeCloseTo(DT);
    run(0.65);
    run(DT, { onGround: true });
    expect(action('Jump_Land').time).toBeCloseTo(DT);
  });

  it('cuts the landing short when moving', () => {
    const { run, weight } = setup();
    run(1, { speed: 4 });
    run(0.65, { speed: 4, onGround: false });
    run(0.4, { speed: 4, onGround: true });
    expect(weight('Jump_Land')).toBe(0);
    expect(weight('Jog_Fwd_Loop')).toBeCloseTo(1, 2);
  });

  it('swims idle or forward by speed and sinks the model 1.1 m', () => {
    const { run, weight, model, group } = setup();
    run(0.5, { water: true });
    expect(weight('Swim_Idle_Loop')).toBe(1);
    expect(model.position.y).toBeCloseTo(-1.1);
    expect(group.position.y).toBe(0);
    run(0.8, { speed: 2 });
    expect(weight('Swim_Fwd_Loop')).toBe(1);
    run(1, { speed: 4, water: false });
    expect(model.position.y).toBe(0);
    expect(weight('Swim_Fwd_Loop')).toBe(0);
  });

  it('goes straight to swimming when a jump ends in water', () => {
    const { run, weight } = setup();
    run(0.65, { onGround: false });
    run(0.3, { onGround: true, water: true });
    expect(weight('Swim_Idle_Loop')).toBe(1);
    expect(weight('Jump_Land')).toBe(0);
  });

  it.each([
    ['mid-jump', { onGround: false }],
    ['while swimming', { water: true }],
  ])('plays death once %s, holds it and does not sink', (_, doing) => {
    const { run, weight, action, model } = setup();
    run(0.5, doing);
    run(3, { alive: false });
    expect(weight('Death01')).toBe(1);
    expect(action('Death01').time).toBe(action('Death01').getClip().duration);
    expect(model.position.y).toBe(0);
  });

  it('plays the attack clip once, weights it over locomotion and ends back on it', () => {
    const { animator, tribute, group, action, weight } = setup();
    const swing = action('Sword_Attack');
    animator.update(tribute, false, DT);
    animator.attack('knife');
    animator.update(tribute, false, DT);
    animator.update(tribute, false, DT);
    animator.update(tribute, false, DT);
    animator.update(tribute, false, DT);
    animator.update(tribute, false, DT);
    expect(swing.getEffectiveWeight()).toBeCloseTo(1);
    expect(weight('Idle_Loop')).toBeCloseTo(0);
    for (let i = 0; i < 120; i++) animator.update(tribute, false, DT);
    expect(swing.isRunning()).toBe(false);
    expect(weight('Idle_Loop')).toBeCloseTo(1);
    expect(group).toBeDefined();
  });
});
