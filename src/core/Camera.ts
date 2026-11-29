import { wrapDelta, type WorldSize } from '../../shared/math.ts'

/** Reference view in world units; zoom is chosen so the visible area never exceeds this. */
const REF_WIDTH = 1600
const REF_HEIGHT = 900

/**
 * Camera locked to the local player (always screen-centre). Because the world
 * is a torus, entities are projected using the *shortest wrapped* offset from
 * the camera, so anything near a world edge draws correctly on either side.
 */
export class Camera {
  x = 0
  y = 0
  zoom = 1
  viewW = 1
  viewH = 1
  world: WorldSize

  constructor(world: WorldSize) {
    this.world = world
  }

  resize(viewW: number, viewH: number): void {
    this.viewW = viewW
    this.viewH = viewH
    this.zoom = Math.max(viewW / REF_WIDTH, viewH / REF_HEIGHT)
  }

  follow(x: number, y: number): void {
    this.x = x
    this.y = y
  }

  /** Screen X (CSS px) for a world X. */
  sx(wx: number): number {
    return this.viewW / 2 + wrapDelta(this.x, wx, this.world.width) * this.zoom
  }

  sy(wy: number): number {
    return this.viewH / 2 + wrapDelta(this.y, wy, this.world.height) * this.zoom
  }

  /** True if a circle of `worldRadius` at screen position (sx, sy) could be visible. */
  visible(sx: number, sy: number, worldRadius: number): boolean {
    const r = worldRadius * this.zoom
    return sx > -r && sx < this.viewW + r && sy > -r && sy < this.viewH + r
  }
}
