import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt } from '../sim/grid.js';

const MEDICAL_BOX = 'nature/medical_box/medical_box_1k.gltf';
// The ration pack's parts as [width, height, depth, x, y, z, color], with its base at y = 0.
const PACK_PARTS = [
  [0.42, 0.16, 0.3, 0, 0.08, 0, 0xa8845a], // paper wrap
  [0.2, 0.01, 0.18, 0.07, 0.165, 0, 0xd9741f], // label
  [0.03, 0.18, 0.32, -0.1, 0.09, 0, 0x4a3520], // twine across
  [0.44, 0.176, 0.025, 0, 0.088, 0, 0x4a3520], // twine along
];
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

// One mesh with a color per vertex, so each pack is a single draw call.
function makeRationPack() {
  const parts = PACK_PARTS.map(([width, height, depth, x, y, z, hex]) => {
    const part = new THREE.BoxGeometry(width, height, depth).translate(x, y, z);
    const color = new THREE.Color(hex);
    const colors = Array.from({ length: part.attributes.position.count }, () => color.toArray());
    return part.setAttribute('color', new THREE.Float32BufferAttribute(colors.flat(), 3));
  });
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  return new THREE.Mesh(mergeGeometries(parts), material);
}

// The upward normal of the ground around (x, z).
function groundNormal(grid, x, z) {
  const d = 0.25;
  return new THREE.Vector3(
    heightAt(grid, x - d, z) - heightAt(grid, x + d, z),
    2 * d,
    heightAt(grid, x, z - d) - heightAt(grid, x, z + d),
  ).normalize();
}

// `sync(items)` shows exactly the items still on the ground: medicine as the medical box and food
// as a ration pack. Each lies flat on the slope, turned by its id.
export function makeItems(grid, items, assets) {
  const group = new THREE.Group();
  const models = { food: makeRationPack(), medicine: assets.gltf[MEDICAL_BOX].scene };
  // Placeholder for weapon items until the procedural weapon meshes land.
  const weaponBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.1, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x888888 }),
  );
  const up = new THREE.Vector3(0, 1, 0);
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
      // Clones share the model's geometry and materials.
      const mesh = (models[kind] ?? weaponBox).clone();
      mesh.position.set(x, heightAt(grid, x, z), z);
      mesh.quaternion.setFromUnitVectors(up, groundNormal(grid, x, z));
      mesh.rotateY(id * 2.4);
      // Dropped items appear after the scene's shadow pass was set up.
      mesh.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
      });
      meshes.set(id, mesh);
      group.add(mesh);
    }
  };
  sync(items);
  return { group, sync };
}
