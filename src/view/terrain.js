import * as THREE from 'three';
import { TERRAIN, ZONE } from '../sim/grid.js';
import { ZONE_COUNT, zoneWeights } from './zones.js';

const BED_DEPTH = 1.5; // m the lake bed sinks below the water surface
const SHALLOW_DEPTH = 0.4; // m a bed sinks where shallow cells are involved
const TILE = 6; // m covered by one repeat of a ground texture
const ANISOTROPY = 8;
const GRASS_TINT = 0xc9d1a8;
const SAND_TINT = '1.0, 0.82, 0.58';
// The roughness maps are glossy enough to glare white toward the sun, so they
// only vary the top of the range.
const MIN_ROUGHNESS = 0.75;
// Slopes in degrees over which the ground turns to rock; it leads from about 33°.
const ROCK_FROM = 20;
const ROCK_FULL = 45;
// Channels of the splat weights, in order. The last is spare.
export const CHANNELS = 8;
const [GRASS, DIRT, ROCK, SNOW, SAND, MUD, RED] = [0, 1, 2, 3, 4, 5, 6];
// Ground of each zone on level, plain terrain, as [channel, share] pairs.
const ZONE_GROUND = {
  [ZONE.meadow]: [[GRASS, 1]],
  [ZONE.pine]: [[GRASS, 0.4], [DIRT, 0.6]],
  [ZONE.snow]: [[SNOW, 1]],
  [ZONE.desert]: [[SAND, 1]],
  [ZONE.marsh]: [[MUD, 0.8], [GRASS, 0.2]],
  [ZONE.ruins]: [[ROCK, 0.5], [DIRT, 0.5]],
};
// The ambientCG sets, in the order of the splat channels (the spare has none).
const LAYERS = ['Grass004', 'Ground037', 'Rock030', 'Snow010A', 'Ground080', 'Ground109', 'Rock029'];
// Normal maps are sampled for the first LAYERS only, and roughness comes from
// grass alone, to stay within the 16 texture units a fragment shader may count on.
const DETAIL_LAYERS = 4;

// The indices of the cells that share corner (ix, iz): four, or fewer at the arena edge.
function cellsAround({ size }, ix, iz) {
  const cells = [];
  for (let cz = Math.max(iz - 1, 0); cz <= Math.min(iz, size - 1); cz++) {
    for (let cx = Math.max(ix - 1, 0); cx <= Math.min(ix, size - 1); cx++) cells.push(cz * size + cx);
  }
  return cells;
}

// Corner heights as drawn: sunk where every surrounding cell is water, so shores
// and all dry ground still match heightAt.
export function bedHeights(grid) {
  const corners = grid.size + 1;
  return Float32Array.from(grid.height, (h, i) => {
    const cells = cellsAround(grid, i % corners, Math.floor(i / corners));
    if (cells.every((c) => grid.terrain[c] === TERRAIN.water)) return h - BED_DEPTH;
    const wet = (c) => grid.terrain[c] === TERRAIN.water || grid.terrain[c] === TERRAIN.shallow;
    return cells.every(wet) ? h - SHALLOW_DEPTH : h;
  });
}

// Ground blend amounts (see CHANNELS) for each corner, summing to 1. Zones
// blend over the band zoneWeights gives; terrain type and slope adjust them.
export function splatWeights(grid) {
  const { size, cell, terrain } = grid;
  const corners = size + 1;
  const height = bedHeights(grid);
  const zw = zoneWeights(grid);
  const weights = new Float32Array(corners * corners * CHANNELS);
  // Rise per meter along one axis, from the corners on either side.
  const gradient = (i, at, stride) => {
    const lo = at > 0 ? 1 : 0;
    const hi = at < size ? 1 : 0;
    return (height[i + hi * stride] - height[i - lo * stride]) / ((lo + hi) * cell);
  };
  const base = new Float32Array(CHANNELS);
  for (let iz = 0; iz < corners; iz++) {
    for (let ix = 0; ix < corners; ix++) {
      const i = iz * corners + ix;
      const z = (k) => zw[i * ZONE_COUNT + k];
      const slope = THREE.MathUtils.radToDeg(Math.atan(Math.hypot(gradient(i, ix, 1), gradient(i, iz, corners))));
      const rock = THREE.MathUtils.smoothstep(slope, ROCK_FROM, ROCK_FULL);
      // The zone ground at this corner, shared by all its cells.
      const zoneGround = new Float32Array(CHANNELS);
      for (let k = 0; k < ZONE_COUNT; k++) for (const [c, share] of ZONE_GROUND[k]) zoneGround[c] += z(k) * share;
      const cells = cellsAround(grid, ix, iz);
      for (const c of cells) {
        base.fill(0);
        switch (terrain[c]) {
          case TERRAIN.forest:
            for (let k = 0; k < CHANNELS; k++) base[k] = zoneGround[k] * (0.2 + 0.8 * z(ZONE.snow));
            base[DIRT] += 0.8 * (1 - z(ZONE.snow));
            break;
          case TERRAIN.water:
          case TERRAIN.shallow:
            base[DIRT] = 1 - z(ZONE.marsh);
            base[MUD] = z(ZONE.marsh);
            break;
          case TERRAIN.ice:
            base[SNOW] = 1;
            break;
          case TERRAIN.bridge:
            base[GRASS] = 0.2;
            base[DIRT] = 0.8;
            break;
          default:
            base.set(zoneGround);
        }
        for (let k = 0; k < CHANNELS; k++) weights[i * CHANNELS + k] += (base[k] * (1 - rock)) / cells.length;
      }
      // Steep ground is rock; in the desert it is red rock.
      weights[i * CHANNELS + ROCK] += rock * (1 - z(ZONE.desert));
      weights[i * CHANNELS + RED] += rock * z(ZONE.desert);
    }
  }
  return weights;
}

