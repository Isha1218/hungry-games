import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { cellAt, heightAt } from '../sim/grid.js';
import { makeRng } from '../sim/rng.js';
import { makeState } from '../sim/state.js';
import { PINE_BUDGET, lodBuckets, makeForest, pineSpots } from './trees.js';

// ez-tree loads its textures on import, which needs an <img> to hang listeners on.
vi.hoisted(() => {
  globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
});

const { grid } = makeState(42);
const treeCells = [...grid.tree.keys()].filter((i) => grid.tree[i] === 1 && grid.prop[i] <= 2);

describe('pineSpots', () => {
  const spots = pineSpots(grid, makeRng(1));

  it('has one spot per tree cell, on the ground inside it', () => {
    expect(spots.map((s) => cellAt(grid, s.x, s.z))).toEqual(treeCells);
    for (const s of spots) expect(s.y).toBeCloseTo(heightAt(grid, s.x, s.z) - 0.2);
  });

  it('is repeatable and uses all three presets', () => {
    expect(pineSpots(grid, makeRng(1))).toEqual(spots);
    expect(new Set(spots.map((s) => s.preset))).toEqual(new Set([0, 1, 2]));
  });
});

describe('lodBuckets', () => {
  const at = (x, z = 0) => ({ x, z });

  it('splits at 45 m and drops spots beyond 180 m', () => {
    const spots = [at(0), at(45), at(45.1), at(180), at(180.1), at(0, -44), at(40, 40)];
    const { near, far } = lodBuckets(spots, at(0), 45, 180);
    expect(near).toEqual([at(0), at(45), at(0, -44)]);
    expect(far).toEqual([at(45.1), at(180), at(40, 40)]);
  });

  it('measures from the camera on the ground plane, with 45 m and 180 m by default', () => {
    const { near, far } = lodBuckets([at(100), at(150), at(400)], { x: 100, y: 500, z: 0 });
    expect(near).toEqual([at(100)]);
    expect(far).toEqual([at(150)]);
  });
});

describe('makeForest', () => {
  const assert = vi.spyOn(console, 'assert');
  const forest = makeForest(grid, {}, makeRng(1));
  // Copied now, since mocks are cleared before each test.
  const asserted = assert.mock.calls.map(([ok]) => ok);
  assert.mockRestore();
  const meshes = forest.group.children;
  const spots = pineSpots(grid, makeRng(1));
  const triangles = ({ geometry }) => geometry.index.count / 3;
  // Pines drawn at one LOD, counted on the branch or the leaf meshes.
  const drawn = (lod, part) =>
    meshes.filter((m) => m.userData.lod === lod && m.name.endsWith(part)).reduce((n, m) => n + m.count, 0);

  it('keeps each preset within its triangle budget', () => {
    expect(PINE_BUDGET).toEqual({ near: 8000, far: 1000 });
    for (const preset of [0, 1, 2]) {
      for (const lod of ['near', 'far']) {
        const parts = meshes.filter((m) => m.userData.preset === preset && m.userData.lod === lod && !m.userData.snow);
        expect(parts).toHaveLength(2);
        const total = parts.reduce((sum, m) => sum + triangles(m), 0);
        expect(total).toBeGreaterThan(0);
        expect(total).toBeLessThanOrEqual(PINE_BUDGET[lod]);
      }
    }
    expect(asserted).toEqual(Array(6).fill(true));
  });

  it('draws pines on snow cells with frosted materials and the same geometry', () => {
    const snowSpots = spots.filter((s) => s.snow);
    expect(snowSpots.length).toBeGreaterThan(0);
    expect(snowSpots.every((s) => grid.prop[cellAt(grid, s.x, s.z)] === 2)).toBe(true);
    const green = meshes.find((m) => m.userData.preset === 0 && m.userData.lod === 'near' && !m.userData.snow && m.name.endsWith('leaves'));
    const frost = meshes.find((m) => m.userData.preset === 0 && m.userData.lod === 'near' && m.userData.snow && m.name.endsWith('leaves'));
    expect(frost.geometry).toBe(green.geometry);
    expect(frost.material).not.toBe(green.material);
    expect(frost.material.customProgramCacheKey()).toBe('snow-leaves');
  });

  it('uses materials that work with instancing', () => {
    for (const { material } of meshes) {
      expect(material.isMeshLambertMaterial).toBe(true);
      expect(material.map).toBeTruthy();
      // Only the frosted pines patch the shader; the green ones use the stock material.
      if (!material.customProgramCacheKey().startsWith('snow')) {
        expect(material.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
      }
    }
  });

  it('draws every pine in range once, and re-sorts at most every 0.5 s', () => {
    const middle = { x: 128, z: 128 };
    const expected = lodBuckets(spots, middle);
    forest.update(middle, 1000);
    for (const part of ['branches', 'leaves']) {
      expect(drawn('near', part)).toBe(expected.near.length);
      expect(drawn('far', part)).toBe(expected.far.length);
    }

    const corner = { x: 0, z: 0 };
    forest.update(corner, 1499);
    expect(drawn('near', 'leaves')).toBe(expected.near.length);
    forest.update(corner, 1500);
    expect(drawn('near', 'leaves')).toBe(lodBuckets(spots, corner).near.length);
    expect(drawn('far', 'leaves')).toBe(lodBuckets(spots, corner).far.length);
  });

  it('places the instances on their spots', () => {
    const cam = { x: 128, z: 128 };
    forest.update(cam, 10000);
    const matrix = new THREE.Matrix4();
    const mesh = meshes.find((m) => m.userData.preset === 0 && m.userData.lod === 'near' && !m.userData.snow);
    const wanted = lodBuckets(spots, cam).near.filter((s) => s.preset === 0 && !s.snow);
    expect(mesh.count).toBe(wanted.length);
    wanted.forEach((s, i) => {
      mesh.getMatrixAt(i, matrix);
      const p = new THREE.Vector3().setFromMatrixPosition(matrix);
      expect(p.x).toBeCloseTo(s.x, 3);
      expect(p.z).toBeCloseTo(s.z, 3);
    });
  });

  it('copes with a map without trees', () => {
    const bare = makeForest({ ...grid, tree: new Uint8Array(grid.tree.length) }, {}, makeRng(1));
    bare.update({ x: 0, z: 0 }, 0);
    expect(bare.group.children.every((m) => m.count === 0)).toBe(true);
  });
});
