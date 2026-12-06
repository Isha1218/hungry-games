// For tests: loads the committed models in Node.
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const file = (path) => new URL(`../../public/assets/${path}`, import.meta.url);
const pad = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)]);
const uint32 = (...values) => Buffer.from(new Uint32Array(values).buffer);

// Parses a real .gltf and its buffer without their images, which Node cannot decode.
export function loadModel(path) {
  const json = JSON.parse(readFileSync(file(path), 'utf8'));
  const bin = pad(readFileSync(new URL(json.buffers[0].uri, file(path))), 0);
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
