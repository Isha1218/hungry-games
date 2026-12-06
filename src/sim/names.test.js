import { describe, expect, it } from 'vitest';
import { NAMES, pickNames } from './names.js';
import { makeRng } from './rng.js';

const BANNED = [
  'katniss', 'peeta', 'gale', 'rue', 'cato', 'clove', 'finnick', 'glimmer', 'marvel', 'thresh',
  'foxface', 'cinna', 'haymitch', 'effie', 'prim', 'primrose', 'johanna', 'beetee', 'wiress',
  'mags', 'seneca', 'snow', 'coin', 'caesar', 'claudius', 'enobaria', 'brutus', 'annie', 'madge',
  'plutarch', 'portia', 'octavia', 'flavius', 'venia', 'cecelia', 'lucy', 'coriolanus', 'tigris',
  'sejanus', 'lucretius', 'harry', 'ron', 'hermione', 'luke', 'leia', 'han', 'frodo', 'bilbo',
];

describe('names', () => {
  it.each(['boy', 'girl'])('has 24 unique %s names, none banned', (g) => {
    expect(NAMES[g]).toHaveLength(24);
    expect(new Set(NAMES[g]).size).toBe(24);
    for (const n of NAMES[g]) expect(BANNED).not.toContain(n.toLowerCase());
  });

  it('pickNames returns n unique names, deterministically', () => {
    const a = pickNames(makeRng(1), 'girl', 12);
    expect(new Set(a).size).toBe(12);
    a.forEach((n) => expect(NAMES.girl).toContain(n));
    expect(pickNames(makeRng(1), 'girl', 12)).toEqual(a);
    expect(new Set(pickNames(makeRng(2), 'boy', 24)).size).toBe(24);
  });
});
