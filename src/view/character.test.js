import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { bindByBoneName, headTriangles, makeCharacter } from './character.js';

const file = (path) => new URL(`../../public/assets/${path}`, import.meta.url);
const pad = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
const uint32 = (...values) => Buffer.from(new Uint32Array(values).buffer);

// Parses a real .gltf and its .bin without their images, which Node cannot decode.
function loadModel(path) {
  const json = JSON.parse(readFileSync(file(path), 'utf8'));
  const bin = pad(readFileSync(file(path.replace(/gltf$/, 'bin'))), 0);
  delete json.images;
  delete json.textures;
  json.materials = json.materials.map(({ name }) => ({ name }));
  delete json.buffers[0].uri;
  const text = pad(Buffer.from(JSON.stringify(json)), ' ');
  const glb = Buffer.concat([
    uint32(0x46546c67, 2, 28 + text.length + bin.length),
    uint32(text.length, 0x4e4f534a),
    text,
    uint32(bin.length, 0x004e4942),
    bin,
  ]);
  return new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
}

const assets = { gltf: {} };
beforeAll(async () => {
  for (const path of [
    'characters/Male_Ranger.gltf',
    'characters/Superhero_Male_FullBody.gltf',
    'characters/hair/Hair_SimpleParted.gltf',
    'characters/hair/Eyebrows_Regular.gltf',
  ]) {
    assets.gltf[path] = await loadModel(path);
  }
  assets.gltf['animations/UAL1_Standard.glb'] = { animations: [new THREE.AnimationClip('Idle_Loop', 1, [])] };
});
afterEach(() => vi.restoreAllMocks());

const skinnedMeshes = (object) => {
  const found = [];
  object.traverse((o) => o.isSkinnedMesh && found.push(o));
  return found;
};

describe('headTriangles', () => {
  const names = ['spine_03', 'neck_01', 'Head'];
  // One vertex per row: weights on spine_03, neck_01 and Head.
  const weights = [
    [0, 0, 1],
    [0.5, 0.25, 0.25],
    [0, 1, 0],
    [0.6, 0.2, 0.2],
  ];
  const skinIndex = weights.flatMap(() => [0, 1, 2, 0]);
  const skinWeight = weights.flatMap((w) => [...w, 0]);

  it('keeps a triangle only if all three vertices are half on the head and neck', () => {
    expect(headTriangles(skinIndex, skinWeight, [0, 1, 2, 0, 2, 3], names)).toEqual([0, 1, 2]);
  });

  it('keeps nothing without head bones', () => {
    expect(headTriangles(skinIndex, skinWeight, [0, 1, 2], ['a', 'b', 'c'])).toEqual([]);
  });

  it('cuts only the head and neck from the real base character', () => {
    const body = assets.gltf['characters/Superhero_Male_FullBody.gltf'].scene.getObjectByName('SuperHero_Male');
    const { skinIndex, skinWeight, position } = body.geometry.attributes;
    const rows = (a) => Array.from({ length: a.count }, (_, i) => [0, 1, 2, 3].map((c) => a.getComponent(i, c))).flat();
    const { bones, boneInverses } = body.skeleton;
    const names = bones.map((b) => b.name);
    const kept = headTriangles(rows(skinIndex), rows(skinWeight), body.geometry.index.array, names);

    expect(kept.length).toBeGreaterThan(0);
    const neck = new THREE.Vector3().setFromMatrixPosition(boneInverses[names.indexOf('neck_01')].clone().invert());
    const vertex = new THREE.Vector3();
    const lowest = Math.min(
      ...kept.map((i) => vertex.fromBufferAttribute(position, i).applyMatrix4(body.bindMatrix).y),
    );
    expect(lowest).toBeGreaterThan(neck.y - 0.05);
  });
});

describe('bindByBoneName', () => {
  const rig = (...names) => {
    const bones = names.map((name) => Object.assign(new THREE.Bone(), { name }));
    return new THREE.Skeleton(bones);
  };
  const mesh = (skeleton) => {
    const skinned = new THREE.SkinnedMesh(new THREE.BufferGeometry());
    skinned.bind(skeleton, new THREE.Matrix4());
    return skinned;
  };

  it('uses the target bones in the order of the mesh, with its own bind pose', () => {
    const own = rig('Head', 'neck_01');
    const target = rig('neck_01', 'root', 'Head');
    const skinned = mesh(own);
    expect(bindByBoneName(skinned, target)).toEqual([]);
    expect(skinned.skeleton.bones).toEqual([target.bones[2], target.bones[0]]);
    expect(skinned.skeleton.boneInverses).toEqual(own.boneInverses);
  });

  it('names the missing bones and leaves the mesh alone', () => {
    const own = rig('Head', 'tail');
    const skinned = mesh(own);
    expect(bindByBoneName(skinned, rig('Head'))).toEqual(['tail']);
    expect(skinned.skeleton).toBe(own);
  });
});

