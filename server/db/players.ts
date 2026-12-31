import { createHash } from "node:crypto";
import { pool } from "./pool.ts";

export interface Player {
  id: string;
  username: string;
  highest_score: number;
  total_kills: number;
  total_deaths: number;
  games_played: number;
}

export function hashGuestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function findPlayerByToken(token: string) {
  const result = await pool.query<Player>(
    `SELECT id, username, highest_score,
            total_kills, total_deaths, games_played
     FROM players
     WHERE guest_token_hash = $1`,
    [hashGuestToken(token)],
  );

  return result.rows[0] ?? null;
}

export async function createGuestPlayer(username: string, token: string) {
  const result = await pool.query<Player>(
    `INSERT INTO players (username, guest_token_hash)
     VALUES ($1, $2)
     RETURNING id, username, highest_score,
               total_kills, total_deaths, games_played`,
    [username, hashGuestToken(token)],
  );

  return result.rows[0];
}

export async function getLeaderboard(limit = 10) {
  const result = await pool.query(
    `SELECT username, highest_score, total_kills, games_played
     FROM players
     ORDER BY highest_score DESC
     LIMIT $1`,
    [limit],
  );

  return result.rows;
}
