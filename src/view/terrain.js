import * as THREE from 'three';
import { TERRAIN, heightAt } from '../sim/grid.js';

const COLORS = {
  [TERRAIN.open]: 0xc2a86b,
  [TERRAIN.forest]: 0x3f6b35,
  [TERRAIN.water]: 0x2f7fc1,
  [TERRAIN.grass]: 0x9ccc3c,
};
const ITEM_COLORS = { food: 0xff8c1a, medicine: 0xf4f4f4 };
const TUFTS_PER_CELL = 4;
const MARKER_COLOR = 0xffc93c;

const lambert = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });

// Two flat-colored triangles per cell, over the grid's corner heights.
export function makeTerrain(grid) {
  const { size, cell, terrain, height } = grid;
  const positions = [];
  const colors = [];
  const color = new THREE.Color();
  for (let cz = 0; cz < size; cz++) {
    for (let cx = 0; cx < size; cx++) {
      const corner = (dx, dz) =>
        [(cx + dx) * cell, height[(cz + dz) * (size + 1) + cx + dx], (cz + dz) * cell];
      const a = corner(0, 0);
      const b = corner(1, 0);
      const c = corner(0, 1);
      const d = corner(1, 1);
      positions.push(...a, ...c, ...b, ...b, ...c, ...d);
      color.setHex(COLORS[terrain[cz * size + cx]]);
      for (let v = 0; v < 6; v++) colors.push(color.r, color.g, color.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}

// One instance of `geometry` standing on the ground at each [x, z], raised by `lift`.
function standing(grid, geometry, color, spots, lift) {
  const mesh = new THREE.InstancedMesh(geometry, lambert(color), spots.length);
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

// A ring on the ground and four posts around the flat center. Nothing stands in the middle.
export function makeStockpileMarker(grid) {
  const mid = (grid.size * grid.cell) / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(6, 7, 24), lambert(MARKER_COLOR));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(mid, heightAt(grid, mid, mid) + 0.05, mid);
  const corners = [[-7, -7], [7, -7], [-7, 7], [7, 7]].map(([dx, dz]) => [mid + dx, mid + dz]);
  const posts = standing(grid, new THREE.BoxGeometry(0.4, 4, 0.4), MARKER_COLOR, corners, 2);
  return new THREE.Group().add(ring, posts);
}

// `sync(items)` shows exactly the items still on the ground.
export function makeItems(grid, items) {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(0.6, 0.6, 0.6);
  const materials = Object.fromEntries(
    Object.entries(ITEM_COLORS).map(([kind, color]) => [kind, lambert(color)]),
  );
  const meshes = new Map();
  const sync = (current) => {
    const ids = new Set(current.map((item) => item.id));
    for (const [id, mesh] of meshes) {
      if (ids.has(id)) continue;
      group.remove(mesh);
      meshes.delete(id);
    }
    for (const { id, kind, x, z } of current) {
      if (meshes.has(id)) continue;
      const mesh = new THREE.Mesh(geometry, materials[kind]);
      mesh.position.set(x, heightAt(grid, x, z) + 0.3, z);
      meshes.set(id, mesh);
      group.add(mesh);
    }
  };
  sync(items);
  return { group, sync };
}
