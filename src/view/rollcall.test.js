import { describe, expect, it } from 'vitest';
import { panelLabel, rollCallQueue } from './rollcall.js';

const tributes = Array.from({ length: 24 }, (_, id) => ({
  id, district: Math.floor(id / 2) + 1, gender: id % 2 ? 'girl' : 'boy', name: `N${id}`,
}));

describe('rollCallQueue', () => {
  it('orders by district then id', () => {
    expect(rollCallQueue([23, 3, 2, 10], tributes).map((t) => t.id)).toEqual([2, 3, 10, 23]);
  });
  it('is empty for nobody and skips unknown ids', () => {
    expect(rollCallQueue([], tributes)).toEqual([]);
    expect(rollCallQueue([99], tributes)).toEqual([]);
  });
  it('labels district and gender', () => {
    expect(panelLabel(tributes[3])).toBe('District 2 · girl');
  });
});
