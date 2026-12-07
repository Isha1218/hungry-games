// Instanced ez-tree pines with a full mesh near the camera and a cheap one far away.
// Importing this loads ez-tree and its textures, so scene.js imports it on demand.
import * as THREE from 'three';
import { Tree, TreePreset } from '@dgreenheck/ez-tree';
import { PROP, heightAt } from '../sim/grid.js';

export const PINE_BUDGET = { near: 8000, far: 1000 }; // triangles per pine
const NEAR = 45; // m from the camera within which the full mesh is drawn
const FAR = 180; // m beyond which a pine is not drawn
const RESORT_MS = 500;
const MIN_SCALE = 0.22; // the presets are 40 to 65 units tall
const SCALE_RANGE = 0.14;
const JITTER = 0.4; // m off the cell centre, each way
const SINK = 0.2; // m below the ground, so slopes leave no gap under a trunk

// `leaves` is per branch in the near mesh, chosen to fit the budget. `crown` is
// the share of the trunk below the first branch, raised from the preset's so the
// follow camera can see under the boughs.
const PINES = [
  { preset: 'Pine Small', leaves: 15, crown: 0.45 },
  { preset: 'Pine Medium', leaves: 17, crown: 0.4 },
  { preset: 'Pine Large', leaves: 13, crown: 0.45 },
];
// Pines in snow: snow white is mixed over the texture, more on upward-facing surfaces.
// [everywhere, extra on top] for each part.
const SNOW = { leaves: [0.35, 0.5], branches: [0.0, 0.45] };
const FAR_BRANCHES = 36;
const FAR_LEAVES = 5;
const FAR_LEAF_SCALE = 2.8;

// One pine per tree cell, as {x, y, z, yaw, scale, preset}.
export function pineSpots(grid, rng) {
  const { size, cell, tree } = grid;
  const spots = [];
  const jitter = () => (rng() * 2 - 1) * JITTER;
  for (let i = 0; i < size * size; i++) {
    if (tree[i] !== 1 || (grid.prop && grid.prop[i] > 2)) continue; // only pines, not other blockers
    const x = ((i % size) + 0.5) * cell + jitter();
    const z = (Math.floor(i / size) + 0.5) * cell + jitter();
    spots.push({
      x,
      y: heightAt(grid, x, z) - SINK,
      z,
      yaw: rng() * Math.PI * 2,
      scale: MIN_SCALE + rng() * SCALE_RANGE,
      preset: Math.floor(rng() * PINES.length),
      snow: grid.prop?.[i] === PROP.snowPine,
    });
  }
  return spots;
}

// Splits `spots` by horizontal distance from `cam`; those beyond `far` are dropped.
export function lodBuckets(spots, cam, near = NEAR, far = FAR) {
  const buckets = { near: [], far: [] };
  for (const spot of spots) {
    const d = (spot.x - cam.x) ** 2 + (spot.z - cam.z) ** 2;
    if (d <= near * near) buckets.near.push(spot);
    else if (d <= far * far) buckets.far.push(spot);
  }
  return buckets;
}

// Grows one pine with fewer, larger parts than the preset has.
function grow({ preset, leaves, crown }, lod) {
  const tree = new Tree();
  tree.options.copy(TreePreset[preset]);
  const { branch, leaves: leaf } = tree.options;
  branch.start[1] = crown;
  if (lod === 'near') {
    leaf.size *= Math.sqrt(leaf.count / leaves);
    leaf.count = leaves;
    branch.sections[1] = 4;
    branch.segments[1] = 3;
  } else {
    branch.children[0] = FAR_BRANCHES;
    branch.sections[0] = 3;
    branch.segments[0] = 5;
    branch.sections[1] = 1;
    branch.segments[1] = 3;
    leaf.size *= FAR_LEAF_SCALE;
    leaf.count = FAR_LEAVES;
    leaf.billboard = 'single';
  }
  tree.generate();
  return tree;
}

