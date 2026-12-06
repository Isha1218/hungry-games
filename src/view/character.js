// A tribute: the ranger outfit with a head and eyes taken from the full-body base character,
// plus separate hair and eyebrows.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { districtColour } from '../palette.js';

const ANIMATIONS = 'animations/UAL1_Standard.glb';
const HEAD_BONES = ['Head', 'neck_01'];
const HEAD_WEIGHT = 0.5;
// Dark brown, multiplied over the grey hair textures.
const HAIR_COLOR = 0x4a3020;
const GREY_GAIN = 1.5; // the greyscale outfit texture is dark, so it is brightened before tinting
// The base neck is wider than the ranger's collar, so its lower part is drawn in around an
// upright axis. Metres in the bind pose, fitted by eye to these two models.
// Keyed by base body. The female model is thinner-necked and her neck bone sits 3.5 cm lower.
const BODIES = {
  Superhero_Male_FullBody: {
    mesh: 'SuperHero_Male',
    outfit: 'Male_Ranger',
    brows: 'Eyebrows_Regular',
    neck: { scale: 0.8, axisZ: -0.01, top: 1.65, full: 1.6, back: 0, front: 0.05 },
  },
  Superhero_Female_FullBody: {
    mesh: 'Superhero_Female',
    outfit: 'Female_Ranger',
    brows: 'Eyebrows_Female',
    neck: { scale: 0.9, axisZ: -0.01, top: 1.615, full: 1.565, back: 0, front: 0.05 },
  },
};
export const NECK = Object.fromEntries(Object.entries(BODIES).map(([name, b]) => [name, b.neck]));

export const HAIR_COLORS = [0x1a1410, 0x4a3020, 0x8a6040, 0xc8a560];
// Hair file and whether a beard comes with it.
const BOY_HAIR = [
  ['Hair_SimpleParted', false],
  ['Hair_Buzzed', false],
  ['Hair_SimpleParted', true],
  ['Hair_Buzzed', true],
];
const GIRL_HAIR = ['Hair_Long', 'Hair_Buns', 'Hair_BuzzedFemale'];

// The look of tribute `id`: boys on even ids, girls on odd. Always draws two numbers from rng.
export function lookFor(id, rng) {
  const girl = id % 2 === 1;
  const style = rng();
  const colour = rng();
  const body = girl ? 'Superhero_Female_FullBody' : 'Superhero_Male_FullBody';
  const [hair, beard] = girl
    ? [GIRL_HAIR[Math.floor(style * GIRL_HAIR.length)], false]
    : BOY_HAIR[Math.floor(style * BOY_HAIR.length)];
  return {
    district: Math.floor(id / 2) + 1,
    body,
    outfit: BODIES[body].outfit,
    hair,
    beard: beard ? 'Hair_Beard' : null,
    brows: BODIES[body].brows,
    hairColor: HAIR_COLORS[Math.floor(colour * HAIR_COLORS.length)],
  };
}

// The triangles of `index` whose three vertices each have at least HEAD_WEIGHT of their skin
// weight on the head and neck. skinIndex and skinWeight are flat, with four entries per vertex;
// boneNames is in skeleton order.
export function headTriangles(skinIndex, skinWeight, index, boneNames) {
  const onHead = (vertex) => {
    let weight = 0;
    for (let i = vertex * 4; i < vertex * 4 + 4; i++) {
      if (HEAD_BONES.includes(boneNames[skinIndex[i]])) weight += skinWeight[i];
    }
    return weight >= HEAD_WEIGHT;
  };
  const kept = [];
  for (let i = 0; i < index.length; i += 3) {
    const triangle = [index[i], index[i + 1], index[i + 2]];
    if (triangle.every(onHead)) kept.push(...triangle);
  }
  return kept;
}

// Rebinds `skinned` to the bones of `skeleton` with the same names, keeping its own bind pose.
// Returns the names with no match; if there are any, the mesh is left as it was.
export function bindByBoneName(skinned, skeleton) {
  const byName = new Map(skeleton.bones.map((bone) => [bone.name, bone]));
  const { bones, boneInverses } = skinned.skeleton;
  const missing = bones.filter((bone) => !byName.has(bone.name)).map((bone) => bone.name);
  if (missing.length === 0) {
    const shared = new THREE.Skeleton(bones.map((bone) => byName.get(bone.name)), boneInverses);
    skinned.bind(shared, skinned.bindMatrix);
  }
  return missing;
}

