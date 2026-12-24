import { fetchNasaPowerDaily } from "./nasa-power.mjs";

const CACHE_DAYS = 30;
const cacheExpiresAt = () => new Date(Date.now()+CACHE_DAYS*86400000);
const isoDate = date => date.toISOString().slice(0,10);

export function getClimateWindow({now=new Date(),years=30}={}) {
  const end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),0));
  const start=new Date(end);
  start.setUTCFullYear(start.getUTCFullYear()-years);
  return {startDate:isoDate(start),endDate:isoDate(end)};
}

export function splitDateRange(startDate,endDate,maxYears=10) {
  const parseExact=value=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return null;
    const parsed=new Date(value+"T00:00:00Z");
    return !Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value?null:parsed;
  };
  const start=parseExact(startDate),end=parseExact(endDate);
  if(!start||!end||startDate>endDate||!Number.isInteger(maxYears)||maxYears<1||maxYears>12) {
    throw new Error("Invalid ISO date range.");
  }
  const chunks=[];
  let cursor=start;
  while(cursor<=end) {
    const next=new Date(cursor);
    next.setUTCFullYear(next.getUTCFullYear()+maxYears);
    const chunkEnd=next<=end?next:end;
    chunks.push({startDate:cursor.toISOString().slice(0,10),endDate:chunkEnd.toISOString().slice(0,10)});
    cursor=new Date(chunkEnd.getTime()+86400000);
  }
  return chunks;
}

export function makeLocationKey(location) {
  const fixed=n=>Number(Number(n).toFixed(4));
  return [fixed(location.latitude),fixed(location.longitude),fixed(location.elevationM||0)].join(":");
}

export async function getNasaPowerHistory(client,{tenantId,location,startDate,endDate,fetchImpl=fetch}) {
  const locationKey=makeLocationKey(location);
  const cached=await client.query(
    "SELECT payload,fetched_at,expires_at,record_count FROM predictive_climate_cache "+
    "WHERE tenant_id=$1 AND location_key=$2 AND source_code='NASA_POWER_DAILY' AND start_date=$3 AND end_date=$4 LIMIT 1",
    [tenantId,locationKey,startDate,endDate]
  );
  const cachedRow=cached.rows[0]||null;
  if (cachedRow && new Date(cachedRow.expires_at)>new Date()) {
    return {...cachedRow.payload,cache:{hit:true,fetchedAt:cachedRow.fetched_at,expiresAt:cachedRow.expires_at}};
  }
  try {
    const chunks=splitDateRange(startDate,endDate,10);
    const results=[];
    for(const chunk of chunks) {
      results.push(await fetchNasaPowerDaily({
        latitude:location.latitude,longitude:location.longitude,elevationM:location.elevationM,
        startDate:chunk.startDate,endDate:chunk.endDate,fetchImpl
      }));
    }
    const records=results.flatMap(result=>result.records).sort((a,b)=>a.date.localeCompare(b.date));
    const payload={
      provider:"NASA_POWER",
      sourceUrl:results[0]?.sourceUrl||null,
      sourceUrls:results.map(result=>result.sourceUrl),
      fetchedAt:new Date().toISOString(),
      latitude:location.latitude,longitude:location.longitude,elevationM:location.elevationM,
      startDate,endDate,recordCount:records.length,
      parameterMetadata:results.map(result=>result.parameterMetadata),
      records
    };
    const {rows}=await client.query(
      "INSERT INTO predictive_climate_cache(tenant_id,location_key,source_code,start_date,end_date,payload,record_count,fetched_at,expires_at) "+
      "VALUES($1,$2,'NASA_POWER_DAILY',$3,$4,$5::jsonb,$6,$7,$8) "+
      "ON CONFLICT(tenant_id,location_key,source_code,start_date,end_date) DO UPDATE SET "+
      "payload=EXCLUDED.payload,record_count=EXCLUDED.record_count,fetched_at=EXCLUDED.fetched_at,expires_at=EXCLUDED.expires_at RETURNING fetched_at,expires_at,record_count",
      [tenantId,locationKey,startDate,endDate,JSON.stringify(payload),records.length,payload.fetchedAt,cacheExpiresAt()]
    );
    return {...payload,cache:{hit:false,fetchedAt:rows[0].fetched_at,expiresAt:rows[0].expires_at}};
  } catch (error) {
    if (cachedRow) {
      return {...cachedRow.payload,cache:{hit:true,stale:true,fetchedAt:cachedRow.fetched_at,
        expiresAt:cachedRow.expires_at,refreshError:error.message}};
    }
    throw error;
  }
}

