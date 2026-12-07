import * as THREE from 'three';
import { lookFor, makeCharacter } from './character.js';
import { makeDecor } from './decor.js';
import { makeZoneDecor } from './zonedecor.js';
import { makeGrass } from './grass.js';
import { makeItems } from './items.js';
import { makeStockpile } from './stockpile.js';
import { makePortraits } from './portraits.js';
import { makeRollCall } from './rollcall.js';
import { makePlatforms } from './platforms.js';
import { makeRuins } from './ruins.js';
import { makeSky } from './sky.js';
import { makeTerrain } from './terrain.js';
import { makeWater } from './water.js';
import { attachWeapon, makeArrowMesh } from './weapons.js';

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
export async function makeScene(state, renderer, assets, rng, looks) {
  const { grid } = state;
  const scene = new THREE.Scene();
  const sky = makeSky(scene, renderer);

  const { makeForest } = await treesModule;
  // Sets its own shadow flags, since only near pines cast them.
  const forest = makeForest(grid, assets, rng);
  const decor = await makeDecor(grid, assets, rng);
  const zoneDecor = await makeZoneDecor(grid, assets, rng);
  const items = makeItems(grid, state.items, assets);
  scene.add(
    shade(makeTerrain(grid, assets.textures), false),
    forest.group,
    decor.group,
    zoneDecor.group,
    ...[makeStockpile(grid, assets), items.group].map((o) => shade(o)),
    makePlatforms(grid, state.tributes),
    makeRuins(grid, assets).group,
  );

  // Uses the view rng, so the sim's sequence stays untouched.
  const grass = makeGrass(grid, assets, rng);
  // Grass casts no shadows: it is too much geometry to draw twice.
  scene.add(shade(grass.group, false));

  const water = makeWater(grid, assets.textures, sky);
  if (water.mesh) scene.add(shade(water.mesh, false));
  if (water.ice) scene.add(shade(water.ice, false));

  // In the order of state.tributes.
  const figures = state.tributes.map((t) =>
    makeCharacter(assets, looks ? lookFor(t.id, looks) : { district: t.district }),
  );
  scene.add(...figures.map((f) => shade(f.group)));
  // Heads rendered once, in the order of state.tributes.
  const portraits = makePortraits(renderer, figures);

  // Holds each tribute's equipped weapon and draws the arrows in flight.
  const arrowGroup = new THREE.Group();
  scene.add(arrowGroup);
  const arrowMeshes = new Map();
  const arrowTemplate = makeArrowMesh();
  const sync = (s) => {
    s.tributes.forEach((t, i) => {
      const kind = t.alive && t.equip != null ? (t.inv[t.equip]?.kind ?? null) : null;
      if ((figures[i].weaponKind ?? null) !== kind) shade(attachWeapon(figures[i], kind) ?? new THREE.Group());
    });
    const live = new Set(s.arrows.map((a) => a.id));
    for (const [id, mesh] of arrowMeshes) {
      if (live.has(id)) continue;
      arrowGroup.remove(mesh);
      arrowMeshes.delete(id);
    }
    for (const a of s.arrows) {
      let mesh = arrowMeshes.get(a.id);
      if (!mesh) {
        mesh = arrowTemplate.clone();
        arrowMeshes.set(a.id, mesh);
        arrowGroup.add(mesh);
      }
      mesh.position.set(a.x, a.y, a.z);
      mesh.rotation.y = Math.atan2(a.dx, a.dz);
    }
  };

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);

  scene.add(camera);
  const rollCall = makeRollCall(camera, portraits, state.tributes);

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
    zoneDecor.update(camera.position);
    water.update(time);
    renderer.render(scene, camera);
  };

  return { canvas: renderer.domElement, camera, items, figures, portraits, rollCall, sync, render, setTime: sky.setTime };
}
