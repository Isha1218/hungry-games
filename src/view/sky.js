import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

const ELEVATION = 35; // degrees above the horizon
const AZIMUTH = 30; // degrees from +z toward +x
// At full strength the sky's fill washes out the colours and the shadows.
const ENVIRONMENT_INTENSITY = 0.3;
const SKY_SCALE = 4000; // the shader draws at the far plane, so this only has to hold the camera
const FOG_COLOR = 0xb8c9d6;
const FOG_DENSITY = 0.012;
const SHADOW_HALF = 40; // m covered each way from the player
const SHADOW_MAP = 2048;
// Far enough back that no caster in the covered square is cut off.
const SUN_DISTANCE = 100;

export const SUN_DIRECTION = new THREE.Vector3().setFromSphericalCoords(
  1,
  THREE.MathUtils.degToRad(90 - ELEVATION),
  THREE.MathUtils.degToRad(AZIMUTH),
);

// The shadow camera's own axes, as lookAt builds them.
const RIGHT = new THREE.Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
const UP = new THREE.Vector3().crossVectors(SUN_DIRECTION, RIGHT);
const TEXEL = (2 * SHADOW_HALF) / SHADOW_MAP;

// Moves `pos` to a whole number of shadow texels along the shadow camera's axes,
// so shadow edges do not crawl as the covered square follows the player.
export function snapToTexels(pos, out = new THREE.Vector3()) {
  const [r, u, d] = [RIGHT, UP, SUN_DIRECTION].map((axis) => Math.round(axis.dot(pos) / TEXEL) * TEXEL);
  return out.set(0, 0, 0).addScaledVector(RIGHT, r).addScaledVector(UP, u).addScaledVector(SUN_DIRECTION, d);
}

function skyDome() {
  const sky = new Sky();
  sky.scale.setScalar(SKY_SCALE);
  const { uniforms } = sky.material;
  uniforms.turbidity.value = 6;
  uniforms.rayleigh.value = 1.6;
  uniforms.sunPosition.value.copy(SUN_DIRECTION);
  return sky;
}

// A prefiltered environment map of the sky. The sun disc is left out, since the
// directional light already stands for the sun.
function skyEnvironment(renderer) {
  const dome = skyDome();
  dome.material.uniforms.showSunDisc.value = 0;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(new THREE.Scene().add(dome));
  pmrem.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return texture;
}

// Adds the sky, fog, fill light and shadow-casting sun to `scene`.
// `follow(pos)` keeps the shadowed square centred on `pos`; `environment` is the
// prefiltered sky map, for materials that reflect it at their own strength.
export function makeSky(scene, renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  scene.add(skyDome());
  scene.environment = skyEnvironment(renderer);
  scene.environmentIntensity = ENVIRONMENT_INTENSITY;
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

  const sun = new THREE.DirectionalLight(0xfff0d0, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  Object.assign(sun.shadow.camera, {
    left: -SHADOW_HALF,
    right: SHADOW_HALF,
    top: SHADOW_HALF,
    bottom: -SHADOW_HALF,
    near: 0.5,
    far: 2 * SUN_DISTANCE,
  });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  // The target must be in the scene for its position to take effect.
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x3d4a2a, 0.9), sun, sun.target);

  const follow = (pos) => {
    snapToTexels(pos, sun.target.position);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIRECTION, SUN_DISTANCE);
  };
  follow(new THREE.Vector3());
  return { sun, follow, environment: scene.environment };
}
