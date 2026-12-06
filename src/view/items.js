import * as THREE from 'three';
import { heightAt } from '../sim/grid.js';

const ITEM_COLORS = { food: 0xff8c1a, medicine: 0xf4f4f4 };
const MARKER_COLOR = 0xffc93c;

const lambert = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });

// A ring on the ground and four posts around the flat center. Nothing stands in the middle.
export function makeStockpileMarker(grid) {
  const mid = (grid.size * grid.cell) / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(6, 7, 24), lambert(MARKER_COLOR));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(mid, heightAt(grid, mid, mid) + 0.05, mid);
  const group = new THREE.Group().add(ring);
  const geometry = new THREE.BoxGeometry(0.4, 4, 0.4);
  const material = lambert(MARKER_COLOR);
  for (const [dx, dz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) {
    const post = new THREE.Mesh(geometry, material);
    post.position.set(mid + dx, heightAt(grid, mid + dx, mid + dz) + 2, mid + dz);
    group.add(post);
  }
  return group;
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
