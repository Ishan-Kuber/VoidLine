import type { Snapshot } from '../../shared/types.ts'

export interface Sample {
  /** Older snapshot to interpolate from (null when not interpolating). */
  from: Snapshot | null
  to: Snapshot
  /** Interpolation factor between `from` and `to`. */
  t: number
  /** Seconds to extrapolate beyond `to` (buffer starvation). */
  extra: number
}

const MAX_SNAPSHOTS = 30
const MAX_EXTRAPOLATION_S = 0.12

/**
 * Keeps recent server snapshots and maps the local clock to server time so
 * remote entities can be drawn slightly in the past, smoothly between two
 * known states.
 */
export class SnapshotBuffer {
  private snaps: Snapshot[] = []
  private offset: number | null = null // serverTime - clientTime

  clear(): void {
    this.snaps = []
    this.offset = null
  }

  get latest(): Snapshot | null {
    return this.snaps[this.snaps.length - 1] ?? null
  }

  push(s: Snapshot, clientNow: number): void {
    const last = this.latest
    if (last && s.tick <= last.tick) return // out of order / duplicate
    this.snaps.push(s)
    if (this.snaps.length > MAX_SNAPSHOTS) this.snaps.shift()

    const sample = s.time - clientNow
    if (this.offset === null) this.offset = sample
    // Adopt "earlier arrival" quickly, drift back slowly: tracks the fastest path, jitter is absorbed by the delay.
    else this.offset += (sample - this.offset) * (sample > this.offset ? 0.3 : 0.02)
  }

  /** Current render time on the server clock. */
  renderTime(clientNow: number, delayMs: number): number | null {
    return this.offset === null ? null : clientNow + this.offset - delayMs
  }

  sample(renderTime: number): Sample | null {
    const n = this.snaps.length
    if (n === 0) return null
    const first = this.snaps[0]!
    const last = this.snaps[n - 1]!
    if (renderTime <= first.time) return { from: null, to: first, t: 1, extra: 0 }
    if (renderTime >= last.time) {
      return { from: null, to: last, t: 1, extra: Math.min((renderTime - last.time) / 1000, MAX_EXTRAPOLATION_S) }
    }
    for (let i = n - 2; i >= 0; i--) {
      const a = this.snaps[i]!
      if (a.time <= renderTime) {
        const b = this.snaps[i + 1]!
        return { from: a, to: b, t: (renderTime - a.time) / (b.time - a.time), extra: 0 }
      }
    }
    return { from: null, to: first, t: 1, extra: 0 }
  }
}
