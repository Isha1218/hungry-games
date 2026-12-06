// A square of size×size cells. Cell (cx, cz) is at index cz*size+cx; corner
// (ix, iz) of the height field is at iz*(size+1)+ix. World x and z are in meters.
export const TERRAIN = { open: 0, forest: 1, water: 2, grass: 3, shallow: 4, ice: 5, bridge: 6 };
export const ZONE = { meadow: 0, pine: 1, snow: 2, desert: 3, marsh: 4, ruins: 5 };
export const PROP = {
  none: 0, pine: 1, snowPine: 2, rock: 3, wall: 4, cactus: 5,
  quiver: 6, deadTree: 7, bush: 8, reed: 9, crate: 10, horn: 11,
};
export const COVER = { none: 0, grass: 1, bush: 2, rock: 3, cave: 4 };
export const WATER_LEVEL = 0;

export const SIZE = 256;
const CELL = 2;
const CORNERS = SIZE + 1;
const MID = SIZE / 2;
const MAX_HEIGHT = 14;
const WATER_SHARE = 0.05; // share of corners at water level
const FOREST_SHARE = 0.55; // of the pine and snow cells
const GRASS_SHARE = 0.25; // of the land that is not forest
const TREE_CHANCE = 0.3; // per forest cell
const CENTER_FROM = MID - 4;
const CENTER_TO = MID + 4; // exclusive for cells, inclusive for corners
const CENTER_MIN_HEIGHT = 1;
const BLEND = 14; // corners over which the flat center eases into the hills
const MEADOW_RADIUS = 45; // m
const SECTOR_ORDER = [ZONE.pine, ZONE.snow, ZONE.ruins, ZONE.desert, ZONE.marsh];
const BORDER_NOISE = (12 * Math.PI) / 180;
const GULLY_DEPTH = 0.45; // share of height a gully can remove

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
  const octaves = [[valueNoise(rng, 64), 1], [valueNoise(rng, 32), 0.5], [valueNoise(rng, 16), 0.2]];
  const ridge = valueNoise(rng, 40);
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

  // Ridged noise cuts gullies: deepest along the lines where the noise crosses 0.5.
  for (let iz = 0; iz < CORNERS; iz++) {
    for (let ix = 0; ix < CORNERS; ix++) {
      const i = iz * CORNERS + ix;
      if (height[i] === WATER_LEVEL) continue;
      const line = 1 - Math.abs(ridge(ix, iz) * 2 - 1);
      height[i] *= 1 - GULLY_DEPTH * line ** 4;
      if (height[i] < 0.05) height[i] = 0.05; // a gully is never water
    }
  }

  const centerHeight = Math.max(height[MID * CORNERS + MID], CENTER_MIN_HEIGHT);
  const outside = (i) => Math.max(CENTER_FROM - i, i - CENTER_TO, 0);
  for (let iz = 0; iz < CORNERS; iz++) {
    for (let ix = 0; ix < CORNERS; ix++) {
      const i = iz * CORNERS + ix;
      const d = Math.hypot(outside(ix), outside(iz));
      if (d < BLEND) height[i] = lerp(centerHeight, height[i], smooth(d / BLEND));
      // The meadow is dry land.
      const r = Math.hypot(ix - MID, iz - MID) * CELL;
      if (r <= MEADOW_RADIUS + CELL) height[i] = Math.max(height[i], 0.3);
    }
  }
  return height;
}

