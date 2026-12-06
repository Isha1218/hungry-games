import * as THREE from 'three';
import { makeFigure } from './figure.js';
import { makeGrass, makeItems, makeStockpileMarker, makeTerrain, makeTrees } from './terrain.js';

const SKY = 0x9fd0ee;

// Builds the camera, arena and tribute figures, drawn by `renderer` from makeRenderer.
// `assets` is what loadAssets resolved to.
export async function makeScene(state, renderer, assets) {
  const { grid } = state;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 1.5), sun);

  const items = makeItems(grid, state.items);
  scene.add(makeTerrain(grid), makeTrees(grid), makeGrass(grid), makeStockpileMarker(grid), items.group);

  // In the order of state.tributes.
  const figures = state.tributes.map((t) => makeFigure(t.district));
  scene.add(...figures.map((f) => f.group));

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);

  const resize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();

  return { canvas: renderer.domElement, camera, items, figures, render: () => renderer.render(scene, camera) };
}
