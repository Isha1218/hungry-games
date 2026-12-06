import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ATTACK_CLIPS, CLIPS } from './animation.js';
import { ASSETS, loadAssets } from './assets.js';

const file = (path) => new URL(`../../public/assets/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(file(path), 'utf8'));
// The JSON chunk of a binary glTF: 12-byte header, then chunk length and type.
const glbJson = (path) => {
  const data = readFileSync(file(path));
  return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'));
};
const jointNames = (path) => {
  const { skins, nodes } = json(path);
  return skins.flatMap((skin) => skin.joints.map((i) => nodes[i].name));
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ASSETS', () => {
  it('lists files that exist', () => {
    expect(ASSETS.filter((path) => !existsSync(file(path)))).toEqual([]);
    expect(new Set(ASSETS).size).toBe(ASSETS.length);
  });

  it('lists every .bin and texture the glTFs refer to', () => {
    for (const path of ASSETS.filter((p) => p.endsWith('.gltf'))) {
      const { buffers = [], images = [] } = json(path);
      for (const { uri } of [...buffers, ...images]) {
        const referred = path.slice(0, path.lastIndexOf('/') + 1) + uri;
        expect(ASSETS, `${path} refers to ${uri}`).toContain(referred);
      }
    }
  });

  it('has every animation clip the view uses', () => {
    const names = glbJson('animations/UAL1_Standard.glb').animations.map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(CLIPS));
  });

  it('has an attack clip for every weapon and a hand_r bone', () => {
    const names = glbJson('animations/UAL1_Standard.glb').animations.map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(Object.values(ATTACK_CLIPS)));
    expect(Object.keys(ATTACK_CLIPS).sort()).toEqual(['bow', 'fists', 'knife', 'spear']);
    expect(jointNames('characters/Superhero_Male_FullBody.gltf')).toContain('hand_r');
  });

  it.each([
    'Hair_SimpleParted',
    'Eyebrows_Regular',
    'Eyebrows_Female',
    'Hair_Beard',
    'Hair_Buzzed',
    'Hair_BuzzedFemale',
    'Hair_Long',
    'Hair_Buns',
  ])('has every %s joint in both base skeletons', (name) => {
    const base = new Set(jointNames('characters/Superhero_Male_FullBody.gltf'));
    const female = new Set(jointNames('characters/Superhero_Female_FullBody.gltf'));
    expect(ASSETS).toContain(`characters/hair/${name}.gltf`);
    const joints = jointNames(`characters/hair/${name}.gltf`);
    expect(joints.length).toBeGreaterThan(0);
    expect(joints.filter((joint) => !base.has(joint))).toEqual([]);
    expect(joints.filter((joint) => !female.has(joint))).toEqual([]);
  });

  it('has the female outfit joints in the female skeleton', () => {
    const female = new Set(jointNames('characters/Superhero_Female_FullBody.gltf'));
    expect(ASSETS).toContain('characters/Female_Ranger.gltf');
    expect(jointNames('characters/Female_Ranger.gltf').filter((j) => !female.has(j))).toEqual([]);
    expect(female.has('hand_r')).toBe(true);
  });
});

describe('loadAssets', () => {
  const ok = () => new Response(new Uint8Array(8), { headers: { 'content-length': '8' } });
  const stubParsers = () => {
    vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockImplementation(async () => ({}));
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture());
  };

  it('fetches each file once, reports rising progress and returns models and textures by path', async () => {
    const fetch = vi.fn(async () => ok());
    vi.stubGlobal('fetch', fetch);
    stubParsers();
    const seen = [];
    const { gltf, textures } = await loadAssets((f) => seen.push(f));

    expect(fetch.mock.calls.map(([url]) => url)).toEqual(ASSETS.map((path) => `/assets/${path}`));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen.at(-1)).toBeCloseTo(1);
    expect(Object.keys(gltf)).toContain('characters/Male_Ranger.gltf');
    expect(Object.keys(gltf)).toContain('animations/UAL1_Standard.glb');
    expect(Object.keys(textures)).toContain('textures/waternormals.jpg');
    expect(Object.keys(textures)).not.toContain('characters/T_Eye_Brown.png');
    expect(textures['textures/Grass004/Grass004_1K-JPG_Color.jpg'].colorSpace).toBe(THREE.SRGBColorSpace);
    expect(textures['textures/Grass004/Grass004_1K-JPG_NormalGL.jpg'].colorSpace).toBe(THREE.NoColorSpace);
  });

  it.each([
    ['a 404', () => new Response('', { status: 404 })],
    ['the dev server fallback page', () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
    ['a network error', () => Promise.reject(new TypeError('offline'))],
  ])('names the file on %s', async (_, respond) => {
    const missing = 'nature/fern_02/fern_02.bin';
    vi.stubGlobal('fetch', async (url) => (url.endsWith(missing) ? respond() : ok()));
    stubParsers();
    await expect(loadAssets(() => {})).rejects.toMatchObject({ path: missing });
  });

  it('names the model that fails to parse', async () => {
    vi.stubGlobal('fetch', async () => ok());
    stubParsers();
    GLTFLoader.prototype.parseAsync.mockImplementation(async (_, folder) => {
      if (folder === '/assets/animations/') throw new Error('bad file');
      return {};
    });
    await expect(loadAssets(() => {})).rejects.toMatchObject({ path: 'animations/UAL1_Standard.glb' });
  });
});
