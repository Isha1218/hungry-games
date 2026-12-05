import { heightAt } from '../sim/grid.js';

const DISTANCE = 7; // m from the point looked at
const HEAD = 1.5; // that point's height above the player's feet
const CLEARANCE = 0.5; // lowest the camera gets above the ground
const SENSITIVITY = 0.0025; // radians per pixel of mouse movement
const MIN_PITCH = -0.2;
const MAX_PITCH = 1.3;

// Orbits `camera` around the player. yaw 0 looks toward +z; a positive pitch
// puts the camera above the player.
export function makeFollowCamera(camera, grid, yaw = 0) {
  const orbit = {
    yaw,
    pitch: 0.35,
    // Mouse right turns the view right; mouse down looks down.
    look(dx, dy) {
      orbit.yaw -= dx * SENSITIVITY;
      orbit.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, orbit.pitch + dy * SENSITIVITY));
    },
    follow({ x, y, z }) {
      const back = DISTANCE * Math.cos(orbit.pitch);
      const cx = x - back * Math.sin(orbit.yaw);
      const cz = z - back * Math.cos(orbit.yaw);
      const cy = y + HEAD + DISTANCE * Math.sin(orbit.pitch);
      camera.position.set(cx, Math.max(cy, heightAt(grid, cx, cz) + CLEARANCE), cz);
      camera.lookAt(x, y + HEAD, z);
    },
  };
  return orbit;
}

// Click `element` to lock the pointer; mouse movement then goes to onMove(dx, dy).
export function lockPointer(element, onMove) {
  element.addEventListener('click', () => {
    // Browsers refuse a lock just after Esc. The next click works.
    element.requestPointerLock()?.catch(() => {});
  });
  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === element) onMove(e.movementX, e.movementY);
  });
}
