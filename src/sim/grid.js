import { makeRng } from './rng.js';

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
const CANYON_DEPTH = 8;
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


const TAU = Math.PI * 2;
const RIVER_HALF = 2; // cells: 8 m wide
const PINCH_HALF = 1.5; // the narrow point under the log
const FORD_LEN = 4; // cells: 8 m

// Features are planned on a sub-rng and carved into the heights before terrain is
// assigned. `over[i]` holds terrain+1 to force a cell's terrain, `blk[i]` forces a block,
// and `band[i]` marks cells flattened to water level by the river.
function carveFeatures(height, zone, r) {
  const over = new Uint8Array(SIZE * SIZE);
  const blk = new Uint8Array(SIZE * SIZE);
  const band = new Uint8Array(SIZE * SIZE);
  const taken = new Uint8Array(SIZE * SIZE);
  const info = {};

  // River: runs edge to edge along one axis, at least 70 m from the centre.
  const alongX = r() < 0.5;
  const side = r() < 0.5 ? -1 : 1;
  const base = 46 + r() * 10;
  const ph0 = r() * TAU;
  const ph1 = r() * TAU;
  const centre = (u) =>
    MID + side * Math.max(40, base + 4 * Math.sin((u * TAU) / 90 + ph0) + 3 * Math.sin((u * TAU) / 47 + ph1));
  const fordStarts = [20 + r() * 50, 100 + r() * 50, 180 + r() * 46].map(Math.floor);
  const bridge = 78 + Math.floor(r() * 16);
  const at = (u, v) => (alongX ? v * SIZE + u : u * SIZE + v);
  const cat = (u, v) => (alongX ? v * CORNERS + u : u * CORNERS + v);

  for (let u = 0; u < SIZE; u++) {
    const c = centre(u + 0.5);
    const hw = Math.abs(u - bridge) <= 3 ? PINCH_HALF : RIVER_HALF;
    const ford = fordStarts.some((f) => u >= f && u < f + FORD_LEN);
    for (let v = 0; v < SIZE; v++) {
      const dv = Math.abs(v + 0.5 - c);
      if (dv <= 8) taken[at(u, v)] = 1;
      if (dv <= 4.5) band[at(u, v)] = 1;
      if (dv <= hw) {
        over[at(u, v)] = (ford ? TERRAIN.shallow : u === bridge ? TERRAIN.bridge : TERRAIN.water) + 1;
      }
    }
  }
  for (let iu = 0; iu < CORNERS; iu++) {
    const c = centre(iu);
    for (let iv = 0; iv < CORNERS; iv++) {
      const d = Math.abs(iv - c);
      const k = cat(iu, iv);
      if (d <= 3.5) height[k] = WATER_LEVEL;
      else if (d < 7) height[k] *= smooth((d - 3.5) / 3.5);
    }
  }
  info.river = { alongX, bridge, fordStarts };

  const free = (x0, z0, x1, z1) => {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || z < 0 || x >= SIZE || z >= SIZE) return false;
        if (taken[z * SIZE + x]) return false;
      }
    }
    return true;
  };
  const inZone = (x0, z0, x1, z1, id) => {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (zone[z * SIZE + x] !== id) return false;
    return true;
  };
  const claim = (x0, z0, x1, z1) => {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) taken[z * SIZE + x] = 1;
  };
  // A random square of cells (half-size m) fully in one zone and clear of other features.
  const findSquare = (zoneId, m, tries = 4000) => {
    for (let n = 0; n < tries; n++) {
      const cx = m + Math.floor(r() * (SIZE - 2 * m));
      const cz = m + Math.floor(r() * (SIZE - 2 * m));
      if (free(cx - m, cz - m, cx + m, cz + m) && inZone(cx - m, cz - m, cx + m, cz + m, zoneId)) {
        claim(cx - m, cz - m, cx + m, cz + m);
        return { cx, cz };
      }
    }
    return null;
  };

  // Canyon: 16 m wide, 60-80 m long, sunk 8 m, in the desert. Its walls are steep
  // slopes; t3 adds the rock props.
  const alongC = r() < 0.5;
  const len = 30 + Math.floor(r() * 11);
  const wid = 8;
  const M = 8;
  for (let n = 0; n < 4000; n++) {
    const w = alongC ? len : wid;
    const h = alongC ? wid : len;
    const x0 = M + Math.floor(r() * (SIZE - w - 2 * M));
    const z0 = M + Math.floor(r() * (SIZE - h - 2 * M));
    if (!free(x0 - M, z0 - M, x0 + w + M, z0 + h + M)) continue;
    if (!inZone(x0 - M, z0 - M, x0 + w + M, z0 + h + M, ZONE.desert)) continue;
    claim(x0 - M, z0 - M, x0 + w + M, z0 + h + M);
    const a0 = alongC ? x0 : z0;
    const b0 = alongC ? z0 : x0;
    const a1 = a0 + len;
    const b1 = b0 + wid;
    const cl = (a, b) => (alongC ? b * CORNERS + a : a * CORNERS + b);
    for (let ia = a0 - 6; ia <= a1 + 6; ia++) {
      for (let ib = b0 - 4; ib <= b1 + 4; ib++) {
        const da = Math.max(0, a0 - ia, ia - a1);
        const dc = Math.max(0, b0 - ib, ib - b1);
        if (da >= 6 || dc >= 4) continue;
        const k = cl(ia, ib);
        const orig = height[k];
        const rim = Math.max(orig, CANYON_DEPTH + 0.5);
        const wall = dc <= 1 ? lerp(0.5, rim, dc) : lerp(rim, orig, smooth((dc - 1) / 3));
        height[k] = lerp(wall, orig, smooth(da / 6));
      }
    }
    for (let a = a0; a < a1; a++) {
      for (let b = b0 - 1; b <= b1; b++) {
        over[alongC ? b * SIZE + a : a * SIZE + b] = TERRAIN.open + 1;
      }
    }
    info.canyon = { alongX: alongC, a0, a1, b0, b1 };
    break;
  }

  // Oasis: a 16 m pond ringed with grass, in the desert.
  const oasis = findSquare(ZONE.desert, 10);
  if (oasis) {
    const px = oasis.cx + 0.5;
    const pz = oasis.cz + 0.5;
    for (let iz = oasis.cz - 10; iz <= oasis.cz + 11; iz++) {
      for (let ix = oasis.cx - 10; ix <= oasis.cx + 11; ix++) {
        const d = Math.hypot(ix - px, iz - pz);
        const k = iz * CORNERS + ix;
        if (d <= 4.8) height[k] = WATER_LEVEL;
        else if (d < 8) height[k] *= smooth((d - 4.8) / 3.2);
      }
    }
    for (let z = oasis.cz - 8; z <= oasis.cz + 8; z++) {
      for (let x = oasis.cx - 8; x <= oasis.cx + 8; x++) {
        const d = Math.hypot(x + 0.5 - px, z + 0.5 - pz);
        if (d <= 4) over[z * SIZE + x] = TERRAIN.water + 1;
        else if (d <= 6.5) over[z * SIZE + x] = TERRAIN.grass + 1;
      }
    }
    info.oasis = { x: oasis.cx, z: oasis.cz };
  }

  // Frozen pond: about 20 m across, flat ice you can walk on, in the snow.
  const pond = findSquare(ZONE.snow, 10);
  if (pond) {
    const px = pond.cx + 0.5;
    const pz = pond.cz + 0.5;
    const level = Math.max(height[pond.cz * CORNERS + pond.cx], 0.5);
    for (let iz = pond.cz - 10; iz <= pond.cz + 11; iz++) {
      for (let ix = pond.cx - 10; ix <= pond.cx + 11; ix++) {
        const d = Math.hypot(ix - px, iz - pz);
        const k = iz * CORNERS + ix;
        if (d <= 5.8) height[k] = level;
        else if (d < 9) height[k] = lerp(level, height[k], smooth((d - 5.8) / 3.2));
      }
    }
    for (let z = pond.cz - 9; z <= pond.cz + 9; z++) {
      for (let x = pond.cx - 9; x <= pond.cx + 9; x++) {
        if (Math.hypot(x + 0.5 - px, z + 0.5 - pz) <= 5) over[z * SIZE + x] = TERRAIN.ice + 1;
      }
    }
    info.pond = { x: pond.cx, z: pond.cz };
  }
  return { over, blk, band, info };
}