function normalizeCropLabel(value) {
  return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
}
export function officialCropAliases(value) {
  const crop=normalizeCropLabel(value);
  if(["maiz","maiz grano","maiz de grano"].includes(crop)) return ["maiz","maiz grano","maiz de grano"];
  if(["frijol","frijol grano","frijol en grano"].includes(crop)) return ["frijol","frijol grano","frijol en grano"];
  return [crop];
}

function normalizeDataLabel(value) {
  return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
}
function officialCycleAliases(value) {
  if(!value)return null;
  const cycle=normalizeDataLabel(value);
  if(["pv","spring_summer","primavera-verano","primavera verano","primavera verano (pv)","primavera-verano (pv)"].includes(cycle)) return ["pv","spring_summer","primavera-verano","primavera verano","primavera verano (pv)","primavera-verano (pv)"];
  if(["oi","autumn_winter","otoño-invierno","otono-invierno","otono invierno","otono invierno (oi)","otoño-invierno (oi)"].includes(cycle)) return ["oi","autumn_winter","otoño-invierno","otono-invierno","otono invierno","otono invierno (oi)","otoño-invierno (oi)"];
  if(["perennial","perenne"].includes(cycle)) return ["perennial","perenne"];
  return [cycle];
}
function officialWaterAliases(value) {
  if(!value)return null;
  const mode=normalizeDataLabel(value);
  if(["rainfed","temporal"].includes(mode)) return ["rainfed","temporal"];
  if(["irrigated","riego","irrigado"].includes(mode)) return ["irrigated","riego","irrigado"];
  return [mode];
}

export async function getOfficialMunicipalYields(client,{tenantId,municipality,crop,cropCycle=null,waterModality=null,commodityCode=null,variety=null}) {
  const {rows}=await client.query(
    "SELECT reference_year,yield_value,yield_unit,crop_cycle,water_modality,source_code,dataset_version,source_url,source_file_sha256,commodity_code,commodity_name,variety_or_species,harvested_area_ha "+
    "FROM official_production_statistics "+
    "WHERE (tenant_id IS NULL OR tenant_id=$1) "+
    "AND source_code IN ('SIAP_AGRICULTURA','SIACON') "+
    "AND production_kind='crop' "+
    "AND geography_level='municipality' "+
    "AND lower(translate(state_name,'áéíóúüñ','aeiouun'))='queretaro' "+
    "AND lower(translate(municipality_name,'áéíóúüñ','aeiouun'))=lower(translate($2,'áéíóúüñ','aeiouun')) "+
    "AND lower(translate(commodity_name,'áéíóúüñ','aeiouun'))=ANY($3::text[]) "+
    "AND ($4::text[] IS NULL OR lower(translate(crop_cycle,'áéíóúüñ','aeiouun'))=ANY($4::text[])) "+
    "AND ($5::text[] IS NULL OR lower(translate(water_modality,'áéíóúüñ','aeiouun'))=ANY($5::text[])) "+
    "AND ($6::text IS NULL OR commodity_code=$6) "+
    "AND ($7::text[] IS NULL OR lower(translate(COALESCE(variety_or_species,''),'áéíóúüñ','aeiouun'))=ANY($7::text[])) "+
    "AND yield_value IS NOT NULL AND yield_unit IS NOT NULL "+
    "ORDER BY reference_year ASC,crop_cycle,water_modality",
    [tenantId,municipality,officialCropAliases(crop),officialCycleAliases(cropCycle),officialWaterAliases(waterModality),commodityCode,variety?[normalizeDataLabel(variety)]:null]
  );
  return rows;
}


