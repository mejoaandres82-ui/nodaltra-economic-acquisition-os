import "dotenv/config";
import pg from "pg";
import { readFile } from "node:fs/promises";

const schemaFiles = [
  "../sql/agri-saas-schema.sql",
  "../sql/agri-operations-schema.sql"
];
const migrationUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!migrationUrl) {
  throw new Error("MIGRATION_DATABASE_URL (or DATABASE_URL for local CI) is required to run migrations.");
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
