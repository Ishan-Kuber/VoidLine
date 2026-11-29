import type {
  DeathInfo,
  FeedMessage,
  InitData,
  InputCommand,
  JoinRequest,
  JoinResult,
  LobbyState,
  EvolveResult,
  RespawnResult,
  Snapshot,
  UpgradeResult,
} from './types.ts'
import type { ShipClassId } from './ships.ts'
import type { StatKey } from './stats.ts'

/** Single source of truth for Socket.IO event names. */
export const EVT = {
  // server -> client
  lobbyState: 'lobby:state',
  init: 'game:init',
  snapshot: 'game:snapshot',
  feed: 'game:feed',
  died: 'game:died',
  // client -> server
  join: 'lobby:join',
  leave: 'lobby:leave',
  input: 'game:input',
  upgrade: 'ship:upgrade',
  evolve: 'ship:evolve',
  respawn: 'game:respawn',
  ping: 'net:ping',
  emote: 'game:emote',
} as const

export interface ServerToClientEvents {
  [EVT.lobbyState]: (state: LobbyState) => void
  [EVT.init]: (data: InitData) => void
  [EVT.snapshot]: (snapshot: Snapshot) => void
  [EVT.feed]: (msg: FeedMessage) => void
  [EVT.died]: (info: DeathInfo) => void
}

export interface ClientToServerEvents {
  [EVT.join]: (req: JoinRequest, ack: (res: JoinResult) => void) => void
  [EVT.leave]: () => void
  [EVT.input]: (cmd: InputCommand) => void
  [EVT.upgrade]: (stat: StatKey, ack: (res: UpgradeResult) => void) => void
  [EVT.evolve]: (classId: ShipClassId, ack: (res: EvolveResult) => void) => void
  [EVT.respawn]: (ack: (res: RespawnResult) => void) => void
  [EVT.ping]: (clientTime: number, ack: (clientTime: number) => void) => void
  [EVT.emote]: (emoteId: string) => void
}

export interface SocketData {
  playerId: string | null
}
