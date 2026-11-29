import { ASTEROID, PICKUP } from '../../../shared/constants.ts'
import { TAU, wrap, wrapDelta, wrappedDistSq } from '../../../shared/math.ts'
import type { Asteroid, ServerPlayer } from '../entities.ts'
import type { WorldState } from '../world.ts'

function randomRadius(): number {
  return ASTEROID.minRadius + Math.random() * (ASTEROID.maxRadius - ASTEROID.minRadius)
}

/** Create one asteroid. When `avoidPlayers` is set it tries to appear out of sight. */
export function spawnAsteroid(w: WorldState, avoidPlayers: boolean): Asteroid {
  const { width, height } = w.config.world
  const radius = randomRadius()
  let x = Math.random() * width
  let y = Math.random() * height
  if (avoidPlayers) {
    const minD2 = ASTEROID.minRespawnDistance ** 2
    for (let attempt = 0; attempt < 25; attempt++) {
      const cx = Math.random() * width
      const cy = Math.random() * height
      let ok = true
      for (const p of w.players.values()) {
        if (p.alive && wrappedDistSq(cx, cy, p.x, p.y, w.config.world) < minD2) {
          ok = false
          break
        }
      }
      if (ok) {
        x = cx
        y = cy
        break
      }
    }
  }
  const hp = Math.round(radius * ASTEROID.hpPerRadius)
  const a: Asteroid = { id: w.nextId(), x, y, radius, hp, maxHp: hp }
  w.asteroids.set(a.id, a)
  return a
}

export function populateAsteroids(w: WorldState, count: number): void {
  for (let i = 0; i < count; i++) spawnAsteroid(w, false)
}

/** Replace destroyed asteroids once their respawn timer elapses. */
export function updateAsteroidRespawns(w: WorldState): void {
  if (w.asteroidRespawns.length === 0) return
  const due = w.asteroidRespawns.filter((t) => t <= w.time)
  if (due.length === 0) return
  w.asteroidRespawns = w.asteroidRespawns.filter((t) => t > w.time)
  for (let i = 0; i < due.length; i++) spawnAsteroid(w, true)
}

/** Drop Core pickups worth `total` in up to `count` pieces around a point. */
export function spawnPickups(w: WorldState, x: number, y: number, total: number, count: number): void {
  if (total <= 0) return
  const pieces = Math.max(1, Math.min(count, total))
  let remaining = total
  for (let i = 0; i < pieces; i++) {
    const value = i === pieces - 1 ? remaining : Math.floor(total / pieces)
    remaining -= value
    const angle = Math.random() * TAU
    const speed = 50 + Math.random() * 110
    const id = w.nextId()
    w.pickups.set(id, {
      id,
      x: wrap(x, w.config.world.width),
      y: wrap(y, w.config.world.height),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      value,
      life: PICKUP.lifetime,
    })
  }
}

/** Apply laser damage to an asteroid; destroys it and drops Cores when depleted. */
export function damageAsteroid(w: WorldState, a: Asteroid, damage: number, hitX: number, hitY: number): void {
  a.hp -= damage
  w.fx.push({ type: 'hit', x: hitX, y: hitY, target: 'rock' })
  if (a.hp > 0) return
  w.asteroids.delete(a.id)
  w.fx.push({ type: 'explosion', x: a.x, y: a.y, size: a.radius / 40 })
  const total = Math.max(3, Math.round(a.radius * ASTEROID.coresPerRadius))
  spawnPickups(w, a.x, a.y, total, ASTEROID.pickupsPerAsteroid)
  w.asteroidRespawns.push(w.time + ASTEROID.respawnDelay)
}

/** Move pickups (scatter, magnet pull) and award them to the first ship to touch one. */
export function updatePickups(w: WorldState, dt: number): void {
  const world = w.config.world
  const scatterDamp = Math.exp(-3 * dt)
  for (const pk of w.pickups.values()) {
    pk.life -= dt
    if (pk.life <= 0) {
      w.pickups.delete(pk.id)
      continue
    }

    // Nearest living, connected ship.
    let nearest: ServerPlayer | null = null
    let nearestD2 = Number.POSITIVE_INFINITY
    for (const p of w.players.values()) {
      if (!p.alive || !p.connected) continue
      const d2 = wrappedDistSq(pk.x, pk.y, p.x, p.y, world)
      if (d2 < nearestD2) {
        nearestD2 = d2
        nearest = p
      }
    }

    if (nearest && nearestD2 <= PICKUP.magnetRange ** 2) {
      const dx = wrapDelta(pk.x, nearest.x, world.width)
      const dy = wrapDelta(pk.y, nearest.y, world.height)
      const d = Math.sqrt(nearestD2) || 1
      pk.vx = (dx / d) * PICKUP.magnetSpeed
      pk.vy = (dy / d) * PICKUP.magnetSpeed
    } else {
      pk.vx *= scatterDamp
      pk.vy *= scatterDamp
    }
    pk.x = wrap(pk.x + pk.vx * dt, world.width)
    pk.y = wrap(pk.y + pk.vy * dt, world.height)

    if (nearest) {
      const reach = nearest.shipClass.hitRadius + PICKUP.collectRadius
      if (wrappedDistSq(pk.x, pk.y, nearest.x, nearest.y, world) <= reach * reach) {
        nearest.cores += pk.value
        nearest.score += pk.value
        w.pickups.delete(pk.id)
        w.fx.push({ type: 'pickup', x: pk.x, y: pk.y })
        w.lobbyDirty = true
      }
    }
  }
}
