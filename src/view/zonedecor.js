// Plants and rocks that mark the zones: cacti and reeds built in code, and scanned
// quiver trees, dead trees, stumps, branches, shrubs and rocks. All are instanced and
// culled by 32 m chunk. None of them add collision; the sim's `prop` and `tree` do.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { PROP, ZONE, TERRAIN, heightAt } from '../sim/grid.js';
import { simplified } from './decor.js';

const CHUNK = 32;
const STUMP_CHANCE = 0.012; // per open snow or marsh cell
const BRANCH_CHANCE = 0.015;
const REEDS_PER_CELL = 3;

// `models` are Poly Haven names, one per variant. `triangles` is the budget per mesh
// of a model. `scale` is a range, `sink` is m below the ground and `range` is the
// distance in m beyond which a chunk is hidden. `upright` is a height in m that a
// model is stood up to.
export const ZONEDECOR = {
  cactus: { scale: [0.9, 1.5], sink: 0.05, range: 140, cast: true },
  reed: { scale: [0.8, 1.4], sink: 0, range: 70, cast: false },
  quiver: { models: ['quiver_tree_02'], triangles: 1500, scale: [0.8, 1.2], sink: 0.1, range: 160, cast: true },
  deadTree: { models: ['dead_tree_trunk_02'], triangles: 900, scale: [0.8, 1.2], sink: 0.1, range: 130, cast: true, upright: 5 },
  shrub: { models: ['shrub_02', 'shrub_03', 'shrub_04'], triangles: 500, scale: [0.8, 1.3], sink: 0.05, range: 90, cast: false },
  rock: { models: ['rock_07', 'rock_09'], triangles: 600, scale: [0.9, 1.5], sink: 0.15, range: 130, cast: true },
  stump: { models: ['tree_stump_01'], triangles: 500, scale: [0.8, 1.2], sink: 0.05, range: 90, cast: false },
  branch: { models: ['dry_branches_medium_01'], triangles: 500, scale: [0.8, 1.3], sink: 0, range: 70, cast: false },
};

// The kind each prop gets.
const BY_PROP = {
  [PROP.cactus]: 'cactus',
  [PROP.quiver]: 'quiver',
  [PROP.deadTree]: 'deadTree',
  [PROP.bush]: 'shrub',
  [PROP.reed]: 'reed',
  [PROP.rock]: 'rock',
};

// Plants as {kind, x, z, variant, yaw, scale}, in cell order. Each follows the
// grid's `prop`, so cacti sit only in the desert and reeds only in the marsh.
export function zoneSpots(grid, rng) {
  const { size, cell, terrain, prop, zone, tree } = grid;
  const spots = [];
  if (!prop) return spots;
  const add = (kind, i, offset) => {
    const { models = [0], scale: [min, max] } = ZONEDECOR[kind];
    spots.push({
      kind,
      x: ((i % size) + 0.5) * cell + (rng() * 2 - 1) * offset,
      z: (Math.floor(i / size) + 0.5) * cell + (rng() * 2 - 1) * offset,
      variant: Math.floor(rng() * models.length),
      yaw: rng() * Math.PI * 2,
      scale: min + rng() * (max - min),
    });
  };
  for (let i = 0; i < size * size; i++) {
    const kind = BY_PROP[prop[i]];
    if (kind === 'reed') {
      for (let k = 0; k < REEDS_PER_CELL; k++) add(kind, i, 0.8);
    } else if (kind) {
      add(kind, i, kind === 'shrub' ? 0.5 : 0.3);
    } else if (
      prop[i] === PROP.none &&
      !tree[i] &&
      (terrain[i] === TERRAIN.open || terrain[i] === TERRAIN.grass) &&
      (zone[i] === ZONE.snow || zone[i] === ZONE.marsh)
    ) {
      if (rng() < STUMP_CHANCE) add('stump', i, 0.6);
      else if (rng() < BRANCH_CHANCE) add('branch', i, 0.6);
    }
  }
  return spots;
}

