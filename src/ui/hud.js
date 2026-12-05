// DOM overlay: health and hunger bars, inventory slots, seed label and death overlay.
import { STRINGS } from '../sim/strings.js';

const DEATH_TITLES = { starvation: STRINGS.starved };
const PANEL = 'background:rgba(0,0,0,0.55);border-radius:4px;';

// Adds the HUD to `container`. Call update(player) every frame.
export function makeHud(container, seed) {
  const doc = container.ownerDocument;
  const el = (parent, css, text = '') => {
    const node = doc.createElement('div');
    node.style.cssText = css;
    node.textContent = text;
    parent.appendChild(node);
    return node;
  };

  // Clicks pass through to the canvas, which needs them to lock the pointer.
  const root = el(container, 'position:fixed;inset:0;pointer-events:none;color:#fff;font:14px sans-serif;');
  el(root, `position:absolute;top:12px;right:12px;padding:4px 8px;${PANEL}`, `${STRINGS.seed}: ${seed}`);

  const stats = el(root, `position:absolute;left:12px;bottom:12px;width:220px;padding:8px;${PANEL}`);
  const bar = (label, color) => {
    el(stats, 'margin:2px 0;', label);
    const track = el(stats, 'height:10px;background:#333;');
    return el(track, `height:100%;background:${color};`);
  };
  const health = bar(STRINGS.health, '#d9453d');
  const hunger = bar(STRINGS.hunger, '#e09a2b');

  const row = el(root, 'position:absolute;bottom:12px;left:50%;transform:translateX(-50%);display:flex;gap:6px;');
  const slots = [1, 2, 3, 4].map((key) => {
    const slot = el(row, `width:72px;height:48px;padding:4px;text-align:center;${PANEL}`);
    el(slot, 'opacity:0.7;', String(key));
    return el(slot, 'margin-top:6px;');
  });

  const overlay = el(
    root,
    'position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,0.6);',
  );
  const deathTitle = el(overlay, 'font-size:40px;margin-bottom:12px;');
  el(overlay, 'font-size:18px;', STRINGS.restart);

  return {
    update(player) {
      health.style.width = `${player.health}%`;
      hunger.style.width = `${player.hunger}%`;
      slots.forEach((slot, i) => {
        const item = player.inv[i];
        slot.textContent = item ? STRINGS[item.kind] : '';
      });
      overlay.style.display = player.alive ? 'none' : 'flex';
      if (!player.alive) deathTitle.textContent = DEATH_TITLES[player.cause];
    },
  };
}

// R after death reloads without ?seed, so the game picks a new one.
export function restartOnKey(target, player, location) {
  target.addEventListener('keydown', (e) => {
    // Ctrl+R and Cmd+R stay the browser's own reload.
    if (player.alive || e.code !== 'KeyR' || e.repeat || e.ctrlKey || e.metaKey) return;
    const url = new URL(location.href);
    url.searchParams.delete('seed');
    location.replace(url.href);
  });
}