export async function listOfficialCropCohorts(client,{tenantId,municipality}) {
  const {rows}=await client.query(
    "SELECT commodity_name AS crop,commodity_code AS commodity_code,variety_or_species AS variety,"+
    "crop_cycle,water_modality,MAX(reference_year)::integer AS latest_year,"+
    "COUNT(DISTINCT reference_year)::integer AS annual_observations,"+
    "COUNT(DISTINCT source_file_sha256)::integer AS source_file_count "+
    "FROM official_production_statistics "+
    "WHERE (tenant_id IS NULL OR tenant_id=$1) AND source_code IN ('SIAP_AGRICULTURA','SIACON') "+
    "AND geography_level='municipality' AND production_kind='crop' "+
    "AND commodity_code IS NOT NULL AND NULLIF(trim(variety_or_species),'') IS NOT NULL "+
    "AND crop_cycle IS NOT NULL AND water_modality IS NOT NULL "+
    "AND lower(translate(state_name,'áéíóúüñ','aeiouun'))='queretaro' "+
    "AND lower(translate(municipality_name,'áéíóúüñ','aeiouun'))=lower(translate($2,'áéíóúüñ','aeiouun')) "+
    "AND yield_value IS NOT NULL AND yield_unit IS NOT NULL "+
    "AND lower(replace(yield_unit,' ','')) IN ('kg/ha','kgha-1','kgha^-1','kghectarea','t/ha','ton/ha','ton/ha-1','tha-1','t/ha-1','toneladas/ha','toneladas/hectarea') "+
    "GROUP BY commodity_name,commodity_code,variety_or_species,crop_cycle,water_modality "+
    "ORDER BY commodity_name,commodity_code,variety_or_species,crop_cycle,water_modality",
    [tenantId,municipality]
  );
  return rows;
}

export async function getPublishedDemandSignals(client,{municipality=null,crop=null,limit=30}={}) {
  const safeLimit=Math.max(1,Math.min(100,Number.parseInt(limit,10)||30));
  const cropAliases=crop?officialCropAliases(crop):null;
  const {rows}=await client.query(
    "SELECT commodity,production_kind,unit,destination_municipality, "+
    "SUM(quantity)::numeric(16,3) AS requested_quantity,COUNT(*)::integer AS requirement_count, "+
    "COUNT(DISTINCT tenant_id)::integer AS buyer_workspace_count, "+
    "MIN(target_price_mxn)::numeric(14,2) AS target_price_min_mxn, "+
    "MAX(target_price_mxn)::numeric(14,2) AS target_price_max_mxn, "+
    "MIN(needed_from) AS first_needed_from,MAX(needed_until) AS last_needed_until "+
    "FROM public_marketplace_demands WHERE publication_status='published' "+
    "AND lower(translate(destination_state,'áéíóúüñ','aeiouun'))='queretaro' "+
    "AND (needed_until IS NULL OR needed_until>=current_date) "+
    "AND ($1::text IS NULL OR lower(translate(destination_municipality,'áéíóúüñ','aeiouun'))=lower(translate($1,'áéíóúüñ','aeiouun'))) "+
    "AND ($2::text[] IS NULL OR lower(translate(commodity,'áéíóúüñ','aeiouun'))=ANY($2::text[])) "+
    "GROUP BY commodity,production_kind,unit,destination_municipality "+
    "ORDER BY SUM(quantity) DESC,COUNT(*) DESC LIMIT $3",
    [municipality,cropAliases,safeLimit]
  );
  return rows;
}

export async function savePredictiveRun(client,{tenantId,identity,model,municipality,geographyType="municipality",siteId=null,seasonId=null,crop=null}) {
  const sourceRefs=model.sourceRefs||[];
  const {rows}=await client.query(
    "INSERT INTO predictive_model_runs(tenant_id,model_family,model_version,geography_type,municipality,site_id,season_id,crop,status,output,source_refs,created_by) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12) RETURNING id,created_at",
    [tenantId,model.modelFamily,model.modelVersion,geographyType,municipality,siteId,seasonId,crop,
      model.status,JSON.stringify(model),JSON.stringify(sourceRefs),identity.userId]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) "+
    "VALUES($1,$2,'generated','predictive_model_run',$3,$4::jsonb)",
    [tenantId,identity.userId,rows[0].id,JSON.stringify({
      modelFamily:model.modelFamily,modelVersion:model.modelVersion,status:model.status,
      geographyType,municipality,crop,sourceCount:sourceRefs.length
    })]
  );
  return rows[0];
}

export async function listPredictiveRuns(client,{municipality=null,limit=20}={}) {
  const safeLimit=Math.max(1,Math.min(100,Number.parseInt(limit,10)||20));
  const {rows}=await client.query(
    "SELECT id,model_family,model_version,geography_type,municipality,crop,status,output,source_refs,created_at "+
    "FROM predictive_model_runs WHERE ($1::text IS NULL OR lower(municipality)=lower($1)) "+
    "ORDER BY created_at DESC LIMIT $2",
    [municipality,safeLimit]
  );
  return rows;
}
