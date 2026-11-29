/** Upgradeable ship attributes (progression system). */

export const STAT_KEYS = [
  'shieldCapacity',
  'shieldRegen',
  'energyCapacity',
  'energyRegen',
  'weaponDamage',
  'weaponSpeed',
  'shipSpeed',
  'shipRotation',
] as const

export type StatKey = (typeof STAT_KEYS)[number]
export type StatLevels = Record<StatKey, number>

export const MAX_STAT_LEVEL = 8

/** Maximum upgrades allowed per stat for a given tier. At tier N, each stat can only be upgraded N times. */
export function maxStatLevelForTier(tier: number): number {
  return Math.max(1, Math.min(MAX_STAT_LEVEL, tier))
}

export interface StatDef {
  key: StatKey
  label: string
  description: string
}

export const STAT_DEFS: Record<StatKey, StatDef> = {
  shieldCapacity: { key: 'shieldCapacity', label: 'Shield Capacity', description: 'Maximum shield points' },
  shieldRegen: { key: 'shieldRegen', label: 'Shield Regeneration', description: 'Shield recovery rate' },
  energyCapacity: { key: 'energyCapacity', label: 'Energy Capacity', description: 'Maximum energy' },
  energyRegen: { key: 'energyRegen', label: 'Energy Regeneration', description: 'Energy recovery rate' },
  weaponDamage: { key: 'weaponDamage', label: 'Weapon Damage', description: 'Laser damage per hit' },
  weaponSpeed: { key: 'weaponSpeed', label: 'Weapon Speed', description: 'Projectile velocity' },
  shipSpeed: { key: 'shipSpeed', label: 'Ship Speed', description: 'Top speed and thrust' },
  shipRotation: { key: 'shipRotation', label: 'Ship Rotation', description: 'Turning responsiveness' },
}

export function createBaseLevels(): StatLevels {
  return {
    shieldCapacity: 0,
    shieldRegen: 0,
    energyCapacity: 0,
    energyRegen: 0,
    weaponDamage: 0,
    weaponSpeed: 0,
    shipSpeed: 0,
    shipRotation: 0,
  }
}

export function isStatKey(v: unknown): v is StatKey {
  return typeof v === 'string' && (STAT_KEYS as readonly string[]).includes(v)
}
