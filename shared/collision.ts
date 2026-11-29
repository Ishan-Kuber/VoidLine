/**
 * Solid-body collisions shared by the server (authority) and the client
 * (prediction), so both resolve rock contacts identically.
 *
 * Rocks are static circles. Ships are circles with a mass. Mass decides how
 * hard a hit hurts: damage taken = impact x (opponent mass / own mass).
 * A heavy ship hitting a light one hurts it more and takes less back.
 */

import { wrap, wrapDelta, type WorldSize } from './math.ts'
import type { ShipKinematics } from './physics.ts'

export const COLLISION = {
  /** Bounciness of ship vs rock (0 = dead stop, 1 = perfectly elastic). */
  rockRestitution: 0.4,
  /** Bounciness of ship vs ship. */
  shipRestitution: 0.5,
  /** Impact speeds (world units/s) at or below this are harmless bumps. */
  minImpact: 40,
  /** Damage per unit of impact speed above minImpact, at equal mass. */
  damagePerSpeed: 0.25,
  /** Rock mass per unit of radius. Bigger rocks are heavier. */
  rockMassPerRadius: 0.25,
} as const

export function rockMass(radius: number): number {
  return radius * COLLISION.rockMassPerRadius
}

/** Damage a body takes from an impact, given the impact speed and both masses. */
export function impactDamage(impact: number, selfMass: number, otherMass: number): number {
  const over = impact - COLLISION.minImpact
  if (over <= 0) return 0
  return over * COLLISION.damagePerSpeed * (otherMass / selfMass)
}

export interface RockCircle {
  x: number
  y: number
  radius: number
}

/**
 * Push a ship out of a static rock and bounce it off. Returns the impact speed
 * (0 when there is no contact).
 */
export function collideShipRock(s: ShipKinematics, shipRadius: number, rock: RockCircle, world: WorldSize): number {
  const dx = wrapDelta(rock.x, s.x, world.width)
  const dy = wrapDelta(rock.y, s.y, world.height)
  const min = shipRadius + rock.radius
  const d2 = dx * dx + dy * dy
  if (d2 >= min * min) return 0

  const d = Math.sqrt(d2)
  let nx = 1
  let ny = 0
  if (d > 1e-6) {
    nx = dx / d
    ny = dy / d
  }
  const push = min - d
  s.x = wrap(s.x + nx * push, world.width)
  s.y = wrap(s.y + ny * push, world.height)

  const vn = s.vx * nx + s.vy * ny // outward speed along the contact normal
  if (vn >= 0) return 0 // already separating
  const k = 1 + COLLISION.rockRestitution
  s.vx -= k * vn * nx
  s.vy -= k * vn * ny
  return -vn
}

/**
 * Resolve a ship-to-ship contact: separate the pair (lighter ship moves more)
 * and exchange momentum by mass. Returns the closing speed (0 when no contact
 * or already separating).
 */
export function collideShips(
  a: ShipKinematics,
  radiusA: number,
  massA: number,
  b: ShipKinematics,
  radiusB: number,
  massB: number,
  world: WorldSize,
): number {
  const dx = wrapDelta(a.x, b.x, world.width)
  const dy = wrapDelta(a.y, b.y, world.height)
  const min = radiusA + radiusB
  const d2 = dx * dx + dy * dy
  if (d2 >= min * min) return 0

  const d = Math.sqrt(d2)
  let nx = 1
  let ny = 0
  if (d > 1e-6) {
    nx = dx / d // normal points from a toward b
    ny = dy / d
  }

  const overlap = min - d
  const total = massA + massB
  const aMove = (overlap * massB) / total
  const bMove = (overlap * massA) / total
  a.x = wrap(a.x - nx * aMove, world.width)
  a.y = wrap(a.y - ny * aMove, world.height)
  b.x = wrap(b.x + nx * bMove, world.width)
  b.y = wrap(b.y + ny * bMove, world.height)

  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  if (closing <= 0) return 0
  const j = ((1 + COLLISION.shipRestitution) * closing) / (1 / massA + 1 / massB)
  a.vx -= (j / massA) * nx
  a.vy -= (j / massA) * ny
  b.vx += (j / massB) * nx
  b.vy += (j / massB) * ny
  return closing
}
