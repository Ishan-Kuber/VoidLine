import { existsSync } from 'node:fs'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import { ASTEROID, DEFAULT_CONFIG, LIMITS } from '../shared/constants.ts'
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from '../shared/protocol.ts'
import type { GameConfig } from '../shared/types.ts'
import { GameRoom, type TypedServer } from './game/room.ts'
import { attachConnectionHandlers } from './net/connection.ts'

export interface ServerOptions {
  port?: number
  config?: Partial<GameConfig>
  asteroidCount?: number
  disconnectGraceMs?: number
}

export interface RunningServer {
  http: HttpServer
  io: TypedServer
  room: GameRoom
  port: number
  close: () => Promise<void>
}

function envNumber(name: string): number | undefined {
  const v = process.env[name]
  if (!v) return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  const app = express()
  const http = createServer(app)
  const io: TypedServer = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(http, {
    cors: { origin: true },
  })

  const worldW = envNumber('WORLD_WIDTH')
  const worldH = envNumber('WORLD_HEIGHT')
  const config: GameConfig = {
    ...DEFAULT_CONFIG,
    ...(worldW || worldH ? { world: { width: worldW ?? DEFAULT_CONFIG.world.width, height: worldH ?? DEFAULT_CONFIG.world.height } } : {}),
    ...options.config,
  }

  const room = new GameRoom(io, {
    config,
    asteroidCount: options.asteroidCount ?? envNumber('ASTEROID_COUNT') ?? ASTEROID.count,
    disconnectGraceMs: options.disconnectGraceMs ?? envNumber('DISCONNECT_GRACE_MS') ?? LIMITS.disconnectGraceMs,
  })
  attachConnectionHandlers(io, room)

  app.get('/health', (_req, res) => {
    const lobby = room.lobbyState()
    res.json({ ok: true, players: lobby.playerCount, tick: room.world.tick })
  })

  // Production: serve the built client from ./dist
  const dist = fileURLToPath(new URL('../dist', import.meta.url))
  if (existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist))
    app.use((_req, res) => res.sendFile(path.join(dist, 'index.html')))
  }

  room.start()
  const port = options.port ?? envNumber('PORT') ?? 3001
  await new Promise<void>((resolve) => http.listen(port, resolve))
  const actualPort = (http.address() as AddressInfo).port

  return {
    http,
    io,
    room,
    port: actualPort,
    close: async () => {
      room.stop()
      await io.close()
    },
  }
}
