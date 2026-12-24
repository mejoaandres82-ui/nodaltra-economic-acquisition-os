import pg from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import { config } from "./config.mjs";

let pool;
const requestDatabase = new AsyncLocalStorage();

function scopedPool(client) {
  const query = client.query.bind(client);
  return {
    query,
    async connect() {
      return {
        query,
        release() {
          // The request-scoped pg.Client is cleaned up by the Worker invocation.
        }
      };
    }
  };
}

export function withDatabaseClient(client, callback) {
  return requestDatabase.run(scopedPool(client), callback);
}

export async function withRequestDatabase(connectionString, callback) {
  if (!connectionString || typeof connectionString !== "string") {
    throw new Error("A PostgreSQL connection string is required.");
  }
  const client = new pg.Client({
    connectionString,
    ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined
  });
  await client.connect();
  // Workers automatically clean up request-scoped client sockets at invocation end.
  return withDatabaseClient(client, callback);
}

export function getPool() {
  const requestScoped = requestDatabase.getStore();
  if (requestScoped) return requestScoped;
  if (!config.databaseUrl) throw new Error("DATABASE_URL is not configured.");
  if (!pool) {
    pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 5,
      ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined
    });
    pool.on("error", error => {
      process.stderr.write("[nodaltra-db] idle pool error: " + (error?.message || error) + "\\n");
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
