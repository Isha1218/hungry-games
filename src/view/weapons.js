// Procedural weapon and arrow meshes. Weapons are built with their length along +Y, the grip at
// the origin, so they sit in the hand_r bone's local space.
import * as THREE from 'three';

const metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.8, roughness: 0.35 });
const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.85 });
const cord = new THREE.MeshStandardMaterial({ color: 0xd8cfae, roughness: 0.9 });

function part(geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

const BUILDERS = {
  knife() {
    const g = new THREE.Group();
    g.add(part(new THREE.CylinderGeometry(0.018, 0.02, 0.12, 8), wood, 0, 0, 0));
    g.add(part(new THREE.BoxGeometry(0.08, 0.015, 0.03), metal, 0, 0.065, 0));
    g.add(part(new THREE.BoxGeometry(0.012, 0.2, 0.035), metal, 0, 0.17, 0));
    g.add(part(new THREE.ConeGeometry(0.0225, 0.05, 4), metal, 0, 0.295, 0));
    return g;
  },
  spear() {
    const g = new THREE.Group();
    g.add(part(new THREE.CylinderGeometry(0.018, 0.018, 2, 8), wood, 0, 0.5, 0));
    g.add(part(new THREE.ConeGeometry(0.04, 0.22, 4), metal, 0, 1.6, 0));
    return g;
  },
  bow() {
    const g = new THREE.Group();
    // A curved limb in the XY plane, with the string closing it.
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, -0.5, 0),
      new THREE.Vector3(0.3, 0, 0),
      new THREE.Vector3(0, 0.5, 0),
    );
    g.add(part(new THREE.TubeGeometry(curve, 12, 0.015, 6), wood));
    g.add(part(new THREE.CylinderGeometry(0.004, 0.004, 1, 4), cord, -0.0, 0, 0));
    return g;
  },
};

export const WEAPON_KINDS = Object.keys(BUILDERS);

// A weapon mesh for `kind`, or null for an unknown kind.
export function makeWeaponMesh(kind) {
  return BUILDERS[kind]?.() ?? null;
}

// An arrow along +Z, centred on its origin, 0.9 m long.
export function makeArrowMesh() {
  const g = new THREE.Group();
  const shaft = part(new THREE.CylinderGeometry(0.01, 0.01, 0.9, 6), wood);
  const tip = part(new THREE.ConeGeometry(0.02, 0.08, 4), metal, 0, 0.49, 0);
  const fletch = part(new THREE.BoxGeometry(0.04, 0.1, 0.004), cord, 0, -0.4, 0);
  g.add(shaft, tip, fletch);
  g.rotation.x = Math.PI / 2; // Y to Z
  return new THREE.Group().add(g);
}

// Puts `kind` in the character's right hand, replacing what was held. Pass null to empty the
// hand. Returns the mesh, or null when nothing is held or the character has no hand_r bone.
export function attachWeapon(character, kind) {
  const hand = character.group.getObjectByName('hand_r');
  if (!hand) return null;
  if (character.weapon) {
    hand.remove(character.weapon);
    character.weapon = null;
    character.weaponKind = null;
  }
  const mesh = kind ? makeWeaponMesh(kind) : null;
  if (!mesh) return null;
  mesh.name = 'held_weapon';
  mesh.traverse((o) => {
    o.frustumCulled = false;
  });
  hand.add(mesh);
  character.weapon = mesh;
  character.weaponKind = kind;
  return mesh;
}
