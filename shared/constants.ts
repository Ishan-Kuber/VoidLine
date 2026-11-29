import type { GameConfig } from './types.ts'

export const TICK_RATE = 30
export const TICK_DT = 1 / TICK_RATE
export const TICK_MS = 1000 / TICK_RATE
/** Broadcast a snapshot every N simulation ticks (1 => 30 snapshots/s). */
export const SNAPSHOT_DIVISOR = 1
/** Remote entities are rendered this far in the past so we can interpolate. */
export const INTERP_DELAY_MS = 100

export const DEFAULT_CONFIG: GameConfig = {
  roomId: 'arena-1',
  world: { width: 4000, height: 4000 },
  tickRate: TICK_RATE,
  /** Entities within this wrapped distance of a player are sent to them. Must exceed half the max view diagonal. */
  aoiRadius: 1300,
  maxPlayers: 32,
  maxStatLevel: 8,
}

export const LASER = {
  cooldown: 0.25,
  energyCost: 5,
  lifetime: 1.3,
  spawnOffset: 34,
  hitRadius: 5,
} as const

export const SHIELD_REGEN_DELAY = 2.5
export const SPAWN_INVULN_SECONDS = 2.5

export const ASTEROID = {
  count: 100,
  minRadius: 38,
  maxRadius: 66,
  hpPerRadius: 1.6,
  coresPerRadius: 1 / 5,
  pickupsPerAsteroid: 3,
  respawnDelay: 8,
  /** Respawns avoid appearing this close to any living player. */
  minRespawnDistance: 900,
} as const

export const PICKUP = {
  radius: 12,
  collectRadius: 16,
  magnetRange: 120,
  magnetSpeed: 380,
  lifetime: 40,
} as const

export const KILL = {
  scoreBonus: 100,
  dropFraction: 0.5,
  bonusCores: 5,
} as const

export const SPAWN = {
  /** Candidate points sampled when choosing a spawn; the one farthest from other ships wins. */
  candidates: 14,
  asteroidClearance: 90,
} as const

export const LIMITS = {
  nameMin: 1,
  nameMax: 16,
  disconnectGraceMs: 15000,
  maxInputQueue: 8,
} as const
