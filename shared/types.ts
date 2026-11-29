import type { WorldSize } from './math.ts'
import type { ShipClassId } from './ships.ts'
import type { StatKey, StatLevels } from './stats.ts'

/** Runtime game configuration. The server owns it and sends it to clients on join. */
export interface GameConfig {
  roomId: string
  world: WorldSize
  tickRate: number
  aoiRadius: number
  maxPlayers: number
  maxStatLevel: number
}

/** One input frame sent by the client every fixed tick. */
export interface InputCommand {
  seq: number
  up: boolean
  down: boolean
  left: boolean
  right: boolean
  /** Absolute aim angle (0 = up, clockwise positive). */
  aim: number
  fire: boolean
  /** RCS toggle: when on, the ship station-keeps and brakes harder. Optional for older clients. */
  rcs?: boolean
}

export type PlayerStatus = 'alive' | 'dead' | 'disconnected'

export interface LobbyPlayer {
  id: string
  name: string
  tier: number
  kills: number
  score: number
  status: PlayerStatus
}

export interface LobbyState {
  roomId: string
  playerCount: number
  capacity: number
  players: LobbyPlayer[]
}

/** Full private state of the receiving player. */
export interface SelfSnapshot {
  id: string
  name: string
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  hull: number
  maxHull: number
  shield: number
  maxShield: number
  energy: number
  maxEnergy: number
  cores: number
  maxCores: number
  lives: number
  levels: StatLevels
  tier: number
  classId: ShipClassId
  shipName: string
  /** Two next-tier hulls when this ship is fully upgraded. Null otherwise. */
  evolutionChoices: readonly ShipClassId[] | null
  alive: boolean
  invulnerable: boolean
  kills: number
  score: number
  /** Last input sequence number the server has applied for this player. */
  ack: number
  /** Active emote id, or null. */
  emote: string | null
}

/** Public state of another player. */
export interface PlayerSnapshot {
  id: string
  name: string
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  hull: number
  maxHull: number
  shield: number
  maxShield: number
  cores: number
  maxCores: number
  tier: number
  classId: ShipClassId
  invulnerable: boolean
  /** Active emote id, or null. */
  emote: string | null
}

export interface ProjectileSnapshot {
  id: number
  owner: string
  /** Hull that fired, so clients can draw that weapon. */
  classId: ShipClassId
  x: number
  y: number
  vx: number
  vy: number
  angle: number
}

export interface AsteroidSnapshot {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  hp: number
  maxHp: number
  /** True while a shower has selected this asteroid (it shakes). */
  shaking: boolean
}

export interface PickupSnapshot {
  id: number
  x: number
  y: number
  value: number
}

/** Minimal asteroid position and size anywhere in the world (minimap). */
export interface AsteroidRadarBlip {
  id: number
  x: number
  y: number
  radius: number
}

/** Minimal position of a player anywhere in the world (minimap). */
export interface RadarBlip {
  id: string
  x: number
  y: number
}

export type FxEvent =
  | { type: 'hit'; x: number; y: number; target: 'shield' | 'hull' | 'rock' }
  | { type: 'explosion'; x: number; y: number; size: number }
  | { type: 'pickup'; x: number; y: number }

/** Global asteroid event, shared by all pilots. */
export interface EventSnapshot {
  id: number
  kind: 'quake' | 'shower'
  phase: 'warn' | 'shake' | 'split'
  /** Seconds left in the current phase. */
  remaining: number
}

export interface Snapshot {
  tick: number
  /** Simulation time in ms (tick * tickMs). */
  time: number
  you: SelfSnapshot | null
  players: PlayerSnapshot[]
  projectiles: ProjectileSnapshot[]
  asteroids: AsteroidSnapshot[]
  pickups: PickupSnapshot[]
  radar: RadarBlip[]
  /** All live asteroids, independent of area-of-interest rendering culling. */
  asteroidRadar: AsteroidRadarBlip[]
  fx: FxEvent[]
  event: EventSnapshot | null
}

export interface FeedMessage {
  kind: 'kill' | 'join' | 'leave' | 'info'
  text: string
}

export interface InitData {
  config: GameConfig
  you: SelfSnapshot
}

export interface DeathInfo {
  killerName: string | null
  kills: number
  score: number
}

export type JoinError = 'INVALID_NAME' | 'NAME_TAKEN' | 'ROOM_FULL' | 'SESSION_EXPIRED' | 'BAD_REQUEST'

export interface JoinRequest {
  name: string
  /** Session token from a previous join (enables reconnecting to the same ship). */
  token: string | null
  /** When true, only resume an existing session; never create a new player. */
  resume: boolean
}

export type JoinResult = { ok: true; token: string; resumed: boolean } | { ok: false; error: JoinError }

export type UpgradeResult =
  | { ok: true; stat: StatKey; level: number; cores: number }
  | { ok: false; error: string }

export type EvolveResult =
  | { ok: true; classId: ShipClassId; tier: number; shipName: string }
  | { ok: false; error: string }

export type RespawnResult = { ok: true } | { ok: false; error: string }
