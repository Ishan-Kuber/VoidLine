import { ASTEROID_BALANCE } from '../../../shared/balance.ts'
import { collideBodies, collideShipRock, impactDamage } from '../../../shared/collision.ts'
import type { Asteroid, ServerPlayer } from '../entities.ts'
import type { WorldState } from '../world.ts'
import { damagePlayer } from './combat.ts'
import { destroyAsteroid, splitAsteroid } from './mining.ts'

/** After an asteroid takes impact damage: destroy it when depleted, else split it on a hard hit. */
function resolveAsteroid(w: WorldState, a: Asteroid, splitHit: boolean): void {
  if (!w.asteroids.has(a.id)) return
  if (a.hp <= 0) {
    destroyAsteroid(w, a, a.x, a.y)
    return
  }
  if (splitHit) splitAsteroid(w, a)
}

/**
 * Solid-body collisions for living ships and asteroids. Runs after movement.
 * Every pair resolves once per tick, so one contact cannot damage twice.
 */
export function updateCollisions(w: WorldState): void {
  const world = w.config.world
  const ships = [...w.players.values()].filter((p) => p.alive)

  // Ship vs asteroid: the ship bounces and the rock takes the momentum.
  for (const p of ships) {
    for (const rock of [...w.asteroids.values()]) {
      if (!p.alive) break
      if (!w.asteroids.has(rock.id)) continue
      const impact = collideShipRock(p, p.shipClass.hitRadius, p.shipClass.mass, rock, world)
      if (impact <= 0) continue
      damagePlayer(w, p, impactDamage(impact, p.shipClass.mass, rock.mass), null, p.x, p.y)
      rock.hp -= impactDamage(impact, rock.mass, p.shipClass.mass)
      resolveAsteroid(w, rock, false)
    }
  }

  // Asteroid vs asteroid: damage by mass, and a hard enough hit splits a normal asteroid once.
  const rocks = [...w.asteroids.values()]
  for (let i = 0; i < rocks.length; i++) {
    for (let j = i + 1; j < rocks.length; j++) {
      const a = rocks[i]!
      const b = rocks[j]!
      if (!w.asteroids.has(a.id) || !w.asteroids.has(b.id)) continue
      const showerImpulse = w.event?.kind === 'shower'
        ? ASTEROID_BALANCE.showerCollisionImpulseMultiplier
        : 1
      const impact = collideBodies(a, a.radius, a.mass, b, b.radius, b.mass, world, showerImpulse)
      if (impact <= 0) continue
      const splitHit = impact >= ASTEROID_BALANCE.splitMinImpact
      a.hp -= impactDamage(impact, a.mass, b.mass)
      b.hp -= impactDamage(impact, b.mass, a.mass)
      resolveAsteroid(w, a, splitHit)
      resolveAsteroid(w, b, splitHit)
    }
  }

  // Ship vs ship: each side takes damage scaled by the other's mass.
  for (let i = 0; i < ships.length; i++) {
    for (let j = i + 1; j < ships.length; j++) {
      const a: ServerPlayer = ships[i]!
      const b: ServerPlayer = ships[j]!
      if (!a.alive || !b.alive) continue
      const ma = a.shipClass.mass
      const mb = b.shipClass.mass
      const impact = collideBodies(a, a.shipClass.hitRadius, ma, b, b.shipClass.hitRadius, mb, world)
      if (impact <= 0) continue
      const dmgA = impactDamage(impact, ma, mb)
      const dmgB = impactDamage(impact, mb, ma)
      damagePlayer(w, a, dmgA, b, a.x, a.y)
      damagePlayer(w, b, dmgB, a, b.x, b.y)
    }
  }
}
