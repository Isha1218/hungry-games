import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { heightAt } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { makeItems, makeStockpileMarker } from './items.js';

const { grid, items } = makeState(42);

const box = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
box.name = 'medical box';
const assets = { gltf: { 'nature/medical_box/medical_box_1k.gltf': { scene: box } } };
const spot = ({ x, z }) => new THREE.Vector3(x, heightAt(grid, x, z), z);

describe('item view', () => {
  it('shows only the items still on the ground', () => {
    const view = makeItems(grid, items, assets);
    expect(view.group.children).toHaveLength(items.length);
    view.sync(items.slice(1));
    expect(view.group.children).toHaveLength(items.length - 1);
    expect(view.group.children.some((m) => m.position.equals(spot(items[0])))).toBe(false);
  });

  it('shows medicine as the medical box and food as a ration pack on the ground', () => {
    const view = makeItems(grid, items, assets);
    items.forEach((item, i) => {
      const model = view.group.children[i];
      expect(model.position.equals(spot(item))).toBe(true);
      expect(model.name === 'medical box').toBe(item.kind === 'medicine');
      // Upright enough to lie on the slope, not tipped over.
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(model.quaternion).y).toBeGreaterThan(0.5);
    });
    const packs = view.group.children.filter((_, i) => items[i].kind === 'food');
    expect(new Set(packs.map((p) => p.geometry)).size).toBe(1);
    const { min, max } = new THREE.Box3().setFromBufferAttribute(packs[0].geometry.attributes.position);
    expect(min.y).toBeCloseTo(0, 2);
    expect(max.x - min.x).toBeLessThan(0.6);
  });

  it('marks the stockpile with a ring and four posts, leaving the middle clear', () => {
    const mid = (grid.size * grid.cell) / 2;
    const [ring, ...posts] = makeStockpileMarker(grid).children;
    expect(ring.position.toArray()).toEqual([mid, heightAt(grid, mid, mid) + 0.05, mid]);
    expect(posts).toHaveLength(4);
    for (const { position } of posts) {
      expect(Math.abs(position.x - mid)).toBe(7);
      expect(Math.abs(position.z - mid)).toBe(7);
      expect(position.y).toBeCloseTo(heightAt(grid, position.x, position.z) + 2);
    }
  });
});
