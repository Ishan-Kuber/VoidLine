import { ASTEROID, PICKUP } from '../../../shared/constants.ts'
import { ASTEROID_BALANCE } from '../../../shared/balance.ts'
import { rockMass } from '../../../shared/collision.ts'
import { TAU, wrap, wrapDelta, wrappedDistSq } from '../../../shared/math.ts'
import type { Asteroid, ServerPlayer } from '../entities.ts'
import type { WorldState } from '../world.ts'

function randomRadius(): number {
  return ASTEROID.minRadius + Math.random() * (ASTEROID.maxRadius - ASTEROID.minRadius)
}

/** Insert an asteroid into the world. Split pieces are flagged `mini` so they never split again. */
export function createAsteroid(
  w: WorldState,
  o: { x: number; y: number; radius: number; coreValue: number; mini: boolean; vx?: number; vy?: number },
): Asteroid {
  const hp = Math.max(1, Math.round(o.radius * ASTEROID.hpPerRadius))
  const a: Asteroid = {
    id: w.nextId(),
    x: o.x,
    y: o.y,
    vx: o.vx ?? 0,
    vy: o.vy ?? 0,
    radius: o.radius,
    mass: rockMass(o.radius),
    hp,
    maxHp: hp,
    coreValue: o.coreValue,
    isMini: o.mini,
    shakeUntil: 0,
  }
  w.asteroids.set(a.id, a)
  return a
}

/** Cores a normal asteroid of this radius is worth. */
export function coreValueFor(radius: number): number {
  return Math.max(3, Math.round(radius * ASTEROID.coresPerRadius))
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
  return createAsteroid(w, { x, y, radius, coreValue: coreValueFor(radius), mini: false })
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

/** Apply laser damage to an asteroid; destroys it when depleted. */
export function damageAsteroid(w: WorldState, a: Asteroid, damage: number, hitX: number, hitY: number): void {
  a.hp -= damage
  w.fx.push({ type: 'hit', x: hitX, y: hitY, target: 'rock' })
  if (a.hp <= 0) destroyAsteroid(w, a, hitX, hitY)
}

/** Whether an asteroid is moving fast enough to count toward quake activity. */
export function isMoving(a: Asteroid): boolean {
  return Math.hypot(a.vx, a.vy) > ASTEROID_BALANCE.movingSpeed
}

/**
 * Split a normal asteroid into two smaller, faster-moving pieces that share its
 * momentum (pushed apart in opposite directions). The original drops one Core.
 * Returns false when the split is not allowed (mini, or the asteroid cap is reached).
 */
export function splitAsteroid(w: WorldState, a: Asteroid): boolean {
  if (a.isMini || w.asteroids.size + 1 > ASTEROID_BALANCE.maxAsteroids) return false
  if (!w.asteroids.delete(a.id)) return false
  const B = ASTEROID_BALANCE
  const r = Math.max(B.miniMinRadius, a.radius * B.miniRadiusScale)
  const hpFrac = a.hp > 0 ? a.hp / a.maxHp : 1
  const base = Math.random() * TAU
  for (let k = 0; k < 2; k++) {
    const dir = base + k * Math.PI
    const dx = Math.cos(dir)
    const dy = Math.sin(dir)
    const baseSpeed = B.miniSpeedMin + Math.random() * (B.miniSpeedMax - B.miniSpeedMin)
    // During a shower, every split (including collision-triggered splits) launches faster fragments.
    const speed = baseSpeed * (w.event?.kind === 'shower' ? B.showerSplitSpeedMultiplier : 1)
    const m = createAsteroid(w, {
      x: wrap(a.x + dx * (r + 1), w.config.world.width),
      y: wrap(a.y + dy * (r + 1), w.config.world.height),
      radius: r,
      coreValue: a.coreValue,
      mini: true,
      vx: a.vx + dx * speed,
      vy: a.vy + dy * speed,
    })
    m.hp = Math.max(1, Math.round(m.maxHp * hpFrac))
  }
  w.fx.push({ type: 'explosion', x: a.x, y: a.y, size: a.radius / 60 })
  spawnPickups(w, a.x, a.y, B.splitCoreDrop, 1)
  return true
}

/**
 * Destroy an asteroid. A normal asteroid rolls 50/50: it either breaks apart
 * (dropping all its Cores and scheduling a replacement) or splits in two. A
 * mini drops a share of the original's core value.
 */
export function destroyAsteroid(w: WorldState, a: Asteroid, hitX: number, hitY: number): void {
  if (!w.asteroids.has(a.id)) return
  if (!a.isMini && Math.random() < ASTEROID_BALANCE.splitChance && splitAsteroid(w, a)) return
  w.asteroids.delete(a.id)
  w.fx.push({ type: 'hit', x: hitX, y: hitY, target: 'rock' })
  w.fx.push({ type: 'explosion', x: a.x, y: a.y, size: a.radius / 40 })
  if (a.isMini) {
    spawnPickups(w, a.x, a.y, Math.max(1, Math.round(a.coreValue * ASTEROID_BALANCE.miniCoreFraction)), 1)
    return
  }
  spawnPickups(w, a.x, a.y, a.coreValue, ASTEROID.pickupsPerAsteroid)
  w.asteroidRespawns.push(w.time + ASTEROID.respawnDelay)
}

/** Drift every asteroid with light damping (RCS-off feel) and wrap positions. */
export function updateAsteroidMotion(w: WorldState, dt: number): void {
  const { width, height } = w.config.world
  const damp = Math.exp(-ASTEROID_BALANCE.drag * dt)
  const speedLimit = w.event?.kind === 'shower' ? ASTEROID_BALANCE.showerMaxSpeed : ASTEROID_BALANCE.maxSpeed
  for (const a of w.asteroids.values()) {
    if (a.vx === 0 && a.vy === 0) continue
    a.vx *= damp
    a.vy *= damp
    const speed = Math.hypot(a.vx, a.vy)
    if (speed > speedLimit) {
      a.vx *= speedLimit / speed
      a.vy *= speedLimit / speed
    } else if (speed < 0.5) {
      a.vx = 0
      a.vy = 0
    }
    a.x = wrap(a.x + a.vx * dt, width)
    a.y = wrap(a.y + a.vy * dt, height)
  }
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
