import { SHIP_CLASSES, shipsOfTier, type ShipClassId } from './ships.ts'
import { MAX_STAT_LEVEL, STAT_KEYS, type StatLevels } from './stats.ts'

/** A ship is ready to evolve when every upgradeable stat is at the cap. */
export function isShipComplete(levels: StatLevels): boolean {
  return STAT_KEYS.every((key) => levels[key] >= MAX_STAT_LEVEL)
}

export function hashSeed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Two distinct ships from the next tier. The first card is drawn from this
 * hull's thematic `upgradesTo` list; the second is drawn from the full next
 * tier, so two pilots on the same hull are not locked to one path.
 * Tier 2 has only two hulls, so the Drifter always offers Ranger and Scout.
 * Returns null when there is no next tier.
 */
export function rollEvolutionChoices(fromId: ShipClassId, seed: number): [ShipClassId, ShipClassId] | null {
  const from = SHIP_CLASSES[fromId]
  const next = shipsOfTier(from.tier + 1)
  if (next.length < 2) return null
  if (next.length === 2) return [next[0]!, next[1]!]

  const rng = mulberry32(seed)
  const preferred = from.upgradesTo.filter((id) => SHIP_CLASSES[id].tier === from.tier + 1)
  const primary = preferred.length > 0 ? preferred : next
  const first = primary[Math.floor(rng() * primary.length)]!
  const rest = next.filter((id) => id !== first)
  const second = rest[Math.floor(rng() * rest.length)]!
  const order = new Map(next.map((id, i) => [id, i]))
  const pair = [first, second].sort((a, b) => order.get(a)! - order.get(b)!)
  return [pair[0]!, pair[1]!]
}

/** Stable offer for this pilot and hull. Null until the ship is complete, or on tier 5. */
export function currentEvolutionChoices(
  playerId: string,
  classId: ShipClassId,
  levels: StatLevels,
): [ShipClassId, ShipClassId] | null {
  if (SHIP_CLASSES[classId].tier >= 5) return null
  if (!isShipComplete(levels)) return null
  return rollEvolutionChoices(classId, hashSeed(`${playerId}:${classId}`))
}

function assertHierarchy(): void {
  const counts = [0, 0, 0, 0, 0, 0]
  for (const [id, ship] of Object.entries(SHIP_CLASSES) as [ShipClassId, (typeof SHIP_CLASSES)[ShipClassId]][]) {
    counts[ship.tier] = (counts[ship.tier] ?? 0) + 1
    const seen = new Set<ShipClassId>()
    for (const nextId of ship.upgradesTo) {
      if (seen.has(nextId)) throw new Error(`${id} lists ${nextId} twice`)
      seen.add(nextId)
      if (SHIP_CLASSES[nextId].tier !== ship.tier + 1) {
        throw new Error(`${id} cannot evolve to ${nextId}`)
      }
    }
    if (ship.tier < 5 && ship.upgradesTo.length < 1) throw new Error(`${id} has no evolution targets`)
    if (ship.tier === 5 && ship.upgradesTo.length !== 0) throw new Error(`${id} should not evolve`)
  }
  const expected = [0, 1, 2, 3, 4, 5]
  for (let tier = 1; tier <= 5; tier++) {
    if (counts[tier] !== expected[tier]) throw new Error(`tier ${tier} has ${counts[tier]} ships`)
  }
}

assertHierarchy()
