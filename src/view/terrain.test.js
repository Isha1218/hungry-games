import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TERRAIN, heightAt } from '../sim/grid.js';
import { makeState } from '../sim/state.js';
import { ASSETS } from './assets.js';
import { bedHeights, makeGrass, makeTerrain, makeTrees, splatWeights } from './terrain.js';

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
const at = (g, ix, iz) => [...splatWeights(g).slice((iz * (g.size + 1) + ix) * 3).slice(0, 3)];
// Open ground climbing along x at `degrees`.
const ramp = (degrees) => flat(TERRAIN.open, (ix) => ix * 2 * Math.tan((degrees * Math.PI) / 180));

describe('splatWeights', () => {
  it('sums to 1 at each corner', () => {
    const weights = splatWeights(grid);
    expect(weights).toHaveLength((grid.size + 1) ** 2 * 3);
    for (let i = 0; i < weights.length; i += 3) {
      expect(weights[i] + weights[i + 1] + weights[i + 2]).toBeCloseTo(1);
      expect(Math.min(weights[i], weights[i + 1], weights[i + 2])).toBeGreaterThanOrEqual(0);
    }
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

  it('patches the standard shader to blend all three texture sets', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    mesh.material.onBeforeCompile(shader);

    expect(shader.vertexShader).toContain('vSplat = splat;');
    for (const chunk of ['map_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']) {
      expect(shader.fragmentShader).not.toContain(`#include <${chunk}>`);
    }
    const used = [mesh.material.map, mesh.material.normalMap, mesh.material.roughnessMap];
    used.push(...Object.values(shader.uniforms).map((u) => u.value).filter((v) => v.isTexture));
    const ground = Object.entries(textures).filter(([path]) => path !== 'textures/waternormals.jpg');
    expect(new Set(used)).toEqual(new Set(ground.map(([, texture]) => texture)));
  });
});

describe('tree view', () => {
  it('draws each tree', () => {
    for (const part of makeTrees(grid).children) expect(part.count).toBe(count(grid.tree, 1));
  });
});

describe('grass view', () => {
  it('covers grass cells with tufts', () => {
    expect(makeGrass(grid).count).toBe(count(grid.terrain, TERRAIN.grass) * 4);
  });
});
