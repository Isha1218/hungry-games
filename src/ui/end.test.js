import { describe, expect, it } from 'vitest';
import { STRINGS } from '../sim/strings.js';
import { showEnd } from './end.js';

function makeNode() {
  const node = { style: {}, textContent: '', children: [], appendChild: (c) => node.children.push(c) };
  node.ownerDocument = { createElement: () => makeNode() };
  return node;
}
const texts = (n) => [n.textContent, ...n.children.flatMap(texts)];

describe('end screens', () => {
  it('lose screen shows cause, killer, place and kills', () => {
    const t = texts(showEnd(makeNode(), { won: false, cause: 'spear', killerDistrict: 5, place: 7, kills: 2, time: 90 }));
    expect(t).toContain(STRINGS.spearDeath);
    expect(t).toContain(`${STRINGS.killer} 5`);
    expect(t).toContain(`${STRINGS.place}: 7`);
    expect(t).toContain(`${STRINGS.kills}: 2`);
    expect(t).toContain(STRINGS.restart);
  });

  it('lose screen names the killer', () => {
    const t = texts(showEnd(makeNode(), { won: false, cause: 'bow', killerDistrict: 5, killerName: 'Rowan', place: 7, kills: 2, time: 90 }));
    expect(t).toContain(`${STRINGS.killedByName} Rowan · ${STRINGS.district} 5`);
  });

  it('platform death reads as too early', () => {
    const t = texts(showEnd(makeNode(), { won: false, cause: 'platform', killerDistrict: null, place: 24, kills: 0, time: 3 }));
    expect(t).toContain('You left your platform too early');
    expect(t.some((x) => x.startsWith(STRINGS.killer))).toBe(false);
  });

  it('win screen shows kills and time', () => {
    const t = texts(showEnd(makeNode(), { won: true, place: 1, kills: 4, time: 125 }));
    expect(t).toContain(STRINGS.win);
    expect(t).toContain(`${STRINGS.kills}: 4`);
    expect(t).toContain(`${STRINGS.time}: 2:05`);
    expect(t).toContain(STRINGS.restart);
  });
});
