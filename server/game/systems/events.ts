import { QUAKE_BALANCE, ASTEROID_BALANCE } from '../../../shared/balance.ts'
import { TAU } from '../../../shared/math.ts'
import type { WorldState } from '../world.ts'
import { isMoving, splitAsteroid } from './mining.ts'

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

function movingCount(w: WorldState): number {
  let n = 0
  for (const a of w.asteroids.values()) if (isMoving(a)) n++
  return n
}

/** Start a quake, or a shower on every Nth quake. Only one global event runs at a time. */
function startQuake(w: WorldState): void {
  w.quakeArmed = false
  w.nextQuakeAt = w.time + QUAKE_BALANCE.cooldown
  w.quakeCount++
  const shower = w.quakeCount % QUAKE_BALANCE.showerEvery === 0
  w.event = {
    id: ++w.eventSeq,
    kind: shower ? 'shower' : 'quake',
    phase: 'warn',
    remaining: shower ? QUAKE_BALANCE.showerCountdown : QUAKE_BALANCE.duration,
  }
}

/** Shower phase 2: pick a fraction of normal asteroids and make them shake. */
function startShake(w: WorldState): void {
  const eligible = shuffle([...w.asteroids.values()].filter((a) => !a.isMini))
  const selected = eligible.slice(0, Math.round(eligible.length * QUAKE_BALANCE.showerSelectFraction))
  for (const a of selected) a.shakeUntil = w.time + QUAKE_BALANCE.showerShake
  w.showerSelection = selected.map((a) => a.id)
  if (!w.event) return
  w.event.phase = 'shake'
  w.event.remaining = QUAKE_BALANCE.showerShake
}

/**
 * Shower phase 3: exactly the configured share of the selected asteroids split.
 * The rest get a shove in a random direction as their fallback.
 */
function finishShower(w: WorldState): void {
  const ids = shuffle([...w.showerSelection])
  const splits = Math.round(ids.length * QUAKE_BALANCE.showerSplitFraction)
  ids.forEach((id, i) => {
    const a = w.asteroids.get(id)
    if (!a) return
    a.shakeUntil = 0
    if (i < splits && splitAsteroid(w, a)) return
    const angle = Math.random() * TAU
    a.vx += Math.cos(angle) * ASTEROID_BALANCE.shoveSpeed
    a.vy += Math.sin(angle) * ASTEROID_BALANCE.shoveSpeed
  })
  w.showerSelection = []
  if (w.event) {
    w.event.phase = 'split'
    w.event.remaining = 0.5
  }
}

/** Advance the global quake / shower state machine. Runs once per tick. */
export function updateEvents(w: WorldState, dt: number): void {
  const ev = w.event
  if (ev) {
    ev.remaining -= dt
    if (ev.remaining > 0) return
    if (ev.kind === 'shower' && ev.phase === 'warn') startShake(w)
    else if (ev.kind === 'shower' && ev.phase === 'shake') finishShower(w)
    else w.event = null
    return
  }
  // Re-arm after the cooldown, even if asteroid activity remains high.
  // This allows repeated quakes during sustained asteroid movement.
  const moving = movingCount(w);

  if (!w.quakeArmed && w.time >= w.nextQuakeAt) {
    w.quakeArmed = true;
  }

  if (
    w.quakeArmed &&
    moving >= QUAKE_BALANCE.movingThreshold &&
    w.time >= w.nextQuakeAt
  ) {
    startQuake(w);
  }
}
