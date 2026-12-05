import { TERRAIN, cellAt, heightAt, isBlocked } from './grid.js';

const WALK_SPEED = 4; // m/s
const SPRINT_SPEED = 7;
const WATER_FACTOR = 0.5;
const JUMP_SPEED = 6; // upward, m/s
const GRAVITY = 18; // m/s²

// Moves a tribute by one intent. The tribute is a point; yaw 0 faces +z and
// yaw π/2 faces +x. Also sets t.sprinting, which tickSurvival reads.
export function moveTribute(t, intent, grid, dt) {
  if (!t.alive) return;
  const { pos, vel } = t;
  const inWater = t.onGround && grid.terrain[cellAt(grid, pos.x, pos.z)] === TERRAIN.water;

  let { x: mx, z: mz } = intent.move;
  const length = Math.hypot(mx, mz);
  if (length > 1) {
    mx /= length;
    mz /= length;
  }
  t.sprinting = Boolean(intent.sprint) && length > 0;
  if (length > 0) t.yaw = Math.atan2(mx, mz);

  const reach = (t.sprinting ? SPRINT_SPEED : WALK_SPEED) * (inWater ? WATER_FACTOR : 1) * dt;
  const max = grid.size * grid.cell;
  const inside = (v) => Math.min(max, Math.max(0, v));
  // One axis at a time, so a tribute slides along a tree.
  const x = inside(pos.x + mx * reach);
  if (!isBlocked(grid, x, pos.z)) pos.x = x;
  const z = inside(pos.z + mz * reach);
  if (!isBlocked(grid, pos.x, z)) pos.z = z;

  if (intent.jump && t.onGround && !inWater) {
    vel.y = JUMP_SPEED;
    t.onGround = false;
  }

  const ground = heightAt(grid, pos.x, pos.z);
  if (!t.onGround) {
    pos.y += vel.y * dt - (GRAVITY * dt * dt) / 2;
    vel.y -= GRAVITY * dt;
    if (pos.y > ground) return;
    t.onGround = true;
  }
  // On the ground the tribute follows the slope, up and down.
  pos.y = ground;
  vel.y = 0;
}
