import * as THREE from 'three';
import { TERRAIN, heightAt } from '../sim/grid.js';

const BED_DEPTH = 1.5; // m the lake bed sinks below the water surface
const TILE = 6; // m covered by one repeat of a ground texture
const ANISOTROPY = 8;
const GRASS_TINT = 0xc9d1a8;
// The roughness maps are glossy enough to glare white toward the sun, so they
// only vary the top of the range.
const MIN_ROUGHNESS = 0.75;
// Slopes in degrees over which the ground turns to rock; it leads from about 33°.
const ROCK_FROM = 20;
const ROCK_FULL = 45;
// [grass, dirt] share of each terrain type on level ground.
const GROUND = {
  [TERRAIN.open]: [1, 0],
  [TERRAIN.forest]: [0.2, 0.8],
  [TERRAIN.water]: [0, 1],
  [TERRAIN.grass]: [1, 0],
};
// The ambientCG sets, in the order of the splat weights.
const LAYERS = ['Grass004', 'Ground037', 'Rock030'];

const TUFTS_PER_CELL = 4;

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
    return cells.every((c) => grid.terrain[c] === TERRAIN.water) ? h - BED_DEPTH : h;
  });
}

// [grass, dirt, rock] blend amounts for each corner, summing to 1.
export function splatWeights(grid) {
  const { size, cell, terrain } = grid;
  const corners = size + 1;
  const height = bedHeights(grid);
  const weights = new Float32Array(corners * corners * 3);
  // Rise per meter along one axis, from the corners on either side.
  const gradient = (i, at, stride) => {
    const lo = at > 0 ? 1 : 0;
    const hi = at < size ? 1 : 0;
    return (height[i + hi * stride] - height[i - lo * stride]) / ((lo + hi) * cell);
  };
  for (let iz = 0; iz < corners; iz++) {
    for (let ix = 0; ix < corners; ix++) {
      const i = iz * corners + ix;
      const slope = THREE.MathUtils.radToDeg(Math.atan(Math.hypot(gradient(i, ix, 1), gradient(i, iz, corners))));
      const rock = THREE.MathUtils.smoothstep(slope, ROCK_FROM, ROCK_FULL);
      const cells = cellsAround(grid, ix, iz);
      for (const c of cells) {
        const [grass, dirt] = GROUND[terrain[c]];
        weights[i * 3] += (grass * (1 - rock)) / cells.length;
        weights[i * 3 + 1] += (dirt * (1 - rock)) / cells.length;
      }
      weights[i * 3 + 2] = rock;
    }
  }
  return weights;
}

// MeshStandardMaterial that blends the three texture sets by the `splat` attribute.
// The grass set uses the material's own map slots; dirt and rock are extra uniforms.
function splatMaterial(textures) {
  const [grass, dirt, rock] = LAYERS.map((name) => {
    const [map, normal, roughness] = ['Color', 'NormalGL', 'Roughness'].map((kind) => {
      const texture = textures[`textures/${name}/${name}_1K-JPG_${kind}.jpg`];
      texture.anisotropy = ANISOTROPY;
      return texture;
    });
    return { map, normal, roughness };
  });
  const material = new THREE.MeshStandardMaterial({
    map: grass.map,
    normalMap: grass.normal,
    roughnessMap: grass.roughness,
  });
  const uniforms = {
    grassTint: { value: new THREE.Color(GRASS_TINT) },
    dirtMap: { value: dirt.map },
    dirtNormalMap: { value: dirt.normal },
    dirtRoughnessMap: { value: dirt.roughness },
    rockMap: { value: rock.map },
    rockNormalMap: { value: rock.normal },
    rockRoughnessMap: { value: rock.roughness },
  };
  // Every set is sampled at the same uv, so the grass set's varyings serve all three.
  const blend = (a, b, c, uv, swizzle) =>
    `(texture2D(${a}, ${uv}).${swizzle} * splatW.x
      + texture2D(${b}, ${uv}).${swizzle} * splatW.y
      + texture2D(${c}, ${uv}).${swizzle} * splatW.z)`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 splat;\nvarying vec3 vSplat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;');
    const declarations = Object.keys(uniforms)
      .map((name) => `uniform ${name === 'grassTint' ? 'vec3' : 'sampler2D'} ${name};`)
      .join('\n');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${declarations}\nvarying vec3 vSplat;`)
      .replace('#include <map_fragment>', `
        vec3 splatW = vSplat / (vSplat.x + vSplat.y + vSplat.z);
        diffuseColor.rgb *= texture2D(map, vMapUv).rgb * grassTint * splatW.x
          + texture2D(dirtMap, vMapUv).rgb * splatW.y
          + texture2D(rockMap, vMapUv).rgb * splatW.z;`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness * mix(${MIN_ROUGHNESS}, 1.0,
          ${blend('roughnessMap', 'dirtRoughnessMap', 'rockRoughnessMap', 'vRoughnessMapUv', 'g')});`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = ${blend('normalMap', 'dirtNormalMap', 'rockNormalMap', 'vNormalMapUv', 'xyz')} * 2.0 - 1.0;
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
  geometry.setAttribute('splat', new THREE.BufferAttribute(splatWeights(grid), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, splatMaterial(textures));
}

// One instance of `geometry` standing on the ground at each [x, z], raised by `lift`.
function standing(grid, geometry, color, spots, lift) {
  const material = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const matrix = new THREE.Matrix4();
  spots.forEach(([x, z], i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(x, heightAt(grid, x, z) + lift, z));
  });
  return mesh;
}

function cellsWhere(grid, test) {
  const { size, cell } = grid;
  const cells = [];
  for (let i = 0; i < size * size; i++) {
    if (test(i)) cells.push([(i % size) * cell, Math.floor(i / size) * cell]);
  }
  return cells;
}

export function makeTrees(grid) {
  const half = grid.cell / 2;
  const spots = cellsWhere(grid, (i) => grid.tree[i] === 1).map(([x, z]) => [x + half, z + half]);
  return new THREE.Group().add(
    standing(grid, new THREE.CylinderGeometry(0.2, 0.3, 2, 5), 0x6b4a2b, spots, 1),
    standing(grid, new THREE.ConeGeometry(1.3, 3.5, 6), 0x2a5225, spots, 3.5),
  );
}

export function makeGrass(grid) {
  const spots = [];
  for (const [x, z] of cellsWhere(grid, (i) => grid.terrain[i] === TERRAIN.grass)) {
    for (let n = 0; n < TUFTS_PER_CELL; n++) {
      // Two by two in the cell, nudged so the rows are less obvious.
      const nudge = ((x * 7 + z * 13 + n * 5) % 11) / 22 - 0.25;
      spots.push([
        x + grid.cell * (0.25 + 0.5 * (n % 2)) + nudge,
        z + grid.cell * (0.25 + 0.5 * Math.floor(n / 2)) - nudge,
      ]);
    }
  }
  return standing(grid, new THREE.ConeGeometry(0.2, 1, 3), 0x86b82e, spots, 0.5);
}
