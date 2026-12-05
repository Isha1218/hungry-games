export const STEP = 0.05; // s
const MAX_FRAME = 0.25;

// Returns advance(frameDt), which calls tick(STEP) for each whole step of time
// and returns how far (0 to 1) the frame is into the next one, for blending.
export function makeFixedStep(tick) {
  let pending = 0;
  return (frameDt) => {
    pending += Math.min(frameDt, MAX_FRAME);
    // The margin absorbs float residue, e.g. 0.25 s must give 5 steps.
    while (pending >= STEP - 1e-9) {
      tick(STEP);
      pending -= STEP;
    }
    pending = Math.max(0, pending);
    return pending / STEP;
  };
}
