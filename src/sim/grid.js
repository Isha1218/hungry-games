// A square of size×size cells. Cell (cx, cz) is at index cz*size+cx; corner
// (ix, iz) of the height field is at iz*(size+1)+ix. World x and z are in meters.
export const TERRAIN = { open: 0, forest: 1, water: 2, grass: 3 };
export const WATER_LEVEL = 0;

const SIZE = 128;
const CELL = 2;
const CORNERS = SIZE + 1;
const MAX_HEIGHT = 12;
const WATER_SHARE = 0.18; // share of corners at water level
const FOREST_SHARE = 0.35;
const GRASS_SHARE = 0.25; // of the land that is not forest
const TREE_CHANCE = 0.3; // per forest cell
const CENTER_FROM = SIZE / 2 - 4;
const CENTER_TO = SIZE / 2 + 4; // exclusive for cells, inclusive for corners
const CENTER_MIN_HEIGHT = 1;
const BLEND = 10; // corners over which the flat center eases into the hills

const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const quantile = (values, q) => Float64Array.from(values).sort()[Math.floor(q * (values.length - 1))];

// Value noise over a CORNERS×CORNERS field. `scale` is the lattice spacing in cells.
function valueNoise(rng, scale) {
  const n = Math.ceil(SIZE / scale) + 2;
  const lattice = Float64Array.from({ length: n * n }, rng);
  return (x, z) => {
    const gx = Math.floor(x / scale);
    const gz = Math.floor(z / scale);
    const tx = smooth(x / scale - gx);
    const tz = smooth(z / scale - gz);
    const i = gz * n + gx;
    return lerp(
      lerp(lattice[i], lattice[i + 1], tx),
      lerp(lattice[i + n], lattice[i + n + 1], tx),
      tz,
    );
  };
}

function makeHeights(rng) {
  const octaves = [[valueNoise(rng, 32), 1], [valueNoise(rng, 16), 0.5], [valueNoise(rng, 8), 0.2]];
  const raw = new Float64Array(CORNERS * CORNERS);
  for (let iz = 0; iz < CORNERS; iz++) {
    for (let ix = 0; ix < CORNERS; ix++) {
      raw[iz * CORNERS + ix] = octaves.reduce((sum, [noise, w]) => sum + noise(ix, iz) * w, 0);
    }
  }

  // Everything under the water level is raised to it, so water is a flat surface.
  const level = quantile(raw, WATER_SHARE);
  const top = raw.reduce((a, b) => Math.max(a, b));
  const height = Float32Array.from(raw, (v) =>
    v > level ? ((v - level) / (top - level)) * MAX_HEIGHT : WATER_LEVEL);

  const mid = SIZE / 2;
  const centerHeight = Math.max(height[mid * CORNERS + mid], CENTER_MIN_HEIGHT);
  const outside = (i) => Math.max(CENTER_FROM - i, i - CENTER_TO, 0);
  for (let iz = 0; iz < CORNERS; iz++) {
    for (let ix = 0; ix < CORNERS; ix++) {
      const d = Math.hypot(outside(ix), outside(iz));
      if (d >= BLEND) continue;
      const i = iz * CORNERS + ix;
      height[i] = lerp(centerHeight, height[i], smooth(d / BLEND));
    }
  }
  return height;
}

export function makeGrid(rng) {
  const height = makeHeights(rng);
  const terrain = new Uint8Array(SIZE * SIZE); // all open
  const tree = new Uint8Array(SIZE * SIZE);

  const forestNoise = valueNoise(rng, 12);
  const grassNoise = valueNoise(rng, 6);
  const forest = new Float64Array(SIZE * SIZE);
  const grass = new Float64Array(SIZE * SIZE);
  for (let cz = 0; cz < SIZE; cz++) {
    for (let cx = 0; cx < SIZE; cx++) {
      forest[cz * SIZE + cx] = forestNoise(cx, cz);
      grass[cz * SIZE + cx] = grassNoise(cx, cz);
    }
  }
  // Thresholds are quantiles, so every map gets every terrain type.
  const forestFrom = quantile(forest, 1 - FOREST_SHARE);
  const grassFrom = quantile(grass, 1 - GRASS_SHARE);

  const inCenter = (c) => c >= CENTER_FROM && c < CENTER_TO;
  for (let cz = 0; cz < SIZE; cz++) {
    for (let cx = 0; cx < SIZE; cx++) {
      if (inCenter(cx) && inCenter(cz)) continue;
      const i = cz * SIZE + cx;
      const c = cz * CORNERS + cx;
      const wet = [c, c + 1, c + CORNERS, c + CORNERS + 1].every((k) => height[k] === WATER_LEVEL);
      if (wet) {
        terrain[i] = TERRAIN.water;
      } else if (forest[i] > forestFrom) {
        terrain[i] = TERRAIN.forest;
        if (rng() < TREE_CHANCE) tree[i] = 1;
      } else if (grass[i] > grassFrom) {
        terrain[i] = TERRAIN.grass;
      }
    }
  }
  return { size: SIZE, cell: CELL, terrain, tree, height };
}

// Index into terrain and tree. Positions outside the arena use the nearest edge cell.
export function cellAt(grid, x, z) {
  const at = (v) => clamp(Math.floor(v / grid.cell), 0, grid.size - 1);
  return at(z) * grid.size + at(x);
}

// Bilinear blend of the four corner heights around (x, z).
export function heightAt(grid, x, z) {
  const { size, cell, height } = grid;
  const gx = clamp(x / cell, 0, size);
  const gz = clamp(z / cell, 0, size);
  const ix = Math.min(Math.floor(gx), size - 1);
  const iz = Math.min(Math.floor(gz), size - 1);
  const i = iz * (size + 1) + ix;
  return lerp(
    lerp(height[i], height[i + 1], gx - ix),
    lerp(height[i + size + 1], height[i + size + 2], gx - ix),
    gz - iz,
  );
}

export function isBlocked(grid, x, z) {
  return grid.tree[cellAt(grid, x, z)] === 1;
}
