import { heightAt, makeGrid } from './grid.js';
import { scatterItems } from './items.js';
import { makeRng } from './rng.js';

// World x and z run from 0 to 256 m, so the arena center is (128, 128).
const CENTER = 128;

function makeTribute(id, district) {
  return {
    id,
    district,
    pos: { x: CENTER, y: 0, z: CENTER },
    vel: { y: 0 },
    yaw: 0,
    onGround: true,
    health: 100,
    hunger: 100,
    inv: [null, null, null, null],
    alive: true,
    cause: null,
  };
}

export function makeState(seed) {
  const rng = makeRng(seed);
  const grid = makeGrid(rng);
  const player = makeTribute(0, 1);
  player.pos.y = heightAt(grid, player.pos.x, player.pos.z);
  return { grid, tributes: [player], items: scatterItems(grid, rng), time: 0 };
}
