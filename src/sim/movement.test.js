import { describe, expect, it } from 'vitest';
import { TERRAIN, heightAt } from './grid.js';
import { moveTribute } from './movement.js';
import { makeState } from './state.js';

const DT = 0.05;

// A flat, open, dry 128×128 arena at the given height.
function flatGrid(h = 1) {
  return {
    size: 128,
    cell: 2,
    terrain: new Uint8Array(128 * 128),
    tree: new Uint8Array(128 * 128),
    height: new Float32Array(129 * 129).fill(h),
  };
}

function tribute(grid, x = 100, z = 100) {
  const t = makeState(1).tributes[0];
  t.pos = { x, y: heightAt(grid, x, z), z };
  return t;
}

const intent = (x = 0, z = 0, more = {}) => ({
  move: { x, z }, sprint: false, jump: false, pickup: false, use: null, ...more,
});

function run(t, grid, i, seconds) {
  for (let n = 0; n < Math.round(seconds / DT); n++) moveTribute(t, i, grid, DT);
}

const cellIndex = (cx, cz) => cz * 128 + cx;

describe('walking and sprinting', () => {
  it('walks at 4 m/s', () => {
    const g = flatGrid();
    const t = tribute(g);
    run(t, g, intent(1, 0), 1);
    expect(t.pos.x).toBeCloseTo(104);
    expect(t.pos.z).toBe(100);
    expect(t.sprinting).toBe(false);
  });

  it('sprints at 7 m/s and marks the tribute as sprinting', () => {
    const g = flatGrid();
    const t = tribute(g);
    run(t, g, intent(0, -1, { sprint: true }), 1);
    expect(t.pos.z).toBeCloseTo(93);
    expect(t.sprinting).toBe(true);
  });

  it('is not sprinting while standing still or after letting go', () => {
    const g = flatGrid();
    const t = tribute(g);
    moveTribute(t, intent(0, 0, { sprint: true }), g, DT);
    expect(t.sprinting).toBe(false);
    moveTribute(t, intent(1, 0, { sprint: true }), g, DT);
    moveTribute(t, intent(1, 0), g, DT);
    expect(t.sprinting).toBe(false);
  });

  it('normalizes a long move and keeps a short one', () => {
    const g = flatGrid();
    const long = tribute(g);
    run(long, g, intent(1, 1), 1);
    expect(Math.hypot(long.pos.x - 100, long.pos.z - 100)).toBeCloseTo(4);
    const short = tribute(g);
    run(short, g, intent(0.5, 0), 1);
    expect(short.pos.x).toBeCloseTo(102);
  });

  it('faces the way it moves and keeps that facing when it stops', () => {
    const g = flatGrid();
    const t = tribute(g);
    moveTribute(t, intent(1, 0), g, DT);
    expect(t.yaw).toBeCloseTo(Math.PI / 2);
    moveTribute(t, intent(), g, DT);
    expect(t.yaw).toBeCloseTo(Math.PI / 2);
  });

  it('follows a slope while staying on the ground', () => {
    const g = flatGrid();
    g.height.forEach((_, i) => { g.height[i] = (i % 129) * 0.5; });
    const t = tribute(g);
    for (const dir of [1, -1]) {
      for (let n = 0; n < 20; n++) {
        moveTribute(t, intent(dir, 0), g, DT);
        expect(t.onGround).toBe(true);
        expect(t.pos.y).toBeCloseTo(heightAt(g, t.pos.x, t.pos.z));
      }
    }
  });

  it('ignores a dead tribute', () => {
    const g = flatGrid();
    const t = tribute(g);
    t.alive = false;
    const before = structuredClone(t);
    moveTribute(t, intent(1, 0, { jump: true, sprint: true }), g, DT);
    expect(t).toEqual(before);
  });
});

describe('jumping', () => {
  it('rises about 1 m and lands back on the ground', () => {
    const g = flatGrid();
    const t = tribute(g);
    moveTribute(t, intent(0, 0, { jump: true }), g, DT);
    expect(t.onGround).toBe(false);
    expect(t.vel.y).toBeCloseTo(6 - 18 * DT);
    let top = t.pos.y;
    let ticks = 1;
    while (!t.onGround && ticks < 100) {
      moveTribute(t, intent(), g, DT);
      top = Math.max(top, t.pos.y);
      ticks++;
    }
    expect(top - 1).toBeCloseTo(1, 1); // 6² / (2·18)
    expect(ticks * DT).toBeCloseTo(2 / 3, 1); // 2·6 / 18
    expect(t.pos.y).toBe(heightAt(g, t.pos.x, t.pos.z));
    expect(t.vel.y).toBe(0);
  });

  it('only jumps from the ground', () => {
    const g = flatGrid();
    const t = tribute(g);
    moveTribute(t, intent(0, 0, { jump: true }), g, DT);
    const vy = t.vel.y;
    moveTribute(t, intent(0, 0, { jump: true }), g, DT);
    expect(t.vel.y).toBeCloseTo(vy - 18 * DT);
  });

  it('lands at heightAt on uneven ground', () => {
    const g = flatGrid();
    g.height.forEach((_, i) => { g.height[i] = (i % 129) * 0.5; });
    const t = tribute(g);
    moveTribute(t, intent(1, 0, { jump: true }), g, DT);
    for (let n = 0; n < 100 && !t.onGround; n++) moveTribute(t, intent(1, 0), g, DT);
    expect(t.onGround).toBe(true);
    expect(t.pos.y).toBe(heightAt(g, t.pos.x, t.pos.z));
  });
});

