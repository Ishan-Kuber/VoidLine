import { INTERP_DELAY_MS } from '../../shared/constants.ts'
import type { WorldSize } from '../../shared/math.ts'
import type {
  AsteroidSnapshot,
  AsteroidRadarBlip,
  FxEvent,
  GameConfig,
  InitData,
  InputCommand,
  LobbyState,
  PickupSnapshot,
  PlayerSnapshot,
  ProjectileSnapshot,
  RadarBlip,
  EventSnapshot,
  SelfSnapshot,
  Snapshot,
} from '../../shared/types.ts'
import type { SampledInput } from '../input/InputManager.ts'
import { interpolateEntities } from '../net/interpolation.ts'
import { SnapshotBuffer } from '../net/SnapshotBuffer.ts'
import { Effects } from '../render/Effects.ts'
import { LocalShip } from './LocalShip.ts'
import { SHIP_CLASSES } from '../../shared/ships.ts'

export interface FrameState {
  /** Interpolated pose of the local ship (null when dead / not spawned). */
  selfPose: { x: number; y: number; angle: number } | null
  players: PlayerSnapshot[]
  projectiles: ProjectileSnapshot[]
  asteroids: AsteroidSnapshot[]
  pickups: PickupSnapshot[]
}

const EMPTY: FrameState = { selfPose: null, players: [], projectiles: [], asteroids: [], pickups: [] }

/**
 * Client-side game state: predicted local ship, interpolated remote entities,
 * effects, and the latest private/public data used by the HUD.
 */
export class GameClient {
  config: GameConfig | null = null
  world: WorldSize = { width: 4000, height: 4000 }
  self: SelfSnapshot | null = null
  lobby: LobbyState | null = null
  radar: RadarBlip[] = []
  asteroidRadar: AsteroidRadarBlip[] = []
  readonly effects = new Effects()
  readonly local = new LocalShip()
  /** Last known position (camera rests here while dead). */
  lastPos = { x: 0, y: 0 }
  /** Global asteroid event (quake or shower) from the latest snapshot. */
  event: EventSnapshot | null = null

  private readonly buffer = new SnapshotBuffer()
  private pendingFx: { time: number; fx: FxEvent }[] = []
  private seq = 0
  private lastFrame: FrameState = EMPTY

  get active(): boolean {
    return this.config !== null && this.self !== null
  }

  onInit(data: InitData): void {
    this.config = data.config
    this.world = data.config.world
    this.self = data.you
    this.lastPos = { x: data.you.x, y: data.you.y }
    this.local.reset(data.you)
    this.buffer.clear()
    this.pendingFx = []
    this.effects.clear()
    this.seq = 0 // the server resets its sequence tracking on every (re)join
    this.lastFrame = EMPTY
  }

  onSnapshot(s: Snapshot): void {
    if (!this.config) return
    this.buffer.push(s, performance.now())
    this.radar = s.radar
    this.asteroidRadar = s.asteroidRadar
    this.local.rocks = s.asteroids
    this.event = s.event
    for (const fx of s.fx) this.pendingFx.push({ time: s.time, fx })
    if (s.you) {
      this.self = s.you
      this.lastPos = { x: s.you.x, y: s.you.y }
      if (s.you.alive) this.local.reconcile(s.you, this.world, 1 / this.config.tickRate)
    }
  }

  /** One fixed simulation tick: sample input, predict locally, send to server. */
  fixedUpdate(dt: number, input: SampledInput, send: (cmd: InputCommand) => void): void {
    const me = this.self
    if (!this.config || !me || !me.alive) return
    const cmd: InputCommand = { seq: ++this.seq, ...input }
    this.local.step(cmd, this.world, dt)
    send(cmd)

    const fwd = (input.up ? 1 : 0) - (input.down ? 1 : 0)
    const side = (input.right ? 1 : 0) - (input.left ? 1 : 0)
    if (fwd !== 0 || side !== 0) {
      const k = this.local.curr
      const def = me.classId ? SHIP_CLASSES[me.classId] : undefined
      const colors = def?.engine ?? ['#ffb347', '#ff6a3d']
      this.effects.thrust(k.x, k.y, k.angle, fwd, side, k.vx, k.vy, colors)
    }
  }

  /** Per-display-frame update: delayed effects + particles. */
  update(dt: number, now: number): void {
    const rt = this.buffer.renderTime(now, INTERP_DELAY_MS)
    if (rt !== null) {
      while (this.pendingFx.length && this.pendingFx[0]!.time <= rt) this.effects.apply(this.pendingFx.shift()!.fx)
    }
    this.effects.update(dt)
  }

  frameState(alpha: number, now: number): FrameState {
    const me = this.self
    if (!this.config || !me) return EMPTY
    const selfPose = me.alive ? this.local.view(alpha, this.world) : null
    const rt = this.buffer.renderTime(now, INTERP_DELAY_MS)
    const sample = rt === null ? null : this.buffer.sample(rt)
    if (!sample) return { ...this.lastFrame, selfPose }
    const { from, to, t, extra } = sample
    this.lastFrame = {
      selfPose,
      players: interpolateEntities(from?.players ?? null, to.players, t, extra, this.world),
      projectiles: interpolateEntities(from?.projectiles ?? null, to.projectiles, t, extra, this.world),
      pickups: interpolateEntities(from?.pickups ?? null, to.pickups, t, extra, this.world),
      asteroids: interpolateEntities(from?.asteroids ?? null, to.asteroids, t, extra, this.world),
    }
    return this.lastFrame
  }
}
