import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PROP } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { makeHornGeometry, makeStockpile } from './stockpile.js';

const { grid, items } = makeState(42);

describe('stockpile view', () => {
  it('draws the horn at the grid horn and one crate per crate cell', () => {
    const group = makeStockpile(grid);
    const horn = group.getObjectByName('horn');
    expect(horn.position.x).toBe(grid.horn.x);
    expect(horn.rotation.y).toBe(grid.horn.yaw);
    const crates = group.children.filter((c) => c.name === 'crate');
    expect(crates).toHaveLength(grid.prop.filter((p) => p === PROP.crate).length);
    expect(crates.length).toBeGreaterThan(0);
  });

  it('has a finite horn that tapers to a narrow tip and widens at the mouth', () => {
    const geo = makeHornGeometry();
    const pos = geo.attributes.position.array;
    expect(pos.every(Number.isFinite)).toBe(true);
    const box = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
    expect(box.min.z).toBeLessThan(-5);
    expect(box.max.z).toBeLessThanOrEqual(3);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.01);
  });

  it('keeps stockpile items clear of the horn body', () => {
    const { x, z, yaw } = grid.horn;
    const near = items.slice(0, 20).filter((i) => Math.hypot(i.x - x, i.z - z) < 10);
    for (const i of near) {
      const t = (i.x - x) * Math.sin(yaw) + (i.z - z) * Math.cos(yaw);
      const d = Math.abs((i.x - x) * Math.cos(yaw) - (i.z - z) * Math.sin(yaw));
      expect(t >= -6 && t <= -2 && d < 1.5).toBe(false);
    }
  });
});