// MeshStandardMaterial that blends the texture sets by the `splat` (channels
// 0-3) and `splat2` (channels 4-7) attributes. The grass set uses the material's
// own map slots; the rest are extra uniforms.
function splatMaterial(textures) {
  const layers = LAYERS.map((name, n) => {
    const [map, normal, roughness] = ['Color', 'NormalGL', 'Roughness'].map((kind) => {
      const texture = textures[`textures/${name}/${name}_1K-JPG_${kind}.jpg`];
      texture.anisotropy = ANISOTROPY;
      return texture;
    });
    return n < DETAIL_LAYERS ? { map, normal, roughness } : { map };
  });
  const material = new THREE.MeshStandardMaterial({
    map: layers[0].map,
    normalMap: layers[0].normal,
    roughnessMap: layers[0].roughness,
  });
  const uniforms = { grassTint: { value: new THREE.Color(GRASS_TINT) } };
  layers.forEach((layer, n) => {
    if (n === 0) return;
    uniforms[`map${n}`] = { value: layer.map };
    if (layer.normal) uniforms[`normalMap${n}`] = { value: layer.normal };
  });
  const w = (n) => `splatW[${n}]`;
  const blend = (prefix, first, uv, swizzle) =>
    '(' +
    Array.from({ length: first }, (_, n) => `texture2D(${n === 0 ? prefix : prefix + n}, ${uv}).${swizzle} * ${w(n)}`).join(' + ') +
    ')';
  const colour = LAYERS.map((_, n) => {
    const tex = `texture2D(${n === 0 ? 'map' : 'map' + n}, vMapUv).rgb`;
    if (n === 0) return `${tex} * grassTint * ${w(0)}`;
    // Sand reads grey-white under the bright desert sun without a warm tint.
    if (LAYERS[n] === 'Ground080') return `${tex} * vec3(${SAND_TINT}) * ${w(n)}`;
    return `${tex} * ${w(n)}`;
  }).join('\n          + ');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat;\nattribute vec4 splat2;\nvarying vec4 vSplat;\nvarying vec4 vSplat2;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;\nvSplat2 = splat2;');
    const declarations = Object.entries(uniforms)
      .map(([name]) => `uniform ${name === 'grassTint' ? 'vec3' : 'sampler2D'} ${name};`)
      .join('\n');
    // Channels without a normal map (sand, mud, red rock) get a flat normal.
    const detailNorm = `(${w(0)} + ${w(1)} + ${w(2)} + ${w(3)})`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${declarations}\nvarying vec4 vSplat;\nvarying vec4 vSplat2;`)
      .replace('#include <map_fragment>', `
        float splatW[8];
        {
          float total = dot(vSplat, vec4(1.0)) + dot(vSplat2, vec4(1.0));
          splatW[0] = vSplat.x / total; splatW[1] = vSplat.y / total;
          splatW[2] = vSplat.z / total; splatW[3] = vSplat.w / total;
          splatW[4] = vSplat2.x / total; splatW[5] = vSplat2.y / total;
          splatW[6] = vSplat2.z / total; splatW[7] = vSplat2.w / total;
        }
        diffuseColor.rgb *= ${colour};`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness * mix(${MIN_ROUGHNESS}, 1.0,
          texture2D(roughnessMap, vRoughnessMapUv).g);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = (${blend('normalMap', DETAIL_LAYERS, 'vNormalMapUv', 'xyz')}
          + (1.0 - ${detailNorm}) * vec3(0.5, 0.5, 1.0)) * 2.0 - 1.0;
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);`);
  };
  return material;
}

// A smooth, textured surface with one vertex on each grid corner.
// `textures` is what loadAssets resolved to.
export function makeTerrain(grid, textures) {
  const { size, cell } = grid;
  const corners = size + 1;
  const height = bedHeights(grid);
  const positions = new Float32Array(corners * corners * 3);
  const uvs = new Float32Array(corners * corners * 2);
  for (let i = 0; i < corners * corners; i++) {
    const x = (i % corners) * cell;
    const z = Math.floor(i / corners) * cell;
    positions.set([x, height[i], z], i * 3);
    uvs.set([x / TILE, z / TILE], i * 2);
  }
  const index = [];
  for (let cz = 0; cz < size; cz++) {
    for (let cx = 0; cx < size; cx++) {
      const a = cz * corners + cx;
      const b = a + 1;
      const c = a + corners;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const splat = splatWeights(grid);
  const a = new Float32Array(corners * corners * 4);
  const b = new Float32Array(corners * corners * 4);
  for (let i = 0; i < corners * corners; i++) {
    a.set(splat.subarray(i * CHANNELS, i * CHANNELS + 4), i * 4);
    b.set(splat.subarray(i * CHANNELS + 4, i * CHANNELS + 8), i * 4);
  }
  geometry.setAttribute('splat', new THREE.BufferAttribute(a, 4));
  geometry.setAttribute('splat2', new THREE.BufferAttribute(b, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, splatMaterial(textures));
}
