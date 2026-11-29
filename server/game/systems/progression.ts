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
  const check = checkUpgrade(p.levels, p.cores, stat)
  if (!check.ok) return { ok: false, error: check.reason }

  const key = stat as keyof typeof p.levels
  const before = p.stats
  p.cores -= check.cost
  p.levels[key] += 1
  p.stats = computeShipStats(p.shipClass, p.levels)

  // Raising a capacity also grants the added headroom immediately.
  p.shield = Math.min(p.stats.maxShield, p.shield + Math.max(0, p.stats.maxShield - before.maxShield))
  p.energy = Math.min(p.stats.maxEnergy, p.energy + Math.max(0, p.stats.maxEnergy - before.maxEnergy))

  w.lobbyDirty = true
  return { ok: true, stat: key, level: p.levels[key], cores: p.cores }
}
