// DOM loading screen: a progress bar with a percentage, or a failure message.
import { STRINGS } from '../sim/strings.js';

// Covers `container` until done() removes it.
export function makeLoading(container) {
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
    'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:40px;text-align:center;background:#14181c;color:#fff;font:18px sans-serif;',
  );
  const label = el(root, '');
  const track = el(root, 'width:min(320px,100%);height:10px;background:#333;');
  const fill = el(track, 'height:100%;background:#e09a2b;');
  el(root, 'margin-top:24px;font-size:13px;opacity:0.6;max-width:480px;', STRINGS.credits);

  const progress = (f) => {
    const percent = Math.floor(Math.min(Math.max(f, 0), 1) * 100);
    label.textContent = `${STRINGS.loading} ${percent}%`;
    fill.style.width = `${percent}%`;
  };
  progress(0);

  let failed = false;
  return {
    progress(f) {
      // Other downloads may still report after one has failed.
      if (!failed) progress(f);
    },
    fail(text) {
      failed = true;
      label.textContent = text;
      track.style.display = 'none';
    },
    done() {
      root.remove();
    },
  };
}
