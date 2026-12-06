// Turns keys and the camera yaw into a player intent.
const FORWARD = { KeyW: 1, KeyS: -1 };
const RIGHT = { KeyD: 1, KeyA: -1 };

// Listens on `target` (the window). Call intent(yaw) once per simulation step.
export function makeInput(target, isLocked = () => typeof document !== 'undefined' && !!document.pointerLockElement) {
  const held = new Set();
  // Presses wait here for the next step, so a tap between two steps is not lost.
  const pressed = new Set();

  target.addEventListener('keydown', (e) => {
    held.add(e.code);
    if (!e.repeat) pressed.add(e.code);
  });
  target.addEventListener('keyup', (e) => held.delete(e.code));
  // Left mouse attacks only while the pointer is locked; an unlocked click just locks it.
  target.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !isLocked()) return;
    held.add('Mouse0');
    pressed.add('Mouse0');
  });
  target.addEventListener('mouseup', (e) => {
    if (e.button === 0) held.delete('Mouse0');
  });
  // No keyup arrives once the window loses focus.
  target.addEventListener('blur', () => {
    held.clear();
    pressed.clear();
  });

  const axis = (keys) =>
    Object.entries(keys).reduce((sum, [code, sign]) => sum + (held.has(code) ? sign : 0), 0);

  return {
    // yaw 0 looks toward +z, where right is -x.
    intent(yaw) {
      const forward = axis(FORWARD);
      const right = axis(RIGHT);
      const length = Math.hypot(forward, right) || 1;
      const slot = [1, 2, 3, 4].findIndex((n) => pressed.has(`Digit${n}`));
      const intent = {
        move: {
          x: (forward * Math.sin(yaw) - right * Math.cos(yaw)) / length,
          z: (forward * Math.cos(yaw) + right * Math.sin(yaw)) / length,
        },
        sprint: held.has('ShiftLeft') || held.has('ShiftRight'),
        crouch: held.has('KeyC'),
        jump: held.has('Space') || pressed.has('Space'),
        pickup: pressed.has('KeyE'),
        use: slot === -1 ? null : slot,
        attack: held.has('Mouse0') || pressed.has('Mouse0'),
        aim: yaw,
      };
      pressed.clear();
      return intent;
    },
  };
}
