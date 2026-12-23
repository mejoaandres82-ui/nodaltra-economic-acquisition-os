#!/usr/bin/env node
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import pg from "pg";
import { detectDelimiter,parseDelimited,rowsToObjects,parseLocaleNumber } from "../src/agri/csv.mjs";
import { deriveYieldUnitFromProductionUnit } from "../src/agri/predictive/siap-normalization.mjs";

const args={};
const argv=process.argv.slice(2);
for (let i=0;i<argv.length;i++) {
  const item=argv[i];
  if (!item.startsWith("--")) continue;
  const key=item.slice(2);
  const value=argv[i+1] && !argv[i+1].startsWith("--") ? argv[++i] : true;
  args[key]=value;
}
const file=args.file;
const mappingPath=args.mapping;
if (!file||!mappingPath) {
  process.stderr.write("Usage: node scripts/import-siap-csv.mjs --file <csv> --mapping <json>\n");
  process.exit(2);
}
const dryRun=args["dry-run"]===true;
const mapping=JSON.parse(await readFile(resolve(mappingPath),"utf8"));
const fileBytes=await readFile(resolve(file));
const csvText=fileBytes.toString("utf8");
const fileSha=createHash("sha256").update(fileBytes).digest("hex");
const delimiter=mapping.delimiter==="auto"||!mapping.delimiter?detectDelimiter(csvText):mapping.delimiter==="TAB"?"\t":mapping.delimiter;
const {headers,records}=rowsToObjects(parseDelimited(csvText,delimiter));
const sourceCode=String(mapping.sourceCode||"");
const allowedSources=new Set(["SIAP_AGRICULTURA","SIAP_PECUARIO","SIACON"]);
if (!allowedSources.has(sourceCode)) throw new Error("sourceCode must be SIAP_AGRICULTURA, SIAP_PECUARIO or SIACON.");
if (!mapping.sourceUrl||!/^https:\/\//i.test(mapping.sourceUrl)) throw new Error("Official sourceUrl (HTTPS) is required.");
if (!["crop","livestock","animal_product"].includes(mapping.productionKind)) throw new Error("productionKind must be crop, livestock or animal_product.");
if (!mapping.datasetVersion) throw new Error("datasetVersion is required.");
const columns=mapping.columns||{};
const missingRequiredMappings=["referenceYear","commodityName"].filter(field=>!columns[field]||!headers.includes(columns[field]));
const invalidMappings=Object.entries(columns).filter(([field,header])=>header&&!headers.includes(header));
if(!dryRun&&missingRequiredMappings.length){
  throw new Error("Map required fields "+missingRequiredMappings.join(", ")+" to exact CSV headers. Available headers: "+headers.join(" | "));
}
if(!dryRun&&invalidMappings.length){
  throw new Error("Mapped CSV headers not found: "+invalidMappings.map(([field,header])=>field+" -> "+header).join(", ")+". Available headers: "+headers.join(" | "));
}
const get=(row,key)=>columns[key]?row[columns[key]]??"":(mapping.constants?.[key]??"");
if(dryRun){
  const preview=records.slice(0,5).map(row=>Object.fromEntries(
    ["referenceYear","stateName","municipalityName","commodityName","cropCycle","waterModality","productionUnit","yieldValue"]
      .map(field=>[field,columns[field]?row[columns[field]]??null:(mapping.constants?.[field]??null)])
  ));
  process.stdout.write(JSON.stringify({
    dryRun:true,file:resolve(file),fileSha256:fileSha,recordCount:records.length,
    delimiter:delimiter.charCodeAt(0)===9?"TAB":delimiter,headers,
    mappingStatus:mapping.mappingStatus||"UNMARKED",
    missingRequiredMappings,
    invalidMappings:invalidMappings.map(([field,header])=>({field,header})),
    mappedColumns:columns,preview
  },null,2)+String.fromCharCode(10));
  process.exit(0);
}
if(mapping.mappingStatus!=="VERIFIED_AGAINST_OFFICIAL_DICTIONARY"){
  throw new Error("Import blocked: mappingStatus must be VERIFIED_AGAINST_OFFICIAL_DICTIONARY after comparing every header with the official SIAP dictionary. Run --dry-run first; do not guess column names.");
}
const importDatabaseUrl=process.env.SIAP_IMPORT_DATABASE_URL||process.env.DATABASE_URL;
if(!importDatabaseUrl)throw new Error("SIAP_IMPORT_DATABASE_URL (or DATABASE_URL for local import) is required.");
const number=(row,key)=>parseLocaleNumber(get(row,key),{
  decimalSeparator:mapping.decimalSeparator||".",
  thousandsSeparator:mapping.thousandsSeparator??(mapping.decimalSeparator===","?".":",")
});
const sourceFields=["referenceYear","geographyLevel","stateCode","stateName","municipalityCode","municipalityName",
  "commodityCode","commodityName","varietyOrSpecies","productionKind","cropCycle","waterModality","productionUnit","sourceRowNumber"];
const pool=new pg.Pool({connectionString:importDatabaseUrl,ssl:process.env.PGSSL==="true"?{rejectUnauthorized:true}:undefined,max:2});
const client=await pool.connect();
let runId=null,imported=0,skipped=0;
const errors=[];
try {
  await client.query("BEGIN");
  const run=await client.query(
    "INSERT INTO source_import_runs(tenant_id,source_code,source_url,dataset_name,geography,period,file_sha256,record_count,status,started_at) "+
    "VALUES(NULL,$1,$2,$3,$4,$5,$6,$7,'running',now()) RETURNING id",
    [sourceCode,mapping.sourceUrl,mapping.datasetVersion,mapping.geography||null,mapping.period||null,fileSha,records.length]
  );
  runId=run.rows[0].id;
  for (const [rowIndex,row] of records.entries()) {
    try {
      const referenceYear=Number(get(row,"referenceYear"));
      if (!Number.isInteger(referenceYear)||referenceYear<1980||referenceYear>2100) throw new Error("referenceYear invalid.");
      const commodityName=String(get(row,"commodityName")).trim();
      if (!commodityName) throw new Error("commodityName missing.");
      const geographyLevel=String(get(row,"geographyLevel")||mapping.constants?.geographyLevel||"municipality");
      if (!["national","state","municipality"].includes(geographyLevel)) throw new Error("geographyLevel invalid.");
      const productionKind=mapping.productionKind;
      const fields={
        referenceYear,geographyLevel,commodityName,productionKind,
        stateCode:String(get(row,"stateCode")).trim()||null,
        stateName:String(get(row,"stateName")).trim()||null,
        municipalityCode:String(get(row,"municipalityCode")).trim()||null,
        municipalityName:String(get(row,"municipalityName")).trim()||null,
        commodityCode:String(get(row,"commodityCode")).trim()||null,
        varietyOrSpecies:String(get(row,"varietyOrSpecies")).trim()||null,
        cropCycle:String(get(row,"cropCycle")).trim()||null,
        waterModality:String(get(row,"waterModality")).trim()||null,
        productionUnit:String(get(row,"productionUnit")).trim()||null,
        sourceRowNumber:String(get(row,"sourceRowNumber")).trim()||String(row.__rowNumber??rowIndex+2)
      };
      const rowKey=createHash("sha256").update(sourceFields.map(k=>String(fields[k]??"")).join("|")).digest("hex");
      const values=[
        sourceCode,mapping.datasetVersion,referenceYear,geographyLevel,
        fields.stateCode,fields.stateName,fields.municipalityCode,fields.municipalityName,
        fields.commodityCode,fields.commodityName,fields.varietyOrSpecies,fields.productionKind,
        fields.cropCycle,fields.waterModality,
        number(row,"plantedAreaHa"),number(row,"harvestedAreaHa"),number(row,"damagedAreaHa"),
        number(row,"yieldValue"),
        get(row,"yieldUnit")||(
          mapping.deriveYieldUnitFromProductionUnit
            ?deriveYieldUnitFromProductionUnit(get(row,"productionUnit"))
            :null
        ),
        number(row,"productionVolume"),
        get(row,"productionUnit")||null,number(row,"producerPriceMxn"),number(row,"productionValueMxn"),
        number(row,"headcount"),number(row,"slaughterCount"),
        JSON.stringify(row),mapping.sourceUrl,fileSha,rowKey
      ];
      await client.query(
        "INSERT INTO official_production_statistics(tenant_id,source_code,dataset_version,reference_year,geography_level,state_code,state_name,municipality_code,municipality_name,commodity_code,commodity_name,variety_or_species,production_kind,crop_cycle,water_modality,planted_area_ha,harvested_area_ha,damaged_area_ha,yield_value,yield_unit,production_volume,production_unit,producer_price_mxn,production_value_mxn,headcount,slaughter_count,raw_payload,source_url,source_file_sha256,row_key) "+
        "VALUES(NULL,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26::jsonb,$27,$28,$29) "+
        "ON CONFLICT(source_code,reference_year,row_key) DO UPDATE SET dataset_version=EXCLUDED.dataset_version,state_name=EXCLUDED.state_name,municipality_name=EXCLUDED.municipality_name,planted_area_ha=EXCLUDED.planted_area_ha,harvested_area_ha=EXCLUDED.harvested_area_ha,damaged_area_ha=EXCLUDED.damaged_area_ha,yield_value=EXCLUDED.yield_value,yield_unit=EXCLUDED.yield_unit,production_volume=EXCLUDED.production_volume,production_unit=EXCLUDED.production_unit,producer_price_mxn=EXCLUDED.producer_price_mxn,production_value_mxn=EXCLUDED.production_value_mxn,headcount=EXCLUDED.headcount,slaughter_count=EXCLUDED.slaughter_count,raw_payload=EXCLUDED.raw_payload,source_file_sha256=EXCLUDED.source_file_sha256,imported_at=now()",
        values
      );
      imported++;
    } catch (error) {
      skipped++;
      if (errors.length<10) errors.push({row:row.__rowNumber??rowIndex+2,error:error.message});
    }
  }
  const status=skipped===0?"completed":imported===0?"failed":"partial";
  await client.query(
    "UPDATE source_import_runs SET imported_count=$1,skipped_count=$2,status=$3,error_summary=$4,completed_at=now() WHERE id=$5",
    [imported,skipped,status,errors.length?JSON.stringify(errors):null,runId]
  );
  await client.query("COMMIT");
  process.stdout.write(JSON.stringify({runId,sourceCode,records:records.length,imported,skipped,status,fileSha256:fileSha,errors},null,2)+"\n");
  if (imported===0) process.exitCode=1;
} catch (error) {
  await client.query("ROLLBACK").catch(()=>{});
  if (runId) await client.query(
    "INSERT INTO source_import_runs(tenant_id,source_code,source_url,dataset_name,file_sha256,record_count,status,error_summary,completed_at) VALUES(NULL,$1,$2,$3,$4,$5,'failed',$6,now())",
    [sourceCode||"SIACON",mapping.sourceUrl||"https://nube.agricultura.gob.mx",mapping.datasetVersion||"unknown",fileSha,records.length,error.message]
  ).catch(()=>{});
  process.stderr.write("SIAP import failed: "+error.message+"\n");
  process.exitCode=1;
} finally {
  client.release();
  await pool.end();
}
