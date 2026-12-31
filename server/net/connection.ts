import { EVT } from "../../shared/protocol.ts";
import type { GameRoom, TypedServer } from "../game/room.ts";
import { parseEmote, parseInput, parseJoin } from "./validation.ts";

/** Wire Socket.IO events to the room. All payloads are validated; nothing client-side is trusted. */
export function attachConnectionHandlers(
  io: TypedServer,
  room: GameRoom,
): void {
  io.on("connection", (socket) => {
    socket.data.playerId = null;
    socket.emit(EVT.lobbyState, room.lobbyState());

    socket.on(EVT.join, (rawReq, ack) => {
      if (typeof ack !== "function") return;

      void (async () => {
        const req = parseJoin(rawReq);

        if (!req) {
          return ack({ ok: false, error: "BAD_REQUEST" });
        }

        if (socket.data.playerId) {
          const again = await room.join(socket.id, {
            ...req,
            resume: true,
            token: req.token,
          });

          return ack(again.result);
        }

        const { result, player } = await room.join(socket.id, req);

        if (result.ok && player) {
          socket.data.playerId = player.id;
        }

        ack(result);
      })().catch((error) => {
        console.error("Player join failed:", error);
        ack({ ok: false, error: "BAD_REQUEST" });
      });
    });

    socket.on(EVT.leave, () => {
      const id = socket.data.playerId;
      if (!id) return;

      socket.data.playerId = null;
      room.removePlayer(id, "left");
      socket.emit(EVT.lobbyState, room.lobbyState());
    });

    socket.on(EVT.input, (raw) => {
      const id = socket.data.playerId;
      if (!id) return;

      const cmd = parseInput(raw);
      if (cmd) room.enqueueInput(id, cmd);
    });

    socket.on(EVT.upgrade, (stat, ack) => {
      if (typeof ack !== "function") return;

      const id = socket.data.playerId;
      ack(id ? room.upgrade(id, stat) : { ok: false, error: "NOT_IN_GAME" });
    });

    socket.on(EVT.evolve, (classId, ack) => {
      if (typeof ack !== "function") return;

      const id = socket.data.playerId;
      ack(id ? room.evolve(id, classId) : { ok: false, error: "NOT_IN_GAME" });
    });

    socket.on(EVT.respawn, (ack) => {
      if (typeof ack !== "function") return;

      const id = socket.data.playerId;
      ack(id ? room.respawn(id) : { ok: false, error: "NOT_IN_GAME" });
    });

    socket.on(EVT.emote, (raw) => {
      const id = socket.data.playerId;
      const emote = parseEmote(raw);

      if (id && emote) room.emote(id, emote);
    });

    socket.on(EVT.ping, (t, ack) => {
      if (typeof ack === "function" && typeof t === "number") ack(t);
    });

    socket.on("disconnect", () => {
      const id = socket.data.playerId;
      if (id) room.handleDisconnect(id, socket.id);
    });
  });
}
