import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeFollowCamera } from './camera.js';

const flat = (h) => ({ size: 128, cell: 2, height: new Float32Array(129 * 129).fill(h) });
const player = { x: 100, y: 0, z: 100 };

function setup(grid = flat(0), yaw = 0) {
  const camera = new THREE.PerspectiveCamera();
  return { camera, orbit: makeFollowCamera(camera, grid, yaw) };
}

describe('follow camera', () => {
  it('sits behind and above the player, looking at them', () => {
    const { camera, orbit } = setup();
    orbit.follow(player);
    expect(camera.position.x).toBeCloseTo(100);
    expect(camera.position.z).toBeLessThan(100);
    expect(camera.position.y).toBeGreaterThan(1.5);
    const aim = camera.getWorldDirection(new THREE.Vector3());
    const toHead = new THREE.Vector3(100, 1.5, 100).sub(camera.position).normalize();
    expect(aim.distanceTo(toHead)).toBeCloseTo(0);
  });

  it('turns right when the mouse moves right', () => {
    const { camera, orbit } = setup();
    orbit.look(100, 0);
    orbit.follow(player);
    // Facing +z, right is -x.
    expect(camera.getWorldDirection(new THREE.Vector3()).x).toBeLessThan(0);
  });

  it('limits the pitch both ways', () => {
    const { orbit } = setup();
    orbit.look(0, 1e6);
    expect(orbit.pitch).toBeLessThan(Math.PI / 2);
    orbit.look(0, -1e6);
    expect(orbit.pitch).toBeGreaterThan(-Math.PI / 2);
  });

  it('stays above the ground', () => {
    const { camera, orbit } = setup(flat(10));
    orbit.follow(player);
    expect(camera.position.y).toBeCloseTo(10.5);
  });
});
