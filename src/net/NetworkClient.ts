import { io, type Socket } from 'socket.io-client'
import { EVT, type ClientToServerEvents, type ServerToClientEvents } from '../../shared/protocol.ts'
import type { StatKey } from '../../shared/stats.ts'
import type { ShipClassId } from '../../shared/ships.ts'
import type {
  DeathInfo,
  EvolveResult,
  FeedMessage,
  InitData,
  InputCommand,
  JoinResult,
  LobbyState,
  RespawnResult,
  Snapshot,
  UpgradeResult,
} from '../../shared/types.ts'

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected'

export interface NetHandlers {
  status: (status: ConnectionStatus) => void
  lobby: (state: LobbyState) => void
  init: (data: InitData) => void
  snapshot: (snapshot: Snapshot) => void
  feed: (msg: FeedMessage) => void
  died: (info: DeathInfo) => void
  /** The server no longer knows our ship (grace period expired). */
  sessionLost: () => void
}

const TOKEN_KEY = 'voidline.token'

// sessionStorage is per-tab, so two tabs are two different pilots.
function readToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
function writeToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage unavailable */
  }
}

/** Typed Socket.IO wrapper: connection state, join/resume, input, ping. */
export class NetworkClient {
  status: ConnectionStatus = 'connecting'
  /** Round-trip time in ms. */
  ping = 0
  private readonly socket: Socket<ServerToClientEvents, ClientToServerEvents>
  private readonly handlers: NetHandlers
  private token: string | null = readToken()
  /** Set while we're in the game; drives automatic resume after a reconnect. */
  private inGame = false

  constructor(handlers: NetHandlers) {
    this.handlers = handlers
    const url = import.meta.env.VITE_SERVER_URL as string | undefined
    const opts = { transports: ['websocket', 'polling'], reconnectionDelayMax: 2000 }
    this.socket = (url ? io(url, opts) : io(opts)) as Socket<ServerToClientEvents, ClientToServerEvents>

    this.socket.on('connect', () => {
      this.setStatus('connected')
      if (this.inGame) this.resume()
    })
    this.socket.on('disconnect', (reason) => {
      this.setStatus('disconnected')
      if (reason === 'io server disconnect') this.socket.connect()
    })
    this.socket.on('connect_error', () => this.setStatus('disconnected'))
    this.socket.io.on('reconnect_attempt', () => this.setStatus('connecting'))

    this.socket.on(EVT.lobbyState, (s) => handlers.lobby(s))
    this.socket.on(EVT.init, (d) => {
      this.inGame = true
      handlers.init(d)
    })
    this.socket.on(EVT.snapshot, (s) => handlers.snapshot(s))
    this.socket.on(EVT.feed, (m) => handlers.feed(m))
    this.socket.on(EVT.died, (d) => handlers.died(d))

    setInterval(() => this.measurePing(), 2000)
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return
    this.status = s
    this.handlers.status(s)
  }

  private measurePing(): void {
    if (!this.socket.connected) return
    const t0 = performance.now()
    this.socket.emit(EVT.ping, t0, () => {
      this.ping = Math.round(performance.now() - t0)
    })
  }

  /** After a dropped connection comes back, ask the server to re-attach us to our ship. */
  private resume(): void {
    this.socket.emit(EVT.join, { name: '', token: this.token, resume: true }, (res) => {
      if (!res.ok) {
        this.inGame = false
        writeToken(null)
        this.token = null
        this.handlers.sessionLost()
      }
    })
  }

  join(name: string): Promise<JoinResult> {
    return new Promise((resolve) => {
      if (!this.socket.connected) return resolve({ ok: false, error: 'BAD_REQUEST' })
      this.socket.emit(EVT.join, { name, token: this.token, resume: false }, (res) => {
        if (res.ok) {
          this.token = res.token
          writeToken(res.token)
          this.inGame = true
        }
        resolve(res)
      })
    })
  }

  leave(): void {
    this.inGame = false
    this.token = null
    writeToken(null)
    this.socket.emit(EVT.leave)
  }

  /** Ask the server to show an emote above our ship (the server enforces the cooldown). */
  sendEmote(emoteId: string): void {
    if (this.socket.connected) this.socket.emit(EVT.emote, emoteId)
  }

  /** Inputs are volatile: if we're offline they're dropped, never queued and replayed late. */
  sendInput(cmd: InputCommand): void {
    if (this.socket.connected) this.socket.volatile.emit(EVT.input, cmd)
  }

  upgrade(stat: StatKey): Promise<UpgradeResult> {
    return new Promise((resolve) => {
      if (!this.socket.connected) return resolve({ ok: false, error: 'OFFLINE' })
      this.socket.emit(EVT.upgrade, stat, resolve)
    })
  }

  evolve(classId: ShipClassId): Promise<EvolveResult> {
    return new Promise((resolve) => {
      if (!this.socket.connected) return resolve({ ok: false, error: 'OFFLINE' })
      this.socket.emit(EVT.evolve, classId, resolve)
    })
  }

  respawn(): Promise<RespawnResult> {
    return new Promise((resolve) => {
      if (!this.socket.connected) return resolve({ ok: false, error: 'OFFLINE' })
      this.socket.emit(EVT.respawn, resolve)
    })
  }
}