describe('makeCharacter', () => {
  const parts = (character) => skinnedMeshes(character.group);
  const named = (character, name) => character.group.getObjectByName(name);

  it('adds a head and eyes on the outfit skeleton, hides the hood and has no base eyebrows', () => {
    const character = makeCharacter(assets, { district: 1 });
    const skeleton = named(character, 'Male_Ranger_Legs').skeleton;
    for (const name of ['head', 'Eyes']) {
      expect(named(character, name).skeleton.bones).toEqual(skeleton.bones);
    }
    expect(named(character, 'Male_Ranger_Head_Hood').visible).toBe(false);
    expect(named(character, 'Eyebrows')).toBeUndefined();
    expect(named(character, 'SuperHero_Male')).toBeUndefined();
    expect(parts(character).every((m) => !m.frustumCulled)).toBe(true);
    expect(character.clips.map((c) => c.name)).toContain('Idle_Loop');
  });

  it('adds the hair and eyebrows on the outfit skeleton, at head height', () => {
    const character = makeCharacter(assets, { district: 1 });
    character.group.updateMatrixWorld(true);
    const skeleton = named(character, 'Male_Ranger_Legs').skeleton;
    const vertex = new THREE.Vector3();
    for (const name of ['Hair_SimpleParted', 'Eyebrows_Regular']) {
      const mesh = named(character, name);
      expect(mesh.skeleton.bones).toEqual(skeleton.bones);
      const bounds = new THREE.Box3();
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        bounds.expandByPoint(mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld));
      }
      expect(bounds.min.y).toBeGreaterThan(1.55);
      expect(bounds.max.y).toBeLessThan(1.9);
    }
  });

  it('skips hair with a bone the skeleton lacks and warns, naming it', () => {
    const hair = assets.gltf['characters/hair/Hair_SimpleParted.gltf'].scene.getObjectByName('Hair_SimpleParted');
    const bone = hair.skeleton.bones.find((b) => b.name === 'Head');
    bone.name = 'tail';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const character = makeCharacter(assets, { district: 1 });
    bone.name = 'Head';
    expect(named(character, 'Hair_SimpleParted')).toBeUndefined();
    expect(named(character, 'Eyebrows_Regular')).toBeDefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('tail'));
  });

  it('narrows the lower neck of the head, leaving the face and the loaded model as they were', () => {
    const body = assets.gltf['characters/Superhero_Male_FullBody.gltf'].scene.getObjectByName('SuperHero_Male');
    const original = body.geometry.attributes.position;
    const before = original.array.slice();
    const head = named(makeCharacter(assets, { district: 1 }), 'head');
    const { position } = head.geometry.attributes;
    const nape = [];
    for (const i of head.geometry.index.array) {
      if (original.getY(i) > 1.65 || original.getZ(i) > 0.05) {
        expect(position.getX(i)).toBe(original.getX(i));
        expect(position.getZ(i)).toBeCloseTo(original.getZ(i));
      } else if (original.getY(i) < 1.6 && original.getZ(i) < -0.05) {
        nape.push(position.getZ(i) - original.getZ(i));
      }
    }
    expect(nape.length).toBeGreaterThan(0);
    expect(Math.min(...nape)).toBeGreaterThan(0);
    expect(original.array).toEqual(before);
  });

  it('stands about 1.8 m tall on its origin', () => {
    const character = makeCharacter(assets, { district: 1 });
    character.group.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    const vertex = new THREE.Vector3();
    for (const mesh of parts(character).filter((m) => m.visible)) {
      for (const i of mesh.geometry.index.array) {
        bounds.expandByPoint(mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld));
      }
    }
    expect(bounds.min.y).toBeCloseTo(0, 1);
    expect(bounds.max.y).toBeCloseTo(1.8, 1);
  });

  it('tints each district differently without touching the loaded material or the skin', () => {
    const characters = Array.from({ length: 12 }, (_, i) => makeCharacter(assets, { district: i + 1 }));
    const tint = (c) => named(c, 'Male_Ranger_Legs').material.color.getHex();
    expect(new Set(characters.map(tint)).size).toBe(12);

    const loaded = assets.gltf['characters/Male_Ranger.gltf'].scene.getObjectByName('Male_Ranger_Legs');
    expect(loaded.material.color.getHex()).toBe(0xffffff);
    for (const mesh of parts(characters[0]).filter((m) => m.material.name !== 'MI_Ranger')) {
      expect(mesh.material.color.getHex()).toBe(0xffffff);
    }
  });

  it('gives each character its own bones', () => {
    const [a, b] = [1, 2].map((district) => makeCharacter(assets, { district }));
    expect(named(a, 'Head')).not.toBe(named(b, 'Head'));
  });

  it('builds without a head and logs an error when no triangle qualifies', () => {
    const path = 'characters/Superhero_Male_FullBody.gltf';
    const scene = assets.gltf[path].scene;
    const body = scene.getObjectByName('SuperHero_Male');
    const index = body.geometry.index;
    body.geometry.setIndex([]);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const character = makeCharacter(assets, { district: 1 });
    body.geometry.setIndex(index);
    expect(named(character, 'head')).toBeUndefined();
    expect(named(character, 'Eyes')).toBeDefined();
    expect(error).toHaveBeenCalledOnce();
  });
});
