import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { heightAt } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { makeItems, makeStockpileMarker } from './items.js';

const { grid, items } = makeState(42);

describe('item view', () => {
  it('shows only the items still on the ground', () => {
    const view = makeItems(grid, items);
    expect(view.group.children).toHaveLength(items.length);
    view.sync(items.slice(1));
    expect(view.group.children).toHaveLength(items.length - 1);
    const at = new THREE.Vector3(items[0].x, heightAt(grid, items[0].x, items[0].z) + 0.3, items[0].z);
    expect(view.group.children.some((m) => m.position.equals(at))).toBe(false);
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
