import { describe, expect, it } from 'vitest';
import { STRINGS } from '../sim/strings.js';
import { useItem } from '../sim/items.js';
import { makeState } from '../sim/state.js';
import { listOnTab, makeHud, restartOnKey } from './hud.js';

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
    nodes,
    texts: () => nodes().map((n) => n.textContent),
    // Health first, then hunger.
    fills: () => withCss('height:100%'),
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

  it('shows countdown, Go and the alive count', () => {
    const { hud, texts } = setup();
    const state = makeState(42);
    hud.update(state.tributes[0], state);
    expect(texts()).toContain('10');
    expect(texts()).toContain(`${STRINGS.alive}: 24`);
    state.phase = 'fight';
    state.time = 10.2;
    hud.update(state.tributes[0], state);
    expect(texts()).toContain(STRINGS.go);
    state.time = 12;
    hud.update(state.tributes[0], state);
    expect(texts()).not.toContain(STRINGS.go);
  });

  it('highlights the equipped slot', () => {
    const { hud, player, nodes } = setup();
    player.inv[2] = { id: 1, kind: 'knife' };
    player.equip = 2;
    hud.update(player);
    expect(nodes().filter((n) => n.style.outline?.includes('solid'))).toHaveLength(1);
    expect(nodes().some((n) => n.textContent === STRINGS.knife)).toBe(true);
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

describe('day label and alive list', () => {
  it('shows the day', () => {
    const { hud, player, texts } = setup();
    const state = makeState(42);
    state.time = 310;
    hud.update(player, state);
    expect(texts()).toContain(`${STRINGS.day} 2`);
  });

  it('lists living tributes with swatches and hides the dead', () => {
    const { hud, player, nodes } = setup();
    const state = makeState(42);
    state.tributes[3].alive = false;
    hud.update(player, state);
    const rows = nodes().filter((n) => n.style.cssText?.includes('align-items:center'));
    expect(rows).toHaveLength(24);
    expect(rows.filter((r) => r.style.display === 'none')).toHaveLength(1);
    expect(nodes().filter((n) => n.className === 'swatch')).toHaveLength(24);
    expect(nodes().map((n) => n.textContent)).toContain(`${state.tributes[0].name} · ${STRINGS.district} 1 · ${STRINGS.boy}`);
  });

  it('shows the list only while Tab is held', () => {
    const { hud, nodes } = setup();
    const handlers = {};
    let prevented = 0;
    listOnTab({ addEventListener: (n, f) => { handlers[n] = f; } }, hud);
    const list = () => nodes().find((n) => n.style.cssText?.includes('top:60px'));
    handlers.keydown({ code: 'Tab', preventDefault: () => prevented++ });
    expect(list().style.display).toBe('block');
    handlers.keyup({ code: 'Tab', preventDefault: () => prevented++ });
    expect(list().style.display).toBe('none');
    expect(prevented).toBe(2);
  });
});
