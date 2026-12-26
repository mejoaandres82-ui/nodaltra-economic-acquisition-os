#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRef=process.env.NODALTRA_SUPABASE_PROJECT_REF||"xsiwxnjrfnnlujgfctsn";
const token=String(process.env.SUPABASE_ACCESS_TOKEN||"").trim().replace(/^Bearer\s+/i,"");
const base="https://api.supabase.com/v1";
const migrationPath=resolve("sql/agri-predictive-field-evidence.sql");
const requiredTables=[
  "nodaltra_field_boundaries",
  "nodaltra_field_soil_profiles",
  "nodaltra_satellite_observations",
  "nodaltra_livestock_weight_observations",
  "nodaltra_livestock_feed_events",
  "nodaltra_livestock_census_observations"
];
function rows(payload){
  if(Array.isArray(payload))return payload;
  for(const key of ["result","data","rows","results"]){
    if(Array.isArray(payload?.[key]))return payload[key];
    if(Array.isArray(payload?.[key]?.rows))return payload[key].rows;
  }
  return [];
}
async function query(sql,{readOnly=false}={}){
  const response=await fetch(base+"/projects/"+encodeURIComponent(projectRef)+"/database/query",{
    method:"POST",
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:JSON.stringify({query:sql,...(readOnly?{read_only:true}:{})}),
    signal:AbortSignal.timeout(90000)
  });
  let payload;
  try{payload=await response.json();}catch{throw new Error("Supabase Database API returned non-JSON (HTTP "+response.status+").");}
  if(!response.ok||payload?.success===false){
    const detail=(payload?.errors||[]).map(item=>item.message||item.code).join("; ")||payload?.message||("HTTP "+response.status);
    throw new Error("Supabase Database API: "+detail);
  }
  return payload;
}
function assertSafeProject(row){
  if(!row||row.database_name!=="postgres")throw new Error("Unexpected database returned by Supabase. Migration refused.");
}
async function apply(){
  if(!/^[a-z0-9]{20}$/.test(projectRef))throw new Error("Invalid Supabase project ref.");
  if(!token)throw new Error("SUPABASE_ACCESS_TOKEN is required. Reuse the existing scoped PAT; it is never read from command arguments.");
  const identity=rows(await query("SELECT current_database() AS database_name, current_user AS database_user",{readOnly:true}))[0];
  assertSafeProject(identity);
  const sql=await readFile(migrationPath,"utf8");
  await query("BEGIN;\n"+sql+"\nCOMMIT;");
  const verification=rows(await query(
    "SELECT c.relname AS table_name,c.relrowsecurity AS rls_enabled,c.relforcerowsecurity AS rls_forced,"+
    "has_table_privilege('nodaltra_network_app',format('%I.%I','public',c.relname),'SELECT') AS app_can_select "+
    "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "+
    "WHERE n.nspname='public' AND c.relname IN ("+requiredTables.map(x=>"'"+x+"'").join(",")+") ORDER BY c.relname",
    {readOnly:true}
  ));
  const actual=new Set(verification.map(item=>item.table_name));
  const missing=requiredTables.filter(name=>!actual.has(name));
  const unsafe=verification.filter(item=>item.rls_enabled!==true||item.rls_forced!==true||item.app_can_select!==true);
  if(missing.length||unsafe.length){
    throw new Error("Field evidence migration verification failed. Missing: "+missing.join(", ")+"; unsafe: "+unsafe.map(x=>x.table_name).join(", "));
  }
  process.stdout.write(JSON.stringify({
    status:"applied_and_verified",
    projectRef,
    migration:"agri-predictive-field-evidence.sql",
    tables:verification.map(item=>({name:item.table_name,rls:item.rls_enabled,forceRls:item.rls_forced,applicationRead:item.app_can_select})),
    note:"Additive, idempotent schema only. No client observations or model outputs were inserted."
  },null,2)+"\n");
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  apply().catch(error=>{
    process.stderr.write("Staging field-evidence migration failed: "+error.message.replace(/Bearer\s+\S+/gi,"Bearer [REDACTED]")+"\n");
    process.exitCode=1;
  });
}
