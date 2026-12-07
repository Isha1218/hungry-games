// Instanced boulders and logs at tree bases, and ferns on the forest floor.
// None of them collide; boulders and logs sit on tree cells, which the sim blocks.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { TERRAIN, heightAt } from '../sim/grid.js';

const BOULDER_CHANCE = 0.1; // per tree cell
const LOG_CHANCE = 0.06; // per tree cell without a boulder
const FERN_CHANCE = 0.35; // per forest cell
const CHUNK = 32; // m on a side; each chunk is culled as one

// `offset` is how far in m a spot may be from its cell's centre, each way. The
// log model is 4 m long, so it is scaled down to about fit a cell. `triangles`
// is what the mesh is simplified to; the scans have tens of thousands. `range` is
// how far away in m it is still drawn.
export const DECOR = {
  boulder: { model: 'boulder_01', offset: 0.35, scale: [0.6, 1], sink: 0.08, triangles: 800, range: 130, cast: true },
  log: { model: 'dead_tree_trunk_02', offset: 0.15, scale: [0.4, 0.5], sink: 0.04, triangles: 900, range: 130, cast: true },
  // The file holds four ferns.
  fern: { model: 'fern_02', offset: 1, scale: [0.9, 1.5], sink: 0, variants: 4, range: 45, cast: false },
};

// Decoration as {kind, x, z, variant, yaw, scale}, in cell order.
export function decorSpots(grid, rng) {
  const { size, cell, terrain, tree } = grid;
  const spots = [];
  const add = (kind, i) => {
    const { offset, scale: [min, max], variants = 1 } = DECOR[kind];
    spots.push({
      kind,
      x: ((i % size) + 0.5) * cell + (rng() * 2 - 1) * offset,
      z: (Math.floor(i / size) + 0.5) * cell + (rng() * 2 - 1) * offset,
      variant: Math.floor(rng() * variants),
      yaw: rng() * Math.PI * 2,
      scale: min + rng() * (max - min),
    });
  };
  for (let i = 0; i < size * size; i++) {
    if (tree[i] === 1 && (!grid.prop || grid.prop[i] <= 2)) {
      if (rng() < BOULDER_CHANCE) add('boulder', i);
      else if (rng() < LOG_CHANCE) add('log', i);
    }
    if (terrain[i] === TERRAIN.forest && rng() < FERN_CHANCE) add('fern', i);
  }
  return spots;
}

// The fern texture ships without its cut-out, and the meshes are only the outline
// of each frond. These are the stems in the 1024 px texture, tip first, with the
// longest leaflet's length.
const TEXTURE_SIZE = 1024;
const FRONDS = [
  { half: 70, stem: [[182, 115], [188, 300], [183, 500], [172, 700], [162, 850], [172, 960]] },
  { half: 62, stem: [[381, 30], [405, 220], [407, 330], [397, 600], [388, 770]] },
  { half: 55, stem: [[619, 30], [611, 150], [616, 300], [612, 400], [618, 485]] },
  { half: 55, stem: [[588, 522], [581, 650], [585, 800], [581, 900], [592, 990]] },
  { half: 62, stem: [[797, 115], [812, 260], [808, 420], [792, 650], [787, 780], [815, 915]] },
];
const MASK_SIZE = 512;
const STEM_HALF = 4;
const LEAFLET = 22; // texture px from one leaflet to the next
const TIP_SHARE = 0.4; // of a frond over which the leaflets shorten toward the tip

// Whether the texture pixel (x, y) is on a frond's stem or leaflets.
function onFrond(x, y) {
  return FRONDS.some(({ half, stem }) => {
    const top = stem[0][1];
    const bottom = stem.at(-1)[1];
    if (y < top || y > bottom) return false;
    const next = stem.findIndex(([, sy]) => sy >= y) || 1;
    const [x0, y0] = stem[next - 1];
    const [x1, y1] = stem[next];
    const dx = Math.abs(x - (x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)));
    if (dx <= STEM_HALF) return true;
    const length = half * Math.min(1, 0.15 + (y - top) / ((bottom - top) * TIP_SHARE));
    // Each leaflet is rounded, with a gap before the next.
    const across = (((y / LEAFLET) % 1) - 0.5) / 0.42;
    return dx <= length * Math.sqrt(Math.max(0, 1 - across * across));
  });
}

