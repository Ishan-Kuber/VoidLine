import { randomUUID } from "node:crypto";
import type { Server } from "socket.io";
import { LIMITS, SNAPSHOT_DIVISOR, TICK_DT } from "../../shared/constants.ts";
import {
  EVT,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketData,
} from "../../shared/protocol.ts";
import type {
  EvolveResult,
  GameConfig,
  InputCommand,
  JoinRequest,
  JoinResult,
  LobbyState,
  RespawnResult,
  UpgradeResult,
} from "../../shared/types.ts";
import { sanitizeName } from "../net/validation.ts";
import { findPlayerByToken, createGuestPlayer } from "../db/players.ts";
import { ServerPlayer } from "./entities.ts";
import {
  updateVitals,
  updateProjectiles,
  updateWeapons,
} from "./systems/combat.ts";
import {
  populateAsteroids,
  updateAsteroidMotion,
  updateAsteroidRespawns,
  updatePickups,
} from "./systems/mining.ts";
import { updateCollisions } from "./systems/collision.ts";
import { updateEvents } from "./systems/events.ts";
import { isEmoteId } from "../../shared/emotes.ts";
import { EMOTE_BALANCE } from "../../shared/balance.ts";
import { updatePlayerMovement } from "./systems/movement.ts";
import { purchaseEvolution, purchaseUpgrade } from "./systems/progression.ts";
import { buildSnapshot } from "./systems/snapshot.ts";
import { spawnPlayer } from "./systems/spawning.ts";
import { WorldState } from "./world.ts";

export type TypedServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

export interface RoomOptions {
  config: GameConfig;
  asteroidCount: number;
  disconnectGraceMs: number;
}

/** How often (in ticks) a dirty lobby/leaderboard is re-broadcast. */
const LOBBY_FLUSH_TICKS = 5;

/**
 * One game room: owns the world, runs the fixed-timestep simulation, handles
 * join/leave/reconnect, and broadcasts lobby state + per-player snapshots.
 */
export class GameRoom {
  readonly world: WorldState;
  private readonly io: TypedServer;
  private readonly opts: RoomOptions;
  private readonly byToken = new Map<string, ServerPlayer>();
  private timer: NodeJS.Timeout | null = null;

  constructor(io: TypedServer, opts: RoomOptions) {
    this.io = io;
    this.opts = opts;
    this.world = new WorldState(opts.config);
    populateAsteroids(this.world, opts.asteroidCount);
  }

  // ---------------------------------------------------------------- loop

  start(): void {
    if (this.timer) return;
    const stepMs = TICK_DT * 1000;
    let last = performance.now();
    let acc = 0;

    this.timer = setInterval(() => {
      const now = performance.now();
      acc = Math.min(acc + (now - last), stepMs * 5);
      last = now;

      while (acc >= stepMs) {
        this.update(TICK_DT);
        acc -= stepMs;
      }
    }, 5);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private update(dt: number): void {
    const w = this.world;
    w.tick++;
    w.time = w.tick * dt;

    updatePlayerMovement(w, dt);
    updateAsteroidMotion(w, dt);
    updateCollisions(w);
    updateEvents(w, dt);
    updateVitals(w, dt);
    updateWeapons(w, dt);
    updateProjectiles(w, dt);
    updatePickups(w, dt);
    updateAsteroidRespawns(w);
    this.removeTimedOutPlayers();
    this.flushNotices();

    if (w.tick % SNAPSHOT_DIVISOR === 0) this.broadcastSnapshots();
    w.fx.length = 0;

    if (w.lobbyDirty && w.tick % LOBBY_FLUSH_TICKS === 0) this.broadcastLobby();
  }

  /** Show an emote above a living pilot, subject to a per-pilot cooldown. */
  emote(playerId: string, emoteId: string): void {
    const w = this.world;
    const p = w.players.get(playerId);
    if (!p || !p.alive || !isEmoteId(emoteId) || w.time < p.nextEmoteAt) return;
    p.nextEmoteAt = w.time + EMOTE_BALANCE.cooldown;
    p.emoteId = emoteId;
    p.emoteUntil = w.time + EMOTE_BALANCE.duration;
  }

  // ------------------------------------------------------------- broadcast

  lobbyState(): LobbyState {
    const players = [...this.world.players.values()]
      .map((p) => p.toLobby())
      .sort((a, b) => b.score - a.score);
    return {
      roomId: this.opts.config.roomId,
      playerCount: players.filter((p) => p.status !== "disconnected").length,
      capacity: this.opts.config.maxPlayers,
      players,
    };
  }

  broadcastLobby(): void {
    this.world.lobbyDirty = false;
    this.io.emit(EVT.lobbyState, this.lobbyState());
  }

  private broadcastSnapshots(): void {
    for (const p of this.world.players.values()) {
      if (!p.connected || !p.socketId) continue;
      this.io
        .to(p.socketId)
        .volatile.emit(EVT.snapshot, buildSnapshot(this.world, p));
    }
  }

  private flushNotices(): void {
    const w = this.world;
    for (const n of w.notices) {
      if (n.type === "feed") {
        this.io.emit(EVT.feed, n.message);
      } else {
        const p = w.players.get(n.playerId);
        if (p?.socketId) {
          this.io
            .to(p.socketId)
            .emit(EVT.died, {
              killerName: n.killerName,
              kills: p.kills,
              score: p.score,
            });
        }
      }
    }
    w.notices.length = 0;
  }

  // --------------------------------------------------------------- session

  async join(
    socketId: string,
    req: JoinRequest,
  ): Promise<{ result: JoinResult; player: ServerPlayer | null }> {
    const existing = req.token ? this.byToken.get(req.token) : undefined;

    // Resume an existing in-memory session.
    if (existing && (req.resume || !existing.connected)) {
      const wasConnected = existing.connected;
      existing.socketId = socketId;
      existing.connected = true;
      existing.disconnectedAt = 0;
      this.resetInputState(existing);

      if (!wasConnected)
        this.world.feed("join", `${existing.name} reconnected`);

      this.world.lobbyDirty = true;
      this.sendInit(existing);

      return {
        result: { ok: true, token: existing.token, resumed: true },
        player: existing,
      };
    }

    const name = sanitizeName(req.name);

    // Look for a saved guest identity in PostgreSQL.
    const savedPlayer = req.token ? await findPlayerByToken(req.token) : null;

    if (req.resume && !existing && !savedPlayer) {
      return { result: { ok: false, error: "SESSION_EXPIRED" }, player: null };
    }

    if (!savedPlayer && !name) {
      return { result: { ok: false, error: "INVALID_NAME" }, player: null };
    }

    // Returning guests keep their saved username.
    const playerName = savedPlayer ? savedPlayer.username : name;

    // Prevent duplicate active names in the room.
    const lower = playerName.toLowerCase();

    for (const p of this.world.players.values()) {
      if (p.name.toLowerCase() === lower) {
        return { result: { ok: false, error: "NAME_TAKEN" }, player: null };
      }
    }

    if (this.world.players.size >= this.opts.config.maxPlayers) {
      return { result: { ok: false, error: "ROOM_FULL" }, player: null };
    }

    // Reuse a saved token or create a new guest identity.
    const token = savedPlayer ? req.token! : randomUUID();

    if (!savedPlayer) {
      try {
        await createGuestPlayer(playerName, token);
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "23505"
        ) {
          return { result: { ok: false, error: "NAME_TAKEN" }, player: null };
        }

        throw error;
      }
    }

    const player = new ServerPlayer(
      randomUUID().slice(0, 8),
      token,
      playerName,
    );

    player.socketId = socketId;
    this.world.players.set(player.id, player);
    this.byToken.set(player.token, player);

    spawnPlayer(this.world, player);
    this.world.feed("join", `${playerName} entered the arena`);
    this.world.lobbyDirty = true;
    this.sendInit(player);

    return {
      result: {
        ok: true,
        token: player.token,
        resumed: Boolean(savedPlayer),
      },
      player,
    };
  }

