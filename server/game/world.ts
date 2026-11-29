import type { EventSnapshot, FeedMessage, FxEvent, GameConfig } from '../../shared/types.ts'
import type { Asteroid, Pickup, Projectile, ServerPlayer } from './entities.ts'

/** Messages systems want delivered over the network; the room flushes them. */
export type Notice =
  | { type: 'feed'; message: FeedMessage }
  | { type: 'died'; playerId: string; killerName: string | null }

/** All mutable simulation state for one room. Systems are plain functions over this. */
export class WorldState {
  readonly config: GameConfig
  tick = 0
  /** Simulation time in seconds. */
  time = 0

  readonly players = new Map<string, ServerPlayer>()
  readonly asteroids = new Map<number, Asteroid>()
  readonly pickups = new Map<number, Pickup>()
  projectiles: Projectile[] = []

  /** Visual events produced this tick (cleared after snapshots go out). */
  fx: FxEvent[] = []
  notices: Notice[] = []
  /** Simulation times at which destroyed asteroids should be replaced. */
  asteroidRespawns: number[] = []
  /** Global asteroid event (quake or shower) in progress, if any. */
  event: EventSnapshot | null = null
  eventSeq = 0
  quakeCount = 0
  quakeArmed = true
  nextQuakeAt = 0
  /** Asteroid ids chosen for the current shower. */
  showerSelection: number[] = []
  lobbyDirty = true

  private idCounter = 1

  constructor(config: GameConfig) {
    this.config = config
  }

  nextId(): number {
    return this.idCounter++
  }

  feed(kind: FeedMessage['kind'], text: string): void {
    this.notices.push({ type: 'feed', message: { kind, text } })
  }
}
