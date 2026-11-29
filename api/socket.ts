import { Server as IOServer, type Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { attachConnectionHandlers } from '../server/net/connection';
import { GameRoom } from '../server/game/room';
import { DEFAULT_CONFIG, LIMITS, ASTEROID } from '../shared/constants';

// Singleton instances per container
let io: IOServer | null = null;
let room: GameRoom | null = null;

// Initialise Redis client for the adapter (environment variable must be set in Vercel)
const redisUrl = process.env.REDIS_URL;
const redisClient = redisUrl ? createClient({ url: redisUrl }) : null;
if (redisClient) {
  // Connect lazily – ignore errors here; connection failures will surface on first use.
  redisClient.connect().catch((e) => console.error('Redis connect error:', e));
}

export default async (req: any, res: any) => {
  // Ensure the Socket.IO server is instantiated only once per function container.
  if (!io) {
    io = new IOServer({
      // Vercel functions are served under the same domain; we expose the socket at /api/socket
      path: '/api/socket',
      // Force pure WebSocket transport – serverless environments do not support polling fallback well.
      transports: ['websocket'],
    });

    // If we have a Redis client, attach the adapter so multiple containers share rooms.
    if (redisClient) {
      io.adapter(createAdapter(redisClient));
    }

    // Create the in‑memory game room (authoritative state). This lives as long as the container is warm.
    const config = { ...DEFAULT_CONFIG };
    room = new GameRoom(io, {
      config,
      asteroidCount: ASTEROID.count,
      disconnectGraceMs: LIMITS.disconnectGraceMs,
    });
    // Wire up all Socket.IO event handlers used by the original server.
    attachConnectionHandlers(io, room);
    room.start();
  }

  // Let Socket.IO handle the HTTP request / upgrade. Vercel supplies raw Node req/res.
  // The `io` instance can process both normal HTTP requests and WebSocket upgrades.
  // Using `io.handleRequest` works for recent socket.io versions.
  await io.handleRequest(req, res);
};
