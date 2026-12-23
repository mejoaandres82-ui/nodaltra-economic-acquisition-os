import "dotenv/config";
import { readFile } from "node:fs/promises";
import { getPool, closePool } from "./db.mjs";

const schemaFiles = [
  "../sql/agri-saas-schema.sql",
  "../sql/agri-operations-schema.sql"
];
let client;
try {
  client=await getPool().connect();
  await client.query("BEGIN");
  for (const schemaPath of schemaFiles) {
    const sql=await readFile(new URL(schemaPath,import.meta.url),"utf8");
    await client.query(sql);
    process.stdout.write("Applied "+schemaPath+"\n");
  }
  await client.query("COMMIT");
  process.stdout.write("NODALTRA Agro & Livestock schemas applied successfully.\n");
} catch (error) {
  if (client) await client.query("ROLLBACK").catch(()=>{});
  process.stderr.write("Migration failed: "+(error.message||error)+"\n");
  process.exitCode=1;
} finally {
  if (client) client.release();
  await closePool();
}
