// DOM overlay: health and hunger bars, inventory slots, seed label and death overlay.
import { COUNTDOWN_TIME } from '../sim/countdown.js';
import { districtCss } from '../palette.js';
import { clockAt } from '../sim/clock.js';
import { STRINGS } from '../sim/strings.js';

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

  const cross = el(root, 'position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:rgba(255,255,255,0.8);');
  cross.className = 'crosshair';
  const count = el(root, 'position:absolute;top:18%;width:100%;text-align:center;font-size:72px;text-shadow:0 2px 6px #000;');
  const alive = el(root, `position:absolute;top:12px;left:12px;padding:4px 8px;${PANEL}`);
  const day = el(root, `position:absolute;top:12px;left:50%;transform:translateX(-50%);padding:4px 8px;${PANEL}`);

  // Alive list, shown only while Tab is held. One row per tribute, built on first use.
  const list = el(root, `position:absolute;top:60px;left:12px;padding:8px;display:none;${PANEL}`);
  let rows = null;
  const buildRows = (tributes) => tributes.map((t) => {
    const row = el(list, 'display:flex;align-items:center;gap:8px;margin:2px 0;');
    const swatch = el(row, `width:12px;height:12px;border-radius:2px;background:${districtCss(t.district)};`);
    swatch.className = 'swatch';
    el(row, '', `${t.name} · ${STRINGS.district} ${t.district} · ${STRINGS[t.gender]}`);
    return row;
  });

  return {
    showList(on) {
      list.style.display = on ? 'block' : 'none';
    },
    // `state` is optional: it adds the countdown and the alive count.
    update(player, state) {
      health.style.width = `${player.health}%`;
      hunger.style.width = `${player.hunger}%`;
      slots.forEach((slot, i) => {
        const item = player.inv[i];
        slot.textContent = item ? STRINGS[item.kind] : '';
        slot.style.outline = player.equip === i && item ? '2px solid #ffd966' : 'none';
      });
      if (!state) return;
      day.textContent = `${STRINGS.day} ${clockAt(state.time).day}`;
      rows ??= buildRows(state.tributes);
      state.tributes.forEach((t, i) => { rows[i].style.display = t.alive ? 'flex' : 'none'; });
      alive.textContent = `${STRINGS.alive}: ${state.tributes.filter((t) => t.alive).length}`;
      if (state.phase === 'countdown') count.textContent = String(Math.ceil(state.countdown ?? 0));
      else count.textContent = state.time < COUNTDOWN_TIME + 1 ? STRINGS.go : '';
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

// Holding Tab shows the alive list. preventDefault keeps the browser from moving focus.
export function listOnTab(target, hud) {
  target.addEventListener('keydown', (e) => {
    if (e.code !== 'Tab') return;
    e.preventDefault();
    hud.showList(true);
  });
  target.addEventListener('keyup', (e) => {
    if (e.code !== 'Tab') return;
    e.preventDefault();
    hud.showList(false);
  });
  target.addEventListener('blur', () => hud.showList(false));
}
