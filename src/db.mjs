import pg from "pg";
import { config } from "./config.mjs";

let pool;
export function configureDatabase(connectionString) {
  if (!connectionString || typeof connectionString !== "string") {
    throw new Error("A PostgreSQL connection string is required.");
  }
  if (config.databaseUrl && config.databaseUrl !== connectionString && pool) {
    throw new Error("The database connection cannot be changed after the pool has initialized.");
  }
  config.databaseUrl = connectionString;
}
export function getPool() {
  if (!config.databaseUrl) throw new Error("DATABASE_URL is not configured.");
  if (!pool) {
    pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 5,
      ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined
    });
    pool.on("error", error => {
      process.stderr.write("[nodaltra-db] idle pool error: " + (error?.message || error) + "\n");
    });
  }
  return pool;
}
export async function query(text, params = []) {
  return getPool().query(text, params);
}
export async function closePool() {
  if (pool) {
    const current = pool;
    pool = undefined;
    await current.end();
  }
}
