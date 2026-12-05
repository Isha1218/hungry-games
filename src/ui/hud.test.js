import { describe, expect, it } from 'vitest';
import { STRINGS } from '../sim/strings.js';
import { useItem } from '../sim/items.js';
import { makeState } from '../sim/state.js';
import { step } from '../sim/step.js';
import { makeHud, restartOnKey } from './hud.js';

// Just enough DOM for the HUD, so the tests need no browser.
function makeNode() {
  const node = { style: {}, textContent: '', children: [], appendChild: (c) => node.children.push(c) };
  node.ownerDocument = { createElement: () => makeNode() };
  return node;
}

const all = (node) => [node, ...node.children.flatMap(all)];

function setup(seed = 42) {
  const container = makeNode();
  const hud = makeHud(container, seed);
  const nodes = () => all(container);
  const withCss = (part) => nodes().filter((n) => n.style.cssText?.includes(part));
  return {
    hud,
    player: makeState(seed).tributes[0],
    texts: () => nodes().map((n) => n.textContent),
    // Health first, then hunger.
    fills: () => withCss('height:100%'),
    overlay: () => withCss('flex-direction:column')[0],
  };
}

describe('hud', () => {
  it('shows the seed', () => {
    expect(setup('abc').texts()).toContain(`${STRINGS.seed}: abc`);
  });

  it('tracks health and hunger, and eating raises the hunger bar', () => {
    const { hud, player, fills } = setup();
    player.health = 80;
    player.hunger = 30;
    hud.update(player);
    expect(fills().map((f) => f.style.width)).toEqual(['80%', '30%']);
    player.inv[0] = { id: 1, kind: 'food' };
    useItem(player, 0);
    hud.update(player);
    expect(fills()[1].style.width).toBe('70%');
  });

  it('lists what the slots hold and empties them after use', () => {
    const { hud, player, texts } = setup();
    player.inv[1] = { id: 1, kind: 'medicine' };
    hud.update(player);
    expect(texts()).toContain(STRINGS.medicine);
    useItem(player, 1);
    hud.update(player);
    expect(texts()).not.toContain(STRINGS.medicine);
  });

  it('shows the death overlay only after the player starves', () => {
    const { hud, overlay, texts } = setup();
    const state = makeState(42);
    const player = state.tributes[0];
    hud.update(player);
    expect(overlay().style.display).toBe('none');
    while (player.alive) step(state, {}, () => 0, 0.5);
    hud.update(player);
    expect(overlay().style.display).toBe('flex');
    expect(texts()).toContain(STRINGS.starved);
    expect(texts()).toContain(STRINGS.restart);
  });
});

describe('restart key', () => {
  function press(alive, props, href = 'http://localhost:5173/?seed=42&x=1') {
    const target = new EventTarget();
    const visited = [];
    restartOnKey(target, { alive }, { href, replace: (url) => visited.push(url) });
    target.dispatchEvent(Object.assign(new Event('keydown'), props));
    return visited;
  }

  it('drops the seed from the URL after death', () => {
    expect(press(false, { code: 'KeyR' })).toEqual(['http://localhost:5173/?x=1']);
  });

  it('reloads when the URL has no seed', () => {
    expect(press(false, { code: 'KeyR' }, 'http://localhost:5173/')).toEqual(['http://localhost:5173/']);
  });

  it('does nothing while alive, for other keys, repeats or browser shortcuts', () => {
    expect(press(true, { code: 'KeyR' })).toEqual([]);
    expect(press(false, { code: 'KeyE' })).toEqual([]);
    expect(press(false, { code: 'KeyR', repeat: true })).toEqual([]);
    expect(press(false, { code: 'KeyR', metaKey: true })).toEqual([]);
    expect(press(false, { code: 'KeyR', ctrlKey: true })).toEqual([]);
  });
});
