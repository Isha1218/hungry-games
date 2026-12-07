import * as THREE from 'three';
import { heightAt, PROP } from '../sim/grid.js';

const SEGMENTS = 28;
const SIDES = 24;
const TIP = -6; // m behind the centre, along the axis
const MOUTH = 2; // m ahead of the centre
const CRATE_SIZE = 1.3;

// A curved, tapering pale-gold cone. Local +z is the axis toward the mouth, so rotating the group by
// `yaw` about y makes the mouth face (sin yaw, cos yaw). The tip curls up, the mouth is open.
export function makeHornGeometry() {
  const radius = (s) => 0.2 + 2.0 * Math.pow(s, 1.7);
  const centre = (s) => ({ a: TIP + (MOUTH - TIP) * s, y: radius(s) * 0.95 + 2.5 * (1 - s) ** 2 });
  const positions = [];
  const indices = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const s = i / SEGMENTS;
    const p = centre(s);
    const q = centre(Math.min(1, s + 0.01));
    const p0 = centre(Math.max(0, s - 0.01));
    const ta = q.a - p0.a;
    const ty = q.y - p0.y;
    const len = Math.hypot(ta, ty);
    // Unit normal of the tangent, in the (a, y) plane.
    const na = -ty / len;
    const ny = ta / len;
    const r = radius(s);
    for (let j = 0; j < SIDES; j++) {
      const th = (j / SIDES) * Math.PI * 2;
      positions.push(Math.sin(th) * r, p.y + Math.cos(th) * r * ny, p.a + Math.cos(th) * r * na);
    }
  }
  for (let i = 0; i < SEGMENTS; i++) {
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j;
      const b = i * SIDES + ((j + 1) % SIDES);
      indices.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const CRATES = ['wooden_crate_01', 'wooden_crate_02'].map((n) => `nature/${n}/${n}_1k.gltf`);

// One crate model scaled so its widest side is CRATE_SIZE, standing on y = 0; a plain box without assets.
function crateModels(assets) {
  const models = CRATES.map((path) => assets?.gltf?.[path]?.scene).filter(Boolean);
  if (models.length === 0) {
    const geometry = new THREE.BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE).translate(0, CRATE_SIZE / 2, 0);
    return [new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.85 }))];
  }
  return models.map((scene) => {
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const model = new THREE.Group();
    const inner = scene.clone();
    const k = CRATE_SIZE / Math.max(size.x, size.z);
    inner.scale.setScalar(k);
    inner.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
    model.add(inner);
    return model;
  });
}

// The horn and the crates standing on the grid's crate cells.
export function makeStockpile(grid, assets) {
  const group = new THREE.Group();
  const { x, z, yaw } = grid.horn;

  const horn = new THREE.Mesh(
    makeHornGeometry(),
    new THREE.MeshStandardMaterial({ color: 0xe0c070, metalness: 0.9, roughness: 0.35, side: THREE.DoubleSide }),
  );
  horn.name = 'horn';
  horn.position.set(x, heightAt(grid, x, z), z);
  horn.rotation.y = yaw;
  group.add(horn);

  const models = crateModels(assets);
  for (let i = 0; i < grid.prop.length; i++) {
    if (grid.prop[i] !== PROP.crate) continue;
    const cx = ((i % grid.size) + 0.5) * grid.cell;
    const cz = (Math.floor(i / grid.size) + 0.5) * grid.cell;
    const crate = models[i % models.length].clone();
    crate.name = 'crate';
    crate.position.set(cx, heightAt(grid, cx, cz) - 0.1, cz);
    crate.rotation.y = (i * 2.4) % Math.PI;
    group.add(crate);
  }
  return group;
}
