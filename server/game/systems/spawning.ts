import { SPAWN, SPAWN_INVULN_SECONDS } from '../../../shared/constants.ts'
import { wrappedDistSq } from '../../../shared/math.ts'
import type { ServerPlayer } from '../entities.ts'
import type { WorldState } from '../world.ts'

/** Sample candidate points and keep the one farthest from other ships and clear of rocks. */
export function findSpawnPoint(w: WorldState, exclude: ServerPlayer | null): { x: number; y: number } {
  const { width, height } = w.config.world
  const others = [...w.players.values()].filter((p) => p.alive && p !== exclude)
  let best = { x: Math.random() * width, y: Math.random() * height }
  let bestScore = -1
  for (let i = 0; i < SPAWN.candidates; i++) {
    const x = Math.random() * width
    const y = Math.random() * height
    let blocked = false
    for (const a of w.asteroids.values()) {
      const r = a.radius + SPAWN.asteroidClearance
      if (wrappedDistSq(x, y, a.x, a.y, w.config.world) < r * r) {
        blocked = true
        break
      }
    }
    if (blocked) continue
    let minD = Number.POSITIVE_INFINITY
    for (const o of others) minD = Math.min(minD, wrappedDistSq(x, y, o.x, o.y, w.config.world))
    if (minD > bestScore) {
      bestScore = minD
      best = { x, y }
    }
  }
  return best
}

/** (Re)spawn a player either fresh (initial join) or redeploy with lives tracking. */
export function spawnPlayer(w: WorldState, p: ServerPlayer, isRedeploy = false): void {
  const pt = findSpawnPoint(w, p)
  if (isRedeploy) {
    p.redeploy(pt.x, pt.y, 0, w.time, SPAWN_INVULN_SECONDS)
  } else {
    p.resetShip(pt.x, pt.y, 0, w.time, SPAWN_INVULN_SECONDS)
  }
  w.lobbyDirty = true
}
