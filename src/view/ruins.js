import * as THREE from 'three';
import { PROP, COVER, SIZE, heightAt, TERRAIN } from '../sim/grid.js';
import { simplified } from './decor.js';

const CELL = 2;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const blocked = (grid, cx, cz) =>
  cx < 0 || cz < 0 || cx >= SIZE || cz >= SIZE || grid.tree[cz * SIZE + cx] === 1;
const hash = (cx, cz) => {
  let h = Math.imul(cx * 73856093 ^ cz * 19349663, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};

// Pure. Wall stones for every wall cell, and for every cave cell the blocked
// neighbour cells that form its cliff, plus its open direction.
export function ruinSpots(grid) {
  const walls = [];
  const caves = [];
  for (let cz = 0; cz < SIZE; cz++) {
    for (let cx = 0; cx < SIZE; cx++) {
      const i = cz * SIZE + cx;
      const x = (cx + 0.5) * CELL;
      const z = (cz + 0.5) * CELL;
      if (grid.prop[i] === PROP.wall) {
        // Broken walls: height varies per cell from a hash.
        walls.push({ x, z, cx, cz, height: 1.2 + hash(cx, cz) * 2.3 });
      } else if (grid.cover[i] === COVER.cave) {
        const sides = NEIGHBOURS.filter(([dx, dz]) => blocked(grid, cx + dx, cz + dz));
        const open = NEIGHBOURS.find(([dx, dz]) => !blocked(grid, cx + dx, cz + dz)) ?? null;
        caves.push({
          x, z, cx, cz,
          cliffs: sides.map(([dx, dz]) => ({ x: x + dx * CELL, z: z + dz * CELL })),
          open: open && { dx: open[0], dz: open[1] },
        });
      }
    }
  }
  return { walls, caves };
}

const BOULDER = 'nature/boulder_01/boulder_01_1k.gltf';
const BOULDER_TRIANGLES = 6000;
const WALL_THICKNESS = 0.7;
const STONE_SIZE = 1.6; // m of wall per repeat of the stone-block texture

// The texture laid out in world space on the three axes, so stretched instances keep square stones.
function textured(textures, name, darken = 1) {
  const [map, normalMap, roughnessMap] = ['Color', 'NormalGL', 'Roughness'].map((kind) => {
    const t = textures[`textures/${name}/${name}_1K-JPG_${kind}.jpg`].clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  });
  const material = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, roughness: 1 });
  material.color.setScalar(darken);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;\nvarying vec3 vWorldNormal;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);`,
      );
    const tri = (sampler) => `(texture2D(${sampler}, vWorld.zy / ${STONE_SIZE.toFixed(1)}) * w.x
      + texture2D(${sampler}, vWorld.xz / ${STONE_SIZE.toFixed(1)}) * w.y
      + texture2D(${sampler}, vWorld.xy / ${STONE_SIZE.toFixed(1)}) * w.z)`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;\nvarying vec3 vWorldNormal;')
      .replace(
        '#include <map_fragment>',
        `vec3 w = pow(abs(normalize(vWorldNormal)), vec3(4.0)); w /= w.x + w.y + w.z;
        diffuseColor *= ${tri('map')};`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * ${tri('roughnessMap')}.g;`);
  };
  material.customProgramCacheKey = () => 'triplanar';
  return material;
}

function instanced(geometry, material, matrices) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

const UP = new THREE.Vector3(0, 1, 0);
function place(x, y, z, sx, sy, sz, yaw) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(UP, yaw),
    new THREE.Vector3(sx, sy, sz),
  );
}

// A wall cell runs along x if a neighbour on x is also wall, else along z.
const isWall = (grid, cx, cz) => cx >= 0 && cz >= 0 && cx < SIZE && cz < SIZE && grid.prop[cz * SIZE + cx] === PROP.wall;

// The boulder model, simplified and stood on y = 0 with unit footprint; null without assets.
function boulderGeometry(assets) {
  const scene = assets.gltf?.[BOULDER]?.scene;
  if (!scene) return null;
  let geometry = null;
  scene.traverse((o) => {
    if (!geometry && o.isMesh) geometry = o.geometry;
  });
  const g = (geometry.index ? simplified(geometry, BOULDER_TRIANGLES) : geometry).clone();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  g.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
  g.scale(1 / (max.x - min.x), 1 / (max.y - min.y), 1 / (max.z - min.z));
  return { geometry: g, material: (() => { let m; scene.traverse((o) => { if (!m && o.isMesh) m = o.material; }); return m; })() };
}

// Broken Tiles130 walls with jagged tops, and boulder cliffs with a slab roof around cave cells,
// drawn over the blocked cells the sim already has. Returns `{group, spots}`.
export function makeRuins(grid, assets) {
  const spots = ruinSpots(grid);
  const group = new THREE.Group();
  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const { textures } = assets;

  if (spots.walls.length) {
    const blocks = [];
    for (const w of spots.walls) {
      const alongX = isWall(grid, w.cx - 1, w.cz) || isWall(grid, w.cx + 1, w.cz);
      const yaw = alongX ? 0 : Math.PI / 2;
      const ground = heightAt(grid, w.x, w.z) - 0.4;
      // The main run, then two broken top stones of uneven height.
      blocks.push(place(w.x, ground, w.z, CELL * 1.02, w.height * 0.75 + 0.4, WALL_THICKNESS, yaw));
      for (const k of [-1, 1]) {
        const h = w.height * (0.15 + 0.35 * hash(w.cx + k, w.cz - k));
        const off = (k * CELL) / 4;
        blocks.push(
          place(w.x + (alongX ? off : 0), ground + w.height * 0.75 + 0.4, w.z + (alongX ? 0 : off), CELL * 0.48, h, WALL_THICKNESS * 0.92, yaw),
        );
      }
    }
    group.add(instanced(unit, textured(textures, 'Tiles130', 0.7), blocks));
  }
  if (spots.caves.length) {
    const cliffs = [];
    const roofs = [];
    for (const c of spots.caves) {
      for (const s of c.cliffs) {
        const y = heightAt(grid, s.x, s.z) - 0.6;
        cliffs.push(place(s.x, y, s.z, CELL * 1.6, 4 + hash(c.cx, c.cz) * 1.2, CELL * 1.6, hash(s.x, s.z) * 6.28));
      }
      // A slab over the cave cell leaves a 1.8 m opening beneath.
      roofs.push(place(c.x, heightAt(grid, c.x, c.z) + 1.8, c.z, CELL * 1.9, 1.6, CELL * 1.9, hash(c.cz, c.cx) * 6.28));
    }
    const boulder = boulderGeometry(assets);
    if (boulder) {
      group.add(instanced(boulder.geometry, boulder.material, [...cliffs, ...roofs]));
    } else {
      const rock = textured(textures, 'Rock030');
      group.add(instanced(unit, rock, cliffs), instanced(unit, rock, roofs));
    }
  }
  return { group, spots };
}
