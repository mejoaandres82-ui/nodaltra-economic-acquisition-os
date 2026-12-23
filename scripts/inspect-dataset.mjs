#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { detectDelimiter,parseDelimited,rowsToObjects } from "../src/agri/csv.mjs";

const file=process.argv[2];
if (!file) {
  process.stderr.write("Usage: npm run data:inspect -- <path-to-csv>\n");
  process.exit(2);
}
try {
  const text=await readFile(resolve(file),"utf8");
  const delimiter=detectDelimiter(text);
  const {headers,records}=rowsToObjects(parseDelimited(text,delimiter));
  const preview=records.slice(0,5).map(({__rowNumber,...record})=>record);
  process.stdout.write(JSON.stringify({
    file:resolve(file),delimiter:delimiter==="\t"?"TAB":delimiter,
    columns:headers,rowCount:records.length,preview
  },null,2)+"\n");
} catch (error) {
  process.stderr.write("Dataset inspection failed: "+error.message+"\n");
  process.exit(1);
}