// Zone sectors: five 72° wedges in a fixed clockwise order, rotated by the seed,
// with each border moved by smooth noise of up to ±12°. The meadow covers the centre.
function makeZones(rng) {
  const rotation = rng() * Math.PI * 2;
  const harmonics = [1, 2, 3].map((k) => ({ k: k * 2, phase: rng() * Math.PI * 2, w: 1 / k }));
  const wsum = harmonics.reduce((a, h) => a + h.w, 0);
  const wobble = (a) =>
    (harmonics.reduce((s, h) => s + Math.sin(h.k * a + h.phase) * h.w, 0) / wsum) * BORDER_NOISE;
  const zone = new Uint8Array(SIZE * SIZE);
  const sector = (Math.PI * 2) / 5;
  for (let cz = 0; cz < SIZE; cz++) {
    for (let cx = 0; cx < SIZE; cx++) {
      const dx = (cx + 0.5) * CELL - MID * CELL;
      const dz = (cz + 0.5) * CELL - MID * CELL;
      if (Math.hypot(dx, dz) <= MEADOW_RADIUS) continue; // meadow = 0
      // Angle grows clockwise as seen from above with z pointing down the screen.
      const a = Math.atan2(dz, dx);
      const t = (((a - rotation + wobble(a)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      zone[cz * SIZE + cx] = SECTOR_ORDER[Math.min(4, Math.floor(t / sector))];
    }
  }
  return zone;
}

export function makeGrid(rng) {
  const height = makeHeights(rng);
  const zone = makeZones(rng);
  const terrain = new Uint8Array(SIZE * SIZE); // all open
  const tree = new Uint8Array(SIZE * SIZE);

  const forestNoise = valueNoise(rng, 24);
  const grassNoise = valueNoise(rng, 12);
  const forest = new Float64Array(SIZE * SIZE);
  const grass = new Float64Array(SIZE * SIZE);
  const wooded = (i) => zone[i] === ZONE.pine || zone[i] === ZONE.snow;
  const woodNoise = [];
  for (let cz = 0; cz < SIZE; cz++) {
    for (let cx = 0; cx < SIZE; cx++) {
      const i = cz * SIZE + cx;
      forest[i] = forestNoise(cx, cz);
      grass[i] = grassNoise(cx, cz);
      if (wooded(i)) woodNoise.push(forest[i]);
    }
  }
  // Thresholds are quantiles, so every map gets every terrain type.
  const forestFrom = quantile(woodNoise, 1 - FOREST_SHARE);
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
      } else if (zone[i] === ZONE.meadow) {
        terrain[i] = TERRAIN.grass;
      } else if (wooded(i) && forest[i] > forestFrom) {
        terrain[i] = TERRAIN.forest;
        if (rng() < TREE_CHANCE) tree[i] = 1;
      } else if (grass[i] > grassFrom) {
        terrain[i] = TERRAIN.grass;
      }
    }
  }
  return {
    size: SIZE, cell: CELL, terrain, tree, height, zone,
    prop: new Uint8Array(SIZE * SIZE),
    cover: new Uint8Array(SIZE * SIZE),
    horn: { x: MID * CELL, z: MID * CELL, yaw: rng() * Math.PI * 2 },
  };
}

export function zoneAt(grid, x, z) {
  const at = (v) => clamp(Math.floor(v / grid.cell), 0, grid.size - 1);
  return grid.zone[at(z) * grid.size + at(x)];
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

const NEIGHBOURS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

// A* over 8 neighbours that avoids tree cells. Returns cell-centre waypoints from the
// first step to the cell holding `to`. Returns [] when unreachable, blocked, or already there.
export function findPath(grid, from, to) {
  const { size, cell, tree } = grid;
  const at = (v) => clamp(Math.floor(v / cell), 0, size - 1);
  const start = at(from.z) * size + at(from.x);
  const goal = at(to.z) * size + at(to.x);
  if (start === goal || tree[goal] === 1) return [];

  const gx = goal % size;
  const gz = (goal / size) | 0;
  const h = (i) => {
    const dx = Math.abs((i % size) - gx);
    const dz = Math.abs(((i / size) | 0) - gz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };

  const g = new Float64Array(size * size).fill(Infinity);
  const parent = new Int32Array(size * size).fill(-1);
  const closed = new Uint8Array(size * size);
  const heap = []; // [f, index], binary min-heap on f
  const push = (item) => {
    let i = heap.push(item) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };

  g[start] = 0;
  push([h(start), start]);
  while (heap.length) {
    const [, cur] = pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) {
      const path = [];
      for (let i = goal; i !== start; i = parent[i]) {
        path.push({ x: ((i % size) + 0.5) * cell, z: (((i / size) | 0) + 0.5) * cell });
      }
      return path.reverse();
    }
    const cx = cur % size;
    const cz = (cur / size) | 0;
    for (const [dx, dz] of NEIGHBOURS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const n = nz * size + nx;
      if (closed[n] || tree[n] === 1) continue;
      // No cutting corners past a tree.
      if (dx && dz && (tree[cz * size + nx] === 1 || tree[nz * size + cx] === 1)) continue;
      const cost = g[cur] + (dx && dz ? Math.SQRT2 : 1);
      if (cost < g[n]) {
        g[n] = cost;
        parent[n] = cur;
        push([cost + h(n), n]);
      }
    }
  }
  return [];
}
