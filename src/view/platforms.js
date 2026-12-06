import * as THREE from 'three';
import { heightAt } from '../sim/grid.js';

// A metal disc under each tribute's platform position.
export function makePlatforms(grid, tributes) {
  const geometry = new THREE.CylinderGeometry(0.9, 1, 0.3, 24);
  const material = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.8, roughness: 0.4 });
  const group = new THREE.Group();
  for (const { platform } of tributes) {
    const disc = new THREE.Mesh(geometry, material);
    // The top sits 5 cm above the ground, at the height the tribute stands on.
    disc.position.set(platform.x, heightAt(grid, platform.x, platform.z) - 0.1, platform.z);
    disc.castShadow = true;
    disc.receiveShadow = true;
    group.add(disc);
  }
  return group;
}