const flat = (attribute) =>
  Array.from({ length: attribute.count * attribute.itemSize }, (_, i) =>
    attribute.getComponent(Math.floor(i / attribute.itemSize), i % attribute.itemSize),
  );

// Narrows the neck (per-body values in `NECK`) inside the collar, fading out upward and toward the chin.
function tuckNeck(position, neck) {
  const tucked = position.clone();
  for (let i = 0; i < tucked.count; i++) {
    const z = tucked.getZ(i);
    const amount =
      (1 - THREE.MathUtils.smoothstep(tucked.getY(i), neck.full, neck.top)) *
      (1 - THREE.MathUtils.smoothstep(z, neck.back, neck.front));
    const scale = THREE.MathUtils.lerp(1, neck.scale, amount);
    tucked.setX(i, tucked.getX(i) * scale);
    tucked.setZ(i, neck.axisZ + (z - neck.axisZ) * scale);
  }
  return tucked;
}

// A new skinned mesh of only the head and neck of `body`, or null if no triangle qualifies.
function cutHead(body, neck) {
  const { attributes, index } = body.geometry;
  const kept = headTriangles(
    flat(attributes.skinIndex),
    flat(attributes.skinWeight),
    index.array,
    body.skeleton.bones.map((bone) => bone.name),
  );
  if (kept.length === 0) return null;
  const geometry = new THREE.BufferGeometry().setIndex(kept);
  for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
  geometry.setAttribute('position', tuckNeck(attributes.position, neck));
  const head = new THREE.SkinnedMesh(geometry, body.material);
  head.name = 'head';
  head.bind(body.skeleton, body.bindMatrix);
  return head;
}

// Returns {group, mixer, clips}. The group has its feet at its origin and faces +z.
// `assets` is what loadAssets resolved to; `body` names the base character that gives the head,
// and `hair` and `brows` name files in characters/hair, whose nodes have the same names.
export function makeCharacter(
  assets,
  {
    district,
    body = 'Superhero_Male_FullBody',
    outfit: outfitName = BODIES[body].outfit,
    hair = 'Hair_SimpleParted',
    beard = null,
    brows = BODIES[body].brows,
    hairColor = HAIR_COLOR,
  },
) {
  // Cloned, so that each tribute has its own bones and materials.
  const model = clone(assets.gltf[`characters/${outfitName}.gltf`].scene);
  model.getObjectByName(`${outfitName}_Head_Hood`).visible = false;

  const meshes = [];
  model.traverse((o) => o.isSkinnedMesh && meshes.push(o));

  let outfit;
  for (const mesh of meshes) {
    if (mesh.material.name !== 'MI_Ranger') continue;
    if (!outfit) {
      outfit = mesh.material.clone();
      outfit.color.set(districtColour(district));
      outfit.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec4 sampledDiffuseColor = texture2D( map, vMapUv );
            diffuseColor.rgb *= dot( sampledDiffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ) * ${GREY_GAIN.toFixed(1)};
            diffuseColor.a *= sampledDiffuseColor.a;
          #endif`,
        );
      };
      outfit.customProgramCacheKey = () => 'outfit-grey-tint';
    }
    mesh.material = outfit;
  }

  // The base character's other nodes are left out, its Eyebrows among them so brows don't double.
  const base = assets.gltf[`characters/${body}.gltf`].scene;
  const head = cutHead(base.getObjectByName(BODIES[body].mesh), BODIES[body].neck);
  if (!head) console.error(`No head triangles in ${body}`);
  const { skeleton, parent } = meshes[0];
  // The shipped hair textures are grey, made to be tinted, so hair and brows get a colour here.
  const hairPart = (name) => {
    const part = assets.gltf[`characters/hair/${name}.gltf`].scene.getObjectByName(name)?.clone();
    if (part) {
      part.material = part.material.clone();
      part.material.color.set(hairColor);
    }
    return part;
  };
  for (const part of [head, base.getObjectByName('Eyes').clone(), hairPart(hair), beard && hairPart(beard), hairPart(brows)]) {
    if (!part) continue;
    const missing = bindByBoneName(part, skeleton);
    if (missing.length > 0) {
      console.warn(`Skipped ${part.name}: no bones named ${missing.join(', ')}`);
      continue;
    }
    parent.add(part);
    meshes.push(part);
  }

  // Animation moves a mesh outside the bounds three.js computed for it, so never cull.
  for (const mesh of meshes) mesh.frustumCulled = false;

  return {
    group: new THREE.Group().add(model),
    mixer: new THREE.AnimationMixer(model),
    clips: assets.gltf[ANIMATIONS].animations,
  };
}
