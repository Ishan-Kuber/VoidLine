import { collideShipRock, collideShips, impactDamage, rockMass } from '../../../shared/collision.ts'
import type { ServerPlayer } from '../entities.ts'
import type { WorldState } from '../world.ts'
import { damagePlayer } from './combat.ts'

/**
 * Solid-body collisions for living ships: ship vs rock and ship vs ship.
 * Runs after movement. Damage depends on impact speed and both masses, and
 * goes through the normal shield-then-hull path.
 */
export function updateCollisions(w: WorldState): void {
  const world = w.config.world
  const ships = [...w.players.values()].filter((p) => p.alive)

  // Ship vs rock. The rock is effectively a heavy static body.
  for (const p of ships) {
    for (const rock of w.asteroids.values()) {
      if (!p.alive) break
      const impact = collideShipRock(p, p.shipClass.hitRadius, rock, world)
      if (impact <= 0) continue
      damagePlayer(w, p, impactDamage(impact, p.shipClass.mass, rockMass(rock.radius)), null, p.x, p.y)
    }
  }

  // Ship vs ship. Each side takes damage scaled by the other's mass.
  for (let i = 0; i < ships.length; i++) {
    for (let j = i + 1; j < ships.length; j++) {
      const a: ServerPlayer = ships[i]!
      const b: ServerPlayer = ships[j]!
      if (!a.alive || !b.alive) continue
      const impact = collideShips(
        a,
        a.shipClass.hitRadius,
        a.shipClass.mass,
        b,
        b.shipClass.hitRadius,
        b.shipClass.mass,
        world,
      )
      if (impact <= 0) continue
      const dmgA = impactDamage(impact, a.shipClass.mass, b.shipClass.mass)
      const dmgB = impactDamage(impact, b.shipClass.mass, a.shipClass.mass)
      damagePlayer(w, a, dmgA, b, a.x, a.y)
      damagePlayer(w, b, dmgB, a, b.x, b.y)
    }
  }
}