// An alphaMap that cuts the leaflets out of the fern texture.
export function fernMask() {
  const data = new Uint8Array(MASK_SIZE * MASK_SIZE * 4);
  const step = TEXTURE_SIZE / MASK_SIZE;
  for (let row = 0; row < MASK_SIZE; row++) {
    for (let column = 0; column < MASK_SIZE; column++) {
      const value = onFrond((column + 0.5) * step, (row + 0.5) * step) ? 255 : 0;
      data.fill(value, (row * MASK_SIZE + column) * 4, (row * MASK_SIZE + column) * 4 + 4);
    }
  }
  // Rows run down the image like the glTF's own textures, so neither is flipped.
  const texture = new THREE.DataTexture(data, MASK_SIZE, MASK_SIZE);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// A copy of `geometry` with about `triangles` triangles and only the vertices they use.
export function simplified(geometry, triangles) {
  const { position } = geometry.attributes;
  const positions = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    positions.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  }
  // Permissive lets the mesh collapse across texture seams; without it the
  // boulder barely shrinks.
  const [index] = MeshoptSimplifier.simplify(
    Uint32Array.from(geometry.index.array),
    positions,
    3,
    triangles * 3,
    1,
    ['Permissive'],
  );
  const kept = new Map(); // old vertex -> new
  const remapped = Array.from(index, (v) => {
    if (!kept.has(v)) kept.set(v, kept.size);
    return kept.get(v);
  });
  const result = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { itemSize } = attribute;
    const values = new Float32Array(kept.size * itemSize);
    for (const [from, to] of kept) {
      for (let c = 0; c < itemSize; c++) values[to * itemSize + c] = attribute.getComponent(from, c);
    }
    result.setAttribute(name, new THREE.BufferAttribute(values, itemSize));
  }
  result.setIndex(remapped);
  return result;
}

// The {geometry, material} of each variant of one kind.
function variantsOf(kind, assets) {
  const { model, triangles } = DECOR[kind];
  const meshes = [];
  assets.gltf[`nature/${model}/${model}_1k.gltf`].scene.traverse((o) => o.isMesh && meshes.push(o));
  // Each mesh sits at its own origin; the file's node offsets only lay them side by side.
  return meshes.map(({ geometry, material }) => {
    if (kind !== 'fern') return { geometry: simplified(geometry, triangles), material };
    const cut = material.clone();
    cut.alphaMap = fernMask();
    cut.alphaTest = 0.5;
    cut.transparent = false;
    return { geometry, material: cut };
  });
}

// Stands a model on the ground at its spot, leaning with the slope.
function placement(grid, { kind, x, z, yaw, scale }) {
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3(
    heightAt(grid, x - 0.5, z) - heightAt(grid, x + 0.5, z),
    1,
    heightAt(grid, x, z - 0.5) - heightAt(grid, x, z + 0.5),
  ).normalize();
  const rotation = new THREE.Quaternion()
    .setFromUnitVectors(up, normal)
    .multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, heightAt(grid, x, z) - DECOR[kind].sink, z),
    rotation,
    new THREE.Vector3().setScalar(scale),
  );
}

// `group` holds one instanced mesh per chunk, kind and variant; `update(camPos)`
// hides those out of range. `assets` is what loadAssets resolved to.
export async function makeDecor(grid, assets, rng) {
  await MeshoptSimplifier.ready;
  const batches = new Map();
  for (const spot of decorSpots(grid, rng)) {
    const cx = Math.floor(spot.x / CHUNK);
    const cz = Math.floor(spot.z / CHUNK);
    const key = `${spot.kind} ${spot.variant} ${cx} ${cz}`;
    if (!batches.has(key)) batches.set(key, { kind: spot.kind, variant: spot.variant, cx, cz, spots: [] });
    batches.get(key).spots.push(spot);
  }

  const parts = {};
  const group = new THREE.Group();
  for (const { kind, variant, cx, cz, spots } of batches.values()) {
    parts[kind] ??= variantsOf(kind, assets);
    const { geometry, material } = parts[kind][variant];
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    mesh.userData = { kind, variant, x: cx * CHUNK, z: cz * CHUNK };
    spots.forEach((spot, i) => mesh.setMatrixAt(i, placement(grid, spot)));
    mesh.castShadow = DECOR[kind].cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const update = (camPos) => {
    for (const mesh of group.children) {
      const { kind, x, z } = mesh.userData;
      // Horizontal distance to the nearest point of the chunk.
      const dx = Math.max(x - camPos.x, camPos.x - x - CHUNK, 0);
      const dz = Math.max(z - camPos.z, camPos.z - z - CHUNK, 0);
      mesh.visible = Math.hypot(dx, dz) <= DECOR[kind].range;
    }
  };

  return { group, update };
}
