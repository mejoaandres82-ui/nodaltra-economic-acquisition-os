import "dotenv/config";
import { readFile } from "node:fs/promises";
import { query, closePool } from "./db.mjs";
try {
  for (const path of ["../sql/schema.sql", "../sql/commerce-schema.sql"]) {
    const sql = await readFile(new URL(path, import.meta.url), "utf8");
    await query(sql);
    process.stdout.write("Applied " + path + "\n");
  }
  process.stdout.write("Database schemas applied.\n");
} catch (error) {
  process.stderr.write(error.message + "\n");
  process.exitCode = 1;
} finally {
  await closePool();
}
