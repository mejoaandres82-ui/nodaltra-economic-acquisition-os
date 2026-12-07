import pg from "pg";
import { config } from "./config.mjs";

let pool;
export function getPool() {
  if (!config.databaseUrl) throw new Error("DATABASE_URL is not configured.");
  if (!pool) pool = new pg.Pool({ connectionString: config.databaseUrl, max: 5, ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined });
  return pool;
}
export async function query(text, params = []) {
  return getPool().query(text, params);
}
export async function closePool() {
  if (pool) await pool.end();
}
