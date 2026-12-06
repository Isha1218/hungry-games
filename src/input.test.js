import { describe, expect, it } from 'vitest';
import { makeInput } from './input.js';

function setup() {
  const target = new EventTarget();
  const send = (type, props) => target.dispatchEvent(Object.assign(new Event(type), props));
  return {
    input: makeInput(target),
    down: (code, repeat = false) => send('keydown', { code, repeat }),
    up: (code) => send('keyup', { code }),
    blur: () => send('blur'),
  };
}

describe('input', () => {
  it('is idle with no keys', () => {
    const { input } = setup();
    expect(input.intent(1)).toEqual({
      move: { x: 0, z: 0 }, sprint: false, crouch: false, jump: false, pickup: false, use: null, attack: false, aim: 1,
    });
  });

  it('attacks on left click only while locked, and aims at the yaw', () => {
    const target = new EventTarget();
    let locked = false;
    const input = makeInput(target, () => locked);
    const send = (type, button) => target.dispatchEvent(Object.assign(new Event(type), { button }));
    send('mousedown', 0);
    expect(input.intent(0.5).attack).toBe(false);
    locked = true;
    send('mousedown', 2);
    expect(input.intent(0.5).attack).toBe(false);
    send('mousedown', 0);
    expect(input.intent(0.5)).toMatchObject({ attack: true, aim: 0.5 });
    expect(input.intent(0.5).attack).toBe(true); // held
    send('mouseup', 0);
    expect(input.intent(0.5).attack).toBe(false);
    send('mousedown', 0);
    send('mouseup', 0);
    expect(input.intent(0).attack).toBe(true); // quick tap kept
    expect(input.intent(0).attack).toBe(false);
  });

  it.each([
    ['KeyW', 0, 0, 1],
    ['KeyS', 0, 0, -1],
    ['KeyD', 0, -1, 0],
    ['KeyA', 0, 1, 0],
    ['KeyW', Math.PI / 2, 1, 0],
    ['KeyD', Math.PI / 2, 0, 1],
  ])('%s at yaw %f moves toward (%f, %f)', (code, yaw, x, z) => {
    const { input, down } = setup();
    down(code);
    const { move } = input.intent(yaw);
    expect(move.x).toBeCloseTo(x);
    expect(move.z).toBeCloseTo(z);
  });

  it('keeps diagonal moves at length 1 and cancels opposite keys', () => {
    const { input, down, up } = setup();
    down('KeyW');
    down('KeyD');
    const { move } = input.intent(0.7);
    expect(Math.hypot(move.x, move.z)).toBeCloseTo(1);
    up('KeyD');
    down('KeyS');
    expect(input.intent(0).move).toEqual({ x: 0, z: 0 });
  });

  it('sends pickup and use once per press', () => {
    const { input, down } = setup();
    down('KeyE');
    down('Digit3');
    expect(input.intent(0)).toMatchObject({ pickup: true, use: 2 });
    down('KeyE', true);
    down('Digit3', true);
    expect(input.intent(0)).toMatchObject({ pickup: false, use: null });
  });

  it('keeps a tap that ends before the next step', () => {
    const { input, down, up } = setup();
    for (const code of ['Space', 'KeyE']) {
      down(code);
      up(code);
    }
    expect(input.intent(0)).toMatchObject({ jump: true, pickup: true });
    expect(input.intent(0)).toMatchObject({ jump: false, pickup: false });
  });

  it('holds sprint and jump until released or the window loses focus', () => {
    const { input, down, up, blur } = setup();
    down('ShiftLeft');
    down('Space');
    input.intent(0);
    expect(input.intent(0)).toMatchObject({ sprint: true, jump: true });
    up('Space');
    expect(input.intent(0)).toMatchObject({ sprint: true, jump: false });
    blur();
    expect(input.intent(0).sprint).toBe(false);
  });
});

describe('crouch key', () => {
  it('holds crouch while C is down', () => {
    const target = new EventTarget();
    const input = makeInput(target, () => false);
    target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyC' }));
    expect(input.intent(0).crouch).toBe(true);
    target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyC' }));
    expect(input.intent(0).crouch).toBe(false);
  });
});
