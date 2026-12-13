Original prompt: # CODEX TASK: LifeSplit 3D Natural World Map — upgrade the existing LifeSplit React + Vite + Three.js project with a reproducible procedural ecosystem map, terrain and biome connected to organisms, interactive inspection/camera/layers/minimap, world controls, tests, and Windows PowerShell run instructions.

## Progress
- Inspected existing architecture: one Three.js scene embedded in `src/App.jsx`; cells move within a small x/y/z volume, simulation state persists to localStorage; React controls and ecosystem stats are in the same page.
- Added deterministic seed/noise terrain and habitat sampling in `src/world.js`, with bounds and repeatability tests in `src/world.test.js`.
- Replaced the flat Three.js floor with a generated vertex-color terrain mesh, cut-out animated water, instanced trees/grass/rocks/flowers, plus a generated cave/waterfall and rain particles where the seed supports them.
- Connected organism surface height, explored coordinates, temperature stress, role-specific habitat fit, reproduction conditions, and environmental panel values to `sampleWorld()`.
- Added world seed/size/weather/day-speed/layer controls, minimap inspection, organism follow, camera reset, and local save/load. Documented run/test commands and controls in README.
- Browser render verified in Chrome: seeded generation, rain/heatwave/clear weather, temperature changes, layer toggles, minimap inspection, map-size changes, organism follow/unfollow, and camera reset all worked; no new console errors were reported.
- Existing browser storage contained 100+ organisms despite the current population cap; world regeneration preserved those organisms as requested.
- `npm test` passes all 8 tests; `npm run build` succeeds. The bundled Playwright client could not launch because its Chromium headless executable is not installed; the actual Chrome preview was used for visual and interaction checks instead.
- README includes Windows PowerShell run and test commands, plus world controls/behavior.
- Remaining limitation: the simulated world is seeded artificial terrain, not real-world GIS; habitat/temperature/nutrients are model values. Browser storage saves locally; server sync remains optional.
- Added DNA-derived movement profiles, autonomous goal priorities, seeded-world terrain-aware A* routes around generated trees/rocks, obstacle collision and steering, land/water habitat limits, slope capability checks, stamina/energy costs, procedural movement modes, and predator pathing in `src/movement.js` and `src/App.jsx`.
- Added movement tests for food/escape priorities, pathfinding and solid obstacles, collision, slope capability, aquatic movement and energy/stamina cost, terrestrial water boundaries/terrain height, progress toward food, and movement modes.
- Updated LifeSplit to an immortal single-species model: legacy saved organisms are revived and normalized, health/energy/hydration recover with nonzero floors, aging/environmental stress cannot remove cells, predator damage/spawns and detritus/decomposition are disabled, and death UI/animation/counters are removed.
- Added tests covering shared species identity across DNA variants and indefinite vital recovery for an old, depleted legacy organism.
- Added organism-to-organism separation steering/collision and open-area offspring placement so crowded cells spread out instead of overlapping.
- Added tests for pair separation under a shared destination and spawn spacing around nearby cells; current test suite passes.
