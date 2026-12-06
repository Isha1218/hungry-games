// game entry point
import * as THREE from 'three';
import { makeInput } from './input.js';
import { makeFixedStep } from './loop.js';
import { makeRng } from './sim/rng.js';
import { makeState } from './sim/state.js';
import { step } from './sim/step.js';
import { STRINGS } from './sim/strings.js';
import { makeHud, restartOnKey } from './ui/hud.js';
import { makeLoading } from './ui/loading.js';
import { loadAssets } from './view/assets.js';
import { lockPointer, makeFollowCamera } from './view/camera.js';
import { NoWebGL2, makeRenderer } from './view/renderer.js';
import { makeScene } from './view/scene.js';

const ASSET_SHARE = 0.9; // of the loading bar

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
  const view = await makeScene(state, renderer, assets, makeRng(`${seed}:view`));
  loading.done();
  const orbit = makeFollowCamera(view.camera, state.grid, player.yaw);
  lockPointer(view.canvas, orbit.look);
  const input = makeInput(window);
  const hud = makeHud(document.body, seed);
  restartOnKey(window, player, location);

  // Positions before the latest step, for blending.
  let previous = state.tributes.map((t) => ({ ...t.pos }));
  const advance = makeFixedStep((dt) => {
    previous = state.tributes.map((t) => ({ ...t.pos }));
    step(state, { [player.id]: input.intent(orbit.yaw) }, rng, dt);
    view.items.sync(state.items);
  });

  function draw(alpha) {
    state.tributes.forEach((t, i) => {
      const { group, walk } = view.figures[i];
      const { x, z } = group.position;
      group.position.lerpVectors(previous[i], t.pos, alpha);
      group.rotation.y = t.yaw;
      walk(Math.hypot(group.position.x - x, group.position.z - z));
    });
    orbit.follow(view.figures[0].group.position);
    view.render();
    hud.update(player);
  }

  // Start each figure in place, so the first frame does not count as walking.
  state.tributes.forEach((t, i) => view.figures[i].group.position.copy(t.pos));

  const timer = new THREE.Timer();
  const frame = (timestamp) => {
    timer.update(timestamp);
    draw(advance(timer.getDelta()));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

main();