describe('water', () => {
  const lake = () => {
    const g = flatGrid(0);
    g.terrain.fill(TERRAIN.water);
    return g;
  };

  it('halves walk and sprint speed and stays at the surface', () => {
    const g = lake();
    const walker = tribute(g);
    run(walker, g, intent(1, 0), 1);
    expect(walker.pos.x).toBeCloseTo(102);
    expect(walker.pos.y).toBe(0);
    const sprinter = tribute(g);
    run(sprinter, g, intent(1, 0, { sprint: true }), 1);
    expect(sprinter.pos.x).toBeCloseTo(103.5);
  });

  it('blocks jumps', () => {
    const g = lake();
    const t = tribute(g);
    moveTribute(t, intent(0, 0, { jump: true }), g, DT);
    expect(t.onGround).toBe(true);
    expect(t.pos.y).toBe(0);
    expect(t.vel.y).toBe(0);
  });

  it('does not slow a tribute in the air above it', () => {
    const g = lake();
    const t = tribute(g);
    t.onGround = false;
    t.pos.y = 5;
    moveTribute(t, intent(1, 0), g, DT);
    expect(t.pos.x).toBeCloseTo(100 + 4 * DT);
  });
});

describe('arena edge', () => {
  it.each([
    [-1, 0, 'x', 0],
    [1, 0, 'x', 256],
    [0, -1, 'z', 0],
    [0, 1, 'z', 256],
  ])('clamps a move of (%i, %i)', (mx, mz, axis, edge) => {
    const g = flatGrid();
    const t = tribute(g, 128, 128);
    run(t, g, intent(mx, mz, { sprint: true }), 30);
    expect(t.pos[axis]).toBe(edge);
  });
});

describe('trees', () => {
  // A wall of trees along cell column 55, which starts at x = 110.
  const wall = () => {
    const g = flatGrid();
    for (let cz = 0; cz < 128; cz++) g.tree[cellIndex(55, cz)] = 1;
    return g;
  };

  it('blocks a head-on move', () => {
    const g = wall();
    const t = tribute(g);
    run(t, g, intent(1, 0, { sprint: true }), 5);
    expect(t.pos.x).toBeLessThan(110);
    expect(t.pos.x).toBeGreaterThan(109.5);
    expect(t.pos.z).toBe(100);
  });

  it('slides along on a diagonal move', () => {
    const g = wall();
    const t = tribute(g, 109.9, 100);
    run(t, g, intent(1, 1), 1);
    expect(t.pos.x).toBeLessThan(110);
    expect(t.pos.z).toBeCloseTo(100 + 4 * Math.SQRT1_2);
  });

  it('slides along x against a tree on the z side', () => {
    const g = flatGrid();
    for (let cx = 0; cx < 128; cx++) g.tree[cellIndex(cx, 55)] = 1;
    const t = tribute(g, 100, 109.9);
    run(t, g, intent(1, 1), 1);
    expect(t.pos.z).toBeLessThan(110);
    expect(t.pos.x).toBeCloseTo(100 + 4 * Math.SQRT1_2);
  });

  it('does not slip diagonally into a lone tree at its corner', () => {
    const g = flatGrid();
    g.tree[cellIndex(55, 55)] = 1;
    const t = tribute(g, 109.95, 109.95);
    moveTribute(t, intent(1, 1), g, DT);
    expect(t.pos.x < 110 || t.pos.z < 110).toBe(true);
  });

  it('blocks a jumping tribute too', () => {
    const g = wall();
    const t = tribute(g, 109.9, 100);
    run(t, g, intent(1, 0, { jump: true }), 1);
    expect(t.pos.x).toBeLessThan(110);
  });
});

describe('crouch and zone speeds', () => {
  it('crouches at 2 m/s with no sprint and no jump', () => {
    const g = flatGrid();
    const t = tribute(g);
    run(t, g, intent(1, 0, { crouch: true, sprint: true, jump: true }), 1);
    expect(t.pos.x).toBeCloseTo(102);
    expect(t.crouching).toBe(true);
    expect(t.sprinting).toBe(false);
    expect(t.onGround).toBe(true);
  });

  it('wades through shallow water at x0.6', () => {
    const g = flatGrid();
    g.terrain.fill(TERRAIN.shallow);
    const t = tribute(g);
    run(t, g, intent(1, 0), 1);
    expect(t.pos.x).toBeCloseTo(102.4);
    expect(t.wading).toBe(true);
  });

  it('slows to x0.75 on marsh land', () => {
    const g = flatGrid();
    g.zone = new Uint8Array(128 * 128).fill(4);
    const t = tribute(g);
    run(t, g, intent(1, 0), 1);
    expect(t.pos.x).toBeCloseTo(103);
    expect(t.zone).toBe(4);
  });

  it('walks a bridge at full speed', () => {
    const g = flatGrid();
    g.terrain.fill(TERRAIN.bridge);
    const t = tribute(g);
    run(t, g, intent(1, 0), 1);
    expect(t.pos.x).toBeCloseTo(104);
  });
});
