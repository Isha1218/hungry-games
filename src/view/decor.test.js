import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { TERRAIN, cellAt, heightAt } from '../sim/grid.js';
import { makeRng } from '../sim/rng.js';
import { makeState } from '../sim/state.js';
import { DECOR, decorSpots, fernMask, makeDecor } from './decor.js';
import { loadModel } from './test-models.js';

const { grid } = makeState(42);
const spots = decorSpots(grid, makeRng(1));
const of = (kind) => spots.filter((s) => s.kind === kind);

describe('decorSpots', () => {
  it('gives the same spots for the same seed', () => {
    expect(decorSpots(grid, makeRng(1))).toEqual(spots);
    expect(decorSpots(grid, makeRng(2))).not.toEqual(spots);
  });

  it('puts boulders and logs only on tree cells, at most one per cell', () => {
    const cells = [...of('boulder'), ...of('log')].map((s) => cellAt(grid, s.x, s.z));
    expect(of('boulder').length).toBeGreaterThan(0);
    expect(of('log').length).toBeGreaterThan(0);
    expect(cells.every((c) => grid.tree[c] === 1)).toBe(true);
    expect(new Set(cells).size).toBe(cells.length);
  });

  it('puts ferns only in forest, in all four variants', () => {
    const ferns = of('fern');
    expect(ferns.length).toBeGreaterThan(0);
    expect(ferns.every((s) => grid.terrain[cellAt(grid, s.x, s.z)] === TERRAIN.forest)).toBe(true);
    expect(new Set(ferns.map((s) => s.variant))).toEqual(new Set([0, 1, 2, 3]));
  });

  it('gives nothing on a map without forest', () => {
    const bare = { ...grid, terrain: new Uint8Array(grid.terrain.length), tree: new Uint8Array(grid.tree.length) };
    expect(decorSpots(bare, makeRng(1))).toEqual([]);
  });
});

describe('fernMask', () => {
  const { data, width } = fernMask().image;
  // Takes a position in the 1024 px fern texture.
  const at = (x, y) => data[(Math.floor((y * width) / 1024) * width + Math.floor((x * width) / 1024)) * 4];

  it('keeps the stems and cuts the background between and around the fronds', () => {
    expect(at(613, 300)).toBe(255);
    expect(at(172, 700)).toBe(255);
    expect(at(280, 500)).toBe(0);
    expect(at(1000, 1000)).toBe(0);
  });
});

describe('makeDecor', () => {
  const assets = { gltf: {} };
  let decor;
  beforeAll(async () => {
    for (const { model } of Object.values(DECOR)) {
      const path = `nature/${model}/${model}_1k.gltf`;
      assets.gltf[path] = await loadModel(path);
    }
    decor = await makeDecor(grid, assets, makeRng(1));
  });
  const meshes = (kind) => decor.group.children.filter((m) => m.userData.kind === kind);
  const total = (list) => list.reduce((n, m) => n + m.count, 0);

  it('draws one instance per spot', () => {
    for (const kind of Object.keys(DECOR)) expect(total(meshes(kind))).toBe(of(kind).length);
  });

  it('stands the instances on the ground at their spots', () => {
    const matrix = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const mesh of meshes('boulder')) {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        p.setFromMatrixPosition(matrix);
        expect(p.y).toBeCloseTo(heightAt(grid, p.x, p.z) - DECOR.boulder.sink, 3);
      }
    }
  });

  it('simplifies the boulder and log scans and keeps their shape', () => {
    for (const kind of ['boulder', 'log']) {
      const { geometry } = meshes(kind)[0];
      const triangles = geometry.index.count / 3;
      expect(triangles).toBeGreaterThan(DECOR[kind].triangles / 2);
      expect(triangles).toBeLessThanOrEqual(DECOR[kind].triangles);
      expect(Object.keys(geometry.attributes).sort()).toEqual(['normal', 'position', 'uv']);

      let original;
      const { model } = DECOR[kind];
      assets.gltf[`nature/${model}/${model}_1k.gltf`].scene.traverse((o) => o.isMesh && (original = o.geometry));
      original.computeBoundingBox();
      geometry.computeBoundingBox();
      const was = original.boundingBox.getSize(new THREE.Vector3());
      const is = geometry.boundingBox.getSize(new THREE.Vector3());
      expect(is.distanceTo(was)).toBeLessThan(was.length() * 0.05);
    }
  });

  it('cuts out the ferns, which cast no shadows', () => {
    for (const { material, castShadow } of meshes('fern')) {
      expect(material.alphaMap).toBeTruthy();
      expect(material.alphaTest).toBe(0.5);
      expect(castShadow).toBe(false);
    }
  });

  it('hides chunks out of range', () => {
    const first = meshes('fern')[0].userData;
    const cam = { x: first.x, z: first.z };
    decor.update(cam);
    const nearest = ({ userData: { x, z } }) => Math.hypot(x - cam.x, z - cam.z);
    for (const mesh of decor.group.children) {
      expect(mesh.visible).toBe(nearest(mesh) <= DECOR[mesh.userData.kind].range);
    }
    expect(meshes('fern').some((m) => m.visible)).toBe(true);
    expect(meshes('fern').some((m) => !m.visible)).toBe(true);
  });

  it('copes with a map without forest', async () => {
    const bare = { ...grid, terrain: new Uint8Array(grid.terrain.length), tree: new Uint8Array(grid.tree.length) };
    const empty = await makeDecor(bare, assets, makeRng(1));
    expect(empty.group.children).toEqual([]);
  });
});
