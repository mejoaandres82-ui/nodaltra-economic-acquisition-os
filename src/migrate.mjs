import "dotenv/config";
import { readFile } from "node:fs/promises";
import { query, closePool } from "./db.mjs";
try {
  const sql = await readFile(new URL("../sql/schema.sql", import.meta.url), "utf8");
  await query(sql);
  process.stdout.write("Database schema applied.\n");
} catch (error) {
  process.stderr.write(error.message + "\n");
  process.exitCode = 1;
} finally {
  await closePool();
}
