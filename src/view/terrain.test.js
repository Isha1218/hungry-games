import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TERRAIN, heightAt } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { makeGrass, makeItems, makeTerrain, makeTrees } from './terrain.js';

const { grid, items } = makeState(42);
const count = (values, wanted) => values.filter((v) => v === wanted).length;

describe('terrain view', () => {
  it('puts every vertex on a grid corner, facing up', () => {
    const { position, normal } = makeTerrain(grid).geometry.attributes;
    expect(position.count).toBe(grid.size ** 2 * 6);
    for (let i = 0; i < position.count; i++) {
      expect(position.getY(i)).toBeCloseTo(heightAt(grid, position.getX(i), position.getZ(i)));
      expect(normal.getY(i)).toBeGreaterThan(0);
    }
  });

  it('colors the four terrain types differently', () => {
    const { color } = makeTerrain(grid).geometry.attributes;
    const seen = new Set(Object.values(TERRAIN).map((type) => {
      const v = grid.terrain.indexOf(type) * 6;
      return [color.getX(v), color.getY(v), color.getZ(v)].join();
    }));
    expect(seen.size).toBe(4);
  });

  it('draws each tree and covers grass cells with tufts', () => {
    for (const part of makeTrees(grid).children) expect(part.count).toBe(count(grid.tree, 1));
    expect(makeGrass(grid).count).toBe(count(grid.terrain, TERRAIN.grass) * 4);
  });

  it('shows only the items still on the ground', () => {
    const view = makeItems(grid, items);
    expect(view.group.children).toHaveLength(items.length);
    view.sync(items.slice(1));
    expect(view.group.children).toHaveLength(items.length - 1);
    const at = new THREE.Vector3(items[0].x, heightAt(grid, items[0].x, items[0].z) + 0.3, items[0].z);
    expect(view.group.children.some((m) => m.position.equals(at))).toBe(false);
  });
});
