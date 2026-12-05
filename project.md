# Project: The Hungry Games

## Overview
Single-player 3D battle royale in the browser. You and 23 AI tributes fight in an arena until one survives. Gamemakers (not a shrinking zone) add mutts, fires and other dangers. Built with agentflow.

## Tech Stack
Three.js for rendering, Vite for dev and build, Vitest for game-logic tests. Plain JavaScript (ES modules).

## Architecture
To be filled in from the agentflow overview.

## Key Files
| File | What |
|---|---|
| index.html, src/main.js | entry point and game loop |
| src/input.js, src/loop.js | keys to player intent; fixed-step timing |
| src/sim/ | pure game logic and its tests |
| src/view/ | Three.js scene (scene.js), arena meshes (terrain.js), tribute figures and follow camera |
| src/ui/hud.js | DOM health and hunger bars, slots, seed label, death overlay, R to restart |
| .agentflow/ | agentflow config, pipeline and runs |
| .github/workflows/test.yml | CI: job `test` runs npm test and build |

## How to Run
- `npm install`, then `npm run dev` and open the printed URL
- `npm test` runs the logic tests
