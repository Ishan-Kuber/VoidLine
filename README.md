# VOIDLINE

2D browser multiplayer space survival (Starblast-inspired). Vite + vanilla TypeScript + Canvas 2D on the client, Node + Express + Socket.IO (server-authoritative) on the back end, shared TypeScript for physics/protocol.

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

W/S thrust/reverse · A/D strafe · mouse aims · LMB fires · R toggles RCS · 1–8 buy upgrades · Enter redeploys when destroyed.

### RCS flight assistance

The RCS (Reaction Control System) can be toggled with **R** or the in-game HUD button.

- **RCS ON:** when no thrust is applied, station-keeping gradually reduces the ship's velocity. Existing assisted braking behaviour remains active.
- **RCS OFF:** passive ship drag is disabled, so the ship retains its momentum indefinitely while unobstructed. Use reverse thrust to brake manually.
- Rotating the ship does not directly change its velocity. Thrust, braking, collisions, and the maximum-speed limit still apply in either mode.

## Special Mechanism — Path A: The Domino Protocol

Voidline's Domino Protocol is built around its interconnected asteroid-physics and global asteroid-event systems. A player's mining or collision actions can change asteroid motion and integrity; those changes can propagate through the asteroid field and alter later resource and hazard conditions.

### The chain of consequences

1. **Player action changes an asteroid:** Mining damages an asteroid. A ship colliding with an asteroid transfers momentum and causes impact damage to the ship and rock.
2. **Asteroid motion creates further interactions:** Moving asteroids can collide with other asteroids. Those impacts transfer momentum and damage both rocks.
3. **Hard impacts can split asteroids:** A sufficiently hard asteroid-to-asteroid impact can split a normal asteroid into two smaller, faster-moving mini-asteroids. Destroying a normal asteroid can also split it according to the configured split chance.
4. **Splitting changes resources and the battlefield:** A split releases a Core pickup, while the two fragments inherit momentum and receive additional separation velocity. Mini-asteroids can collide and break, but cannot split again.
5. **Field-wide activity can trigger a global event:** When enough asteroids are moving, the server can trigger a quake after its cooldown and re-arming conditions are met. Every third quake becomes an asteroid shower.
6. **The asteroid shower changes future play:** The event warns players, selects a portion of normal asteroids to shake, then splits a configured share of those selected rocks. The remaining selected rocks receive a random velocity shove. New fragments and scattered rocks create further moving hazards and Core opportunities.

### Situation-dependent outcomes and player decisions

The same action does not always have the same result. Mining a normal asteroid can either break it apart and release its Core value or split it into moving fragments, depending on the split roll and asteroid cap. A collision's impact speed determines whether a normal asteroid simply takes damage or is forced to split. The number and motion of asteroids in the wider field determine whether the global quake threshold is reached; every third quake escalates into a shower.

Players therefore have to consider where they mine and how they approach moving rocks: creating or entering a busy asteroid field can produce additional Core opportunities, but it can also contribute to a chain of impacts, fragments, and global asteroid events that make the area more dangerous.

The event sequence is server-authoritative and replicated to clients through snapshots. Asteroid count limits and the rule that mini-asteroids cannot split again prevent uncontrolled recursive growth.

## Layout

- `shared/` math (torus helpers), physics (`stepShip`), stats/ships/progression, constants, protocol + types
- `server/` `game/` (room, world, entities, `systems/`: movement, combat, mining, collision, events, spawning, progression, snapshot), `net/` (handlers, validation)
- `src/` `core/` loop+camera, `input/`, `net/` (client, snapshot buffer, interpolation), `game/` (client state, prediction), `render/`, `assets/`, `config/`, `ui/`
- `scripts/e2e.ts` end-to-end bot test

## Art

Procedural placeholders are used for now. Will change sprite PNGs into `public/assets/` (`ship_drifter.png` 128², `laser.png` 16×48,
`asteroid.png`, `core.png`, optional `ship_enemy.png`, `laser_enemy.png`) and set background `src` in `src/config/assets.ts`.
Sprite world sizes are configured in `SPRITE_CONFIG`.
