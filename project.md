# Project: The Hungry Games

## Overview
Single-player 3D battle royale in the browser. You and 23 AI tributes fight in an arena until one survives. Gamemakers (not a shrinking zone) add mutts, fires and other dangers. Built with agentflow.

Playable now (m5): the arena is 512 m across with a meadow stockpile (a gold horn with crates) ringed by five zones (pine forest, snowy woods, desert, marsh, rocky ruins), a river with fords and a log, hills, and cover. AI tributes hide and crouch in cover, peek, hunt, investigate and travel for food. Cold drains hunger faster and marsh slows you; hold C to crouch. As before, 24 tributes (a boy and a girl per district, each district with its own outfit colour) start on ring platforms in a seeded, semi-realistic arena. After a 10 s countdown (stepping off early kills you) you and 23 AI tributes scavenge, eat, hide, flee and fight with fists, knife, spear and bow until one is left. A 300 s day/night clock darkens the sky at dusk, each death fires a cannon, and a roll call shows the day's fallen. Hold Tab for the alive list. Win and lose screens show. Trust and Gamemakers come in later milestones.

## Tech Stack
Three.js for rendering, ez-tree for pines, Vite for dev and build, Vitest for game-logic tests. Plain JavaScript (ES modules).

## Architecture
A pure simulation steps 20 times a second; the view and HUD only read its state and events.
- `src/sim/` never imports `three` or touches the DOM. `step(state, intents, rng, dt)` runs countdown, movement, items, attacks, arrows, survival, drops and the win check, and returns events. AI intents come from `sim/ai.js` via `main.js`, not `step`; `step` also ticks the day/night clock.
- Intents are keyed by tribute id, so later AI tributes follow the player's rules.
- World x and z run from 0 to 512 m (256×256 cells of 2 m); the centre is (256, 256). Each cell has one zone, a prop and a cover kind; the view blends zone textures.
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
| src/sim/grid.js | terrain, zones, river, props, cover, A* paths |
| src/sim/movement.js | walk, sprint, jump, water, collisions |
| src/sim/items.js | item placement, pickup, use |
| src/sim/countdown.js | 10 s countdown, step-off death |
| src/sim/combat.js | weapons, melee, arrows, damage, kill credit |
| src/sim/ai.js | AI tributes: perceive, score actions, intents |
| src/sim/clock.js | 300 s day, dusk and dawn events, fallen list |
| src/sim/names.js | boy and girl name lists |
| src/sim/match.js, headless.test.js | headless match runner; 50-seed AI match test |
| src/palette.js | 12 district outfit colours |
| src/view/portraits.js | renders each head once to a canvas |
| src/view/rollcall.js | dusk sky panels for the fallen |
| src/ui/audio.js | synthesized cannon boom |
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
| src/view/items.js | item models (medical box, ration pack) |
| src/view/zones.js, zonedecor.js, ruins.js, stockpile.js | zone weights; cacti, reeds, dead trees and more; ruin walls and caves; the horn and crates |
| src/view/character.js | tribute model: district-tinted ranger with a head cut from the base body, hair and brows |
| src/view/animation.js | picks and crossfades the tribute's clips: gaits by speed, jump, swim, death |
| src/view/camera.js | follow camera and pointer lock |
| src/ui/loading.js | loading screen with progress bar and failure message |
| src/ui/fps.js | frame-rate overlay (average and median), shown only with `?fps` |
| src/view/platforms.js | metal discs at the 24 platforms |
| src/view/weapons.js | procedural weapon and arrow meshes, held on `hand_r` |
| src/ui/hud.js | bars, slots, countdown, alive count, crosshair, R to restart |
| src/ui/end.js | win and lose screens |
| src/**/*.test.js | Vitest tests, next to the code they cover |
| .agentflow/ | agentflow config, pipeline and runs |
| .github/workflows/test.yml | CI: job `test` runs npm test and build |

## How to Run
- `npm install`, then `npm run dev` and open the printed URL (add `?seed=42` for a fixed map, `&fps` for a frame-rate overlay)
- WASD move, C crouch, hold Tab for the alive list, Shift sprint, Space jump, click then mouse to look, E pick up, 1–4 use or equip, left click attack, R restart after the match ends
- `npm test` runs the tests; `npm run build` builds
