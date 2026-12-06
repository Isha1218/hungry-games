import { describe, expect, it } from 'vitest';
import { STRINGS } from '../sim/strings.js';
import { makeLoading } from './loading.js';

// A stand-in for the few DOM features the screen uses.
function fakeContainer() {
  const doc = {};
  const node = () => ({
    ownerDocument: doc,
    style: {},
    textContent: '',
    children: [],
    appendChild(child) {
      child.parent = this;
      this.children.push(child);
    },
    remove() {
      this.parent.children.splice(this.parent.children.indexOf(this), 1);
    },
  });
  doc.createElement = node;
  return node();
}

function setup() {
  const container = fakeContainer();
  const loading = makeLoading(container);
  const [label, track] = container.children[0].children;
  return { container, loading, label, track, fill: track.children[0] };
}

describe('loading screen', () => {
  it('starts empty and shows progress as a bar and a percentage', () => {
    const { loading, label, fill } = setup();
    expect(label.textContent).toBe(`${STRINGS.loading} 0%`);
    loading.progress(0.426);
    expect(label.textContent).toBe(`${STRINGS.loading} 42%`);
    expect(fill.style.width).toBe('42%');
  });

  it('shows the failure text, hides the bar and ignores later progress', () => {
    const { loading, label, track } = setup();
    loading.fail('broken');
    loading.progress(0.9);
    expect(label.textContent).toBe('broken');
    expect(track.style.display).toBe('none');
  });

  it('is removed when done', () => {
    const { container, loading } = setup();
    loading.done();
    expect(container.children).toEqual([]);
  });
});
