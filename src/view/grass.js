import * as THREE from 'three';
import { TERRAIN, ZONE, heightAt } from '../sim/grid.js';

const MODEL = 'nature/grass_medium_01/grass_medium_01_1k.gltf';
// One stalk clump (0.3 m, 300 triangles) and two leafy ones (under 0.2 m, about 1.3k).
const VARIANTS = ['tall_a', 'mid_b', 'mid_c'].map((name) => `grass_medium_01_${name}_LOD0`);
const CHUNK = 32; // m
const RANGE = 70; // m beyond which a chunk is hidden
const PER_AXIS = 3; // a tall-grass cell holds PER_AXIS² clumps
const SPARSE_CHANCE = 0.2; // per open cell
const TALL_SCALE = [3.2, 4.4];
const SPARSE_SCALE = [1.2, 2];
const SINK = 0.03; // m, so no root floats where the mesh dips under heightAt
const SWAY = 0.12; // m of drift per meter of height
// The texture has no alpha channel: everything around the blades is near black.
const CUTOUT = 0.01; // linear brightness
// Small mips mix the blades with that black, so sharper ones are sampled.
const MIP_BIAS = -1.5;
// The texture is dark next to the ground; these linear factors bring it up to match.
const TINT = new THREE.Color().setRGB(1.6, 1.8, 0.9);

// Per-zone multipliers over TINT: dry straw in the desert, pale frosted grass in the snow.
const ZONE_TINT = {
  [ZONE.desert]: new THREE.Color().setRGB(1.5, 0.95, 0.45),
  [ZONE.snow]: new THREE.Color().setRGB(1.35, 1.2, 1.15),
};
const WHITE = new THREE.Color(1, 1, 1);
// No stray green tufts on sand or snow.
const BARE = new Set([ZONE.desert, ZONE.snow]);

const between = (rng, [lo, hi]) => lo + (hi - lo) * rng();

// Where the clumps stand: {x, z, tall, variant, yaw, scale}. Tall-grass cells are
// packed with tall clumps and some open cells get one small clump.
export function grassSpots(grid, rng) {
  const { size, cell, terrain } = grid;
  const spots = [];
  // A clump somewhere in the square of side `span` at (x, z).
  const add = (x, z, span, tall, zone) => {
    spots.push({
      zone,
      x: x + span * rng(),
      z: z + span * rng(),
      tall,
      variant: Math.floor(rng() * VARIANTS.length),
      yaw: rng() * Math.PI * 2,
      scale: between(rng, tall ? TALL_SCALE : SPARSE_SCALE),
    });
  };
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) * cell;
    const z = Math.floor(i / size) * cell;
    const zone = grid.zone?.[i] ?? ZONE.meadow;
    if (terrain[i] === TERRAIN.grass) {
      // One in each part of the cell, so there are no bald patches.
      const part = cell / PER_AXIS;
      for (let n = 0; n < PER_AXIS ** 2; n++) {
        add(x + (n % PER_AXIS) * part, z + Math.floor(n / PER_AXIS) * part, part, true, zone);
      }
    } else if (terrain[i] === TERRAIN.open && rng() < SPARSE_CHANCE && !BARE.has(zone)) {
      add(x, z, cell, false, zone);
    }
  }
  return spots;
}

// The model's material without blending, so instances need no sorting, plus the
// cutout and a wind sway that grows with height and leaves the roots still.
function swayMaterial(source, time) {
  const material = new THREE.MeshStandardMaterial({
    map: source.map,
    color: TINT,
    roughness: 1,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float time;')
      // The mesh sits at the origin, so the instance matrix places the root in the world.
      // `v * mat3` applies the transpose, which takes the world drift into clump space.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 root = instanceMatrix[3].xz;
        float gust = sin(time * 1.7 + root.x * 0.35 + root.y * 0.22)
          + 0.4 * sin(time * 3.9 + root.x * 1.3 - root.y * 1.7);
        float scale2 = dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
        float height = max(position.y, 0.0) * sqrt(scale2);
        vec3 drift = vec3(0.8, 0.0, 0.6) * (gust * height * ${SWAY});
        transformed += drift * mat3(instanceMatrix) / scale2;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D(map, vMapUv, ${MIP_BIAS.toFixed(1)});
        diffuseColor *= sampledDiffuseColor;
        if (max(sampledDiffuseColor.r, max(sampledDiffuseColor.g, sampledDiffuseColor.b)) < ${CUTOUT}) discard;`)
      // Both faces keep the same normal, so blades seen from behind are not black.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  return material;
}

// The variant's geometry with every normal pointing up, so blades are lit like the ground.
function clumpGeometry(model, name) {
  const geometry = model.getObjectByName(name).geometry.clone();
  const normal = geometry.attributes.normal;
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  return geometry;
}

// Instanced clumps in square chunks. `update(camPos, time)` sways them (time in
// seconds) and hides every chunk that lies wholly beyond RANGE of the camera.
export function makeGrass(grid, assets, rng) {
  const group = new THREE.Group();
  const chunks = new Map(); // "cx,cz" to the spots in that chunk
  for (const spot of grassSpots(grid, rng)) {
    const key = `${Math.floor(spot.x / CHUNK)},${Math.floor(spot.z / CHUNK)}`;
    if (!chunks.has(key)) chunks.set(key, []);
    chunks.get(key).push(spot);
  }

  const time = { value: 0 };
  if (chunks.size > 0) {
    const model = assets.gltf[MODEL].scene;
    const geometries = VARIANTS.map((name) => clumpGeometry(model, name));
    const material = swayMaterial(model.getObjectByName(VARIANTS[0]).material, time);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (const [key, spots] of chunks) {
      const chunk = new THREE.Group();
      const [cx, cz] = key.split(',').map(Number);
      chunk.userData.min = { x: cx * CHUNK, z: cz * CHUNK };
      geometries.forEach((geometry, variant) => {
        const own = spots.filter((s) => s.variant === variant);
        if (own.length === 0) return;
        const mesh = new THREE.InstancedMesh(geometry, material, own.length);
        own.forEach((s, i) => {
          position.set(s.x, heightAt(grid, s.x, s.z) - SINK, s.z);
          mesh.setMatrixAt(i, matrix.compose(position, rotation.setFromAxisAngle(up, s.yaw), scale.setScalar(s.scale)));
          mesh.setColorAt(i, ZONE_TINT[s.zone] ?? WHITE);
        });
        chunk.add(mesh);
      });
      group.add(chunk);
    }
  }

  // Distance along one axis from v to the chunk edge starting at `min`.
  const gap = (v, min) => Math.max(min - v, v - min - CHUNK, 0);
  const update = (camPos, seconds) => {
    time.value = seconds;
    for (const chunk of group.children) {
      const { min } = chunk.userData;
      chunk.visible = Math.hypot(gap(camPos.x, min.x), gap(camPos.z, min.z)) <= RANGE;
    }
  };
  return { group, update };
}
