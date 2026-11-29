/**
 * Solid-body collisions shared by the server (authority) and the client
 * (prediction), so both resolve contacts identically.
 *
 * Every body is a circle with a mass. Momentum is exchanged by mass, so a
 * heavy body moves less and a light one moves more. Damage taken is
 * impact x (opponent mass / own mass): heavier opponents hurt more, and
 * heavier bodies take less.
 */

import { wrap, wrapDelta, type WorldSize } from './math.ts'

/** Anything with a position and velocity. */
export interface Kinematic {
  x: number
  y: number
  vx: number
  vy: number
}

/** A rock body: a circle with mass that can be pushed. */
export interface RockBody extends Kinematic {
  radius: number
  mass: number
}

export const COLLISION = {
  /** Bounciness of any contact (0 = dead stop, 1 = perfectly elastic). */
  restitution: 0.5,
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

/**
 * Resolve a contact between two circles: separate the pair (lighter body moves
 * more) and exchange momentum by mass. Returns the closing speed, or 0 when
 * there is no contact or the bodies are already separating.
 */
export function collideBodies(
  a: Kinematic,
  radiusA: number,
  massA: number,
  b: Kinematic,
  radiusB: number,
  massB: number,
  world: WorldSize,
  impulseMultiplier = 1,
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
  const j = ((1 + COLLISION.restitution) * closing * impulseMultiplier) / (1 / massA + 1 / massB)
  a.vx -= (j / massA) * nx
  a.vy -= (j / massA) * ny
  b.vx += (j / massB) * nx
  b.vy += (j / massB) * ny
  return closing
}

/** Ship vs rock: the ship bounces and the rock picks up momentum. Returns the closing speed. */
export function collideShipRock(
  s: Kinematic,
  shipRadius: number,
  shipMass: number,
  rock: RockBody,
  world: WorldSize,
): number {
  return collideBodies(s, shipRadius, shipMass, rock, rock.radius, rock.mass, world)
}
