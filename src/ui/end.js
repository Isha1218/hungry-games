// Win and lose screens.
import { STRINGS } from '../sim/strings.js';

const TITLES = {
  starvation: STRINGS.starved,
  platform: STRINGS.platformDeath,
  fists: STRINGS.fistsDeath,
  knife: STRINGS.knifeDeath,
  spear: STRINGS.spearDeath,
  bow: STRINGS.bowDeath,
};

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Adds a full-screen overlay to `container` and returns it.
export function showEnd(container, { won, cause, killerDistrict, killerName, place, kills, time }) {
  const doc = container.ownerDocument;
  const el = (parent, css, text = '') => {
    const node = doc.createElement('div');
    node.style.cssText = css;
    node.textContent = text;
    parent.appendChild(node);
    return node;
  };
  const root = el(
    container,
    'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,0.6);color:#fff;font:18px sans-serif;pointer-events:none;',
  );
  el(root, 'font-size:40px;margin-bottom:12px;', won ? STRINGS.win : (TITLES[cause] ?? STRINGS.starved));
  if (!won && killerName && killerDistrict != null) {
    el(root, 'margin:2px;', `${STRINGS.killedByName} ${killerName} · ${STRINGS.district} ${killerDistrict}`);
  } else if (!won && killerDistrict != null) el(root, 'margin:2px;', `${STRINGS.killer} ${killerDistrict}`);
  el(root, 'margin:2px;', `${STRINGS.place}: ${place}`);
  el(root, 'margin:2px;', `${STRINGS.kills}: ${kills}`);
  if (won) el(root, 'margin:2px;', `${STRINGS.time}: ${fmtTime(time)}`);
  el(root, 'margin-top:12px;', STRINGS.restart);
  return root;
}
