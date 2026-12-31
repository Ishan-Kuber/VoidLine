import { pool } from "./pool.ts";

export interface Player {
  id: string;
  username: string;
  highest_score: number;
  total_kills: number;
  total_deaths: number;
  games_played: number;
}

export async function findPlayer(username: string) {
  const result = await pool.query<Player>(
    `SELECT id, username, highest_score,
            total_kills, total_deaths, games_played
     FROM players
     WHERE username = $1`,
    [username],
  );

  return result.rows[0] ?? null;
}

export async function createPlayer(username: string) {
  const result = await pool.query<Player>(
    `INSERT INTO players (username)
     VALUES ($1)
     RETURNING id, username, highest_score,
               total_kills, total_deaths, games_played`,
    [username],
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
