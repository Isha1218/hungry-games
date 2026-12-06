import * as THREE from 'three';
import { districtCss } from '../palette.js';
import { STRINGS } from '../sim/strings.js';

export const START_DELAY = 5;
export const PANEL_TIME = 3;

// Pure: the fallen tributes in district order (ties by id), as tribute objects.
export function rollCallQueue(fallen, tributes) {
  const byId = new Map(tributes.map((t) => [t.id, t]));
  return fallen
    .map((id) => byId.get(id))
    .filter(Boolean)
    .sort((a, b) => a.district - b.district || a.id - b.id);
}

// Pure: the second line of a panel.
export const panelLabel = (t) => `${STRINGS.district} ${t.district} · ${STRINGS[t.gender]}`;

function drawPanel(ctx, t, portrait) {
  const w = 512, h = 256;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(8,10,20,0.6)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = districtCss(t.district);
  ctx.fillRect(0, 0, w, 12);
  if (portrait) ctx.drawImage(portrait, 16, 40, 192, 192);
  else {
    ctx.fillStyle = '#3a4a5c';
    ctx.fillRect(16, 40, 192, 192);
  }
  ctx.fillStyle = districtCss(t.district);
  ctx.fillRect(224, 52, 36, 36);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'top';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(t.name, 224, 104, 280);
  ctx.font = '30px sans-serif';
  ctx.fillText(panelLabel(t), 224, 170, 280);
}

// Sky panels attached to the camera. `camera` must be part of the scene for them to draw.
export function makeRollCall(camera, portraits, tributes) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, fog: false, depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
  }));
  sprite.scale.set(2.4, 1.2, 1);
  sprite.position.set(0, 0.9, -3);
  sprite.renderOrder = 10;
  sprite.visible = false;
  camera.add(sprite);

  let queue = [];
  let clock = 0;
  let shown = -1;

  return {
    start(fallen) {
      queue = rollCallQueue(fallen, tributes);
      clock = 0;
      shown = -1;
    },
    update(dt) {
      if (!queue.length) return;
      clock += dt;
      const i = Math.floor((clock - START_DELAY) / PANEL_TIME);
      if (i >= queue.length) {
        queue = [];
        sprite.visible = false;
        return;
      }
      if (i < 0) return;
      if (i !== shown) {
        const t = queue[i];
        drawPanel(ctx, t, portraits[t.id]);
        texture.needsUpdate = true;
        shown = i;
      }
      sprite.visible = true;
    },
  };
}
