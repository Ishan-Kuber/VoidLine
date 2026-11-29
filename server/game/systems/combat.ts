import { KILL, SHIELD_REGEN_DELAY } from '../../../shared/constants.ts'
import { forwardVec, segmentCircleT, wrap, wrapDelta } from '../../../shared/math.ts'
import type { Asteroid, ServerPlayer } from '../entities.ts'
import type { WorldState } from '../world.ts'
import { damageAsteroid, spawnPickups } from './mining.ts'

/** Passive shield + energy regeneration (driven by the purchased stats). */
export function updateVitals(w: WorldState, dt: number): void {
  for (const p of w.players.values()) {
    if (!p.alive) continue
    p.energy = Math.min(p.stats.maxEnergy, p.energy + p.stats.energyRegen * dt)
    if (w.time - p.lastDamageTime >= SHIELD_REGEN_DELAY) {
      p.shield = Math.min(p.stats.maxShield, p.shield + p.stats.shieldRegen * dt)
    }
  }
}

/** Fire lasers for every ship that is holding the trigger, if cooldown/energy allow. */
export function updateWeapons(w: WorldState, dt: number): void {
  const world = w.config.world
  for (const p of w.players.values()) {
    if (!p.alive) continue
    p.weaponCooldown = Math.max(0, p.weaponCooldown - dt)
    const gun = p.stats.weapon
    if (!p.firing || p.weaponCooldown > 0 || p.energy < gun.energyCost) continue

    const dir = forwardVec(p.angle)
    w.projectiles.push({
      id: w.nextId(),
      ownerId: p.id,
      classId: p.shipClass.id,
      x: wrap(p.x + dir.x * gun.spawnOffset, world.width),
      y: wrap(p.y + dir.y * gun.spawnOffset, world.height),
      vx: dir.x * p.stats.laserSpeed,
      vy: dir.y * p.stats.laserSpeed,
      angle: p.angle,
      damage: p.stats.laserDamage,
      hitRadius: gun.boltRadius,
      life: gun.lifetime,
    })
    p.energy -= gun.energyCost
    p.weaponCooldown = gun.cooldown
    p.invulnUntil = 0 // firing ends spawn protection
  }
}

/** Advance projectiles with swept collision against asteroids and ships. */
export function updateProjectiles(w: WorldState, dt: number): void {
  const world = w.config.world
  const survivors: typeof w.projectiles = []

  for (const pr of w.projectiles) {
    const mx = pr.vx * dt
    const my = pr.vy * dt
    const reach = Math.hypot(mx, my)

    let bestT = Number.POSITIVE_INFINITY
    let hitAsteroid: Asteroid | null = null
    let hitPlayer: ServerPlayer | null = null

    for (const a of w.asteroids.values()) {
      const cx = wrapDelta(pr.x, a.x, world.width)
      const cy = wrapDelta(pr.y, a.y, world.height)
      const r = a.radius + pr.hitRadius
      if (cx * cx + cy * cy > (reach + r) ** 2) continue
      const t = segmentCircleT(cx, cy, mx, my, r)
      if (t >= 0 && t < bestT) {
        bestT = t
        hitAsteroid = a
        hitPlayer = null
      }
    }

    for (const p of w.players.values()) {
      if (!p.alive || p.id === pr.ownerId) continue
      const cx = wrapDelta(pr.x, p.x, world.width)
      const cy = wrapDelta(pr.y, p.y, world.height)
      const r = p.shipClass.hitRadius + pr.hitRadius
      if (cx * cx + cy * cy > (reach + r) ** 2) continue
      const t = segmentCircleT(cx, cy, mx, my, r)
      if (t >= 0 && t < bestT) {
        bestT = t
        hitPlayer = p
        hitAsteroid = null
      }
    }

    if (hitAsteroid || hitPlayer) {
      const hx = pr.x + mx * bestT
      const hy = pr.y + my * bestT
      if (hitAsteroid) damageAsteroid(w, hitAsteroid, pr.damage, hx, hy)
      else if (hitPlayer) damagePlayer(w, hitPlayer, pr.damage, w.players.get(pr.ownerId) ?? null, hx, hy)
      continue
    }

    pr.x = wrap(pr.x + mx, world.width)
    pr.y = wrap(pr.y + my, world.height)
    pr.life -= dt
    if (pr.life > 0) survivors.push(pr)
  }

  w.projectiles = survivors
}

/** Shields absorb first, then cores. When 0 cores and 0 shields, the ship is destroyed. */
export function damagePlayer(
  w: WorldState,
  victim: ServerPlayer,
  amount: number,
  attacker: ServerPlayer | null,
  hitX: number,
  hitY: number,
): void {
  if (!victim.alive) return
  if (w.time < victim.invulnUntil) {
    w.fx.push({ type: 'hit', x: hitX, y: hitY, target: 'shield' })
    return
  }

  victim.lastDamageTime = w.time
  let remaining = amount
  if (victim.shield > 0) {
    const absorbed = Math.min(victim.shield, remaining)
    victim.shield -= absorbed
    remaining -= absorbed
  }
  w.fx.push({ type: 'hit', x: hitX, y: hitY, target: remaining > 0 ? 'hull' : 'shield' })
  if (remaining > 0) {
    victim.cores = Math.max(0, victim.cores - remaining)
    victim.hull = victim.cores // Keep hull in sync for backward compatibility
  }
  if (victim.shield <= 0 && victim.cores <= 0) {
    destroyPlayer(w, victim, attacker)
  }
}

function destroyPlayer(w: WorldState, victim: ServerPlayer, killer: ServerPlayer | null): void {
  victim.alive = false
  victim.hull = 0
  victim.shield = 0
  victim.cores = 0
  victim.lives = Math.max(0, victim.lives - 1)
  victim.firing = false
  victim.inputQueue.length = 0
  w.fx.push({ type: 'explosion', x: victim.x, y: victim.y, size: victim.shipClass.hitRadius / 14 })

  // Dead ships drop bonus pickups for the killer/surroundings
  const drop = KILL.bonusCores
  spawnPickups(w, victim.x, victim.y, drop, 6)

  if (killer && killer.id !== victim.id) {
    killer.kills += 1
    killer.score += KILL.scoreBonus
    w.feed('kill', `${killer.name} destroyed ${victim.name}`)
  } else {
    w.feed('kill', `${victim.name} was destroyed`)
  }
  w.notices.push({ type: 'died', playerId: victim.id, killerName: killer && killer.id !== victim.id ? killer.name : null })
  w.lobbyDirty = true
}
