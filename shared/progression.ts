import { MAX_STAT_LEVEL, isStatKey, maxStatLevelForTier, type StatKey, type StatLevels } from './stats.ts'
import { SHIP_CLASSES, type ShipClassDef } from './ships.ts'
import type { ShipPhysicsParams } from './physics.ts'

/** Core/gem capacity required to unlock evolution to the next tier for a ship of the given tier. */
export const CORE_CAPACITY_BY_TIER: Record<number, number> = {
  1: 12,
  2: 20,
  3: 26,
  4: 34,
  5: 48,
}

export function coreCapacityForTier(tier: number, classId?: string): number {
  if (classId && SHIP_CLASSES[classId as keyof typeof SHIP_CLASSES]) {
    return SHIP_CLASSES[classId as keyof typeof SHIP_CLASSES].gemCapacity
  }
  return CORE_CAPACITY_BY_TIER[tier] ?? (tier * 10)
}

/** Cost (in Cores) to buy the next level when currently at `level` on a ship of tier `tier`. */
export function upgradeCost(level: number, tier: number = 1): number {
  // Stat upgrade prices scale with tier and current level
  const basePriceByTier: Record<number, number> = {
    1: 2,
    2: 4,
    3: 7,
    4: 10,
    5: 15,
  }
  const base = basePriceByTier[tier] ?? (tier * 3)
  return base + level * 2
}

/** Next purchase cost for a stat, or null when it's maxed for the tier. */
export function nextUpgradeCost(levels: StatLevels, key: StatKey, tier: number = 1): number | null {
  const lvl = levels[key]
  const cap = maxStatLevelForTier(tier)
  return lvl >= cap ? null : upgradeCost(lvl, tier)
}

export type UpgradeFailure = 'INVALID_STAT' | 'MAX_LEVEL' | 'INSUFFICIENT_CORES' | 'DEAD' | 'NOT_IN_GAME'

export type UpgradeCheck = { ok: true; cost: number } | { ok: false; reason: UpgradeFailure }

export function checkUpgrade(levels: StatLevels, cores: number, key: unknown, tier: number = 1): UpgradeCheck {
  if (!isStatKey(key)) return { ok: false, reason: 'INVALID_STAT' }
  const cost = nextUpgradeCost(levels, key, tier)
  if (cost === null) return { ok: false, reason: 'MAX_LEVEL' }
  if (cores < cost) return { ok: false, reason: 'INSUFFICIENT_CORES' }
  return { ok: true, cost }
}

/** Effective gameplay values derived from ship class + purchased levels. */
export interface ComputedStats {
  maxHull: number
  maxShield: number
  shieldRegen: number
  maxEnergy: number
  energyRegen: number
  laserDamage: number
  laserSpeed: number
  physics: ShipPhysicsParams
  weapon: ShipClassDef['weapon']
}

export function statValue(def: ShipClassDef, levels: StatLevels, key: StatKey): number {
  return def.base[key] + def.perLevel[key] * levels[key]
}

export function computeShipStats(def: ShipClassDef, levels: StatLevels): ComputedStats {
  const speed = statValue(def, levels, 'shipSpeed')
  const forwardAccel = speed * def.motion.accel
  return {
    maxHull: def.hull,
    maxShield: statValue(def, levels, 'shieldCapacity'),
    shieldRegen: statValue(def, levels, 'shieldRegen'),
    maxEnergy: statValue(def, levels, 'energyCapacity'),
    energyRegen: statValue(def, levels, 'energyRegen'),
    laserDamage: statValue(def, levels, 'weaponDamage'),
    laserSpeed: statValue(def, levels, 'weaponSpeed'),
    physics: {
      maxSpeed: speed,
      forwardAccel,
      reverseAccel: forwardAccel * 0.75,
      strafeAccel: forwardAccel * 0.8,
      drag: def.motion.drag,
      maxTurnRate: statValue(def, levels, 'shipRotation'),
      turnSharpness: def.motion.turnSharpness,
      brakeAssist: def.motion.brakeAssist,
    },
    weapon: def.weapon,
  }
}
