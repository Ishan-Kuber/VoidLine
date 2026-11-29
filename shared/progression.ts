import { MAX_STAT_LEVEL, isStatKey, type StatKey, type StatLevels } from './stats.ts'
import type { ShipClassDef } from './ships.ts'
import type { ShipPhysicsParams } from './physics.ts'

/** Cost (in Cores) to buy the next level when currently at `level`. */
export function upgradeCost(_level: number): number {
  return 1 // Set to 1 Core for fast testing of all ships
}

/** Next purchase cost for a stat, or null when it's maxed. */
export function nextUpgradeCost(levels: StatLevels, key: StatKey): number | null {
  const lvl = levels[key]
  return lvl >= MAX_STAT_LEVEL ? null : upgradeCost(lvl)
}

export type UpgradeFailure = 'INVALID_STAT' | 'MAX_LEVEL' | 'INSUFFICIENT_CORES' | 'DEAD' | 'NOT_IN_GAME'

export type UpgradeCheck = { ok: true; cost: number } | { ok: false; reason: UpgradeFailure }

export function checkUpgrade(levels: StatLevels, cores: number, key: unknown): UpgradeCheck {
  if (!isStatKey(key)) return { ok: false, reason: 'INVALID_STAT' }
  const cost = nextUpgradeCost(levels, key)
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
