# Project: The Hungry Games

## Overview
Single-player 3D battle royale in the browser. You and 23 AI tributes fight in an arena until one survives. Gamemakers (not a shrinking zone) add mutts, fires and other dangers. Built with agentflow.

Playable now (m2): explore a seeded, semi-realistic arena (textured terrain, pines, grass, water, sky) as an animated ranger, pick up and use food and medicine, and avoid starving. The other tributes and Gamemakers come in later milestones.

## Tech Stack
Three.js for rendering, ez-tree for pines, Vite for dev and build, Vitest for game-logic tests. Plain JavaScript (ES modules).

## Architecture
A pure simulation steps 20 times a second; the view and HUD only read its state and events.
- `src/sim/` never imports `three` or touches the DOM. `step(state, intents, rng, dt)` runs movement, items, then survival, and returns events.
- Intents are keyed by tribute id, so later AI tributes follow the player's rules.
- World x and z run from 0 to 256 m (128×128 cells of 2 m).
- All UI words live in `sim/strings.js`.
- `?seed=` picks the map; without it the seed is random.

## Key Files
| File | What |
|---|---|
| index.html, src/main.js | entry point; wires sim, view, HUD and the loop |
| src/input.js | keys and camera yaw to a player intent |
| src/loop.js | fixed 50 ms step, frame time clamped to 0.25 s |
| src/sim/state.js, step.js | initial state; one simulation step |
| src/sim/rng.js | seeded random numbers |
| src/sim/grid.js | terrain, heights and trees |
| src/sim/movement.js | walk, sprint, jump, water, collisions |
| src/sim/items.js | item placement, pickup, use |
| src/sim/survival.js | hunger, starvation, death |
| src/sim/strings.js | UI words |
| src/view/renderer.js | WebGLRenderer (needs WebGL 2), ACES tone mapping |
| src/view/assets.js | art file list; downloads with progress, then parses models and textures |
| src/view/scene.js | Three.js scene and camera |
| src/view/sky.js | sky, fog, fill light, environment map and the sun with following shadows |
| src/view/terrain.js | textured ground with splat blending and lake bed |
| src/view/trees.js | instanced ez-tree pines with near and far LODs |
| src/view/grass.js | swaying instanced grass clumps in 32 m chunks, hidden beyond 70 m |
| src/view/decor.js | boulders and logs at tree bases, ferns in forest, culled by chunk |
| src/view/water.js | rippling water surface that reflects the sky |
| src/view/items.js | item models (medical box, ration pack) and the stockpile marker |
| src/view/character.js | tribute model: district-tinted ranger with a head cut from the base body, hair and brows |
| src/view/animation.js | picks and crossfades the tribute's clips: gaits by speed, jump, swim, death |
| src/view/camera.js | follow camera and pointer lock |
| src/ui/loading.js | loading screen with progress bar and failure message |
| src/ui/fps.js | frame-rate overlay (average and median), shown only with `?fps` |
| src/ui/hud.js | health and hunger bars, slots, seed label, death overlay, R to restart |
| src/**/*.test.js | Vitest tests, next to the code they cover |
| .agentflow/ | agentflow config, pipeline and runs |
| .github/workflows/test.yml | CI: job `test` runs npm test and build |

## How to Run
- `npm install`, then `npm run dev` and open the printed URL (add `?seed=42` for a fixed map, `&fps` for a frame-rate overlay)
- WASD move, Shift sprint, Space jump, click then mouse to look, E pick up, 1–4 use, R restart after death
- `npm test` runs the tests; `npm run build` builds
