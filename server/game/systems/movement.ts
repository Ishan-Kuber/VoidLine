import { stepShip } from '../../../shared/physics.ts'
import { neutralInput } from '../entities.ts'
import type { WorldState } from '../world.ts'

/** After this many ticks without client input the ship stops thrusting (momentum remains). */
const IDLE_TICKS_BEFORE_NEUTRAL = 6
/** If the queue backs up beyond this we process two inputs in one tick to catch up. */
const CATCH_UP_QUEUE = 3

/**
 * Consume queued client inputs and advance each ship with the shared physics.
 * Inputs are applied one per tick (the client sends one per tick); when none
 * arrive we repeat the last one briefly, then coast.
 */
export function updatePlayerMovement(w: WorldState, dt: number): void {
  const world = w.config.world
  for (const p of w.players.values()) {
    if (!p.alive) {
      p.inputQueue.length = 0
      p.firing = false
      continue
    }

    const q = p.inputQueue
    let steps = q.length > CATCH_UP_QUEUE ? 2 : 1
    let applied = false
    while (steps-- > 0 && q.length > 0) {
      const cmd = q.shift()!
      stepShip(p, cmd, p.stats.physics, world, dt)
      p.lastInput = cmd
      p.ackSeq = cmd.seq
      p.idleTicks = 0
      applied = true
    }

    if (!applied) {
      p.idleTicks++
      if (p.idleTicks > IDLE_TICKS_BEFORE_NEUTRAL) {
        p.lastInput = neutralInput(p.lastInput.aim, p.lastInput.seq, p.lastInput.rcs ?? false)
      }
      stepShip(p, p.lastInput, p.stats.physics, world, dt)
    }

    p.firing = p.lastInput.fire
  }
}
