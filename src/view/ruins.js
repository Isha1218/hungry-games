import * as THREE from 'three';
import { PROP, COVER, SIZE, heightAt, TERRAIN } from '../sim/grid.js';

const CELL = 2;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const blocked = (grid, cx, cz) =>
  cx < 0 || cz < 0 || cx >= SIZE || cz >= SIZE || grid.tree[cz * SIZE + cx] === 1;
const hash = (cx, cz) => {
  let h = Math.imul(cx * 73856093 ^ cz * 19349663, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};

// Pure. Wall stones for every wall cell, and for every cave cell the blocked
// neighbour cells that form its cliff, plus its open direction.
export function ruinSpots(grid) {
  const walls = [];
  const caves = [];
  for (let cz = 0; cz < SIZE; cz++) {
    for (let cx = 0; cx < SIZE; cx++) {
      const i = cz * SIZE + cx;
      const x = (cx + 0.5) * CELL;
      const z = (cz + 0.5) * CELL;
      if (grid.prop[i] === PROP.wall) {
        // Broken walls: height varies per cell from a hash.
        walls.push({ x, z, cx, cz, height: 1.2 + hash(cx, cz) * 2.3 });
      } else if (grid.cover[i] === COVER.cave) {
        const sides = NEIGHBOURS.filter(([dx, dz]) => blocked(grid, cx + dx, cz + dz));
        const open = NEIGHBOURS.find(([dx, dz]) => !blocked(grid, cx + dx, cz + dz)) ?? null;
        caves.push({
          x, z, cx, cz,
          cliffs: sides.map(([dx, dz]) => ({ x: x + dx * CELL, z: z + dz * CELL })),
          open: open && { dx: open[0], dz: open[1] },
        });
      }
    }
  }
  return { walls, caves };
}

function textured(textures, name, repeat) {
  const [map, normalMap, roughnessMap] = ['Color', 'NormalGL', 'Roughness'].map((kind) => {
    const t = textures[`textures/${name}/${name}_1K-JPG_${kind}.jpg`].clone();
    t.repeat.set(repeat, repeat);
    t.needsUpdate = true;
    return t;
  });
  return new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, roughness: 1 });
}

function instanced(geometry, material, matrices) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function box(grid, x, z, w, h, d, yaw, below = 0.5) {
  const y = heightAt(grid, x, z) - below;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y + (h + below) / 2, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
    new THREE.Vector3(w, h + below, d),
  );
}

// Broken Tiles130 walls and Rock030 cliffs around cave cells, drawn over the
// blocked cells the sim already has. Returns `{group, spots}`.
export function makeRuins(grid, assets) {
  const spots = ruinSpots(grid);
  const group = new THREE.Group();
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const { textures } = assets;

  if (spots.walls.length) {
    const m = spots.walls.map((w) =>
      box(grid, w.x, w.z, CELL * 0.95, w.height, CELL * 0.9, Math.floor(hash(w.cz, w.cx) * 4) * 0.05 - 0.05),
    );
    group.add(instanced(unit, textured(textures, 'Tiles130', 1), m));
  }
  if (spots.caves.length) {
    const cliffs = [];
    const lintels = [];
    for (const c of spots.caves) {
      for (const s of c.cliffs) {
        cliffs.push(box(grid, s.x, s.z, CELL * 1.1, 3.6 + hash(c.cx, c.cz), CELL * 1.1, hash(c.cz, c.cx) * 0.4, 1));
      }
      // Roof slab over the cave cell leaves a 1.8 m opening beneath.
      const y = heightAt(grid, c.x, c.z) + 1.8;
      lintels.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(c.x, y + 0.6, c.z),
          new THREE.Quaternion(),
          new THREE.Vector3(CELL * 1.05, 1.2, CELL * 1.05),
        ),
      );
    }
    const rock = textured(textures, 'Rock030', 1);
    group.add(instanced(unit, rock, cliffs), instanced(unit, rock, lintels));
  }
  return { group, spots };
}
