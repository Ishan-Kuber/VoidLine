import { TICK_MS } from '../../../shared/constants.ts'
import { wrappedDistSq } from '../../../shared/math.ts'
import type { ServerPlayer } from '../entities.ts'
import type { FxEvent, Snapshot } from '../../../shared/types.ts'
import type { WorldState } from '../world.ts'

/**
 * Build the per-player snapshot using area-of-interest culling: only entities
 * within `aoiRadius` (wrapped distance) of the receiving ship are included.
 * The minimap "radar" carries a bare position for every other living ship.
 */
export function buildSnapshot(w: WorldState, viewer: ServerPlayer): Snapshot {
  const world = w.config.world
  const aoi2 = w.config.aoiRadius ** 2
  const near = (x: number, y: number): boolean => wrappedDistSq(viewer.x, viewer.y, x, y, world) <= aoi2

  const players: Snapshot['players'] = []
  const radar: Snapshot['radar'] = []
  for (const p of w.players.values()) {
    if (p === viewer || !p.alive) continue
    radar.push({ id: p.id, x: p.x, y: p.y })
    if (near(p.x, p.y)) players.push(p.toPublic(w.time))
  }

  const projectiles: Snapshot['projectiles'] = []
  for (const pr of w.projectiles) {
    if (near(pr.x, pr.y)) {
      projectiles.push({
        id: pr.id,
        owner: pr.ownerId,
        classId: pr.classId,
        x: pr.x,
        y: pr.y,
        vx: pr.vx,
        vy: pr.vy,
        angle: pr.angle,
      })
    }
  }

  const asteroids: Snapshot['asteroids'] = []
  const asteroidRadar: Snapshot['asteroidRadar'] = []
  for (const a of w.asteroids.values()) {
    asteroidRadar.push({ id: a.id, x: a.x, y: a.y, radius: a.radius })
    if (near(a.x, a.y)) {
      asteroids.push({
        id: a.id,
        x: a.x,
        y: a.y,
        vx: a.vx,
        vy: a.vy,
        radius: a.radius,
        hp: a.hp,
        maxHp: a.maxHp,
        shaking: a.shakeUntil > w.time,
      })
    }
  }

  const pickups: Snapshot['pickups'] = []
  for (const pk of w.pickups.values()) {
    if (near(pk.x, pk.y)) pickups.push({ id: pk.id, x: pk.x, y: pk.y, value: pk.value })
  }

  const fx: FxEvent[] = w.fx.filter((e) => near(e.x, e.y))

  return {
    tick: w.tick,
    time: w.tick * TICK_MS,
    you: viewer.toSelf(w.time),
    players,
    projectiles,
    asteroids,
    pickups,
    radar,
    asteroidRadar,
    fx,
    event: w.event ? { ...w.event } : null,
  }
}
