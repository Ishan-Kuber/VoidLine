import { currentEvolutionChoices } from '../../shared/evolution.ts'
import { computeShipStats, coreCapacityForTier, type ComputedStats } from '../../shared/progression.ts'
import { DEFAULT_SHIP_CLASS, SHIP_CLASSES, type ShipClassDef, type ShipClassId } from '../../shared/ships.ts'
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
  lives = 3
  /** History of each tier visited with its chosen ship and stats to downgrade accurately if out of lives. */
  tierHistory: { shipClass: ShipClassDef; levels: StatLevels }[] = []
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
    this.lives = 3
    this.tierHistory = [{ shipClass: this.shipClass, levels: { ...this.levels } }]
    this.x = x
    this.y = y
    this.vx = 0
    this.vy = 0
    this.angle = angle
    this.shield = this.stats.maxShield
    this.cores = 0
    this.hull = this.stats.maxHull
    this.energy = this.stats.maxEnergy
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

  /** Redeploy/respawn with life tracking: respawns with the same ship if lives remain, or downgrades to previous tier. */
  redeploy(x: number, y: number, angle: number, now: number, invulnSeconds: number): void {
    if (this.lives > 0) {
      // Keep same ship and current tier stat levels
    } else {
      // Downgrade to previous ship tier if available
      if (this.tierHistory.length > 1) {
        this.tierHistory.pop() // remove current tier
        const prev = this.tierHistory[this.tierHistory.length - 1]!
        this.shipClass = prev.shipClass
        this.levels = { ...prev.levels }
      } else {
        this.shipClass = SHIP_CLASSES[DEFAULT_SHIP_CLASS]
        this.levels = createBaseLevels()
        this.tierHistory = [{ shipClass: this.shipClass, levels: { ...this.levels } }]
      }
      this.lives = 3
    }
    this.stats = computeShipStats(this.shipClass, this.levels)
    this.alive = true
    this.x = x
    this.y = y
    this.vx = 0
    this.vy = 0
    this.angle = angle
    this.shield = this.stats.maxShield
    // Start respawn with a base fraction or clean slate for cores
    this.cores = 0
    this.hull = this.stats.maxHull
    this.energy = this.stats.maxEnergy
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
      maxCores: this.shipClass.gemCapacity ?? coreCapacityForTier(this.shipClass.tier, this.shipClass.id),
      lives: this.lives,
      levels: { ...this.levels },
      tier: this.shipClass.tier,
      classId: this.shipClass.id,
      shipName: this.shipClass.name,
      evolutionChoices: currentEvolutionChoices(this.id, this.shipClass.id, this.cores),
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
      cores: this.cores,
      maxCores: this.shipClass.gemCapacity ?? coreCapacityForTier(this.shipClass.tier, this.shipClass.id),
      tier: this.shipClass.tier,
      classId: this.shipClass.id,
      invulnerable: now < this.invulnUntil,
      emote: this.activeEmote(now),
    }
  }
}
