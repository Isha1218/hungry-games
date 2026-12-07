// game entry point
import * as THREE from 'three';
import { makeInput } from './input.js';
import { makeFixedStep } from './loop.js';
import { TERRAIN, cellAt } from './sim/grid.js';
import { aiIntents } from './sim/ai.js';
import { clockAt } from './sim/clock.js';
import { makeRng } from './sim/rng.js';
import { makeState } from './sim/state.js';
import { step } from './sim/step.js';
import { STRINGS } from './sim/strings.js';
import { makeFps } from './ui/fps.js';
import { showEnd } from './ui/end.js';
import { makeAudio } from './ui/audio.js';
import { listOnTab, makeHud, restartOnKey } from './ui/hud.js';
import { makeLoading } from './ui/loading.js';
import { makeAnimator } from './view/animation.js';
import { loadAssets } from './view/assets.js';
import { lockPointer, makeFollowCamera } from './view/camera.js';
import { NoWebGL2, makeRenderer } from './view/renderer.js';
import { makeScene } from './view/scene.js';
import { FIRST_LIGHT } from './view/sky.js';

const ASSET_SHARE = 0.9; // of the loading bar
const FAR_BOT = 80; // m from the player beyond which a bot's animation pauses

async function main() {
  document.body.style.margin = '0';
  document.body.style.overflow = 'hidden';

  let renderer;
  try {
    renderer = makeRenderer(document.body);
  } catch (error) {
    if (!(error instanceof NoWebGL2)) throw error;
    makeLoading(document.body).fail(STRINGS.noRenderer);
    return;
  }

  // The loop starts only after this, so the sim does not step while loading.
  const loading = makeLoading(document.body);
  let assets;
  try {
    // The rest of the bar is for building the scene, including growing the trees.
    assets = await loadAssets((f) => loading.progress(f * ASSET_SHARE));
  } catch (error) {
    console.error(error);
    loading.fail(`${STRINGS.loadFailed}: ${error.path}`);
    return;
  }

  const seed = new URLSearchParams(location.search).get('seed') ?? Math.floor(Math.random() * 2 ** 32);

  const state = makeState(seed);
  const rng = makeRng(seed);
  const player = state.tributes[0];
  // Decoration has its own sequence, so the sim's stays untouched.
  const view = await makeScene(state, renderer, assets, makeRng(`${seed}:view`), makeRng(`${seed}:looks`));
  loading.done();
  const orbit = makeFollowCamera(view.camera, state.grid, player.yaw);
  lockPointer(view.canvas, orbit.look);
  const input = makeInput(window);
  const hud = makeHud(document.body, seed);
  listOnTab(window, hud);
  const audio = makeAudio();
  const resume = () => audio.resume();
  window.addEventListener('pointerdown', resume);
  window.addEventListener('keydown', resume);
  let ended = false;
  const checkEnd = () => {
    if (ended || (player.alive && state.winner !== 0)) return;
    ended = true;
    const living = state.tributes.filter((t) => t.alive).length;
    const killer = player.cause && player.cause !== 'starvation' && player.cause !== 'platform' ? state.tributes[player.lastHitBy] : null;
    showEnd(document.body, {
      won: player.alive,
      cause: player.cause,
      killerDistrict: killer?.district ?? null,
      killerName: killer?.name ?? null,
      place: player.alive ? 1 : living + 1,
      kills: player.kills,
      time: state.time,
    });
  };
  // R restarts once the match is over, win or lose.
  restartOnKey(window, { get alive() { return !ended; } }, location);

  // Positions before the latest step, for blending.
  let previous = state.tributes.map((t) => ({ ...t.pos }));
  const advance = makeFixedStep((dt) => {
    previous = state.tributes.map((t) => ({ ...t.pos }));
    // The match is over when the player dies or someone wins.
    if (!player.alive || state.winner !== null) return;
    const intents = { ...aiIntents(state, rng), [player.id]: input.intent(orbit.yaw) };
    const events = step(state, intents, rng, dt);
    for (const e of events) {
      if (e.type === 'attack') animators[e.id]?.attack(e.weapon);
      else if (e.type === 'death') audio.cannon();
      // The roll call is skipped when the match ends in the same step.
      else if (e.type === 'dusk' && state.winner === null) view.rollCall.start(e.fallen);
    }
    view.items.sync(state.items);
  });

  const animators = view.figures.map(makeAnimator);
  const inWater = ({ pos }) => state.grid.terrain[cellAt(state.grid, pos.x, pos.z)] === TERRAIN.water;

  function draw(alpha, dt) {
    const eye = view.figures[0].group.position;
    view.figures.forEach(({ group }, i) => {
      const t = state.tributes[i];
      group.position.lerpVectors(previous[i], t.pos, alpha);
      group.rotation.y = t.yaw;
      // Bots far from the player skip their mixer update.
      if (i > 0 && group.position.distanceTo(eye) > FAR_BOT) return;
      animators[i].update(t, inWater(t), dt);
    });
    view.sync(state);
    orbit.follow(eye);
    view.rollCall.update(dt);
    const clock = clockAt(state.time);
    view.setTime(clock.day === 1 ? Math.max(clock.frac, FIRST_LIGHT) : clock.frac);
    view.render();
    hud.update(player, state);
    checkEnd();
  }

  const fps = new URLSearchParams(location.search).has('fps') ? makeFps(document.body) : null;
  const timer = new THREE.Timer();
  const frame = (timestamp) => {
    timer.update(timestamp);
    const dt = timer.getDelta();
    fps?.tick(dt);
    draw(advance(dt), dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main();
