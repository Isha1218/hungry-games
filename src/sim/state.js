// World x and z run from 0 to 256 m, so the arena center is (128, 128).
const CENTER = 128;

function makeTribute(id, district) {
  return {
    id,
    district,
    pos: { x: CENTER, y: 0, z: CENTER },
    vel: { y: 0 },
    yaw: 0,
    onGround: true,
    health: 100,
    hunger: 100,
    inv: [null, null, null, null],
    alive: true,
    cause: null,
  };
}

// grid and items stay empty until grid generation and item scattering exist.
export function makeState(seed) {
  return { grid: null, tributes: [makeTribute(0, 1)], items: [], time: 0 };
}
