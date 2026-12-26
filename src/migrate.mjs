import "dotenv/config";
import pg from "pg";
import { readFile } from "node:fs/promises";

const schemaFiles = [
  "../sql/agri-saas-schema.sql",
  "../sql/agri-operations-schema.sql",
  "../sql/agri-accounting-connector.sql",
  "../sql/agri-network-schema.sql",
  "../sql/agri-predictive-intelligence.sql",
  "../sql/agri-predictive-field-evidence.sql",
  "../sql/agri-harvest-scenarios.sql"
];
const isProduction = process.env.NODE_ENV === "production";
const migrationUrl = process.env.MIGRATION_DATABASE_URL || (!isProduction ? process.env.DATABASE_URL : "");
if (!migrationUrl) {
  throw new Error(isProduction
    ? "MIGRATION_DATABASE_URL is required in production; runtime DATABASE_URL fallback is disabled."
    : "MIGRATION_DATABASE_URL (or DATABASE_URL for local development/CI) is required to run migrations.");
}

const client = new pg.Client({
  connectionString: migrationUrl,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined
});

let inTransaction = false;
try {
  await client.connect();
  await client.query("BEGIN");
  inTransaction = true;
  for (const schemaPath of schemaFiles) {
    const sql = await readFile(new URL(schemaPath, import.meta.url), "utf8");
    await client.query(sql);
    process.stdout.write("Applied " + schemaPath + "\n");
  }
  await client.query("COMMIT");
  inTransaction = false;
  process.stdout.write("NODALTRA Agro & Livestock schemas applied successfully.\n");
} catch (error) {
  if (inTransaction) await client.query("ROLLBACK").catch(() => {});
  process.stderr.write("Migration failed: " + (error.message || error) + "\n");
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
