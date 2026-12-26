#!/usr/bin/env node
import { readdir } from "node:fs/promises";
import { resolve,relative } from "node:path";
import { spawnSync } from "node:child_process";

const roots=["src","scripts","test","tests","public"];
const files=[];
async function walk(path) {
  let entries;
  try { entries=await readdir(path,{withFileTypes:true}); }
  catch (error) { if (error.code==="ENOENT") return; throw error; }
  for (const entry of entries) {
    const full=resolve(path,entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.isFile()&&(entry.name.endsWith(".mjs") || full===resolve("public/network-app.js") || full===resolve("public/agro-app.js") || full===resolve("public/value-recovery-app.js"))) files.push(full);
  }
}
for (const root of roots) await walk(resolve(root));
let failed=0;
for (const file of files) {
  const result=spawnSync(process.execPath,["--check",file],{encoding:"utf8"});
  if (result.status!==0) {
    failed++;
    process.stderr.write("\n"+relative(process.cwd(),file)+"\n"+(result.stderr||result.stdout));
  }
}
if (failed) {
  process.stderr.write("\nSyntax check failed for "+failed+" of "+files.length+" files.\n");
  process.exit(1);
}
process.stdout.write("Syntax check passed for "+files.length+" JavaScript modules.\n");
