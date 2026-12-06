import { describe, expect, it } from 'vitest';
import { makeFps } from './fps.js';

function container() {
  const children = [];
  return {
    children,
    ownerDocument: { createElement: () => ({ style: {}, textContent: '' }) },
    appendChild: (n) => children.push(n),
  };
}

describe('makeFps', () => {
  it('is anchored bottom left', () => {
    const c = container();
    makeFps(c);
    expect(c.children[0].style.cssText).toMatch(/left:\d+px;bottom:\d+px/);
  });

  it('shows average and median frame rate', () => {
    const c = container();
    const fps = makeFps(c);
    for (let i = 0; i < 10; i++) fps.tick(1 / 50);
    expect(c.children[0].textContent).toBe('50 fps (median 50)');
  });

  it('ignores bad frame times', () => {
    const c = container();
    const fps = makeFps(c);
    fps.tick(0);
    expect(c.children[0].textContent).toBe('');
  });
});
