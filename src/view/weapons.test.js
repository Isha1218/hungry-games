import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WEAPON_KINDS, attachWeapon, makeArrowMesh, makeWeaponMesh } from './weapons.js';

describe('weapon meshes', () => {
  it.each(['knife', 'spear', 'bow'])('builds a %s with geometry', (kind) => {
    expect(WEAPON_KINDS).toContain(kind);
    let meshes = 0;
    makeWeaponMesh(kind).traverse((o) => o.isMesh && meshes++);
    expect(meshes).toBeGreaterThan(0);
  });

  it('has no mesh for fists and builds an arrow', () => {
    expect(makeWeaponMesh('fists')).toBeNull();
    expect(new THREE.Box3().setFromObject(makeArrowMesh()).getSize(new THREE.Vector3()).z).toBeGreaterThan(0.5);
  });
});

describe('attachWeapon', () => {
  const makeChar = () => {
    const hand = new THREE.Bone();
    hand.name = 'hand_r';
    return { group: new THREE.Group().add(hand), hand };
  };

  it('holds one weapon on hand_r at a time and can empty the hand', () => {
    const c = makeChar();
    attachWeapon(c, 'knife');
    expect(c.hand.children).toHaveLength(1);
    attachWeapon(c, 'spear');
    expect(c.hand.children).toHaveLength(1);
    expect(c.weaponKind).toBe('spear');
    attachWeapon(c, null);
    expect(c.hand.children).toHaveLength(0);
  });

  it('does nothing without a hand_r bone', () => {
    expect(attachWeapon({ group: new THREE.Group() }, 'bow')).toBeNull();
  });
});
