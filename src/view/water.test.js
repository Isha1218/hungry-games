import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TERRAIN, WATER_LEVEL, cellAt } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { makeWater } from './water.js';

const { grid } = makeState(42);
const setup = (g = grid) => {
  const textures = { 'textures/waternormals.jpg': new THREE.Texture() };
  const sky = { environment: new THREE.Texture() };
  return { textures, sky, ...makeWater(g, textures, sky) };
};
// The shader and uniforms as the material hands them to the renderer.
const compile = (material) => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  material.onBeforeCompile(shader);
  return shader;
};

describe('water', () => {
  it('covers each water cell, and no other, with an upward quad at the surface', () => {
    const { position, normal } = setup().mesh.geometry.attributes;
    const index = setup().mesh.geometry.index.array;
    const covered = new Map();
    for (let i = 0; i < index.length; i += 3) {
      const corners = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, index[i + k]));
      const mid = new THREE.Triangle(...corners).getMidpoint(new THREE.Vector3());
      const cell = cellAt(grid, mid.x, mid.z);
      covered.set(cell, (covered.get(cell) ?? 0) + 1);
      expect(new THREE.Triangle(...corners).getNormal(new THREE.Vector3()).y).toBeCloseTo(1);
    }
    const wet = [...grid.terrain.keys()].filter((i) => grid.terrain[i] === TERRAIN.water || grid.terrain[i] === TERRAIN.shallow);
    expect([...covered.keys()].sort((a, b) => a - b)).toEqual(wet);
    expect([...covered.values()].every((n) => n === 2)).toBe(true);
    for (let i = 0; i < position.count; i++) {
      expect(position.getY(i)).toBeGreaterThan(WATER_LEVEL);
      expect(position.getY(i)).toBeLessThan(WATER_LEVEL + 0.05);
      expect(normal.getY(i)).toBeCloseTo(1);
    }
  });

  it('is a standard material with the water normals, reflecting the sky', () => {
    const { mesh, textures, sky } = setup();
    expect(mesh.material.isMeshStandardMaterial).toBe(true);
    expect(mesh.material.normalMap).toBe(textures['textures/waternormals.jpg']);
    expect(mesh.material.envMap).toBe(sky.environment);
    expect(mesh.material.envMapIntensity).toBe(1);
  });

  it('scrolls two layers of normals over time', () => {
    const { mesh, update } = setup();
    const shader = compile(mesh.material);
    expect(shader.fragmentShader).not.toContain('#include <normal_fragment_maps>');
    expect(shader.fragmentShader).toContain('vNormalMapUv + drift');
    const { drift, fineDrift } = shader.uniforms;

    update(1);
    const first = [drift.value.clone(), fineDrift.value.clone()];
    update(2);
    expect(drift.value.equals(first[0])).toBe(false);
    expect(fineDrift.value.equals(first[1])).toBe(false);
    update(1e6);
    for (const v of [...drift.value, ...fineDrift.value]) expect(Math.abs(v)).toBeLessThan(1);
  });

  it('draws a still ice surface over ice cells only', () => {
    const { ice } = setup();
    const n = grid.terrain.filter((t) => t === TERRAIN.ice).length;
    expect(n).toBeGreaterThan(0);
    expect(ice.geometry.index.count).toBe(n * 6);
    expect(ice.material.normalMap).toBeNull();
  });

  it('makes no mesh on a map without water', () => {
    const { mesh, update } = setup({ ...grid, terrain: new Uint8Array(grid.terrain.length) });
    expect(mesh).toBeNull();
    expect(() => update(1)).not.toThrow();
  });
});
