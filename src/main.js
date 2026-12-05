// game entry point
import { makeState } from './sim/state.js';
import { makeScene } from './view/scene.js';

const seed = new URLSearchParams(location.search).get('seed') ?? Math.floor(Math.random() * 2 ** 32);

document.body.style.margin = '0';
document.body.style.overflow = 'hidden';

const view = makeScene(makeState(seed), document.body);
// setSize clears the canvas, so draw every frame.
const frame = () => {
  view.render();
  requestAnimationFrame(frame);
};
frame();
