import * as THREE from 'three';
import { makeCharacter } from './character.js';
import { makeDecor } from './decor.js';
import { makeGrass } from './grass.js';
import { makeItems, makeStockpileMarker } from './items.js';
import { makePlatforms } from './platforms.js';
import { makeSky } from './sky.js';
import { makeTerrain } from './terrain.js';
import { makeWater } from './water.js';

// ez-tree is large, so it downloads behind the loading screen instead of delaying it.
const treesModule = import('./trees.js');

// Lets every mesh under `object` receive shadows, and cast them unless `cast` is false.
function shade(object, cast = true) {
  object.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = cast;
    o.receiveShadow = true;
  });
  return object;
}

// Builds the camera, arena and tribute characters, drawn by `renderer` from makeRenderer.
// `assets` is what loadAssets resolved to, and `rng` places the decoration.
export async function makeScene(state, renderer, assets, rng) {
  const { grid } = state;
  const scene = new THREE.Scene();
  const sky = makeSky(scene, renderer);

  const { makeForest } = await treesModule;
  // Sets its own shadow flags, since only near pines cast them.
  const forest = makeForest(grid, assets, rng);
  const decor = await makeDecor(grid, assets, rng);
  const items = makeItems(grid, state.items, assets);
  scene.add(
    shade(makeTerrain(grid, assets.textures), false),
    forest.group,
    decor.group,
    ...[makeStockpileMarker(grid), items.group].map((o) => shade(o)),
    makePlatforms(grid, state.tributes),
  );

  // Uses the view rng, so the sim's sequence stays untouched.
  const grass = makeGrass(grid, assets, rng);
  // Grass casts no shadows: it is too much geometry to draw twice.
  scene.add(shade(grass.group, false));

  const water = makeWater(grid, assets.textures, sky);
  if (water.mesh) scene.add(shade(water.mesh, false));

  // In the order of state.tributes.
  const figures = state.tributes.map((t) => makeCharacter(assets, { district: t.district }));
  scene.add(...figures.map((f) => shade(f.group)));

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);

  const resize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();

  const render = () => {
    sky.follow(figures[0].group.position);
    const time = performance.now() / 1000;
    forest.update(camera.position);
    grass.update(camera.position, time);
    decor.update(camera.position);
    water.update(time);
    renderer.render(scene, camera);
  };

  return { canvas: renderer.domElement, camera, items, figures, render };
}
