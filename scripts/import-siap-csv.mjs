#!/usr/bin/env node
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import pg from "pg";
import { detectDelimiter,parseDelimited,rowsToObjects,parseLocaleNumber } from "../src/agri/csv.mjs";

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
const dryRun=args["dry-run"]===true;
if (!file||!mappingPath) {
  process.stderr.write("Usage: node scripts/import-siap-csv.mjs --file <csv> --mapping <json>\n");
  process.exit(2);
}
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
for (const field of ["referenceYear","commodityName"]) {
  const header=columns[field];
  const constant=mapping.constants?.[field];
  if ((header&&!headers.includes(header))||(!header&&(constant===undefined||constant===null||constant===""))) {
    throw new Error("Map "+field+" to an exact CSV header or an explicit mapping constant. Available headers: "+headers.join(" | "));
  }
}
for (const [field,header] of Object.entries(columns)) {
  if (header && !headers.includes(header)) {
    throw new Error("Mapped "+field+" header \""+header+"\" was not found. Available headers: "+headers.join(" | "));
  }
}
if (!dryRun && sourceCode==="SIAP_AGRICULTURA" && mapping.dictionaryVerified!==true) {
  throw new Error("SIAP agricultural import blocked: compare every mapped header and unit against the official XLSX dictionary, then set dictionaryVerified=true in the mapping file.");
}
if (!dryRun && !process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for a real import.");
const get=(row,key)=>columns[key]?row[columns[key]]??"":(mapping.constants?.[key]??"");
const number=(row,key)=>parseLocaleNumber(get(row,key),{
  decimalSeparator:mapping.decimalSeparator||".",
  thousandsSeparator:mapping.thousandsSeparator??(mapping.decimalSeparator===","?".":",")
});
const sourceFields=["referenceYear","geographyLevel","stateCode","stateName","municipalityCode","municipalityName",
  "commodityCode","commodityName","varietyOrSpecies","productionKind","cropCycle","waterModality"];
if (dryRun) {
  const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const municipalities=JSON.parse(await readFile(new URL("../config/queretaro-municipalities.json",import.meta.url),"utf8"));
  const municipalityKey=value=>normalize(value).replace(/[^a-z0-9]/g,"");
  const expectedMunicipalities=municipalities.map(item=>item.municipality);
  const expectedKeys=new Map(expectedMunicipalities.map(name=>[municipalityKey(name),name]));
  const observedMunicipalityKeys=new Set();
  const supportedYieldUnits=new Set([
    "kg/ha","kgha-1","kgha^-1","kghectarea","t/ha","ton/ha","ton/ha-1",
    "tha-1","t/ha-1","toneladas/ha","toneladas/hectarea"
  ]);
  const predictiveDimensions=["stateName","municipalityName","commodityCode","varietyOrSpecies","cropCycle","waterModality"];
  const missingPredictiveMappings=predictiveDimensions.filter(field=>!columns[field]&&!mapping.constants?.[field]);
  const numericFields=["plantedAreaHa","harvestedAreaHa","damagedAreaHa","yieldValue",
    "productionVolume","producerPriceMxn","productionValueMxn","headcount","slaughterCount"];
  const rowErrors=[];
  const years=new Set();
  const cohorts=new Set();
  const units=new Set();
  let validRows=0,municipalityRows=0,queretaroRows=0,predictiveReadyRows=0;
  for (const row of records) {
    try {
      const year=Number(get(row,"referenceYear"));
      if (!Number.isInteger(year)||year<1980||year>2100) throw new Error("referenceYear invalid.");
      if (!String(get(row,"commodityName")||"").trim()) throw new Error("commodityName missing.");
      for (const field of numericFields) {
        if (get(row,field)!=="") {
          const value=number(row,field);
          if (value===null) throw new Error(field+" is not a valid number.");
        }
      }
      validRows++;
      years.add(year);
      const geography=normalize(get(row,"geographyLevel")||mapping.constants?.geographyLevel||"municipality");
      const state=normalize(get(row,"stateName"));
      if (geography==="municipality") {
        municipalityRows++;
        if (state==="queretaro") {
          queretaroRows++;
          const key=municipalityKey(get(row,"municipalityName"));
          if (expectedKeys.has(key)) observedMunicipalityKeys.add(key);
        }
      }
      const yieldValue=get(row,"yieldValue")===""?null:number(row,"yieldValue");
      const yieldUnit=normalize(get(row,"yieldUnit")).replace(/\s+/g,"");
      if (yieldUnit) units.add(String(get(row,"yieldUnit")).trim());
      const cohortValues=predictiveDimensions.map(field=>String(get(row,field)||"").trim());
      if (sourceCode==="SIAP_AGRICULTURA" && mapping.productionKind==="crop" &&
          geography==="municipality" && state==="queretaro" &&
          cohortValues.every(Boolean) && yieldValue!==null && yieldValue>0 && supportedYieldUnits.has(yieldUnit)) {
        predictiveReadyRows++;
        cohorts.add(cohortValues.join("|"));
      }
    } catch (error) {
      if (rowErrors.length<20) rowErrors.push({row:row.__rowNumber,error:error.message});
    }
  }
  const warnings=[];
  if (sourceCode==="SIAP_AGRICULTURA" && mapping.productionKind==="crop" && missingPredictiveMappings.length) {
    warnings.push("Faltan dimensiones para cohortes predictivas exactas; los registros podrán importarse como estadística histórica, pero no serán seleccionables por el modelo: "+missingPredictiveMappings.join(", ")+".");
  }
  if (sourceCode==="SIAP_AGRICULTURA" && mapping.dictionaryVerified!==true) {
    warnings.push("El diccionario XLSX oficial todavía no está marcado como verificado. La importación real permanecerá bloqueada.");
  }
  if (sourceCode==="SIAP_AGRICULTURA" && mapping.productionKind==="crop" && predictiveReadyRows===0) {
    warnings.push("No hay filas que cumplan todas las dimensiones de una cohorte predictiva SIAP: municipio, clave de cultivo, variedad, ciclo, modalidad y rendimiento con unidad compatible.");
  }
  if (queretaroRows>0 && observedMunicipalityKeys.size<expectedMunicipalities.length) {
    warnings.push("No aparecen todos los 18 municipios en este archivo. La ausencia de filas no demuestra ausencia de producción; revisa cobertura y claves antes de importar.");
  }
  if (years.size>1) {
    warnings.push("El CSV contiene varios años de referencia. Comprueba que la edición y el periodo del archivo corresponden al mapeo anual.");
  }
  const result={
    dryRun:true,
    status:rowErrors.length?"rejected":"ready_for_manual_review",
    databaseWrites:false,
    sourceCode,
    datasetVersion:mapping.datasetVersion,
    productionKind:mapping.productionKind,
    fileSha256:fileSha,
    delimiter:delimiter==="\t"?"TAB":delimiter,
    headers,
    recordCount:records.length,
    validRows,
    invalidRows:records.length-validRows,
    municipalityRows,
    queretaroMunicipalityRows:queretaroRows,
    queretaroMunicipalitiesPresent:[...observedMunicipalityKeys].map(key=>expectedKeys.get(key)).sort(),
    queretaroMunicipalitiesMissing:expectedMunicipalities.filter(name=>!observedMunicipalityKeys.has(municipalityKey(name))).sort(),
    queretaroMunicipalityCoverageCount:observedMunicipalityKeys.size,
    queretaroMunicipalityCoverageExpected:expectedMunicipalities.length,
    queretaroMunicipalityCoveragePct:Number((observedMunicipalityKeys.size/expectedMunicipalities.length*100).toFixed(1)),
    distinctReferenceYears:[...years].sort((a,b)=>a-b),
    observedYieldUnits:[...units].sort(),
    predictiveReadyRows,
    distinctPredictiveCohorts:cohorts.size,
    missingPredictiveMappings,
    dictionaryVerified:mapping.dictionaryVerified===true,
    warnings,
    errors:rowErrors
  };
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
  if (rowErrors.length) process.exitCode=1;
} else {
  const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSL==="true"?{rejectUnauthorized:true}:undefined,max:2});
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
  for (const row of records) {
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
        waterModality:String(get(row,"waterModality")).trim()||null
      };
      const rowKey=createHash("sha256").update(sourceFields.map(k=>String(fields[k]??"")).join("|")).digest("hex");
      const values=[
        sourceCode,mapping.datasetVersion,referenceYear,geographyLevel,
        fields.stateCode,fields.stateName,fields.municipalityCode,fields.municipalityName,
        fields.commodityCode,fields.commodityName,fields.varietyOrSpecies,fields.productionKind,
        fields.cropCycle,fields.waterModality,
        number(row,"plantedAreaHa"),number(row,"harvestedAreaHa"),number(row,"damagedAreaHa"),
        number(row,"yieldValue"),get(row,"yieldUnit")||null,number(row,"productionVolume"),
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
      if (errors.length<10) errors.push({row:row.__rowNumber,error:error.message});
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

}
