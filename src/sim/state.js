import { heightAt, makeGrid, TERRAIN } from './grid.js';
import { scatterItems } from './items.js';
import { pickNames } from './names.js';
import { makeRng } from './rng.js';

// World x and z run from 0 to 256 m, so the arena center is (128, 128).
const CENTER = 128;

export const TRIBUTES = 24;
export const RING_RADIUS = 14;

export function platformOf(i) {
  const a = (i * 15 * Math.PI) / 180;
  return { x: CENTER + RING_RADIUS * Math.cos(a), z: CENTER + RING_RADIUS * Math.sin(a) };
}

function makeTribute(id, grid) {
  const platform = platformOf(id);
  return {
    id,
    district: Math.floor(id / 2) + 1,
    pos: { x: platform.x, y: heightAt(grid, platform.x, platform.z), z: platform.z },
    vel: { y: 0 },
    // Facing the centre: yaw 0 faces +z, so yaw = atan2(dx, dz).
    yaw: Math.atan2(CENTER - platform.x, CENTER - platform.z),
    onGround: true,
    health: 100,
    hunger: 100,
    inv: [null, null, null, null],
    alive: true,
    cause: null,
    platform,
    equip: null,
    cooldown: 0,
    kills: 0,
    lastHitBy: null,
  };
}

// Make the cells around each platform open and tree-free.
function clearPlatforms(grid, tributes) {
  for (const { platform } of tributes) {
    const cx = Math.floor(platform.x / grid.cell);
    const cz = Math.floor(platform.z / grid.cell);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        const z = cz + dz;
        if (x < 0 || z < 0 || x >= grid.size || z >= grid.size) continue;
        grid.terrain[z * grid.size + x] = TERRAIN.open;
        grid.tree[z * grid.size + x] = 0;
      }
    }
  }
}

export function makeState(seed) {
  const rng = makeRng(seed);
  const grid = makeGrid(rng);
  const tributes = Array.from({ length: TRIBUTES }, (_, i) => makeTribute(i, grid));
  clearPlatforms(grid, tributes);
  const items = scatterItems(grid, rng);
  // Names and traits use their own rng so the grid and items stay the same.
  const trng = makeRng(seed + ':tributes');
  const names = { boy: pickNames(trng, 'boy', 12), girl: pickNames(trng, 'girl', 12) };
  for (const t of tributes) {
    t.gender = t.id % 2 === 0 ? 'boy' : 'girl';
    t.name = names[t.gender][Math.floor(t.id / 2)];
    const trait = () => 0.2 + trng() * 0.7;
    t.traits = { aggression: trait(), caution: trait(), loyalty: trait() };
  }
  return {
    fallen: [],
    ai: {},
    grid,
    tributes,
    items,
    time: 0,
    phase: 'countdown',
    countdown: 10,
    arrows: [],
    nextItemId: items.length,
    winner: null,
  };
}
