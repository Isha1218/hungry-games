import * as THREE from 'three';

const SKIN = 0xe0b08a;
const PANTS = 0x3b3b46;
const STRIDE = 3; // radians of swing cycle per meter walked
const SWING = 0.7; // radians

const box = (w, h, d, color) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, flatShading: true }));

// A box limb hanging from a joint at (x, y), so rotating it swings it.
function limb(x, y, w, h, color) {
  const joint = new THREE.Group();
  joint.position.set(x, y, 0);
  const mesh = box(w, h, w, color);
  mesh.position.y = -h / 2;
  joint.add(mesh);
  return joint;
}

// A 1.8 m figure with its feet at the group origin, facing +z, tinted by district.
// walk(meters) swings the limbs by the distance covered; 0 stands still.
export function makeFigure(district) {
  const tint = new THREE.Color().setHSL((district - 1) / 12, 0.65, 0.5);
  const torso = box(0.6, 0.65, 0.35, tint);
  torso.position.y = 1.125;
  const head = box(0.35, 0.35, 0.35, SKIN);
  head.position.y = 1.625;
  const nose = box(0.08, 0.08, 0.08, SKIN);
  nose.position.set(0, 1.6, 0.21);
  const legs = [-0.16, 0.16].map((x) => limb(x, 0.8, 0.24, 0.8, PANTS));
  const arms = [-0.39, 0.39].map((x) => limb(x, 1.42, 0.16, 0.65, tint));

  const group = new THREE.Group().add(torso, head, nose, ...legs, ...arms);
  let phase = 0;
  const walk = (meters) => {
    phase = meters > 1e-4 ? phase + meters * STRIDE : 0;
    const angle = Math.sin(phase) * SWING;
    // Each arm swings against the leg on its side.
    legs[0].rotation.x = arms[1].rotation.x = angle;
    legs[1].rotation.x = arms[0].rotation.x = -angle;
  };
  return { group, legs, arms, walk };
}
