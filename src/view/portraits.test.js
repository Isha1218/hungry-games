import { describe, expect, it } from 'vitest';
import { portraitView } from './portraits.js';

describe('portraitView', () => {
  it('looks at the head from the front', () => {
    const v = portraitView({ x: 1, y: 1.6, z: 2 });
    expect(v.position.z).toBeGreaterThan(v.target.z);
    expect(v.position.x).toBe(v.target.x);
    expect(v.target.y).toBeGreaterThan(1.6);
  });
});
