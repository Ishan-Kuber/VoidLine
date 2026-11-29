import { collideShipRock, rockMass } from '../../shared/collision.ts'
import { lerpAngle, wrap, wrapDelta, type WorldSize } from '../../shared/math.ts'
import { stepShip, type ShipKinematics, type ShipPhysicsParams } from '../../shared/physics.ts'
import { computeShipStats } from '../../shared/progression.ts'
import { SHIP_CLASSES } from '../../shared/ships.ts'
import type { AsteroidSnapshot, InputCommand, SelfSnapshot } from '../../shared/types.ts'

const MAX_PENDING = 180
/** Beyond this error (world units) we snap instead of blending. */
const SNAP_DISTANCE = 200
const BLEND = 0.25

/**
 * Client-side prediction of the local ship using the *same* physics as the
 * server. Unacknowledged inputs are replayed on top of each authoritative
 * state (reconciliation), and small errors are blended out rather than snapped.
 */
export class LocalShip {
  prev: ShipKinematics = { x: 0, y: 0, vx: 0, vy: 0, angle: 0 }
  curr: ShipKinematics = { x: 0, y: 0, vx: 0, vy: 0, angle: 0 }
  private pending: InputCommand[] = []
  private params!: ShipPhysicsParams
  private hitRadius = 0
  private mass = 0
  /** Rocks near the ship, from the latest snapshot. Contacts resolve the same way as on the server. */
  rocks: AsteroidSnapshot[] = []

  reset(self: SelfSnapshot): void {
    this.updateParams(self)
    this.curr = { x: self.x, y: self.y, vx: self.vx, vy: self.vy, angle: self.angle }
    this.prev = { ...this.curr }
    this.pending = []
    this.rocks = []
  }

  private updateParams(self: SelfSnapshot): void {
    const def = SHIP_CLASSES[self.classId]
    this.params = computeShipStats(def, self.levels).physics
    this.hitRadius = def.hitRadius
    this.mass = def.mass
  }

  private solidRocks(k: ShipKinematics, world: WorldSize): void {
    for (const r of this.rocks) {
      // Work on a copy: the server owns asteroid state, and prediction only mirrors the contact.
      const rock = { x: r.x, y: r.y, vx: r.vx, vy: r.vy, radius: r.radius, mass: rockMass(r.radius) }
      collideShipRock(k, this.hitRadius, this.mass, rock, world)
    }
  }

  step(cmd: InputCommand, world: WorldSize, dt: number): void {
    this.prev = { ...this.curr }
    stepShip(this.curr, cmd, this.params, world, dt)
    this.solidRocks(this.curr, world)
    this.pending.push(cmd)
    if (this.pending.length > MAX_PENDING) this.pending.shift()
  }

  reconcile(self: SelfSnapshot, world: WorldSize, dt: number): void {
    this.updateParams(self)
    this.pending = this.pending.filter((c) => c.seq > self.ack)

    const s: ShipKinematics = { x: self.x, y: self.y, vx: self.vx, vy: self.vy, angle: self.angle }
    for (const c of this.pending) {
      stepShip(s, c, this.params, world, dt)
      this.solidRocks(s, world)
    }

    const ex = wrapDelta(this.curr.x, s.x, world.width)
    const ey = wrapDelta(this.curr.y, s.y, world.height)
    const err = Math.hypot(ex, ey)
    if (err > SNAP_DISTANCE) {
      this.curr = s
      this.prev = { ...s }
      return
    }
    if (err < 0.05) return
    for (const k of [this.curr, this.prev]) {
      k.x = wrap(k.x + ex * BLEND, world.width)
      k.y = wrap(k.y + ey * BLEND, world.height)
    }
    this.curr.vx += (s.vx - this.curr.vx) * BLEND
    this.curr.vy += (s.vy - this.curr.vy) * BLEND
    this.curr.angle = lerpAngle(this.curr.angle, s.angle, BLEND)
  }

  /** Render pose between the last two fixed steps. */
  view(alpha: number, world: WorldSize): { x: number; y: number; angle: number } {
    return {
      x: wrap(this.prev.x + wrapDelta(this.prev.x, this.curr.x, world.width) * alpha, world.width),
      y: wrap(this.prev.y + wrapDelta(this.prev.y, this.curr.y, world.height) * alpha, world.height),
      angle: lerpAngle(this.prev.angle, this.curr.angle, alpha),
    }
  }
}
