import * as THREE from 'three';
import { TERRAIN, WATER_LEVEL } from '../sim/grid.js';

// m above the sim's surface, so the water does not flicker against shore ground at the same height.
const LIFT = 0.02;
const COLOR = 0x1f4a50;
const OPACITY = 0.85; // lets the lake bed show through
const ROUGHNESS = 0.15;
const WAVE_STRENGTH = 0.6;
const TILE = 12; // m covered by one repeat of the larger ripples
const FINE = 2.7; // how many times smaller the second layer of ripples is
// Texture repeats per second. The layers cross, so the surface does not just slide.
const DRIFT = [new THREE.Vector2(0.025, 0.012), new THREE.Vector2(-0.034, 0.045)];

// One flat quad over each water cell, with uvs in ripple repeats. Null without water.
function surface({ size, cell, terrain }, kinds = [TERRAIN.water, TERRAIN.shallow]) {
  const positions = [];
  const uvs = [];
  const index = [];
  for (let i = 0; i < size * size; i++) {
    if (!kinds.includes(terrain[i])) continue;
    const x = (i % size) * cell;
    const z = Math.floor(i / size) * cell;
    const a = positions.length / 3;
    for (const [px, pz] of [[x, z], [x + cell, z], [x, z + cell], [x + cell, z + cell]]) {
      positions.push(px, WATER_LEVEL + LIFT, pz);
      uvs.push(px / TILE, pz / TILE);
    }
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  if (index.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// Ice: one flat quad per ice cell, at the cell's mean corner height.
function iceSurface(grid) {
  const { size, cell, terrain, height } = grid;
  const corners = size + 1;
  const positions = [];
  const index = [];
  for (let i = 0; i < size * size; i++) {
    if (terrain[i] !== TERRAIN.ice) continue;
    const cx = i % size;
    const cz = Math.floor(i / size);
    const c = cz * corners + cx;
    const y = (height[c] + height[c + 1] + height[c + corners] + height[c + corners + 1]) / 4 + LIFT;
    const a = positions.length / 3;
    for (const [px, pz] of [[cx, cz], [cx + 1, cz], [cx, cz + 1], [cx + 1, cz + 1]]) positions.push(px * cell, y, pz * cell);
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  if (index.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// MeshStandardMaterial that adds up two scrolling samples of its normal map.
function waterMaterial(normalMap, environment, drift) {
  const material = new THREE.MeshStandardMaterial({
    color: COLOR,
    roughness: ROUGHNESS,
    metalness: 0,
    transparent: true,
    opacity: OPACITY,
    normalMap,
    normalScale: new THREE.Vector2(WAVE_STRENGTH, WAVE_STRENGTH),
    // Its own envMap reflects the sky at full strength, not at the scene's dimmed one.
    envMap: environment,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.drift = { value: drift[0] };
    shader.uniforms.fineDrift = { value: drift[1] };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 drift;\nuniform vec2 fineDrift;')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = texture2D(normalMap, vNormalMapUv + drift).xyz
          + texture2D(normalMap, vNormalMapUv * ${FINE} + fineDrift).xyz - 1.0;
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);`);
  };
  return material;
}

// The water surface over the grid's water and shallow cells; `ice` is a still pale
// surface over ice cells (null if none). `textures` is what loadAssets
// resolved to and `sky` what makeSky returned. `mesh` is null on a map with no water.
// `update(time)` moves the ripples to where they are at `time` seconds.
export function makeWater(grid, textures, sky) {
  const geometry = surface(grid);
  const iceGeometry = iceSurface(grid);
  const ice = iceGeometry
    ? new THREE.Mesh(iceGeometry, new THREE.MeshStandardMaterial({
      color: 0xcfe6ee, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.9, envMap: sky.environment,
    }))
    : null;
  if (!geometry) return { mesh: null, ice, update() {} };

  const normalMap = textures['textures/waternormals.jpg'];
  normalMap.anisotropy = 8;
  const drift = DRIFT.map(() => new THREE.Vector2());
  const mesh = new THREE.Mesh(geometry, waterMaterial(normalMap, sky.environment, drift));

  const update = (time) => {
    // The texture repeats, so only the fraction matters; it stays precise over long runs.
    drift.forEach((offset, i) => offset.set((DRIFT[i].x * time) % 1, (DRIFT[i].y * time) % 1));
  };
  return { mesh, ice, update };
}