// ez-tree's own leaf shader ignores instance matrices, so only its geometry and
// textures are kept.
function pineParts(pine, lod) {
  const { branchesMesh, leavesMesh, triangleCount } = grow(pine, lod);
  console.assert(
    triangleCount <= PINE_BUDGET[lod],
    `${pine.preset} ${lod} mesh has ${triangleCount} triangles, over ${PINE_BUDGET[lod]}`,
  );
  const bark = branchesMesh.material;
  const needles = leavesMesh.material;
  const parts = [
    {
      part: 'branches',
      geometry: branchesMesh.geometry,
      material: new THREE.MeshLambertMaterial({
        map: bark.map,
        normalMap: lod === 'near' ? bark.normalMap : null,
      }),
    },
    {
      part: 'leaves',
      geometry: leavesMesh.geometry,
      material: new THREE.MeshLambertMaterial({
        map: needles.map,
        alphaTest: needles.alphaTest,
        side: THREE.DoubleSide,
      }),
    },
  ];
  bark.dispose();
  needles.dispose();
  return parts;
}

// `group` holds the pines; `update(camPos)` re-sorts them into LODs every 0.5 s.
// `now` is in milliseconds.
export function makeForest(grid, assets, rng) {
  const spots = pineSpots(grid, rng);
  const up = new THREE.Vector3(0, 1, 0);
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  // Built once, so a re-sort only copies numbers.
  const matrices = new Map(
    spots.map((s) => [
      s,
      new THREE.Matrix4().compose(
        position.set(s.x, s.y, s.z),
        rotation.setFromAxisAngle(up, s.yaw),
        scale.setScalar(s.scale),
      ),
    ]),
  );

  const group = new THREE.Group();
  // Frosted pines share the green pines' geometry and only change the material.
  const frosted = (material, part) => {
    const m = material.clone();
    const [base, top] = SNOW[part];
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vUp;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvUp = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal).y;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vUp;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), ${base.toFixed(2)} + ${top.toFixed(2)} * smoothstep(0.0, 0.7, abs(vUp)));`,
        );
    };
    m.customProgramCacheKey = () => `snow-${part}`;
    return m;
  };
  const meshes = PINES.map((pine, preset) => {
    const capacity = (snow) => spots.filter((s) => s.preset === preset && s.snow === snow).length;
    const build = (lod) =>
      pineParts(pine, lod).flatMap(({ part, geometry, material }) =>
        [false, true].map((snow) => {
        const mesh = new THREE.InstancedMesh(geometry, snow ? frosted(material, part) : material, capacity(snow));
        mesh.name = `${pine.preset} ${lod} ${part}`;
        mesh.userData = { preset, lod, snow };
        mesh.count = 0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        // Instances move between meshes, and surround the camera anyway.
        mesh.frustumCulled = false;
        // Far pines are outside the sun's shadowed square.
        mesh.castShadow = mesh.receiveShadow = lod === 'near';
        group.add(mesh);
        return mesh;
        }),
      );
    return { near: build('near'), far: build('far') };
  });

  let sortedAt = -Infinity;
  const update = (camPos, now = performance.now()) => {
    if (now - sortedAt < RESORT_MS) return;
    sortedAt = now;
    const buckets = lodBuckets(spots, camPos);
    for (const lod of ['near', 'far']) {
      const counts = PINES.map(() => [0, 0]);
      for (const spot of buckets[lod]) {
        const n = counts[spot.preset][+spot.snow]++;
        for (const mesh of meshes[spot.preset][lod]) {
          if (mesh.userData.snow === spot.snow) mesh.setMatrixAt(n, matrices.get(spot));
        }
      }
      meshes.forEach((byLod, preset) => {
        for (const mesh of byLod[lod]) {
          mesh.count = counts[preset][+mesh.userData.snow];
          mesh.instanceMatrix.needsUpdate = true;
        }
      });
    }
  };

  return { group, update };
}
