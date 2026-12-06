import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TERRAIN, cellAt, heightAt } from '../sim/grid.js';
import { makeRng } from '../sim/rng.js';
import { makeState } from '../sim/state.js';
import { grassSpots, makeGrass } from './grass.js';

const { grid } = makeState(42);
const spots = grassSpots(grid, makeRng('42:view'));
const terrainAt = ({ x, z }) => grid.terrain[cellAt(grid, x, z)];
const cellsOf = (type) => grid.terrain.filter((t) => t === type).length;

const MODEL = 'nature/grass_medium_01/grass_medium_01_1k.gltf';
// Stands in for the loaded model: the three variants the view picks by name.
const scene = new THREE.Group().add(
  ...['tall_a', 'mid_b', 'mid_c'].map((v) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3), new THREE.MeshStandardMaterial());
    mesh.name = `grass_medium_01_${v}_LOD0`;
    return mesh;
  }),
);
const assets = { gltf: { [MODEL]: { scene } } };
const make = (g = grid) => makeGrass(g, assets, makeRng('42:view'));
const meshes = (group) => group.children.flatMap((chunk) => chunk.children);

describe('grassSpots', () => {
  it('packs tall clumps into grass cells and nowhere else', () => {
    const tall = spots.filter((s) => s.tall);
    expect(tall).toHaveLength(cellsOf(TERRAIN.grass) * 9);
    expect(tall.every((s) => terrainAt(s) === TERRAIN.grass)).toBe(true);
  });

  it('puts sparse, smaller clumps only on open cells', () => {
    const sparse = spots.filter((s) => !s.tall);
    expect(sparse.length).toBeGreaterThan(0);
    expect(sparse.length).toBeLessThan(cellsOf(TERRAIN.open) / 2);
    expect(sparse.every((s) => terrainAt(s) === TERRAIN.open)).toBe(true);
    const shortest = spots.filter((s) => s.tall).reduce((m, s) => Math.min(m, s.scale), Infinity);
    expect(sparse.reduce((m, s) => Math.max(m, s.scale), 0)).toBeLessThan(shortest);
  });

  it('puts none in water or forest', () => {
    expect(spots.some((s) => [TERRAIN.water, TERRAIN.forest].includes(terrainAt(s)))).toBe(false);
  });

  it('gives the same spots for the same seed', () => {
    expect(grassSpots(grid, makeRng('42:view'))).toEqual(spots);
    expect(grassSpots(grid, makeRng('43:view'))).not.toEqual(spots);
  });
});

describe('makeGrass', () => {
  const grass = make();

  it('draws one instance per spot, standing on the ground in its 32 m chunk', () => {
    expect(meshes(grass.group).reduce((sum, m) => sum + m.count, 0)).toBe(spots.length);
    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    for (const chunk of grass.group.children) {
      const { min } = chunk.userData;
      for (const mesh of chunk.children) {
        mesh.getMatrixAt(0, matrix);
        at.setFromMatrixPosition(matrix);
        expect(Math.floor(at.x / 32) * 32).toBe(min.x);
        expect(Math.floor(at.z / 32) * 32).toBe(min.z);
        expect(at.y).toBeCloseTo(heightAt(grid, at.x, at.z), 1);
      }
    }
  });

  it('hides the chunks that lie wholly beyond 70 m of the camera', () => {
    const cam = new THREE.Vector3(0, 5, 0);
    grass.update(cam, 0);
    let hidden = 0;
    for (const { visible, userData } of grass.group.children) {
      const nearest = Math.hypot(userData.min.x, userData.min.z);
      expect(visible).toBe(nearest <= 70);
      if (!visible) hidden++;
    }
    expect(hidden).toBeGreaterThan(0);
    expect(hidden).toBeLessThan(grass.group.children.length);
  });

  it('sways through a time uniform in a patched vertex shader', () => {
    const [{ material }] = meshes(grass.group);
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    material.onBeforeCompile(shader);
    grass.update(new THREE.Vector3(), 12.5);

    expect(shader.uniforms.time.value).toBe(12.5);
    expect(shader.vertexShader).toContain('transformed += drift');
    expect(shader.fragmentShader).toContain('discard;');
    expect(shader.fragmentShader).toContain('normal = normalize(vNormal);');
    expect(material.transparent).toBe(false);
  });

  it('builds nothing on a map with no tall grass or open ground', () => {
    const bare = { ...grid, terrain: new Uint8Array(grid.terrain.length).fill(TERRAIN.forest) };
    const { group, update } = makeGrass(bare, { gltf: {} }, makeRng(1));
    expect(group.children).toHaveLength(0);
    expect(() => update(new THREE.Vector3(), 1)).not.toThrow();
  });
});