// A cactus about 2 m tall: a ribbed trunk with two upturned arms, each part capped by a dome.
export function cactusGeometry() {
  const RIBS = 10;
  // A ribbed upright column from (x, y0, z) to height h, radius r, with a domed top.
  const column = (r, h, x, y0) => {
    const body = new THREE.CylinderGeometry(r, r * 1.05, h, RIBS * 2, 4, true);
    const cap = new THREE.SphereGeometry(r, RIBS * 2, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.translate(0, h / 2, 0);
    const g = mergeGeometries([body.toNonIndexed(), cap.toNonIndexed()]);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + 0.09 * Math.cos(a * RIBS);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.translate(x, y0 + h / 2, 0);
    return g;
  };
  // A horizontal elbow from the trunk out to `side`, then an upright forearm.
  const arm = (side, y, reach, up) => {
    const elbow = new THREE.CylinderGeometry(0.13, 0.13, reach, RIBS * 2, 1, true).toNonIndexed();
    elbow.rotateZ(Math.PI / 2);
    elbow.translate(side * reach / 2, y, 0);
    const joint = new THREE.SphereGeometry(0.13, RIBS * 2, 6).toNonIndexed();
    joint.translate(side * reach, y, 0);
    return [elbow, joint, column(0.13, up, side * reach, y)];
  };
  const g = mergeGeometries([column(0.24, 1.8, 0, 0), ...arm(1, 0.8, 0.42, 0.6), ...arm(-1, 1.1, 0.36, 0.45)]);
  g.computeVertexNormals();
  return g;
}

// A tuft of five thin blades leaning outward, about 1.2 m tall.
export function reedGeometry() {
  const blades = [];
  for (let k = 0; k < 5; k++) {
    const g = new THREE.ConeGeometry(0.04, 1.2, 4, 1, true);
    g.translate(0, 0.6, 0);
    g.rotateZ(0.12 + (k % 2) * 0.1);
    g.rotateY((k / 5) * Math.PI * 2);
    blades.push(g);
  }
  return mergeGeometries(blades);
}

// Rotates a geometry's longest axis to Y, stands it on y = 0 centred on x and z,
// and scales it to `height`.
function standUp(geometry, height) {
  const g = geometry.clone();
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3());
  if (size.x >= size.y && size.x >= size.z) g.rotateZ(Math.PI / 2);
  else if (size.z >= size.y && size.z >= size.x) g.rotateX(Math.PI / 2);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  g.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
  g.scale(height / (max.y - min.y), height / (max.y - min.y), height / (max.y - min.y));
  return g;
}

// Each kind's variants as lists of {geometry, material}.
function variantsOf(kind, assets) {
  if (kind === 'cactus') {
    const material = new THREE.MeshStandardMaterial({ color: 0x2c5226, roughness: 0.85 });
    return [[{ geometry: cactusGeometry(), material }]];
  }
  if (kind === 'reed') {
    const material = new THREE.MeshLambertMaterial({ color: 0x8c9b4e, side: THREE.DoubleSide });
    return [[{ geometry: reedGeometry(), material }]];
  }
  const { models, triangles, upright } = ZONEDECOR[kind];
  return models.map((model) => {
    const meshes = [];
    assets.gltf[`nature/${model}/${model}_1k.gltf`].scene.traverse((o) => o.isMesh && meshes.push(o));
    return meshes.map(({ geometry, material }) => {
      const small = geometry.index ? simplified(geometry, triangles) : geometry;
      return { geometry: upright ? standUp(small, upright) : small, material };
    });
  });
}

// Stands a model on the ground at its spot. Low things lean with the slope.
function placement(grid, { kind, x, z, yaw, scale }) {
  const up = new THREE.Vector3(0, 1, 0);
  const lean = ['rock', 'stump', 'branch', 'shrub'].includes(kind);
  const normal = lean
    ? new THREE.Vector3(
        heightAt(grid, x - 0.5, z) - heightAt(grid, x + 0.5, z),
        1,
        heightAt(grid, x, z - 0.5) - heightAt(grid, x, z + 0.5),
      ).normalize()
    : up;
  const rotation = new THREE.Quaternion()
    .setFromUnitVectors(up, normal)
    .multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, heightAt(grid, x, z) - ZONEDECOR[kind].sink, z),
    rotation,
    new THREE.Vector3().setScalar(scale),
  );
}

// `group` holds one instanced mesh per chunk, kind, variant and part; `update(camPos)`
// hides chunks out of range. `assets` is what loadAssets resolved to.
export async function makeZoneDecor(grid, assets, rng) {
  await MeshoptSimplifier.ready;
  const batches = new Map();
  for (const spot of zoneSpots(grid, rng)) {
    const cx = Math.floor(spot.x / CHUNK);
    const cz = Math.floor(spot.z / CHUNK);
    const key = `${spot.kind} ${spot.variant} ${cx} ${cz}`;
    if (!batches.has(key)) batches.set(key, { kind: spot.kind, variant: spot.variant, cx, cz, spots: [] });
    batches.get(key).spots.push(spot);
  }

  const built = {};
  const group = new THREE.Group();
  for (const { kind, variant, cx, cz, spots } of batches.values()) {
    built[kind] ??= variantsOf(kind, assets);
    const matrices = spots.map((s) => placement(grid, s));
    for (const { geometry, material } of built[kind][variant]) {
      const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
      mesh.userData = { kind, variant, x: cx * CHUNK, z: cz * CHUNK };
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = ZONEDECOR[kind].cast;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  const update = (camPos) => {
    for (const mesh of group.children) {
      const { kind, x, z } = mesh.userData;
      const dx = Math.max(x - camPos.x, camPos.x - x - CHUNK, 0);
      const dz = Math.max(z - camPos.z, camPos.z - z - CHUNK, 0);
      mesh.visible = Math.hypot(dx, dz) <= ZONEDECOR[kind].range;
    }
  };

  return { group, update };
}
