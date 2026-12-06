// Picks and blends the tribute's animation clips from what the sim says it is doing.
import * as THREE from 'three';

const FADE = 0.2; // s, for every crossfade
const SPEED_TAU = 0.15; // s, time constant of the speed smoothing
const MAX_FRAME = 0.25; // s, as far as the sim advances in one frame
const MOVING = 0.5; // m/s
const SWIM_DROP = 1.1; // m the model sinks while swimming
// Jump_Start outlasts a whole jump, so Jump_Loop takes over around the top of the jump.
const JUMP_START_TIME = 0.35; // s
// How much of Jump_Land plays before moving on, standing and on the move.
const LAND_TIME = 0.9; // s
const LAND_MOVING_TIME = 0.1;

// The ground speed each locomotion clip is made for, slowest first.
const GAITS = [
  ['Idle_Loop', 0],
  ['Walk_Loop', 1.5],
  ['Jog_Fwd_Loop', 4],
  ['Sprint_Loop', 7],
];
// What fades in and out as one: the locomotion blend, or a single clip.
const SINGLES = ['Jump_Start', 'Jump_Loop', 'Jump_Land', 'Swim_Idle_Loop', 'Swim_Fwd_Loop', 'Death01'];
const ONCE = ['Jump_Start', 'Jump_Land', 'Death01'];
const LOCOMOTION = 'locomotion';

export const CLIPS = [...GAITS.map(([name]) => name), ...SINGLES];

// 'dead', 'air', 'swim' or 'ground', checked in that order. `inWater` says whether the
// tribute is over a water cell.
export function pickState(t, inWater) {
  if (!t.alive) return 'dead';
  if (!t.onGround) return 'air';
  return inWater ? 'swim' : 'ground';
}

// Weights by clip name for a ground speed in m/s. They blend the two neighbouring speed
// points and sum to 1.
export function locomotionWeights(speed) {
  const weights = Object.fromEntries(GAITS.map(([name]) => [name, 0]));
  const next = GAITS.findIndex(([, at]) => at > speed);
  if (next === -1) weights[GAITS.at(-1)[0]] = 1;
  else if (next === 0) weights[GAITS[0][0]] = 1;
  else {
    const [slow, from] = GAITS[next - 1];
    const [fast, to] = GAITS[next];
    weights[fast] = (speed - from) / (to - from);
    weights[slow] = 1 - weights[fast];
  }
  return weights;
}

// Returns {update(tribute, inWater, dt)} for a character from makeCharacter. Call it once a
// frame, after moving character.group to the blended position, which gives the speed.
export function makeAnimator({ group, mixer, clips }) {
  const model = group.children[0];
  const actions = Object.fromEntries(
    CLIPS.map((name) => {
      const action = mixer.clipAction(THREE.AnimationClip.findByName(clips, name));
      if (ONCE.includes(name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      action.setEffectiveWeight(name === 'Idle_Loop' ? 1 : 0).play();
      return [name, action];
    }),
  );
  // These always sum to 1; with less, three.js would mix in the bind pose.
  const fades = Object.fromEntries([LOCOMOTION, ...SINGLES].map((name) => [name, 0]));
  fades[LOCOMOTION] = 1;

  let current = LOCOMOTION;
  let state = 'ground';
  let speed = 0;
  let last = null; // position at the previous update
  let since = 0; // s since take-off or touchdown
  let landing = false;

  function choose(next, dt) {
    since += dt;
    if (next !== state) {
      landing = state === 'air' && next === 'ground';
      since = 0;
      state = next;
    }
    if (state === 'dead') return 'Death01';
    if (state === 'air') return since < JUMP_START_TIME ? 'Jump_Start' : 'Jump_Loop';
    if (state === 'swim') return speed < MOVING ? 'Swim_Idle_Loop' : 'Swim_Fwd_Loop';
    if (landing) landing = since < (speed < MOVING ? LAND_TIME : LAND_MOVING_TIME);
    return landing ? 'Jump_Land' : LOCOMOTION;
  }

  // Moves `current` toward full weight and shrinks the others to fill what is left.
  function fade(dt) {
    const before = fades[current];
    if (before >= 1) return;
    const after = Math.min(1, before + dt / FADE);
    const rest = (1 - after) / (1 - before);
    for (const name in fades) fades[name] *= rest;
    fades[current] = after;
  }

  // The gaits share one cycle, so their feet stay in step while blending. Its rate follows
  // the real speed: each moving clip would play at speed / its own speed.
  function pace(weights) {
    let rate = 0; // cycles per second
    let total = 0;
    for (const [name, at] of GAITS.slice(1)) {
      rate += (weights[name] * speed) / at / actions[name].getClip().duration;
      total += weights[name];
    }
    for (const [name] of GAITS.slice(1)) {
      actions[name].timeScale = total > 0 ? (rate / total) * actions[name].getClip().duration : 0;
    }
  }

  return {
    update(tribute, inWater, frameDt) {
      const dt = Math.min(frameDt, MAX_FRAME);
      const { x, z } = group.position;
      if (last && dt > 0) {
        const raw = Math.hypot(x - last.x, z - last.z) / dt;
        speed += (raw - speed) * (1 - Math.exp(-dt / SPEED_TAU));
      }
      last = { x, z };

      const next = choose(pickState(tribute, inWater), dt);
      if (next !== current && next !== LOCOMOTION) actions[next].reset();
      current = next;
      fade(dt);

      const weights = locomotionWeights(speed);
      pace(weights);
      for (const [name] of GAITS) actions[name].weight = fades[LOCOMOTION] * weights[name];
      for (const name of SINGLES) actions[name].weight = fades[name];

      const depth = state === 'swim' ? -SWIM_DROP : 0;
      const sink = (SWIM_DROP * dt) / FADE;
      model.position.y += THREE.MathUtils.clamp(depth - model.position.y, -sink, sink);

      mixer.update(dt);
    },
  };
}