const WALK = (g, i) => g.terrain[i] === TERRAIN.open || g.terrain[i] === TERRAIN.grass;
const HORN_LEN = 6; // m from the centre to the tip, opposite the mouth
const CRATES = 8;
const CRATE_RADIUS = 6; // m

// Props, the horn footprint, cover and a flood fill so no dry cell is sealed off.
function placeProps(g, over, r) {
  const { terrain, tree, prop, cover, zone } = g;
  const N = SIZE * SIZE;
  const inCenter = (c) => c >= CENTER_FROM && c < CENTER_TO;
  const protect = new Uint8Array(N); // horn and crates are never cleared
  const free = (cx, cz) =>
    cx > 1 && cz > 1 && cx < SIZE - 2 && cz < SIZE - 2 && !(inCenter(cx) && inCenter(cz)) &&
    !over[cz * SIZE + cx] && WALK(g, cz * SIZE + cx) && !tree[cz * SIZE + cx] && !prop[cz * SIZE + cx];
  const put = (cx, cz, p, blocks) => {
    const i = cz * SIZE + cx;
    prop[i] = p;
    tree[i] = blocks ? 1 : 0;
  };

  // Existing trees become pines.
  for (let i = 0; i < N; i++) {
    if (tree[i] && !over[i]) prop[i] = zone[i] === ZONE.snow ? PROP.snowPine : PROP.pine;
  }

  // Horn: a narrow body from the tip to the centre; the flared mouth stays open.
  const dx = Math.sin(g.horn.yaw);
  const dz = Math.cos(g.horn.yaw);
  const hornCells = [];
  for (let cz = MID - 5; cz < MID + 5; cz++) {
    for (let cx = MID - 5; cx < MID + 5; cx++) {
      const px = (cx + 0.5) * CELL - g.horn.x;
      const pz = (cz + 0.5) * CELL - g.horn.z;
      const t = px * dx + pz * dz; // along the axis, + toward the mouth
      const d = Math.abs(px * dz - pz * dx);
      if (t >= -HORN_LEN && t <= -2 && d <= 1.5 + (t + HORN_LEN) * 0.1) {
        put(cx, cz, PROP.horn, true);
        protect[cz * SIZE + cx] = 1;
        hornCells.push(cz * SIZE + cx);
      }
    }
  }
  // Crates ring the horn, leaving the mouth clear.
  for (let k = 0; k < CRATES; k++) {
    const a = g.horn.yaw + ((40 + (k * 280) / (CRATES - 1)) * Math.PI) / 180;
    const cx = Math.floor((g.horn.x + Math.sin(a) * CRATE_RADIUS) / CELL);
    const cz = Math.floor((g.horn.z + Math.cos(a) * CRATE_RADIUS) / CELL);
    const i = cz * SIZE + cx;
    if (prop[i] === PROP.none) {
      put(cx, cz, PROP.crate, true);
      protect[i] = 1;
    }
  }

  // Zone props.
  const scatter = (zoneId, chance, p, blocks) => {
    for (let cz = 0; cz < SIZE; cz++) {
      for (let cx = 0; cx < SIZE; cx++) {
        if (zone[cz * SIZE + cx] === zoneId && free(cx, cz) && r() < chance) put(cx, cz, p, blocks);
      }
    }
  };
  scatter(ZONE.meadow, 0.01, PROP.bush, false);
  scatter(ZONE.pine, 0.03, PROP.bush, false);
  scatter(ZONE.snow, 0.015, PROP.bush, false);
  scatter(ZONE.desert, 0.012, PROP.cactus, true);
  scatter(ZONE.desert, 0.006, PROP.quiver, true);
  scatter(ZONE.marsh, 0.012, PROP.deadTree, true);
  scatter(ZONE.marsh, 0.1, PROP.reed, false);
  scatter(ZONE.marsh, 0.02, PROP.bush, false);
  scatter(ZONE.ruins, 0.01, PROP.bush, false);

  // Ruins: rock clusters, broken walls and caves.
  const inRuins = (cx, cz) => cx >= 0 && cz >= 0 && cx < SIZE && cz < SIZE && zone[cz * SIZE + cx] === ZONE.ruins;
  const clusters = 70;
  for (let n = 0, made = 0; n < 3000 && made < clusters; n++) {
    const cx = Math.floor(r() * SIZE);
    const cz = Math.floor(r() * SIZE);
    if (!inRuins(cx, cz) || !free(cx, cz)) continue;
    made++;
    const cnt = 2 + Math.floor(r() * 3);
    for (let k = 0; k < cnt; k++) {
      const x = cx + Math.floor(r() * 3) - 1;
      const z = cz + Math.floor(r() * 3) - 1;
      if (inRuins(x, z) && free(x, z)) put(x, z, PROP.rock, true);
    }
  }
  for (let n = 0, made = 0; n < 3000 && made < 40; n++) {
    const cx = Math.floor(r() * SIZE);
    const cz = Math.floor(r() * SIZE);
    const horiz = r() < 0.5;
    const len = 3 + Math.floor(r() * 4);
    const cells = [];
    for (let k = 0; k < len; k++) cells.push(horiz ? [cx + k, cz] : [cx, cz + k]);
    if (!cells.every(([x, z]) => inRuins(x, z) && free(x, z))) continue;
    made++;
    cells.forEach(([x, z], k) => {
      if (k % 4 !== 3) put(x, z, PROP.wall, true); // gaps make it broken
    });
  }
  const caves = [];
  for (let n = 0; n < 4000 && caves.length < 6; n++) {
    const cx = 2 + Math.floor(r() * (SIZE - 4));
    const cz = 2 + Math.floor(r() * (SIZE - 4));
    const open = Math.floor(r() * 4); // the side that stays open
    const side = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const around = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) around.push([cx + a, cz + b]);
    if (!around.every(([x, z]) => inRuins(x, z) && free(x, z))) continue;
    for (const [x, z] of around) {
      if (x === cx && z === cz) continue;
      const ox = x - cx;
      const oz = z - cz;
      if (ox === side[open][0] * 1 && oz === side[open][1] * 1) continue; // mouth
      if (ox * side[open][0] + oz * side[open][1] > 0) continue; // keep the mouth side open
      put(x, z, PROP.rock, true);
    }
    caves.push(cz * SIZE + cx);
  }

  // Flood fill from the centre; clear blocking props that seal off dry cells.
  const reach = new Uint8Array(N);
  const queue = new Int32Array(N);
  const flood = () => {
    reach.fill(0);
    let head = 0;
    let tail = 0;
    const start = MID * SIZE + MID;
    reach[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++];
      const x = i % SIZE;
      const z = (i / SIZE) | 0;
      for (const [ax, az] of NEIGHBOURS) {
        const nx = x + ax;
        const nz = z + az;
        if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
        const j = nz * SIZE + nx;
        if (reach[j] || tree[j] || terrain[j] === TERRAIN.water) continue;
        if (ax && az && (tree[z * SIZE + nx] || tree[nz * SIZE + x])) continue;
        reach[j] = 1;
        queue[tail++] = j;
      }
    }
  };
  const lostDry = (j) => !tree[j] && !reach[j] && terrain[j] !== TERRAIN.water;
  const around = (i, rad, fn) => {
    const x = i % SIZE;
    const z = (i / SIZE) | 0;
    for (let az = -rad; az <= rad; az++) {
      for (let ax = -rad; ax <= rad; ax++) {
        const nx = x + ax;
        const nz = z + az;
        if (nx >= 0 && nz >= 0 && nx < SIZE && nz < SIZE && fn(nz * SIZE + nx)) return true;
      }
    }
    return false;
  };
  for (let guard = 0; guard < 400; guard++) {
    flood();
    const pick = (rad) => {
      const out = [];
      for (let i = 0; i < N; i++) {
        if (!tree[i] || protect[i] || over[i]) continue;
        if (around(i, 1, (j) => reach[j]) && around(i, rad, lostDry)) out.push(i);
      }
      return out;
    };
    // Prefer cells that touch both sides; otherwise cut through thicker barriers.
    const cleared = pick(1).length ? pick(1) : pick(3);
    if (!cleared.length) break;
    for (const i of cleared) {
      tree[i] = 0;
      prop[i] = PROP.none;
    }
  }

  // A pocket of land can be cut off by a lake. Lay a shallow ford across the water.
  const parent = new Int32Array(N);
  for (let guard = 0; guard < 100; guard++) {
    flood();
    parent.fill(-1);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < N; i++) if (reach[i]) { parent[i] = i; queue[tail++] = i; }
    let hit = -1;
    while (head < tail && hit < 0) {
      const i = queue[head++];
      const x = i % SIZE;
      const z = (i / SIZE) | 0;
      for (const [ax, az] of NEIGHBOURS.slice(0, 4)) {
        const nx = x + ax;
        const nz = z + az;
        if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE) continue;
        const j = nz * SIZE + nx;
        if (parent[j] >= 0) continue;
        if (terrain[j] === TERRAIN.water) {
          parent[j] = i;
          queue[tail++] = j;
        } else if (lostDry(j) && terrain[i] === TERRAIN.water) {
          parent[j] = i;
          hit = j;
          break;
        }
      }
    }
    if (hit < 0) break;
    for (let i = parent[hit]; terrain[i] === TERRAIN.water; i = parent[i]) terrain[i] = TERRAIN.shallow;
  }

  // Cover.
  const rockish = (i) => prop[i] === PROP.rock || prop[i] === PROP.wall;
  for (let cz = 0; cz < SIZE; cz++) {
    for (let cx = 0; cx < SIZE; cx++) {
      const i = cz * SIZE + cx;
      if (tree[i] || !WALK(g, i)) continue;
      if (terrain[i] === TERRAIN.grass) cover[i] = COVER.grass;
      if (prop[i] === PROP.bush) cover[i] = COVER.bush;
      else if (NEIGHBOURS.some(([a, b]) => {
        const x = cx + a;
        const z = cz + b;
        return x >= 0 && z >= 0 && x < SIZE && z < SIZE && rockish(z * SIZE + x);
      })) cover[i] = COVER.rock;
    }
  }
  for (const i of caves) if (!tree[i]) cover[i] = COVER.cave;
}

