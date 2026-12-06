import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SUN_DIRECTION, makeSky, snapToTexels } from './sky.js';

// PMREM needs a GPU, so it is stubbed.
vi.mock('three', async (original) => {
  const three = await original();
  class PMREMGenerator {
    fromScene() {
      return { texture: new three.Texture() };
    }
    dispose() {}
  }
  return { ...three, PMREMGenerator };
});

const TEXEL = 80 / 2048;

function setup() {
  const scene = new THREE.Scene();
  const renderer = { shadowMap: {} };
  return { scene, renderer, ...makeSky(scene, renderer) };
}

// Where `point` falls in the sun's shadow map, in texels.
function texelOf(sun, point) {
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  sun.shadow.updateMatrices(sun);
  const p = point.clone().applyMatrix4(sun.shadow.camera.matrixWorldInverse);
  return new THREE.Vector2(p.x / TEXEL, p.y / TEXEL);
}

describe('sky', () => {
  it('puts the sun 35 degrees up at azimuth 30', () => {
    expect(THREE.MathUtils.radToDeg(Math.asin(SUN_DIRECTION.y))).toBeCloseTo(35);
    expect(THREE.MathUtils.radToDeg(Math.atan2(SUN_DIRECTION.x, SUN_DIRECTION.z))).toBeCloseTo(30);
  });

  it('adds the sky, fog, environment and shadows', () => {
    const { scene, renderer, sun, environment } = setup();
    expect(renderer.shadowMap.enabled).toBe(true);
    expect(scene.children.some((c) => c.isSky)).toBe(true);
    expect(scene.environment).not.toBeNull();
    expect(environment).toBe(scene.environment);
    expect(scene.environmentIntensity).toBe(0.3);
    expect(scene.fog.density).toBe(0.012);
    expect(sun.castShadow).toBe(true);
    expect(sun.shadow.camera.right - sun.shadow.camera.left).toBe(80);
  });

  it('keeps the sun in the same direction around the followed point', () => {
    const { sun, follow } = setup();
    const pos = new THREE.Vector3(130.7, 4.2, 97.3);
    follow(pos);
    expect(sun.target.position.distanceTo(pos)).toBeLessThan(TEXEL);
    const toSun = sun.position.clone().sub(sun.target.position).normalize();
    expect(toSun.distanceTo(SUN_DIRECTION)).toBeCloseTo(0);
  });

  it('moves the shadow map by whole texels only', () => {
    const { sun, follow } = setup();
    const point = new THREE.Vector3(128, 2, 128);
    follow(point);
    const start = texelOf(sun, point);
    for (let i = 1; i <= 20; i++) {
      follow(new THREE.Vector3(128 + i * 0.013, 2 + i * 0.007, 128 - i * 0.021));
      const moved = texelOf(sun, point).sub(start);
      expect(Math.abs(moved.x - Math.round(moved.x))).toBeLessThan(1e-6);
      expect(Math.abs(moved.y - Math.round(moved.y))).toBeLessThan(1e-6);
    }
  });

  it('leaves a snapped point where it is', () => {
    const once = snapToTexels(new THREE.Vector3(12.34, 5.67, 89.01));
    expect(snapToTexels(once).distanceTo(once)).toBeCloseTo(0);
  });
});
