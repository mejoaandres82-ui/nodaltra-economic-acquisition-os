import "dotenv/config";
import { readFile } from "node:fs/promises";
import { query, closePool } from "../db.mjs";

function parseCsv(source) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const input = source.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ""));
    if (row.some((value) => value.trim() !== "")) rows.push(row);
  }
  if (!rows.length) return [];
  const headers = rows.shift().map((value) => value.trim());
  return rows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

const csv = await readFile(new URL("../../commerce/data/supplier-prospects.csv", import.meta.url), "utf8");
const prospects = parseCsv(csv);
let inserted = 0;
let skipped = 0;
try {
  for (const prospect of prospects) {
    const { rows: existing } = await query(
      "SELECT id FROM commerce_suppliers WHERE lower(business_name)=lower($1) LIMIT 1",
      [prospect.name]
    );
    if (existing[0]) {
      skipped += 1;
      continue;
    }
    await query(
      "INSERT INTO commerce_suppliers " +
      "(business_name,website,category,public_phone,address,source,source_url,source_checked_at,public_claims,qualification_status,next_action,notes) " +
      "VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,'research_only',$10,$11)",
      [
        prospect.name,
        prospect.website || null,
        prospect.category,
        prospect.public_phone || null,
        prospect.address || null,
        prospect.source,
        prospect.website || null,
        prospect.checked_at || null,
        prospect.public_claims,
        prospect.next_action,
        "Imported from sourced prospect CSV. Research-only record; not an approved supplier."
      ]
    );
    inserted += 1;
  }
  process.stdout.write("Supplier prospects imported: " + inserted + "; already present: " + skipped + ".\n");
} catch (error) {
  process.stderr.write(error.message + "\n");
  process.exitCode = 1;
} finally {
  await closePool();
}
