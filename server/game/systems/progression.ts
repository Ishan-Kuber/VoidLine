import { currentEvolutionChoices } from '../../../shared/evolution.ts'
import { checkUpgrade, computeShipStats } from '../../../shared/progression.ts'
import { SHIP_CLASSES, isShipClassId } from '../../../shared/ships.ts'
import { createBaseLevels } from '../../../shared/stats.ts'
import type { EvolveResult, UpgradeResult } from '../../../shared/types.ts'
import type { ServerPlayer } from '../entities.ts'
import type { WorldState } from '../world.ts'

/** Validate and apply a stat purchase. The client's claim about cost/cores is never trusted. */
export function purchaseUpgrade(w: WorldState, p: ServerPlayer, stat: unknown): UpgradeResult {
  if (!p.alive) return { ok: false, error: 'DEAD' }
  const check = checkUpgrade(p.levels, p.cores, stat, p.shipClass.tier)
  if (!check.ok) return { ok: false, error: check.reason }

  const key = stat as keyof typeof p.levels
  const before = p.stats
  p.cores -= check.cost
  p.levels[key] += 1
  p.stats = computeShipStats(p.shipClass, p.levels)

  // Sync tier history with current upgraded levels
  if (p.tierHistory.length > 0) {
    p.tierHistory[p.tierHistory.length - 1] = { shipClass: p.shipClass, levels: { ...p.levels } }
  }

  // Raising a capacity also grants the added headroom immediately.
  p.shield = Math.min(p.stats.maxShield, p.shield + Math.max(0, p.stats.maxShield - before.maxShield))
  p.energy = Math.min(p.stats.maxEnergy, p.energy + Math.max(0, p.stats.maxEnergy - before.maxEnergy))

  w.lobbyDirty = true
  return { ok: true, stat: key, level: p.levels[key], cores: p.cores }
}

/** Validate and apply a ship evolution. The client's choice must be currently available. */
export function purchaseEvolution(w: WorldState, p: ServerPlayer, targetClassId: unknown): EvolveResult {
  if (!p.alive) return { ok: false, error: 'DEAD' }
  if (!isShipClassId(targetClassId)) return { ok: false, error: 'INVALID_SHIP' }

  const choices = currentEvolutionChoices(p.id, p.shipClass.id, p.cores)
  if (!choices) return { ok: false, error: 'NOT_READY' }
  if (!choices.includes(targetClassId)) return { ok: false, error: 'NOT_AN_OFFERED_CHOICE' }

  const nextClass = SHIP_CLASSES[targetClassId]
  if (nextClass.tier !== p.shipClass.tier + 1) return { ok: false, error: 'INVALID_TIER' }

  p.shipClass = nextClass
  // Stat upgrades reset on every next tier
  p.levels = createBaseLevels()
  p.stats = computeShipStats(p.shipClass, p.levels)
  p.tierHistory.push({ shipClass: p.shipClass, levels: { ...p.levels } })
  p.lives = 3

  // Reset cores or deduct evolution requirement
  p.cores = 0

  // Top up hull, shield, and energy to the new hull's maximums
  p.hull = p.stats.maxHull
  p.shield = p.stats.maxShield
  p.energy = p.stats.maxEnergy

  w.lobbyDirty = true
  return { ok: true, classId: targetClassId, tier: p.shipClass.tier, shipName: p.shipClass.name }
}
