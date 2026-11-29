/** Vector / angle / toroidal-world helpers shared by client and server. */

export interface Vec2 {
  x: number
  y: number
}

export interface WorldSize {
  width: number
  height: number
}

export const TAU = Math.PI * 2

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Wrap a coordinate into [0, size). */
export function wrap(v: number, size: number): number {
  const r = v % size
  return r < 0 ? r + size : r
}

/** Shortest signed distance from `from` to `to` on a looping axis of length `size`. */
export function wrapDelta(from: number, to: number, size: number): number {
  let d = (to - from) % size
  if (d > size / 2) d -= size
  else if (d < -size / 2) d += size
  return d
}

/** Shortest vector from a to b on the torus. */
export function wrappedVector(ax: number, ay: number, bx: number, by: number, world: WorldSize): Vec2 {
  return { x: wrapDelta(ax, bx, world.width), y: wrapDelta(ay, by, world.height) }
}

export function wrappedDistSq(ax: number, ay: number, bx: number, by: number, world: WorldSize): number {
  const dx = wrapDelta(ax, bx, world.width)
  const dy = wrapDelta(ay, by, world.height)
  return dx * dx + dy * dy
}

/** Normalise an angle to (-PI, PI]. */
export function normalizeAngle(a: number): number {
  let r = a % TAU
  if (r > Math.PI) r -= TAU
  else if (r <= -Math.PI) r += TAU
  return r
}

/** Shortest signed rotation from `from` to `to`. */
export function angleDiff(from: number, to: number): number {
  return normalizeAngle(to - from)
}

export function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + angleDiff(a, b) * t)
}

/**
 * Angle convention: 0 = facing up (sprites face up), positive = clockwise.
 * Forward unit vector for an angle.
 */
export function forwardVec(angle: number): Vec2 {
  return { x: Math.sin(angle), y: -Math.cos(angle) }
}

/** Unit vector pointing to the ship's right-hand side. */
export function rightVec(angle: number): Vec2 {
  return { x: Math.cos(angle), y: Math.sin(angle) }
}

/**
 * First intersection time t in [0,1] of the segment (0,0)->(mx,my) with a circle
 * centred at (cx,cy) of radius r. Returns -1 when there is no hit.
 */
export function segmentCircleT(cx: number, cy: number, mx: number, my: number, r: number): number {
  const c0 = cx * cx + cy * cy - r * r
  if (c0 <= 0) return 0 // already inside
  const a = mx * mx + my * my
  if (a === 0) return -1
  const b = -2 * (mx * cx + my * cy)
  const disc = b * b - 4 * a * c0
  if (disc < 0) return -1
  const t = (-b - Math.sqrt(disc)) / (2 * a)
  return t >= 0 && t <= 1 ? t : -1
}
