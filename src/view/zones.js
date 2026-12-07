import { ZONE } from '../sim/grid.js';

export const ZONE_COUNT = 6;
const BLEND_RADIUS = 7; // cells either side: a box of about 30 m

// Box blur of one channel (n×n cells) along one axis, normalised at the edges.
function blurAxis(src, n, alongX) {
  const out = new Float32Array(src.length);
  const stride = alongX ? 1 : n;
  const line = alongX ? n : 1;
  for (let l = 0; l < n; l++) {
    const base = l * line;
    let sum = 0;
    let count = 0;
    for (let k = 0; k < Math.min(BLEND_RADIUS, n); k++) {
      sum += src[base + k * stride];
      count++;
    }
    for (let k = 0; k < n; k++) {
      const add = k + BLEND_RADIUS;
      if (add < n) {
        sum += src[base + add * stride];
        count++;
      }
      const drop = k - BLEND_RADIUS - 1;
      if (drop >= 0) {
        sum -= src[base + drop * stride];
        count--;
      }
      out[base + k * stride] = sum / count;
    }
  }
  return out;
}

// Six zone weights (meadow, pine, snow, desert, marsh, ruins) per grid corner,
// summing to 1. Each sim cell has one zone; this blurs them over a ~30 m band.
export function zoneWeights(grid) {
  const { size } = grid;
  const corners = size + 1;
  const channels = [];
  for (let z = 0; z < ZONE_COUNT; z++) {
    const one = new Float32Array(size * size);
    for (let i = 0; i < one.length; i++) {
      if ((grid.zone ? grid.zone[i] : ZONE.meadow) === z) one[i] = 1;
    }
    channels.push(blurAxis(blurAxis(one, size, true), size, false));
  }
  const out = new Float32Array(corners * corners * ZONE_COUNT);
  for (let iz = 0; iz < corners; iz++) {
    for (let ix = 0; ix < corners; ix++) {
      const o = (iz * corners + ix) * ZONE_COUNT;
      let total = 0;
      let n = 0;
      for (let cz = Math.max(iz - 1, 0); cz <= Math.min(iz, size - 1); cz++) {
        for (let cx = Math.max(ix - 1, 0); cx <= Math.min(ix, size - 1); cx++) {
          for (let z = 0; z < ZONE_COUNT; z++) out[o + z] += channels[z][cz * size + cx];
          n++;
        }
      }
      for (let z = 0; z < ZONE_COUNT; z++) {
        out[o + z] /= n;
        total += out[o + z];
      }
      for (let z = 0; z < ZONE_COUNT; z++) out[o + z] /= total;
    }
  }
  return out;
}
