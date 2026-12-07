import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PROP, ZONE, cellAt, heightAt } from '../sim/grid.js';
import { makeRng } from '../sim/rng.js';
import { makeState } from '../sim/state.js';
import { ZONEDECOR, cactusGeometry, makeZoneDecor, reedGeometry, zoneSpots } from './zonedecor.js';
import { loadModel } from './test-models.js';

const { grid } = makeState(42);
const spots = zoneSpots(grid, makeRng(1));
const of = (kind) => spots.filter((s) => s.kind === kind);
const zoneOf = (s) => grid.zone[cellAt(grid, s.x, s.z)];

describe('zoneSpots', () => {
  it('gives the same spots for the same seed', () => {
    expect(zoneSpots(grid, makeRng(1))).toEqual(spots);
    expect(zoneSpots(grid, makeRng(2))).not.toEqual(spots);
  });

  it('puts cacti only in the desert and reeds only in the marsh', () => {
    expect(of('cactus').length).toBeGreaterThan(0);
    expect(of('reed').length).toBeGreaterThan(0);
    expect(of('cactus').every((s) => zoneOf(s) === ZONE.desert)).toBe(true);
    expect(of('reed').every((s) => zoneOf(s) === ZONE.marsh)).toBe(true);
    expect(of('quiver').every((s) => zoneOf(s) === ZONE.desert)).toBe(true);
    expect(of('deadTree').every((s) => zoneOf(s) === ZONE.marsh)).toBe(true);
  });

  it('puts each plant on its prop cell', () => {
    const prop = { cactus: PROP.cactus, quiver: PROP.quiver, deadTree: PROP.deadTree, shrub: PROP.bush, rock: PROP.rock, reed: PROP.reed };
    for (const [kind, p] of Object.entries(prop)) {
      expect(of(kind).length).toBeGreaterThan(0);
      expect(of(kind).every((s) => grid.prop[cellAt(grid, s.x, s.z)] === p)).toBe(true);
    }
  });

  it('puts stumps and branches on open snow and marsh cells', () => {
    for (const kind of ['stump', 'branch']) {
      expect(of(kind).length).toBeGreaterThan(0);
      expect(of(kind).every((s) => [ZONE.snow, ZONE.marsh].includes(zoneOf(s)) && !grid.tree[cellAt(grid, s.x, s.z)])).toBe(true);
    }
  });

  it('gives nothing on a grid without props', () => {
    expect(zoneSpots({ ...grid, prop: null }, makeRng(1))).toEqual([]);
  });
});

describe('built geometry', () => {
  it('makes a cactus about 2 m tall and a reed tuft about 1.2 m tall', () => {
    for (const [g, height] of [[cactusGeometry(), 2], [reedGeometry(), 1.2]]) {
      g.computeBoundingBox();
      expect(g.boundingBox.max.y).toBeGreaterThan(height * 0.9);
      expect(g.boundingBox.max.y).toBeLessThan(height * 1.1);
      expect(g.boundingBox.min.y).toBeGreaterThan(-0.05);
    }
  });
});

describe('makeZoneDecor', () => {
  const assets = { gltf: {} };
  let decor;
  beforeAll(async () => {
    for (const { models = [] } of Object.values(ZONEDECOR)) {
      for (const model of models) {
        const path = `nature/${model}/${model}_1k.gltf`;
        assets.gltf[path] = await loadModel(path);
      }
    }
    decor = await makeZoneDecor(grid, assets, makeRng(1));
  }, 60000);
  const meshes = (kind) => decor.group.children.filter((m) => m.userData.kind === kind);

  it('draws every spot, at least one instance per spot', () => {
    for (const kind of Object.keys(ZONEDECOR)) {
      const count = meshes(kind).reduce((n, m) => n + m.count, 0);
      expect(count).toBeGreaterThanOrEqual(of(kind).length);
    }
  });

  it('cuts the quiver tree to 3k triangles and stands the dead tree upright', () => {
    const quiver = meshes('quiver').filter((m) => m.userData.x === meshes('quiver')[0].userData.x && m.userData.z === meshes('quiver')[0].userData.z);
    expect(quiver.reduce((n, m) => n + m.geometry.index.count / 3, 0)).toBeLessThanOrEqual(3000);
    const g = meshes('deadTree')[0].geometry;
    g.computeBoundingBox();
    expect(g.boundingBox.min.y).toBeCloseTo(0, 3);
    expect(g.boundingBox.max.y).toBeCloseTo(ZONEDECOR.deadTree.upright, 3);
  });

  it('stands instances on the ground', () => {
    const matrix = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const mesh = meshes('cactus')[0];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      p.setFromMatrixPosition(matrix);
      expect(p.y).toBeCloseTo(heightAt(grid, p.x, p.z) - ZONEDECOR.cactus.sink, 3);
    }
  });

  it('hides chunks out of range', () => {
    const first = decor.group.children[0].userData;
    decor.update({ x: first.x, z: first.z });
    for (const m of decor.group.children) {
      const { x, z, kind } = m.userData;
      const dx = Math.max(x - first.x, first.x - x - 32, 0);
      const dz = Math.max(z - first.z, first.z - z - 32, 0);
      expect(m.visible).toBe(Math.hypot(dx, dz) <= ZONEDECOR[kind].range);
    }
  });
});