export function makeGrid(rng) {
  const height = makeHeights(rng);
  const zone = makeZones(rng);
  const features = carveFeatures(height, zone, makeRng(Math.floor(rng() * 4294967296)));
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
  // Features win over everything else. Flattened non-river cells in the river band dry out.
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (features.over[i]) {
      terrain[i] = features.over[i] - 1;
      tree[i] = features.blk[i];
    } else if (features.band[i] && terrain[i] === TERRAIN.water) {
      terrain[i] = TERRAIN.open;
    }
  }
  const horn = { x: MID * CELL, z: MID * CELL, yaw: rng() * Math.PI * 2 };
  const prop = new Uint8Array(SIZE * SIZE);
  const cover = new Uint8Array(SIZE * SIZE);
  const grid = { features: features.info, size: SIZE, cell: CELL, terrain, tree, height, zone, prop, cover, horn };
  placeProps(grid, features.over, makeRng(Math.floor(rng() * 4294967296)));
  return grid;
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

const scratch = { n: 0, g: null, parent: null, closed: null };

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

  if (scratch.n !== size * size) {
    scratch.n = size * size;
    scratch.g = new Float64Array(size * size);
    scratch.parent = new Int32Array(size * size);
    scratch.closed = new Uint8Array(size * size);
  }
  const { g, parent, closed } = scratch;
  g.fill(Infinity);
  parent.fill(-1);
  closed.fill(0);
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
