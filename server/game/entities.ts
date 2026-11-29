import { currentEvolutionChoices } from '../../shared/evolution.ts'
import { computeShipStats, type ComputedStats } from '../../shared/progression.ts'
import { DEFAULT_SHIP_CLASS, SHIP_CLASSES, type ShipClassDef } from '../../shared/ships.ts'
import { createBaseLevels, type StatLevels } from '../../shared/stats.ts'
import type {
  InputCommand,
  LobbyPlayer,
  PlayerSnapshot,
  PlayerStatus,
  SelfSnapshot,
} from '../../shared/types.ts'

export interface Asteroid {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  /** Collision mass (see rockMass in shared/collision). */
  mass: number
  hp: number
  maxHp: number
  /** Core value of the original asteroid this piece came from (minis drop a share of it). */
  coreValue: number
  /** Split pieces. Minis can bounce, take damage and break, but never split again. */
  isMini: boolean
  /** Game time until which a shower-selected asteroid keeps shaking. */
  shakeUntil: number
}

export interface Projectile {
  id: number
  ownerId: string
  classId: ShipClassDef['id']
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  damage: number
  hitRadius: number
  /** Seconds remaining. */
  life: number
}

export interface Pickup {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  value: number
  /** Seconds remaining. */
  life: number
}

export function neutralInput(aim: number, seq: number, rcs = false): InputCommand {
  return {
    seq,
    up: false,
    down: false,
    left: false,
    right: false,
    aim,
    fire: false,
    rcs,
  }
}

/** Server-side player: authoritative ship state plus session bookkeeping. */
export class ServerPlayer {
  readonly id: string
  readonly token: string
  name: string

  // session
  socketId: string | null = null
  connected = true
  disconnectedAt = 0

  // ship
  shipClass: ShipClassDef = SHIP_CLASSES[DEFAULT_SHIP_CLASS]
  levels: StatLevels = createBaseLevels()
  stats: ComputedStats = computeShipStats(this.shipClass, this.levels)
  alive = false
  x = 0
  y = 0
  vx = 0
  vy = 0
  angle = 0
  hull = 0
  shield = 0
  energy = 0
  cores = 0
  kills = 0
  score = 0
  lastDamageTime = Number.NEGATIVE_INFINITY
  invulnUntil = 0
  weaponCooldown = 0
  firing = false
  emoteId: string | null = null
  emoteUntil = 0
  nextEmoteAt = 0

  // input handling
  inputQueue: InputCommand[] = []
  lastInput: InputCommand = neutralInput(0, 0)
  lastReceivedSeq = 0
  ackSeq = 0
  idleTicks = 0

  constructor(id: string, token: string, name: string) {
    this.id = id
    this.token = token
    this.name = name
  }

  /** Reset to a fresh Tier-1 ship at the given position. */
  resetShip(x: number, y: number, angle: number, now: number, invulnSeconds: number): void {
    this.shipClass = SHIP_CLASSES[DEFAULT_SHIP_CLASS]
    this.levels = createBaseLevels()
    this.stats = computeShipStats(this.shipClass, this.levels)
    this.alive = true
    this.x = x
    this.y = y
    this.vx = 0
    this.vy = 0
    this.angle = angle
    this.hull = this.stats.maxHull
    this.shield = this.stats.maxShield
    this.energy = this.stats.maxEnergy
    this.cores = 500 // Start with bonus cores for rapid ship testing
    this.kills = 0
    this.score = 0
    this.lastDamageTime = Number.NEGATIVE_INFINITY
    this.invulnUntil = now + invulnSeconds
    this.weaponCooldown = 0
    this.firing = false
    this.inputQueue.length = 0
    this.lastInput = neutralInput(angle, this.lastReceivedSeq)
    this.idleTicks = 0
  }

  status(): PlayerStatus {
    if (!this.connected) return 'disconnected'
    return this.alive ? 'alive' : 'dead'
  }

  /** The emote to show right now, if any. */
  activeEmote(now: number): string | null {
    return this.emoteId !== null && now < this.emoteUntil ? this.emoteId : null
  }

  toLobby(): LobbyPlayer {
    return {
      id: this.id,
      name: this.name,
      tier: this.shipClass.tier,
      kills: this.kills,
      score: this.score,
      status: this.status(),
    }
  }

  toSelf(now: number): SelfSnapshot {
    return {
      id: this.id,
      name: this.name,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      angle: this.angle,
      hull: this.hull,
      maxHull: this.stats.maxHull,
      shield: this.shield,
      maxShield: this.stats.maxShield,
      energy: this.energy,
      maxEnergy: this.stats.maxEnergy,
      cores: this.cores,
      levels: { ...this.levels },
      tier: this.shipClass.tier,
      classId: this.shipClass.id,
      shipName: this.shipClass.name,
      evolutionChoices: currentEvolutionChoices(this.id, this.shipClass.id, this.levels),
      alive: this.alive,
      invulnerable: now < this.invulnUntil,
      kills: this.kills,
      score: this.score,
      ack: this.ackSeq,
      emote: this.activeEmote(now),
    }
  }

  toPublic(now: number): PlayerSnapshot {
    return {
      id: this.id,
      name: this.name,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      angle: this.angle,
      hull: this.hull,
      maxHull: this.stats.maxHull,
      shield: this.shield,
      maxShield: this.stats.maxShield,
      tier: this.shipClass.tier,
      classId: this.shipClass.id,
      invulnerable: now < this.invulnUntil,
      emote: this.activeEmote(now),
    }
  }
}
