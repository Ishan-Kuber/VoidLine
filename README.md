# VOIDLINE

2D browser multiplayer space survival (Starblast-inspired). Vite + vanilla TypeScript + Canvas 2D on the client,
Node + Express + Socket.IO (server-authoritative) on the back end, shared TypeScript for physics/protocol.

## Run

```bash
npm install
npm run dev          # server (:3001) + Vite client (:5173) together
# or separately:
npm run dev:server   # tsx watch server/index.ts
npm run dev:client   # vite (proxies /socket.io to :3001)
```

Open http://localhost:5173 in two tabs, enter different callsigns, LAUNCH.

Production: `npm run build && npm start` → everything served from http://localhost:3001.
Tests: `npm run test:e2e` (boots the real server, drives it with bot clients). `npm run typecheck`.

Server env: `PORT`, `WORLD_WIDTH`, `WORLD_HEIGHT`, `ASTEROID_COUNT`, `DISCONNECT_GRACE_MS`.
Client env: `VITE_SERVER_URL` (only if not using the dev proxy / same origin).

## Controls

W/S thrust/reverse · A/D strafe · mouse aims · LMB fires · R toggles RCS (or use the HUD button) · 1–8 buy upgrades · Enter redeploys when destroyed.

### RCS Flight Assistance

RCS (Reaction Control System) can be toggled with **R** or the in-game **RCS** HUD button.

- **RCS ON:** automatically reduces velocity when no thrust is applied, helping the ship come to a stop. Opposing thrust also receives additional braking assistance.
- **RCS OFF:** disables automatic velocity stabilization. The ship preserves its momentum indefinitely in unobstructed space, allowing true inertial gliding. Use reverse thrust to brake manually.
- Rotating the ship does not directly change its velocity. Asteroid collisions can still change velocity in either mode.
- The maximum speed limit remains active in both modes.

## Layout

- `shared/` math (torus helpers), physics (`stepShip`), stats/ships/progression, constants, protocol + types
- `server/` `game/` (room, world, entities, `systems/`: movement, combat, mining, spawning, progression, snapshot), `net/` (handlers, validation)
- `src/` `core/` loop+camera, `input/`, `net/` (client, snapshot buffer, interpolation), `game/` (client state, prediction), `render/`, `assets/`, `config/`, `ui/`
- `scripts/e2e.ts` end-to-end bot test

## Art

Procedural placeholders are used for now. Will change sprite PNGs into `public/assets/` (`ship_drifter.png` 128², `laser.png` 16×48,
`asteroid.png`, `core.png`, optional `ship_enemy.png`, `laser_enemy.png`) and set background `src` in `src/config/assets.ts`.
Sprite world sizes are configured in `SPRITE_CONFIG`.

## Domino Protocol: Asteroid Shower

The asteroid shower amplifies the existing asteroid physics to create cascading chain reactions. During an active shower, asteroid splits launch their fragments at **2.2×** the normal separation speed, asteroid-to-asteroid collisions transfer **1.8×** the normal collision impulse, and moving asteroids can reach a temporary **440 units/s** speed cap. These boosts apply only while a shower event is active; normal asteroid splitting, collision response, and the regular speed cap remain unchanged outside the event.

A fast fragment can strike another asteroid and accelerate it; that asteroid can then collide with further rocks, causing additional impacts and, when the existing impact threshold is met, more splits. Split fragments can release Cores through the existing pickup system. The result depends on the asteroid field's current positions, velocities, and density, so a dense cluster can produce a much larger chain reaction than an isolated asteroid.
