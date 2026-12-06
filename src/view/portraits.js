import * as THREE from 'three';

export const PORTRAIT_SIZE = 128;

// Pure: camera position and target for a head at `head` {x,y,z}, looking at the face from +z.
export function portraitView(head) {
  return {
    position: { x: head.x, y: head.y + 0.04, z: head.z + 0.75 },
    target: { x: head.x, y: head.y + 0.04, z: head.z },
  };
}

// Renders each figure's head once to a 128x128 canvas. Entries are null where a render failed.
// Each figure's group is moved into a private scene for the shot and put back afterwards.
export function makePortraits(renderer, figures) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x666655, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 2.5);
  key.position.set(1, 2, 3);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
  const target = new THREE.WebGLRenderTarget(PORTRAIT_SIZE, PORTRAIT_SIZE);
  const pixels = new Uint8Array(PORTRAIT_SIZE * PORTRAIT_SIZE * 4);

  const prevTarget = renderer.getRenderTarget();
  const prevShadow = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  const canvases = figures.map((figure) => {
    const { group } = figure;
    const parent = group.parent;
    try {
      scene.add(group);
      group.updateMatrixWorld(true);
      let bone = null;
      group.traverse((o) => {
        if (!bone && o.isBone && o.name === 'Head') bone = o;
      });
      if (!bone) throw new Error('no Head bone');
      const head = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
      const view = portraitView(head);
      camera.position.set(view.position.x, view.position.y, view.position.z);
      camera.lookAt(view.target.x, view.target.y, view.target.z);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x3a4a5c, 1);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE, pixels);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PORTRAIT_SIZE;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(PORTRAIT_SIZE, PORTRAIT_SIZE);
      const row = PORTRAIT_SIZE * 4;
      for (let y = 0; y < PORTRAIT_SIZE; y++) {
        image.data.set(pixels.subarray((PORTRAIT_SIZE - 1 - y) * row, (PORTRAIT_SIZE - y) * row), y * row);
      }
      ctx.putImageData(image, 0, 0);
      return canvas;
    } catch (e) {
      console.warn('Portrait failed', e);
      return null;
    } finally {
      if (parent) parent.add(group);
      else scene.remove(group);
    }
  });
  renderer.setRenderTarget(prevTarget);
  renderer.shadowMap.enabled = prevShadow;
  target.dispose();
  return canvases;
}