  private resetInputState(p: ServerPlayer): void {
    p.inputQueue.length = 0;
    p.lastReceivedSeq = 0;
    p.ackSeq = 0;
    p.idleTicks = 0;
    p.firing = false;
  }

  private sendInit(p: ServerPlayer): void {
    if (!p.socketId) return;
    this.io
      .to(p.socketId)
      .emit(EVT.init, {
        config: this.opts.config,
        you: p.toSelf(this.world.time),
      });
  }

  /** A socket dropped: keep the ship for a grace period so the pilot can reconnect. */
  handleDisconnect(playerId: string, socketId: string): void {
    const p = this.world.players.get(playerId);
    if (!p || p.socketId !== socketId) return;

    p.connected = false;
    p.socketId = null;
    p.disconnectedAt = Date.now();
    p.firing = false;
    p.inputQueue.length = 0;
    this.world.lobbyDirty = true;
  }

  /** Explicit leave (or grace timeout): remove the pilot from the arena. */
  removePlayer(playerId: string, reason: "left" | "timeout"): void {
    const p = this.world.players.get(playerId);
    if (!p) return;

    this.world.players.delete(playerId);
    this.byToken.delete(p.token);

    this.world.feed(
      "leave",
      reason === "timeout"
        ? `${p.name} lost connection`
        : `${p.name} left the arena`,
    );

    this.world.lobbyDirty = true;
  }

  private removeTimedOutPlayers(): void {
    const now = Date.now();

    for (const p of this.world.players.values()) {
      if (
        !p.connected &&
        now - p.disconnectedAt > this.opts.disconnectGraceMs
      ) {
        this.removePlayer(p.id, "timeout");
      }
    }
  }

  // --------------------------------------------------------------- actions

  enqueueInput(playerId: string, cmd: InputCommand): void {
    const p = this.world.players.get(playerId);
    if (!p || !p.alive) return;
    if (cmd.seq <= p.lastReceivedSeq) return;

    p.lastReceivedSeq = cmd.seq;
    p.inputQueue.push(cmd);

    while (p.inputQueue.length > LIMITS.maxInputQueue) p.inputQueue.shift();
  }

  upgrade(playerId: string, stat: unknown): UpgradeResult {
    const p = this.world.players.get(playerId);
    if (!p) return { ok: false, error: "NOT_IN_GAME" };
    return purchaseUpgrade(this.world, p, stat);
  }

  evolve(playerId: string, targetClassId: unknown): EvolveResult {
    const p = this.world.players.get(playerId);
    if (!p) return { ok: false, error: "NOT_IN_GAME" };

    const res = purchaseEvolution(this.world, p, targetClassId);

    if (res.ok) {
      this.world.feed(
        "info",
        `${p.name} evolved to ${res.shipName} (Tier ${res.tier})`,
      );
    }

    return res;
  }

  respawn(playerId: string): RespawnResult {
    const p = this.world.players.get(playerId);
    if (!p) return { ok: false, error: "NOT_IN_GAME" };
    if (p.alive) return { ok: false, error: "ALREADY_ALIVE" };

    spawnPlayer(this.world, p, true);
    this.resetInputState(p);
    this.world.feed("join", `${p.name} redeployed`);
    this.sendInit(p);

    return { ok: true };
  }
}
