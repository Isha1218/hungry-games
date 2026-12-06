import * as THREE from 'three';
import WebGL from 'three/addons/capabilities/WebGL.js';

const MAX_PIXEL_RATIO = 1.5;
const EXPOSURE = 0.9;

export class NoWebGL2 extends Error {
  name = 'NoWebGL2';
}

// Builds the WebGL 2 renderer and adds its canvas to `container`.
export function makeRenderer(container) {
  if (!WebGL.isWebGL2Available()) throw new NoWebGL2('WebGL 2 is not available');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  container.appendChild(renderer.domElement);
  return renderer;
}
