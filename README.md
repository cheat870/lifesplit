# LifeSplit V3 — Artificial Life Ecosystem

LifeSplit is a React, Vite, and Three.js artificial-life experiment. Microorganisms explore a seeded procedural island world with oceans, rivers, lakes, beaches, grassland, forests, wetlands, desert, and mountain terrain. Cells gather energy, adapt to local habitat conditions, and reproduce through animated binary fission. This is an educational artificial-life model, not a claim of biological life or consciousness.

## Run the website (Windows PowerShell)

```powershell
npm install
npm run dev -- --host 127.0.0.1 --port 4173
```

Open `http://127.0.0.1:4173/`. Port 4173 avoids the Windows excluded-port range reported for 5144–5243. Keep that PowerShell window open while using the site; press `Ctrl+C` to stop Vite.

## Run the optional API

In a second PowerShell terminal in the project directory:

```powershell
npm run server
```

The REST API listens on `http://127.0.0.1:4174` and the WebSocket endpoint is `ws://127.0.0.1:4174/ws`. By default it uses process memory and binds only to loopback. To sync browser autosaves to the API, set the nonsecret `VITE_LIFESPLIT_API_URL=http://127.0.0.1:4174` in `.env` and restart Vite. PostgreSQL-backed sync requires a configured database; API memory mode does not survive a server restart.

### PostgreSQL

1. Create a PostgreSQL database.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Set `DB_AUTO_MIGRATE=true` for the first API startup. The migration is at [001_initial.sql](server/migrations/001_initial.sql).
4. Set `VITE_LIFESPLIT_API_URL=http://127.0.0.1:4174` if the browser simulation should sync snapshots to the API.
5. Run `npm run server`; the health endpoint reports whether PostgreSQL connected.

Never put database or LLM credentials in `VITE_*` variables or browser code. If you bind the API beyond loopback, configure a random `ADMIN_TOKEN` (24+ characters), appropriate `CORS_ORIGINS`, and TLS at the hosting proxy. Write endpoints require the token when configured.

## Working simulation features

- Interactive procedural 3D terrain with reproducible numeric seeds, rolling elevation, biome-colored ground, mountain ridges, beaches, ocean, a lake, a winding river, instanced forests, grass, flowers, rocks, and a mountain cave/waterfall where the generated seed supports one.
- Animated transparent water and rain, fog and temperature-changing weather presets, a moving day/night lighting cycle, atmospheric haze, PBR terrain, and shadow-casting instanced vegetation.
- Organisms remain in the same simulation, move across the generated map, swim on water or follow land elevation, and gain or lose energy according to role-specific habitat fit, local temperature, and nutrient values. Reproduction requires a suitable nutrient-bearing tile.
- The world panel shows the selected map tile's biome, height, temperature, water, and nutrient readings, plus current simulated population/species and actual simulation nutrient count. Click terrain or the minimap to inspect coordinates; click a cell to follow it.
- Orbit with left-drag, pan with right-drag or Shift-drag, zoom with the wheel, reset the camera, toggle terrain/water/vegetation layers, change map size/seed/weather/day speed, and save/load a world locally in the browser.
- Living cells pulse, age, and reproduce autonomously through binary fission when mature and energized. New cells grow into view and inherit mutated DNA.
- Cell population, birth count, generation, age, energy, and reproductive state are shown on the page.
- Mutated DNA changes inherited cell color, size, movement, and shape. All individual cells belong to one immortal species.
- Cells develop a small symbolic vocabulary, exchange and mutate words with nearby cells, and pass language to offspring. The Speak button reads the active cell's signal and thought using browser speech synthesis.
- Enter a topic to request a short Wikipedia summary. The app stores its attribution and summary in bounded organism/world memory; it does not continuously crawl the Internet or train a model.
- Pause or resume life, add a nutrient bloom, adjust simulation speed, or restart with a founding cell.
- Browser autosave and optional API snapshot sync.
- Terrain logic is in `src/world.js`; Three.js terrain, water, and instanced flora are in `src/world3d.js`. `src/App.jsx` connects habitat values to cell motion/energy and provides world controls.

## API

Read routes: `GET /api/health`, `/api/world`, `/api/creatures`, `/api/creatures/:id`, `/api/creatures/:id/memories`, `/api/species`, `/api/evolution`, `/api/conversations`, `/api/knowledge`.

Write routes include `POST /api/creatures`, `/think`, `/communicate`, `/learn`, `/reproduce`, `PUT /api/world`, and `POST /api/world/control`. The `/learn` route accepts one user-entered topic, retrieves a short attributed summary from Wikipedia, and stores at most the latest 100 world learning records. Each creature memory is bounded at 100 entries. This is retrieval and memory, not model training or unlimited autonomous web browsing. The `/think` route uses a local rule-based fallback and can call an optional OpenAI-compatible endpoint configured only on the backend. WebSocket broadcasts include world updates, births, thoughts, communication, learning, mutations, and ecosystem changes.

## Build and tests

```powershell
npm run build
npm test
```

The unit tests cover organism initialization, survival-decision priorities, DNA inheritance bounds, bounded memory retention, immortal vital recovery, single-species identity across DNA variation, deterministic terrain sampling, bounded habitat fields, and seeded random generation.

## Current limits

Species classification and ecosystem rules are simplified simulations. Internet summaries require the local API server and a working server-side network connection; source content may be incomplete or wrong. PostgreSQL is optional and requires a configured database. No LLM is called by the browser UI. The scene uses Three.js PBR materials and lighting; bloom and ambient-occlusion post-processing are not enabled.

## Autonomous movement

Organisms now choose local rule-based goals on separate decision timers: recovery has the highest priority, followed by food, water, mating, social following, shelter, and exploration. A* plans terrain-aware routes around generated trees and rocks when goals are selected or need replanning. Steering applies acceleration and turning limits, collision checks, slope/habitat constraints, and a water boundary. Movement profiles come from inherited DNA traits for speed, acceleration, turning, stamina, mobility, and climbing. Organisms swim on the water surface, follow sampled ground height on land, spend energy and stamina while moving, and use procedural gait and turning presentation tied to velocity and state. These behaviors run locally without an LLM or Internet API.

Run the movement and simulation checks with `npm test`; build with `npm run build`.

## Immortal single-species simulation

All cells share one species identity while their DNA traits continue to mutate and evolve. Organisms never die: age and environmental stress do not remove cells, predator agents are not spawned, health has a positive minimum and recovers, and low energy/hydration automatically recover. Death counters, death animation, and detritus recycling have been removed. Feeding, learning, memory, movement, reproduction, and lineage history remain active.




## Organism spacing

Cells now maintain personal space using neighbor-aware steering and collision checks, so they separate when crowded and avoid converging into the same point. Newborns search nearby suitable terrain for an open spawn location, accounting for other cells and solid world obstacles, and receive a small outward impulse after division.
