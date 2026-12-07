import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TERRAIN, ZONE, heightAt } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { ASSETS } from './assets.js';
import { bedHeights, makeTerrain, splatWeights } from './terrain.js';

const { grid } = makeState(42);
const count = (values, wanted) => values.filter((v) => v === wanted).length;

// A size×size arena of one terrain type, with corner heights from `height(ix, iz)`.
function flat(type, height = () => 1, size = 4) {
  const corners = size + 1;
  return {
    size,
    cell: 2,
    terrain: new Uint8Array(size * size).fill(type),
    tree: new Uint8Array(size * size),
    height: Float32Array.from({ length: corners ** 2 }, (_, i) => height(i % corners, Math.floor(i / corners))),
  };
}
// [grass, dirt, rock] at corner (ix, iz).
const at = (g, ix, iz) => [...splatWeights(g).slice((iz * (g.size + 1) + ix) * 8).slice(0, 3)];
// Open ground climbing along x at `degrees`.
const ramp = (degrees) => flat(TERRAIN.open, (ix) => ix * 2 * Math.tan((degrees * Math.PI) / 180));

describe('splatWeights', () => {
  it('sums to 1 at each corner', () => {
    const weights = splatWeights(grid);
    expect(weights).toHaveLength((grid.size + 1) ** 2 * 8);
    for (let i = 0; i < weights.length; i += 8) {
      const w = [...weights.slice(i, i + 8)];
      expect(w.reduce((a, b) => a + b)).toBeCloseTo(1);
      expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
    }
  });

  it('puts snow, sand, mud and red rock in their zones', () => {
    const w = splatWeights(grid);
    const corners = grid.size + 1;
    const best = {};
    for (let i = 0; i < corners * corners; i++) {
      const z = grid.zone[Math.min(Math.floor(i / corners), 255) * 256 + Math.min(i % corners, 255)];
      for (const [zone, channel] of [[ZONE.snow, 3], [ZONE.desert, 4], [ZONE.marsh, 5]]) {
        if (z === zone) best[channel] = Math.max(best[channel] ?? 0, w[i * 8 + channel]);
      }
    }
    for (const channel of [3, 4, 5]) expect(best[channel]).toBeGreaterThan(0.9);
    const slopeGrid = flat(TERRAIN.open, (ix) => ix * 2 * Math.tan(0.7), 4);
    slopeGrid.zone = new Uint8Array(16).fill(ZONE.desert);
    expect(splatWeights(slopeGrid)[2 * 5 * 8 + 6]).toBeGreaterThan(0.5);
  });

  it('is grass on level open ground and tall grass', () => {
    for (const type of [TERRAIN.open, TERRAIN.grass]) expect(at(flat(type), 2, 2)).toEqual([1, 0, 0]);
  });

  it('leans to dirt in forest', () => {
    const [grass, dirt, rock] = at(flat(TERRAIN.forest), 2, 2);
    expect(dirt).toBeGreaterThan(0.5);
    expect(dirt).toBeGreaterThan(grass);
    expect(rock).toBe(0);
  });

  it('blends between neighbouring cells of different types', () => {
    const g = flat(TERRAIN.open);
    g.terrain.forEach((_, i) => {
      if (i % g.size >= 2) g.terrain[i] = TERRAIN.forest;
    });
    const dirt = [1, 2, 3].map((ix) => at(g, ix, 2)[1]);
    expect(dirt[0]).toBe(0);
    expect(dirt[1]).toBeCloseTo(dirt[2] / 2);
  });

  it('leans to rock on slopes over 35°, including at the arena edge', () => {
    for (const ix of [0, 2, 4]) {
      expect(at(ramp(36), ix, 2)[2]).toBeGreaterThan(0.5);
      expect(at(ramp(15), ix, 2)[2]).toBe(0);
    }
  });
});

describe('bedHeights', () => {
  // Water in the left three columns of cells, open ground in the last.
  const g = flat(TERRAIN.water, () => 0);
  for (let cz = 0; cz < g.size; cz++) g.terrain[cz * g.size + 3] = TERRAIN.open;

  it('sinks a corner 1.5 m only where all its cells are water', () => {
    const bed = bedHeights(g);
    for (let iz = 0; iz <= g.size; iz++) {
      expect([...bed.slice(iz * 5, iz * 5 + 5)]).toEqual([-1.5, -1.5, -1.5, 0, 0]);
    }
  });

  it('sinks shallow beds only 0.4 m', () => {
    const s = flat(TERRAIN.shallow, () => 0);
    expect([...bedHeights(s)].every((h) => Math.abs(h + 0.4) < 1e-6)).toBe(true);
  });

  it('leaves the sim heights alone', () => {
    const before = grid.height.slice();
    const bed = bedHeights(grid);
    expect(grid.height).toEqual(before);
    expect(bed.some((h, i) => h !== before[i])).toBe(true);
  });
});

describe('terrain mesh', () => {
  const textures = Object.fromEntries(
    ASSETS.filter((path) => path.startsWith('textures/')).map((path) => [path, new THREE.Texture()]),
  );
  const mesh = makeTerrain(grid, textures);

  it('puts one vertex on each grid corner, on the bed height, facing up', () => {
    const { position, normal, splat } = mesh.geometry.attributes;
    const bed = bedHeights(grid);
    expect(position.count).toBe((grid.size + 1) ** 2);
    expect(splat.count).toBe(position.count);
    expect(mesh.geometry.index.count).toBe(grid.size ** 2 * 6);
    for (let i = 0; i < position.count; i++) {
      expect(position.getY(i)).toBeCloseTo(bed[i]);
      if (bed[i] === grid.height[i]) {
        expect(position.getY(i)).toBeCloseTo(heightAt(grid, position.getX(i), position.getZ(i)));
      }
      expect(normal.getY(i)).toBeGreaterThan(0);
    }
    expect(mesh.material.flatShading).toBe(false);
  });

  it('patches the standard shader to blend every texture set', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    mesh.material.onBeforeCompile(shader);

    expect(shader.vertexShader).toContain('vSplat = splat;');
    expect(shader.vertexShader).toContain('vSplat2 = splat2;');
    for (const chunk of ['map_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']) {
      expect(shader.fragmentShader).not.toContain(`#include <${chunk}>`);
    }
    const used = [mesh.material.map, mesh.material.normalMap, mesh.material.roughnessMap];
    used.push(...Object.values(shader.uniforms).map((u) => u.value).filter((v) => v.isTexture));
    const ground = Object.entries(textures).filter(([path]) => path !== 'textures/waternormals.jpg' && !path.includes('Tiles130'));
    const colours = ground.filter(([path]) => path.includes('_Color'));
    for (const [, texture] of colours) expect(used).toContain(texture);
    expect(new Set(used).size).toBeLessThanOrEqual(12);
  });
});

