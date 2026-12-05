import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { makeFigure } from './figure.js';

describe('figure', () => {
  it('stands 1.8 m tall on its origin', () => {
    const bounds = new THREE.Box3().setFromObject(makeFigure(1).group);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(1.8);
  });

  it('tints each district differently', () => {
    const tint = (d) => makeFigure(d).group.children[0].material.color.getHex();
    expect(new Set(Array.from({ length: 12 }, (_, i) => tint(i + 1))).size).toBe(12);
  });

  it('swings its limbs while walking and rests when still', () => {
    const { legs, arms, walk } = makeFigure(1);
    walk(0.3);
    expect(legs[0].rotation.x).not.toBe(0);
    expect(legs[1].rotation.x).toBe(-legs[0].rotation.x);
    expect(arms[0].rotation.x).toBe(legs[1].rotation.x);
    walk(0);
    expect(Math.abs(legs[0].rotation.x)).toBe(0);
  });
});
