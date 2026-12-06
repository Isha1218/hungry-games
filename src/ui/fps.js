// Frame-rate overlay, shown only with ?fps. tick(dt) is called every frame.
export function makeFps(container, { window: span = 60 } = {}) {
  const doc = container.ownerDocument;
  const node = doc.createElement('div');
  node.style.cssText =
    'position:fixed;left:12px;bottom:110px;padding:2px 6px;background:rgba(0,0,0,.6);color:#0f0;font:12px monospace;pointer-events:none;';
  container.appendChild(node);

  const times = [];
  return {
    tick(dt) {
      if (!(dt > 0)) return;
      times.push(dt);
      if (times.length > span) times.shift();
      const sorted = [...times].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const avg = times.reduce((s, t) => s + t, 0) / times.length;
      node.textContent = `${Math.round(1 / avg)} fps (median ${Math.round(1 / median)})`;
    },
  };
}
