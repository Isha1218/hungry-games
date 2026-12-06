import { describe, it, expect } from 'vitest';
import { DISTRICT_COLOURS } from './palette.js';

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function lab(hex) {
  const [r, g, b] = [hex >> 16, (hex >> 8) & 255, hex & 255].map((v) => lin(v / 255));
  const xyz = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116));
  return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])];
}

describe('palette', () => {
  it('has 12 colours', () => {
    expect(DISTRICT_COLOURS).toHaveLength(12);
    expect(new Set(DISTRICT_COLOURS).size).toBe(12);
  });
  it('keeps every pair at least ΔE 25 apart', () => {
    const labs = DISTRICT_COLOURS.map(lab);
    for (let i = 0; i < 12; i++)
      for (let j = i + 1; j < 12; j++) {
        const d = Math.hypot(...labs[i].map((v, k) => v - labs[j][k]));
        expect(d, `${i + 1} vs ${j + 1}`).toBeGreaterThanOrEqual(25);
      }
  });
});
