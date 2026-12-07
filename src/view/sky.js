import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { makeRng } from '../sim/rng.js';
import { DUSK, DAY } from '../sim/clock.js';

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
export function snapToTexels(pos, out = new THREE.Vector3(), dir = SUN_DIRECTION) {
  let [right, up] = [RIGHT, UP];
  if (dir !== SUN_DIRECTION) {
    right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    up = new THREE.Vector3().crossVectors(dir, right);
  }
  const [r, u, d] = [right, up, dir].map((axis) => Math.round(axis.dot(pos) / TEXEL) * TEXEL);
  return out.set(0, 0, 0).addScaledVector(right, r).addScaledVector(up, u).addScaledVector(dir, d);
}

const DAY_END = DUSK / DAY; // fraction of the day at which dusk starts
const BLEND = 20 / DAY; // night and day blend over 20 s
// The first morning has no night before it, so day 1 is lit from here on.
export const FIRST_LIGHT = BLEND;
const MOON_ELEVATION = 30;
const lerp = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

// Pure lighting for a fraction of the day (0 to 1). At frac 0.35 the day values are
// the m2 look. `elevation` is that of the light (sun or moon) in degrees, and
// `skyElevation` that of the sun drawn in the sky, which sinks below the horizon at night.
export function lightingAt(frac) {
  const n = frac >= DAY_END ? Math.min(1, (frac - DAY_END) / BLEND) : Math.max(0, 1 - frac / BLEND);
  const sunElev = Math.max(0, 50 * Math.sin((Math.PI * Math.min(frac, DAY_END)) / DAY_END));
  const low = smooth(sunElev, 0, 20); // the sun dims and reddens near the horizon
  const dayColor = mix(0xff9a50, 0xfff0d0, low);
  return {
    elevation: lerp(Math.max(sunElev, 3), MOON_ELEVATION, n),
    skyElevation: sunElev - 15 * n,
    sunColor: mix(dayColor, 0x7088d0, n),
    sunIntensity: lerp(3 * (0.2 + 0.8 * low), 0.35, n),
    hemi: lerp(0.9, 0.18, n),
    env: lerp(0.3, 0.06, n),
    fogColor: mix(mix(0xe0a878, 0xb8c9d6, low), 0x0a1020, n),
    exposure: lerp(0.9, 0.45, n),
    stars: n,
  };
}

function directionAt(elevation) {
  return new THREE.Vector3().setFromSphericalCoords(
    1,
    THREE.MathUtils.degToRad(90 - elevation),
    THREE.MathUtils.degToRad(AZIMUTH),
  );
}

function makeStars() {
  const rng = makeRng('stars');
  const count = 1500;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = 0.02 + 0.98 * rng(); // upper hemisphere only
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos.set([350 * r * Math.cos(a), 350 * y, 350 * r * Math.sin(a)], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  stars.visible = false;
  return stars;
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

  const dome = skyDome();
  const stars = makeStars();
  scene.add(dome, stars);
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
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x3d4a2a, 0.9);
  scene.add(hemi, sun, sun.target);

  const lightDir = SUN_DIRECTION.clone();
  const last = new THREE.Vector3();
  const follow = (pos) => {
    last.copy(pos);
    stars.position.copy(pos);
    snapToTexels(pos, sun.target.position, lightDir);
    sun.position.copy(sun.target.position).addScaledVector(lightDir, SUN_DISTANCE);
  };
  // Blends the sky, lights, fog, exposure and stars to the time of day (fraction 0 to 1).
  const setTime = (frac) => {
    const l = lightingAt(frac);
    lightDir.copy(directionAt(l.elevation));
    dome.material.uniforms.sunPosition.value.copy(directionAt(l.skyElevation));
    sun.color.copy(l.sunColor);
    sun.intensity = l.sunIntensity;
    hemi.intensity = l.hemi;
    scene.environmentIntensity = l.env;
    scene.fog.color.copy(l.fogColor);
    renderer.toneMappingExposure = l.exposure;
    stars.material.opacity = l.stars;
    stars.visible = l.stars > 0.01;
    follow(last);
  };
  follow(last);
  return { sun, follow, setTime, stars, environment: scene.environment };
}
