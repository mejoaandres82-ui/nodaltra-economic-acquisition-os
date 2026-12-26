#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { detectDelimiter, parseDelimited, rowsToObjects, parseLocaleNumber } from "../src/agri/csv.mjs";

const args={};
for(let i=0;i<process.argv.length-2;i++){
  const value=process.argv[i];
  if(!value.startsWith("--"))continue;
  const key=value.slice(2);
  const next=process.argv[i+1];
  args[key]=next&&!next.startsWith("--")?(i++,next):true;
}
const file=args.file, mappingPath=args.mapping;
const dryRun=args["dry-run"]===true, write=args.write===true;
const projectRef=String(args["project-ref"]||process.env.NODALTRA_SUPABASE_PROJECT_REF||"xsiwxnjrfnnlujgfctsn");
const manifestPath=args.manifest?resolve(args.manifest):null;
const expectedYear=args["expected-year"]===undefined?null:Number(args["expected-year"]);
const batchSize=Math.max(5,Math.min(40,Number(args["batch-size"]||20)));
if(!file||!mappingPath||(!dryRun&&!write)){
  process.stderr.write("Usage: node scripts/import-siap-via-supabase-api.mjs --file <csv> --mapping <json> --manifest <manifest.json> --dry-run | --write [--expected-year 2025]\n");
  process.exit(2);
}
if(dryRun&&write)throw new Error("Choose either --dry-run or --write.");
if(!/^[a-z0-9]{20}$/.test(projectRef))throw new Error("Invalid Supabase project ref.");
const token=String(process.env.SUPABASE_ACCESS_TOKEN||"").trim().replace(/^Bearer\s+/i,"");
if(write&&!token)throw new Error("SUPABASE_ACCESS_TOKEN is required for --write. The token is never read from command arguments.");
const mapping=JSON.parse(await readFile(resolve(mappingPath),"utf8"));
const bytes=await readFile(resolve(file));
const csvText=bytes.toString("utf8");
const fileSha=createHash("sha256").update(bytes).digest("hex");
const delimiter=mapping.delimiter==="auto"||!mapping.delimiter?detectDelimiter(csvText):mapping.delimiter==="TAB"?"\t":mapping.delimiter;
const {headers,records}=rowsToObjects(parseDelimited(csvText,delimiter));
const sourceCode=String(mapping.sourceCode||"");
const allowedSources=new Set(["SIAP_AGRICULTURA","SIAP_PECUARIO"]);
if(!allowedSources.has(sourceCode))throw new Error("sourceCode must be SIAP_AGRICULTURA or SIAP_PECUARIO.");
if(sourceCode==="SIAP_AGRICULTURA"&&mapping.productionKind!=="crop")throw new Error("SIAP_AGRICULTURA requires productionKind=crop.");
if(sourceCode==="SIAP_PECUARIO"&&!["livestock","animal_product"].includes(mapping.productionKind))throw new Error("SIAP_PECUARIO requires productionKind=livestock or animal_product.");
if(!mapping.sourceUrl||!/^https:\/\//i.test(mapping.sourceUrl))throw new Error("An official HTTPS sourceUrl is required.");
if(!mapping.datasetVersion)throw new Error("datasetVersion is required.");
if(!mapping.columns?.referenceYear||!mapping.columns?.commodityName)throw new Error("Map referenceYear and commodityName to exact CSV headers.");
for(const [field,header] of Object.entries(mapping.columns||{})){
  if(header&&!headers.includes(header))throw new Error("Mapped header for "+field+" does not exist: "+header+". Available: "+headers.join(" | "));
}
if(write){
  if(mapping.dictionaryVerified!==true)throw new Error("Import blocked: the operator has not verified the official SIAP dictionary.");
  if(!mapping.dictionarySha256||!mapping.dictionaryVerifiedAt||!mapping.dictionaryVerifiedBy){
    throw new Error("Import blocked: dictionary hash, verification timestamp and reviewer attribution are required.");
  }
  if(!manifestPath)throw new Error("--manifest is required for a real import.");
  const manifest=JSON.parse(await readFile(manifestPath,"utf8"));
  if(mapping.dictionarySha256!==manifest.dictionary?.sha256){
    throw new Error("The mapping's dictionary SHA-256 does not match the downloaded official XLSX in the SIAP manifest.");
  }
}
const get=(row,key)=>mapping.columns?.[key]?row[mapping.columns[key]]??"":(mapping.constants?.[key]??"");
const number=(row,key)=>{
  const raw=get(row,key);
  if(raw===null||raw===undefined||String(raw).trim()==="")return null;
  const value=parseLocaleNumber(raw,{
    decimalSeparator:mapping.decimalSeparator||".",
    thousandsSeparator:mapping.thousandsSeparator??(mapping.decimalSeparator===","?".":",")
  });
  if(value===null||!Number.isFinite(value))throw new Error(key+" is not a valid numeric value.");
  return value;
};
const clean=(value)=>String(value??"").trim()||null;
const fieldsFor=row=>({
  referenceYear:Number(get(row,"referenceYear")),
  geographyLevel:String(get(row,"geographyLevel")||mapping.constants?.geographyLevel||"municipality"),
  stateCode:clean(get(row,"stateCode")),stateName:clean(get(row,"stateName")),
  municipalityCode:clean(get(row,"municipalityCode")),municipalityName:clean(get(row,"municipalityName")),
  commodityCode:clean(get(row,"commodityCode")),commodityName:String(get(row,"commodityName")||"").trim(),
  varietyOrSpecies:clean(get(row,"varietyOrSpecies")),
  productionKind:String(get(row,"productionKind")||(mapping.columns?.productionKind?"":mapping.productionKind)),cropCycle:clean(get(row,"cropCycle")),waterModality:clean(get(row,"waterModality"))
});
const numericFields=["plantedAreaHa","harvestedAreaHa","damagedAreaHa","yieldValue","productionVolume","producerPriceMxn","productionValueMxn","headcount","slaughterCount"];
const sourceFields=["referenceYear","geographyLevel","stateCode","stateName","municipalityCode","municipalityName","commodityCode","commodityName","varietyOrSpecies","productionKind","cropCycle","waterModality"];
const supportedYieldUnits=new Set(["kg/ha","kgha-1","kgha^-1","kghectarea","t/ha","ton/ha","ton/ha-1","tha-1","t/ha-1","toneladas/ha","toneladas/hectarea"]);
const normalized=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const errors=[], prepared=[], years=new Set(), cohorts=new Set(), municipalities=new Set();
for(const row of records){
  try{
    const f=fieldsFor(row);
    if(!Number.isInteger(f.referenceYear)||f.referenceYear<1980||f.referenceYear>2100)throw new Error("referenceYear invalid.");
    if(expectedYear!==null&&f.referenceYear!==expectedYear)throw new Error("Record reference year does not match file/year "+expectedYear+".");
    if(!f.commodityName)throw new Error("commodityName missing.");
    if(sourceCode==="SIAP_AGRICULTURA"&&f.productionKind!=="crop")throw new Error("Agricultural SIAP rows must map productionKind=crop.");
    if(sourceCode==="SIAP_PECUARIO"&&!["livestock","animal_product"].includes(f.productionKind))throw new Error("Pecuario productionKind must be livestock or animal_product.");
    if(!["national","state","municipality"].includes(f.geographyLevel))throw new Error("geographyLevel invalid.");
    if(!f.stateName||normalized(f.stateName)!=="queretaro")continue;
    const values={};
    for(const field of numericFields)values[field]=number(row,field);
    const yieldUnit=clean(get(row,"yieldUnit"));
    const rowKey=createHash("sha256").update(sourceFields.map(key=>String(f[key]??"")).join("|")).digest("hex");
    const sourceUrl=String(mapping.sourceUrlTemplate||mapping.sourceUrl).replaceAll("{year}",String(f.referenceYear)).replace(/([?&]ANIO=)\d{4}/,"$1"+f.referenceYear);
    prepared.push({f,values,yieldUnit,raw:row,rowKey,sourceUrl});
    years.add(f.referenceYear);
    if(f.geographyLevel==="municipality"&&f.municipalityName)municipalities.add(normalized(f.municipalityName));
    if(f.geographyLevel==="municipality"&&f.commodityCode&&f.varietyOrSpecies&&f.cropCycle&&f.waterModality&&values.yieldValue!==null&&supportedYieldUnits.has(normalized(yieldUnit).replace(/\s+/g,""))){
      cohorts.add([f.commodityCode,f.varietyOrSpecies,f.cropCycle,f.waterModality].map(normalized).join("|"));
    }
  }catch(error){
    if(errors.length<50)errors.push({row:row.__rowNumber,error:error.message});
  }
}
if(!prepared.length)throw new Error("No Querétaro records could be prepared from the selected CSV.");
if(expectedYear!==null&&[...years].some(year=>year!==expectedYear))throw new Error("CSV has mixed reference years; import one annual file at a time.");
const summary={
  status:errors.length?"rejected":"ready_for_review",
  mode:dryRun?"dry_run":"write",
  databaseWrites:false,
  projectRef,
  sourceCode,
  datasetVersion:mapping.datasetVersion,
  sourceFile:file,
  sourceFileSha256:fileSha,
  dictionarySha256:mapping.dictionarySha256||null,
  records:records.length,
  queretaroRecords:prepared.length,
  invalidRows:errors.length,
  referenceYears:[...years].sort((a,b)=>a-b),
  queretaroMunicipalityCount:municipalities.size,
  predictiveReadyRows:prepared.filter(item=>{
    const unit=normalized(item.yieldUnit).replace(/\s+/g,"");
    return sourceCode==="SIAP_AGRICULTURA"&&item.f.geographyLevel==="municipality"&&item.f.commodityCode&&item.f.varietyOrSpecies&&item.f.cropCycle&&item.f.waterModality&&item.values.yieldValue>0&&supportedYieldUnits.has(unit);
  }).length,
  distinctCohorts:cohorts.size,
  rowErrors:errors
};
if(errors.length){
  process.stdout.write(JSON.stringify(summary,null,2)+"\n");
  process.exitCode=1;
}else if(dryRun){
  summary.databaseWrites=false;
  process.stdout.write(JSON.stringify(summary,null,2)+"\n");
}else{
  const sqlString=value=>"'"+String(value).replaceAll("'","''")+"'";
  const sqlValue=value=>value===null||value===undefined?"NULL":typeof value==="number"?(Number.isFinite(value)?String(value):"NULL"):sqlString(value);
  const sqlJson=value=>sqlString(JSON.stringify(value))+"::jsonb";
  async function query(sql,{readOnly=false}={}){
    const response=await fetch("https://api.supabase.com/v1/projects/"+projectRef+"/database/query",{
      method:"POST",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({query:sql,...(readOnly?{read_only:true}:{})}),
      signal:AbortSignal.timeout(60000)
    });
    let payload;
    try{payload=await response.json();}catch{throw new Error("Supabase Database API returned non-JSON (HTTP "+response.status+").");}
    if(!response.ok||payload?.success===false){
      const detail=(payload?.errors||[]).map(item=>item.message||item.code).join("; ")||payload?.message||("HTTP "+response.status);
      throw new Error("Supabase Database API: "+detail);
    }
    return payload;
  }
  const resultRows=payload=>{
    if(Array.isArray(payload))return payload;
    for(const item of [payload?.result,payload?.data,payload?.rows,payload?.results]){
      if(Array.isArray(item))return item;
      if(Array.isArray(item?.rows))return item.rows;
    }
    return [];
  };
  await query("SELECT current_database() AS database_name",{readOnly:true});
  const now=new Date().toISOString();
  const importRun=resultRows(await query(
    "INSERT INTO source_import_runs(tenant_id,source_code,source_url,dataset_name,geography,period,file_sha256,record_count,status,started_at) "+
    "VALUES(NULL,"+sqlString(sourceCode)+","+sqlString(mapping.sourceUrl)+","+sqlString(mapping.datasetVersion)+",'municipality',"+
    sqlString([...years].join(","))+","+sqlString(fileSha)+","+records.length+",'running',now()) RETURNING id"
  ))[0];
  if(!importRun?.id)throw new Error("Could not create source_import_runs audit record.");
  let imported=0,skipped=Math.max(0,records.length-prepared.length),lastError=null;
  const columnsSql="tenant_id,source_code,dataset_version,reference_year,geography_level,state_code,state_name,municipality_code,municipality_name,commodity_code,commodity_name,variety_or_species,production_kind,crop_cycle,water_modality,planted_area_ha,harvested_area_ha,damaged_area_ha,yield_value,yield_unit,production_volume,production_unit,producer_price_mxn,production_value_mxn,headcount,slaughter_count,raw_payload,source_url,source_file_sha256,row_key";
  try{
    for(let offset=0;offset<prepared.length;offset+=batchSize){
      const batch=prepared.slice(offset,offset+batchSize);
      const tuples=batch.map(item=>{
        const f=item.f,v=item.values;
        const values=[
          "NULL",sqlString(sourceCode),sqlString(mapping.datasetVersion),String(f.referenceYear),sqlString(f.geographyLevel),
          sqlValue(f.stateCode),sqlValue(f.stateName),sqlValue(f.municipalityCode),sqlValue(f.municipalityName),
          sqlValue(f.commodityCode),sqlString(f.commodityName),sqlValue(f.varietyOrSpecies),sqlString(f.productionKind),
          sqlValue(f.cropCycle),sqlValue(f.waterModality),
          sqlValue(v.plantedAreaHa),sqlValue(v.harvestedAreaHa),sqlValue(v.damagedAreaHa),sqlValue(v.yieldValue),
          sqlValue(item.yieldUnit),sqlValue(v.productionVolume),sqlValue(get(item.raw,"productionUnit")||null),
          sqlValue(v.producerPriceMxn),sqlValue(v.productionValueMxn),sqlValue(v.headcount),sqlValue(v.slaughterCount),
          sqlJson(item.raw),sqlString(item.sourceUrl),sqlString(fileSha),sqlString(item.rowKey)
        ];
        return "("+values.join(",")+")";
      });
      const statement="INSERT INTO official_production_statistics("+columnsSql+") VALUES "+tuples.join(",")+
        " ON CONFLICT(source_code,reference_year,row_key) DO UPDATE SET "+
        "dataset_version=EXCLUDED.dataset_version,state_name=EXCLUDED.state_name,municipality_name=EXCLUDED.municipality_name,"+
        "planted_area_ha=EXCLUDED.planted_area_ha,harvested_area_ha=EXCLUDED.harvested_area_ha,damaged_area_ha=EXCLUDED.damaged_area_ha,"+
        "yield_value=EXCLUDED.yield_value,yield_unit=EXCLUDED.yield_unit,production_volume=EXCLUDED.production_volume,"+
        "production_unit=EXCLUDED.production_unit,producer_price_mxn=EXCLUDED.producer_price_mxn,"+
        "production_value_mxn=EXCLUDED.production_value_mxn,headcount=EXCLUDED.headcount,slaughter_count=EXCLUDED.slaughter_count,"+
        "raw_payload=EXCLUDED.raw_payload,source_file_sha256=EXCLUDED.source_file_sha256,imported_at=now() RETURNING id";
      const inserted=resultRows(await query(statement)).length;
      imported+=inserted;
    }
    const status="completed";
    await query("UPDATE source_import_runs SET imported_count="+imported+",skipped_count="+skipped+",status="+sqlString(status)+",completed_at=now() WHERE id="+sqlString(importRun.id));
    summary.databaseWrites=true;
    summary.importRunId=importRun.id;
    summary.importedRows=imported;
    summary.status=status;
    process.stdout.write(JSON.stringify(summary,null,2)+"\n");
  }catch(error){
    lastError=error;
    await query("UPDATE source_import_runs SET imported_count="+imported+",skipped_count="+skipped+",status='partial',error_summary="+sqlString(error.message.slice(0,2000))+",completed_at=now() WHERE id="+sqlString(importRun.id)).catch(()=>{});
    throw new Error("Import stopped after "+imported+" persisted rows. Rerun the same file safely; upserts are idempotent. "+error.message);
  }
}
