// Fetches every art file up front with progress, then parses the models and textures.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const under = (dir, names) => names.map((name) => `${dir}/${name}`);
const polyHaven = (name) =>
  under(`nature/${name}`, [
    `${name}_1k.gltf`,
    `${name}.bin`,
    ...['arm', 'diff', 'nor_gl'].map((map) => `textures/${name}_${map}_1k.jpg`),
  ]);
const ambientCG = (name) =>
  under(
    `textures/${name}`,
    ['Color', 'NormalGL', 'Roughness'].map((map) => `${name}_1K-JPG_${map}.jpg`),
  );

// Paths under public/assets, including the files each glTF refers to.
export const ASSETS = [
  ...under('characters', [
    'Male_Ranger.gltf',
    'Male_Ranger.bin',
    'T_Ranger_BaseColor.png',
    'T_Ranger_Normal.png',
    'T_Ranger_ORM.png',
    'T_Regular_Male_Dark_BaseColor.png',
    'T_Regular_Male_Normal.png',
    'T_Regular_Male_Roughness.png',
    'Superhero_Male_FullBody.gltf',
    'Superhero_Male_FullBody.bin',
    'T_Superhero_Male_Dark.png',
    'T_Superhero_Male_Normal.png',
    'T_Superhero_Male_Roughness.png',
    'T_Eye_Brown.png',
    'T_Eye_Normal_png.png',
    'T_Hair_1_BaseColor.png',
    'T_Hair_1_Normal_png.png',
    'Female_Ranger.gltf',
    'Female_Ranger.bin',
    'T_Regular_Female_Dark_BaseColor.png',
    'T_Regular_Female_Normal.png',
    'T_Regular_Female_Roughness.png',
    'Superhero_Female_FullBody.gltf',
    'Superhero_Female_FullBody.bin',
    'T_Superhero_Female_Dark_BaseColor.png',
    'T_Superhero_Female_Normal.png',
    'T_Superhero_Female_Roughness.png',
    'T_Hair_2_BaseColor.png',
    'T_Hair_2_Normal.png',
  ]),
  ...under('characters/hair', [
    'Hair_SimpleParted.gltf',
    'Hair_SimpleParted.bin',
    'Eyebrows_Regular.gltf',
    'Eyebrows_Regular.bin',
    ...['Eyebrows_Female', 'Hair_Beard', 'Hair_Buzzed', 'Hair_Long', 'Hair_Buns'].flatMap((n) => [
      `${n}.gltf`,
      `${n}.bin`,
    ]),
    'T_Hair_1_BaseColor.png',
    'T_Hair_1_Normal.png',
    'T_Hair_2_BaseColor.png',
    'T_Hair_2_Normal.png',
  ]),
  'animations/UAL1_Standard.glb',
  ...['fern_02', 'grass_medium_01', 'boulder_01', 'dead_tree_trunk_02', 'medical_box'].flatMap(polyHaven),
  ...['shrub_02', 'shrub_03', 'shrub_04', 'quiver_tree_02', 'rock_07', 'rock_09', 'tree_stump_01', 'dry_branches_medium_01', 'wooden_crate_01', 'wooden_crate_02'].flatMap(polyHaven),
  ...['Grass004', 'Ground037', 'Rock030', 'Snow010A', 'Ground080', 'Ground109', 'Rock029', 'Tiles130'].flatMap(ambientCG),
  'textures/waternormals.jpg',
];

const isModel = (path) => /\.(gltf|glb)$/.test(path);
// Textures the view loads itself; the others belong to a glTF.
const isTexture = (path) => path.startsWith('textures/');

const failure = (path, cause) => Object.assign(new Error(`Could not load ${path}`, { cause }), { path });

// Fetches one file as a Blob, reporting the fraction received.
async function download(url, onFraction) {
  const response = await fetch(url);
  // The dev server answers a missing file with index.html and status 200.
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`HTTP ${response.status}`);
  }
  const length = Number(response.headers.get('content-length'));
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (length > 0) onFraction(Math.min(received / length, 1));
  }
  onFraction(1);
  return new Blob(chunks);
}

// Resolves to {gltf, textures}, both keyed by their path in ASSETS.
// onProgress gets a fraction from 0 to 1. A failure rejects with an Error whose `path` names the file.
export async function loadAssets(onProgress) {
  const root = `${import.meta.env.BASE_URL}assets/`;
  const fractions = ASSETS.map(() => 0);
  let total = 0;
  const blobs = new Map();
  const objectUrls = new Map();

  // The loaders read the downloaded copies, so nothing is fetched twice.
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => objectUrls.get(url) ?? url);

  try {
    await Promise.all(
      ASSETS.map(async (path, i) => {
        try {
          const blob = await download(root + path, (fraction) => {
            total += fraction - fractions[i];
            fractions[i] = fraction;
            onProgress(Math.min(total / ASSETS.length, 1));
          });
          blobs.set(path, blob);
          objectUrls.set(root + path, URL.createObjectURL(blob));
        } catch (error) {
          throw failure(path, error);
        }
      }),
    );

    const gltfLoader = new GLTFLoader(manager);
    const textureLoader = new THREE.TextureLoader(manager);
    const gltf = {};
    const textures = {};
    const parse = async (path) => {
      try {
        if (isModel(path)) {
          const folder = root + path.slice(0, path.lastIndexOf('/') + 1);
          gltf[path] = await gltfLoader.parseAsync(await blobs.get(path).arrayBuffer(), folder);
        } else {
          const texture = await textureLoader.loadAsync(root + path);
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
          if (path.endsWith('_Color.jpg')) texture.colorSpace = THREE.SRGBColorSpace;
          textures[path] = texture;
        }
      } catch (error) {
        throw failure(path, error);
      }
    };
    await Promise.all(ASSETS.filter((path) => isModel(path) || isTexture(path)).map(parse));
    return { gltf, textures };
  } finally {
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  }
}
