import { lerpAngle, wrap, wrapDelta, type WorldSize } from '../../shared/math.ts'

interface Interpolatable {
  id: string | number
  x: number
  y: number
  vx?: number
  vy?: number
  angle?: number
}

function lerpWrapped(a: number, b: number, t: number, size: number): number {
  return wrap(a + wrapDelta(a, b, size) * t, size)
}

/**
 * Blend entity lists between two snapshots (matched by id), taking the shortest
 * path across world edges. Entities with no counterpart in `from` are shown as-is;
 * when starved of newer data we extrapolate along velocity for a short time.
 */
export function interpolateEntities<T extends Interpolatable>(
  from: readonly T[] | null,
  to: readonly T[],
  t: number,
  extra: number,
  world: WorldSize,
): T[] {
  const prev = from ? new Map(from.map((e) => [e.id, e])) : null
  return to.map((e) => {
    const out: T = { ...e }
    const a = prev?.get(e.id)
    if (a) {
      out.x = lerpWrapped(a.x, e.x, t, world.width)
      out.y = lerpWrapped(a.y, e.y, t, world.height)
      if (a.angle !== undefined && e.angle !== undefined) out.angle = lerpAngle(a.angle, e.angle, t)
    } else if (extra > 0 && e.vx !== undefined && e.vy !== undefined) {
      out.x = wrap(e.x + e.vx * extra, world.width)
      out.y = wrap(e.y + e.vy * extra, world.height)
    }
    return out
  })
}
