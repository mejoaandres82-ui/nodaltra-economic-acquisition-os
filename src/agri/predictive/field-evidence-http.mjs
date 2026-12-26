import { createHash } from "node:crypto";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const WRITE_ROLES=new Set(["owner","admin","operator"]);
const ADMIN_ROLES=new Set(["owner","admin"]);
const SOURCE_CLASSES=new Set(["measured","verified_external_record","producer_report","estimated"]);
const FEED_SOURCE_CLASSES=new Set(["measured","feed_label","supplier_certificate","producer_report","estimated"]);
const CENSUS_SOURCE_CLASSES=new Set(["physical_count","verified_register","producer_report","estimated"]);
const fail=(send,res,status,message)=>send(res,status,{error:message});
const finite=value=>value!==null&&value!==undefined&&String(value).trim()!==""&&Number.isFinite(Number(value));
const bounded=(value,min,max)=>finite(value)&&Number(value)>=min&&Number(value)<=max;
const optionalNumber=value=>value===undefined||value===null||value===""?null:Number(value);
const text=(value,max=500)=>String(value??"").trim().slice(0,max)||null;

function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==="object")return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
export function validateFieldGeometry(geometry,{maxVertices=5000}={}){
  if(!geometry||typeof geometry!=="object"||!["Polygon","MultiPolygon"].includes(geometry.type)||!Array.isArray(geometry.coordinates)){
    return {valid:false,error:"geometryGeojson must be a GeoJSON Polygon or MultiPolygon."};
  }
  const polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.coordinates;
  if(!polygons.length)return {valid:false,error:"GeoJSON geometry has no polygon rings."};
  let vertices=0;
  for(const polygon of polygons){
    if(!Array.isArray(polygon)||!polygon.length)return {valid:false,error:"Each polygon must contain an exterior ring."};
    for(const ring of polygon){
      if(!Array.isArray(ring)||ring.length<4)return {valid:false,error:"Every linear ring must contain at least four coordinate pairs."};
      vertices+=ring.length;
      if(vertices>maxVertices)return {valid:false,error:"Boundary exceeds the maximum of "+maxVertices+" coordinate pairs."};
      for(const position of ring){
        if(!Array.isArray(position)||position.length<2||!bounded(position[0],-180,180)||!bounded(position[1],-90,90)){
          return {valid:false,error:"Coordinates must be finite WGS84 longitude/latitude pairs."};
        }
      }
      const first=ring[0],last=ring[ring.length-1];
      if(Math.abs(Number(first[0])-Number(last[0]))>1e-8||Math.abs(Number(first[1])-Number(last[1]))>1e-8){
        return {valid:false,error:"Every GeoJSON linear ring must be closed."};
      }
    }
  }
  const canonicalGeometry=canonical(geometry);
  const hash=createHash("sha256").update(JSON.stringify(canonicalGeometry)).digest("hex");
  return {valid:true,vertices,hash,geometry:canonicalGeometry};
}

export async function handleFieldEvidenceApi({method,path,url,client,identity,readBody,req,send,res}){
  if(method==="POST"&&path==="/api/v1/predictive/field-boundaries"){
    if(!WRITE_ROLES.has(identity.role))return fail(send,res,403,"Insufficient tenant role."),true;
    const input=await readBody(req);
    if(!UUID.test(String(input.fieldSeasonId||"")))return fail(send,res,400,"A valid fieldSeasonId is required."),true;
    if(!bounded(input.areaHectares,0.001,1000000))return fail(send,res,400,"areaHectares must be a positive measured value."),true;
    const sourceClass=String(input.sourceClass||"");
    if(!["producer_gps_walk","producer_geojson","surveyed_boundary","digitized_from_official_map","other"].includes(sourceClass)){
      return fail(send,res,400,"Unsupported boundary sourceClass."),true;
    }
    const checked=validateFieldGeometry(input.geometryGeojson);
    if(!checked.valid)return fail(send,res,400,checked.error),true;
    const season=await client.query(
      "SELECT fs.id,fs.site_id,fs.area_hectares,fs.status,ps.municipality,ps.state "+
      "FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id "+
      "WHERE fs.id=$1 AND fs.tenant_id=$2",
      [input.fieldSeasonId,identity.tenantId]
    );
    if(!season.rows[0])return fail(send,res,404,"Field season not found in this workspace."),true;
    const inserted=await client.query(
      "INSERT INTO nodaltra_field_boundaries(tenant_id,site_id,season_id,geometry_geojson,boundary_area_ha,boundary_sha256,source_class,source_reference,submitted_by) "+
      "VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9) RETURNING id,season_id,site_id,boundary_area_ha,boundary_sha256,source_class,review_status,created_at",
      [identity.tenantId,season.rows[0].site_id,season.rows[0].id,JSON.stringify(checked.geometry),Number(input.areaHectares),checked.hash,sourceClass,text(input.sourceReference,1000),identity.userId]
    );
    return send(res,201,{boundary:inserted.rows[0],geometryValidation:{coordinateReference:"EPSG:4326",vertices:checked.vertices},notice:"Boundary is pending review. Satellite and parcel-level yield features remain unavailable until an authorized reviewer verifies the polygon."}),true;
  }

  const review=path.match(/^\/api\/v1\/predictive\/field-boundaries\/([0-9a-f-]+)\/review$/);
  if(method==="PATCH"&&review){
    if(!ADMIN_ROLES.has(identity.role))return fail(send,res,403,"Owner or admin role required to review field boundaries."),true;
    if(!UUID.test(review[1]))return fail(send,res,400,"Invalid boundary ID."),true;
    const input=await readBody(req);
    if(!["verified","rejected","superseded"].includes(input.status))return fail(send,res,400,"Review status must be verified, rejected or superseded."),true;
    if(input.status==="verified"&&input.evidenceConfirmed!==true)return fail(send,res,400,"Confirm the original geospatial evidence before verification."),true;
    const current=await client.query(
      "SELECT id,season_id FROM nodaltra_field_boundaries WHERE id=$1 AND tenant_id=$2",
      [review[1],identity.tenantId]
    );
    if(!current.rows[0])return fail(send,res,404,"Field boundary not found in this workspace."),true;
    if(input.status==="verified"){
      await client.query(
        "UPDATE nodaltra_field_boundaries SET review_status='superseded',reviewed_by=$1,reviewed_at=now(),review_notes=COALESCE(review_notes,'') || E'\\nSuperseded by a newer owner-verified boundary.',updated_at=now() "+
        "WHERE tenant_id=$2 AND season_id=$3 AND review_status='verified' AND id<>$4",
        [identity.userId,identity.tenantId,current.rows[0].season_id,review[1]]
      );
    }
    const updated=await client.query(
      "UPDATE nodaltra_field_boundaries SET review_status=$1,reviewed_by=$2,reviewed_at=now(),review_notes=$3,updated_at=now() "+
      "WHERE id=$4 AND tenant_id=$5 RETURNING id,season_id,site_id,boundary_area_ha,boundary_sha256,review_status,reviewed_at",
      [input.status,identity.userId,text(input.reviewNote,1500),review[1],identity.tenantId]
    );
    if(!updated.rows[0])throw new Error("The field boundary review did not persist after the tenant-scoped lookup.");
    await client.query(
      "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'reviewed','field_boundary',$3,$4::jsonb)",
      [identity.tenantId,identity.userId,review[1],JSON.stringify({status:input.status,reviewNote:text(input.reviewNote,1500),supersededPrevious:input.status==="verified"})]
    );
    return send(res,200,{boundary:updated.rows[0]}),true;
  }

  if(method==="POST"&&path==="/api/v1/predictive/soil-profiles"){
    if(!WRITE_ROLES.has(identity.role))return fail(send,res,403,"Insufficient tenant role."),true;
    const input=await readBody(req);
    if(!UUID.test(String(input.boundaryId||"")))return fail(send,res,400,"A valid boundaryId is required."),true;
    if(!text(input.sampleCode,100)||!input.sampledAt)return fail(send,res,400,"sampleCode and sampledAt are required."),true;
    if(!bounded(input.layerTopCm,0,500)||!bounded(input.layerBottomCm,0.1,1000)||Number(input.layerBottomCm)<=Number(input.layerTopCm)){
      return fail(send,res,400,"Soil layer depths are invalid."),true;
    }
    const samplingMethod=String(input.samplingMethod||""),sourceClass=String(input.sourceClass||"");
    if(!["laboratory","field_kit","producer_report","soilgrids_proxy","other"].includes(samplingMethod))return fail(send,res,400,"Unsupported soil samplingMethod."),true;
    if(!["measured","official_lab","producer_report","public_gridded_estimate"].includes(sourceClass))return fail(send,res,400,"Unsupported soil sourceClass."),true;
    for(const field of ["sandPct","siltPct","clayPct","organicMatterPct"]){
      if(input[field]!==undefined&&input[field]!==null&&!bounded(input[field],0,100))return fail(send,res,400,field+" must be between 0 and 100."),true;
    }
    for(const [field,min,max] of [["bulkDensityGcm3",0.3,2.5],["fieldCapacityVv",0,1],["wiltingPointVv",0,1],["saturatedHydraulicConductivityMmDay",0,100000],["salinityEcDsM",0,1000]]){
      if(input[field]!==undefined&&input[field]!==null&&!bounded(input[field],min,max))return fail(send,res,400,field+" is outside its valid range."),true;
    }
    if(finite(input.fieldCapacityVv)&&finite(input.wiltingPointVv)&&Number(input.fieldCapacityVv)<=Number(input.wiltingPointVv))return fail(send,res,400,"Field capacity must be greater than the wilting point."),true;
    if(["sandPct","siltPct","clayPct"].every(key=>finite(input[key]))&&Math.abs(Number(input.sandPct)+Number(input.siltPct)+Number(input.clayPct)-100)>2){
      return fail(send,res,400,"Sand, silt and clay percentages must sum to 100 ±2."),true;
    }
    const inserted=await client.query(
      "INSERT INTO nodaltra_field_soil_profiles(tenant_id,boundary_id,sample_code,sampled_at,layer_top_cm,layer_bottom_cm,texture_class,sand_pct,silt_pct,clay_pct,bulk_density_g_cm3,field_capacity_v_v,wilting_point_v_v,saturated_hydraulic_conductivity_mm_day,organic_matter_pct,salinity_ec_ds_m,sampling_method,source_class,evidence_url,submitted_by) "+
      "SELECT $1,b.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20 "+
      "FROM nodaltra_field_boundaries b WHERE b.id=$2 AND b.tenant_id=$1 AND b.review_status='verified' RETURNING *",
      [identity.tenantId,input.boundaryId,String(input.sampleCode).trim(),input.sampledAt,Number(input.layerTopCm),Number(input.layerBottomCm),text(input.textureClass,100),
        optionalNumber(input.sandPct),optionalNumber(input.siltPct),optionalNumber(input.clayPct),optionalNumber(input.bulkDensityGcm3),
        optionalNumber(input.fieldCapacityVv),optionalNumber(input.wiltingPointVv),optionalNumber(input.saturatedHydraulicConductivityMmDay),
        optionalNumber(input.organicMatterPct),optionalNumber(input.salinityEcDsM),samplingMethod,sourceClass,text(input.evidenceUrl,1500),identity.userId]
    );
    if(!inserted.rows[0])return fail(send,res,409,"Soil profile requires a verified field boundary in this workspace."),true;
    return send(res,201,{soilProfile:inserted.rows[0],notice:"Soil values are provenance-bearing observations; a public soil-grid estimate must not be displayed as a laboratory measurement."}),true;
  }


  if(method==="POST"&&path==="/api/v1/predictive/satellite-observations"){
    if(!WRITE_ROLES.has(identity.role))return fail(send,res,403,"Insufficient tenant role."),true;
    const input=await readBody(req);
    const boundaryId=String(input.boundaryId||"");
    const seasonId=String(input.seasonId||"");
    if(!UUID.test(boundaryId)||!UUID.test(seasonId))return fail(send,res,400,"Valid boundaryId and seasonId UUIDs are required."),true;
    if(!Array.isArray(input.observations)||input.observations.length<1||input.observations.length>50){
      return fail(send,res,400,"observations must contain between 1 and 50 satellite scenes."),true;
    }
    const boundary=await client.query(
      "SELECT b.id,b.season_id FROM nodaltra_field_boundaries b JOIN field_seasons s ON s.id=b.season_id AND s.tenant_id=b.tenant_id "+
      "WHERE b.id=$1 AND b.season_id=$2 AND b.tenant_id=$3 AND b.review_status='verified'",
      [boundaryId,seasonId,identity.tenantId]
    );
    if(!boundary.rows[0])return fail(send,res,409,"Satellite observations require a verified boundary and season in this workspace."),true;
    const seen=new Set(),validated=[];
    for(const observation of input.observations){
      if(!observation||typeof observation!=="object"||Array.isArray(observation)){
        return fail(send,res,400,"Each satellite observation must be an object."),true;
      }
      if(observation.providerCode!=="sentinel_2_l2a"||!text(observation.providerItemId,200)){
        return fail(send,res,400,"Only Sentinel-2 L2A product IDs are accepted."),true;
      }
      const key=String(observation.providerItemId);
      if(seen.has(key))return fail(send,res,400,"Duplicate Sentinel-2 product ID in one request."),true;
      seen.add(key);
      const acquiredAt=Date.parse(String(observation.acquiredAt||""));
      if(!Number.isFinite(acquiredAt))return fail(send,res,400,"acquiredAt must be a valid ISO timestamp."),true;
      if(!bounded(observation.cloudCoverPct,0,30)||!bounded(observation.validPixelPct,50,100)){
        return fail(send,res,400,"Scene quality gates require cloud cover ≤30% and parcel-valid pixels ≥50%."),true;
      }
      if(!bounded(observation.pixelSizeM,1,100)){
        return fail(send,res,400,"pixelSizeM must be between 1 and 100 metres."),true;
      }
      for(const field of ["ndviMean","ndviMedian","eviMean","ndreMean","ndwiMean"]){
        if(observation[field]!==null&&observation[field]!==undefined&&!bounded(observation[field],-1,1)){
          return fail(send,res,400,field+" must be between -1 and 1."),true;
        }
      }
      if(!/^https:\/\/planetarycomputer\.microsoft\.com\//i.test(String(observation.sourceUri||""))){
        return fail(send,res,400,"sourceUri must point to the Microsoft Planetary Computer STAC item."),true;
      }
      if(!/^nodaltra-sentinel2-l2a-index-v\d+\.\d+\.\d+$/.test(String(observation.processingVersion||""))){
        return fail(send,res,400,"Unsupported Sentinel-2 processing version."),true;
      }
      if(!observation.indexDefinitions||typeof observation.indexDefinitions!=="object"||Array.isArray(observation.indexDefinitions)||
         !observation.sourceMetadata||typeof observation.sourceMetadata!=="object"||Array.isArray(observation.sourceMetadata)){
        return fail(send,res,400,"Index definitions and source metadata objects are required for auditability."),true;
      }
      if(observation.sourceMetadata.processingBaseline===undefined||observation.sourceMetadata.projEpsg!==32614){
        return fail(send,res,400,"Processing baseline and EPSG:32614 source metadata are required."),true;
      }
      validated.push({key,observation,acquiredAt});
    }
    let inserted=0,duplicates=0;
    for(const {key,observation,acquiredAt} of validated){
      const result=await client.query(
        "INSERT INTO nodaltra_satellite_observations(tenant_id,boundary_id,season_id,provider_code,provider_item_id,acquired_at,cloud_cover_pct,valid_pixel_pct,pixel_size_m,ndvi_mean,ndvi_median,evi_mean,ndre_mean,ndwi_mean,source_uri,processing_version,index_definitions,source_metadata) "+
        "VALUES($1,$2,$3,'sentinel_2_l2a',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb) "+
        "ON CONFLICT(tenant_id,boundary_id,provider_code,provider_item_id,processing_version) DO NOTHING RETURNING id",
        [identity.tenantId,boundaryId,seasonId,key,new Date(acquiredAt).toISOString(),Number(observation.cloudCoverPct),
          Number(observation.validPixelPct),Number(observation.pixelSizeM),
          optionalNumber(observation.ndviMean),optionalNumber(observation.ndviMedian),optionalNumber(observation.eviMean),
          optionalNumber(observation.ndreMean),optionalNumber(observation.ndwiMean),
          observation.sourceUri,observation.processingVersion,
          JSON.stringify(observation.indexDefinitions),JSON.stringify(observation.sourceMetadata)]
      );
      if(result.rows[0])inserted++;else duplicates++;
    }
    return send(res,201,{boundaryId,seasonId,inserted,duplicates,status:"stored_under_authenticated_tenant",modelReadiness:"satellite_evidence_only_not_yield_calibrated"}),true;
  }

  if(method==="GET"&&path==="/api/v1/predictive/field-evidence"){
    const seasonId=String(url?.searchParams?.get("seasonId")||"");
    if(!UUID.test(seasonId))return fail(send,res,400,"Use /api/v1/predictive/field-evidence?seasonId=<uuid>."),true;
    const season=await client.query(
      "SELECT id,crop,variety,cycle,planted_at,expected_harvest_start,expected_harvest_end "+
      "FROM field_seasons WHERE id=$1 AND tenant_id=$2",
      [seasonId,identity.tenantId]
    );
    if(!season.rows[0])return fail(send,res,404,"Field season not found in this workspace."),true;
    const boundaries=await client.query(
      "SELECT id,site_id,season_id,geometry_geojson,boundary_area_ha,boundary_sha256,source_class,review_status,created_at,reviewed_at "+
      "FROM nodaltra_field_boundaries WHERE tenant_id=$1 AND season_id=$2 ORDER BY created_at DESC",
      [identity.tenantId,seasonId]
    );
    const boundaryIds=boundaries.rows.map(row=>row.id);
    if(!boundaryIds.length)return send(res,200,{fieldSeason:season.rows[0],boundaries:[],soilProfiles:[],satelliteObservations:[]}),true;
    const [soil,satellite,harvests,observations]=await Promise.all([
      client.query("SELECT id,boundary_id,sample_code,sampled_at,layer_top_cm,layer_bottom_cm,texture_class,sand_pct,silt_pct,clay_pct,bulk_density_g_cm3,field_capacity_v_v,wilting_point_v_v,saturated_hydraulic_conductivity_mm_day,organic_matter_pct,salinity_ec_ds_m,sampling_method,source_class,evidence_url,submitted_by FROM nodaltra_field_soil_profiles WHERE tenant_id=$1 AND boundary_id=ANY($2::uuid[]) ORDER BY sampled_at DESC,layer_top_cm",[identity.tenantId,boundaryIds]),
      client.query("SELECT id,boundary_id,provider_code,provider_item_id,acquired_at,cloud_cover_pct,valid_pixel_pct,pixel_size_m,ndvi_mean,ndvi_median,evi_mean,ndre_mean,ndwi_mean,source_uri,processing_version,index_definitions,source_metadata,created_at FROM nodaltra_satellite_observations WHERE tenant_id=$1 AND boundary_id=ANY($2::uuid[]) ORDER BY acquired_at DESC",[identity.tenantId,boundaryIds]),
      client.query("SELECT id,production_lot_id,harvested_at,gross_quantity,saleable_quantity,rejected_quantity,lost_quantity,unit,harvest_method,evidence_url,created_at FROM harvest_events WHERE tenant_id=$1 AND season_id=$2 ORDER BY harvested_at,id",[identity.tenantId,seasonId]),
      client.query("SELECT id,observed_at,observation_type,rainfall_mm,min_temperature_c,max_temperature_c,soil_moisture_pct,irrigation_volume_m3,pest_or_symptom,severity,affected_area_pct,source_class,source_url,evidence_url FROM field_observations WHERE tenant_id=$1 AND season_id=$2 ORDER BY observed_at,id",[identity.tenantId,seasonId])
    ]);
    const measuredHarvests=harvests.rows.filter(row=>row.evidence_url);
    const sourceClasses=[...new Set(observations.rows.map(row=>row.source_class))];
    return send(res,200,{fieldSeason:season.rows[0],boundaries:boundaries.rows,soilProfiles:soil.rows,satelliteObservations:satellite.rows,harvestOutcomes:harvests.rows,fieldObservations:observations.rows,captureReadiness:{
      verifiedBoundaryCount:boundaries.rows.filter(row=>row.review_status==="verified").length,
      soilProfileCount:soil.rows.length,
      satelliteSceneCount:satellite.rows.length,
      harvestOutcomeCount:harvests.rows.length,
      harvestOutcomesWithEvidence:measuredHarvests.length,
      fieldObservationCount:observations.rows.length,
      observationSourceClasses:sourceClasses,
      status:harvests.rows.length>0?"evidence_captured_pending_temporal_validation":"awaiting_measured_harvest_outcomes"
    },modelReadiness:{
      parcelYieldPrediction:"blocked_until_repeated_field_seasons_and_temporal_spatial_validation",
      satelliteEvidence:"available_only_after_verified_boundary_and_external_ingestion",
      note:"A verified polygon, soil profile and satellite indices do not by themselves calibrate a yield model. Measured harvests from multiple comparable field seasons are required."
    }}),true;
  }

  return false;
}

export async function handleLivestockEvidenceApi({method,path,client,identity,readBody,req,send,res}){
  if(method==="GET"&&path==="/api/v1/livestock/evidence"){
    const lotId=String(new URLSearchParams(req?.url?.split("?")[1]||"").get("productionLotId")||"");
    if(!UUID.test(lotId))return fail(send,res,400,"Use /api/v1/livestock/evidence?productionLotId=<uuid>."),true;
    const lot=await client.query(
      "SELECT id,producer_id,site_id,lot_code,commodity,variety_or_breed,unit,actual_quantity,available_quantity,reserved_quantity,status "+
      "FROM production_lots WHERE id=$1 AND tenant_id=$2 AND production_kind='livestock'",
      [lotId,identity.tenantId]
    );
    if(!lot.rows[0])return fail(send,res,404,"Livestock lot not found in this workspace."),true;
    const [weights,feed,census]=await Promise.all([
      client.query("SELECT id,subject_type,animal_id,observed_at,weight_kg,measurement_method,source_class,evidence_url FROM nodaltra_livestock_weight_observations WHERE tenant_id=$1 AND production_lot_id=$2 ORDER BY observed_at",[identity.tenantId,lotId]),
      client.query("SELECT id,occurred_at,event_type,feed_name,feed_batch_number,quantity_kg,dry_matter_pct,dry_matter_kg,crude_protein_pct,metabolizable_energy_mj_kg_dm,total_cost_mxn,source_class FROM nodaltra_livestock_feed_events WHERE tenant_id=$1 AND production_lot_id=$2 ORDER BY occurred_at",[identity.tenantId,lotId]),
      client.query("SELECT id,observed_at,head_count,deaths_since_previous,births_since_previous,entries_since_previous,exits_since_previous,source_class FROM nodaltra_livestock_census_observations WHERE tenant_id=$1 AND production_lot_id=$2 ORDER BY observed_at",[identity.tenantId,lotId])
    ]);
    const weightDates=weights.rows.map(row=>new Date(row.observed_at).getTime()).filter(Number.isFinite).sort((a,b)=>a-b);
    const consumedFeed=feed.rows.filter(row=>row.event_type==="consumed");
    const totalDryMatterKg=consumedFeed.reduce((sum,row)=>sum+(row.dry_matter_kg===null?0:Number(row.dry_matter_kg)),0);
    const sourceClasses=[...new Set([...weights.rows,...feed.rows,...census.rows].map(row=>row.source_class))];
    return send(res,200,{productionLot:lot.rows[0],weightObservations:weights.rows,feedEvents:feed.rows,censusObservations:census.rows,captureReadiness:{
      weightObservationCount:weights.rowCount,
      weightObservationSpanDays:weightDates.length>1?Math.round((weightDates.at(-1)-weightDates[0])/86400000):0,
      feedEventCount:feed.rowCount,
      consumedFeedEventCount:consumedFeed.length,
      totalRecordedDryMatterKg:Number(totalDryMatterKg.toFixed(3)),
      censusObservationCount:census.rowCount,
      totalRecordedDeaths:census.rows.reduce((sum,row)=>sum+Number(row.deaths_since_previous||0),0),
      sourceClasses,
      status:weights.rowCount>1&&consumedFeed.length>0&&census.rowCount>1?"longitudinal_evidence_captured_pending_validation":"collecting_longitudinal_lot_measurements"
    },modelReadiness:{
      growthPrediction:"blocked_until_repeated_comparable_weights_and_prospectively_validated_lots",
      feedConversion:"blocked_until_consumed_dry_matter_and_weight_gain_cover_the_same_lot_period",
      mortalityPrediction:"blocked_until_longitudinal_census_and_health_events",
      status:"not_calibrated",
      note:"These histories support a later lot-level model. No growth, FCR, health or mortality prediction is currently promoted."
    }}),true;
  }

  if(method==="POST"&&path==="/api/v1/livestock/weight-observations"){
    if(!WRITE_ROLES.has(identity.role))return fail(send,res,403,"Insufficient tenant role."),true;
    const input=await readBody(req);
    const lotId=String(input.productionLotId||"");
    const subjectType=String(input.subjectType||"");
    if(!UUID.test(lotId))return fail(send,res,400,"A valid productionLotId is required."),true;
    if(!["individual","batch_average"].includes(subjectType))return fail(send,res,400,"subjectType must be individual or batch_average."),true;
    const animalId=input.animalId?String(input.animalId):null;
    if((subjectType==="individual"&&(!animalId||!UUID.test(animalId)))||(subjectType==="batch_average"&&animalId))return fail(send,res,400,"Individual weights require an animalId; batch averages must not specify one."),true;
    if(!bounded(input.weightKg,0.01,30000))return fail(send,res,400,"weightKg must be a positive measured weight."),true;
    if(!["platform_scale","portable_scale","certified_scale","tape_estimate","producer_record","other"].includes(String(input.measurementMethod||"")))return fail(send,res,400,"Unsupported measurementMethod."),true;
    if(!SOURCE_CLASSES.has(String(input.sourceClass||"")))return fail(send,res,400,"Unsupported sourceClass."),true;
    const inserted=await client.query(
      "INSERT INTO nodaltra_livestock_weight_observations(tenant_id,production_lot_id,subject_type,animal_id,observed_at,weight_kg,measurement_method,source_class,evidence_url,operator_user_id,notes) "+
      "SELECT $1,l.id,$3,$4,COALESCE($5::timestamptz,now()),$6,$7,$8,$9,$10,$11 FROM production_lots l "+
      "WHERE l.id=$2 AND l.tenant_id=$1 AND l.production_kind='livestock' "+
      "AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM livestock_animals a WHERE a.id=$4 AND a.tenant_id=$1 AND a.production_lot_id=l.id)) RETURNING *",
      [identity.tenantId,lotId,subjectType,animalId,input.observedAt||null,Number(input.weightKg),input.measurementMethod,input.sourceClass,text(input.evidenceUrl,1500),identity.userId,text(input.notes,2000)]
    );
    if(!inserted.rows[0])return fail(send,res,404,"Livestock lot/animal not found in this workspace."),true;
    return send(res,201,{weightObservation:inserted.rows[0],status:"recorded_not_model_calibrated"}),true;
  }

  if(method==="POST"&&path==="/api/v1/livestock/feed-events"){
    if(!WRITE_ROLES.has(identity.role))return fail(send,res,403,"Insufficient tenant role."),true;
    const input=await readBody(req);
    const lotId=String(input.productionLotId||"");
    if(!UUID.test(lotId))return fail(send,res,400,"A valid productionLotId is required."),true;
    if(!["offered","consumed","returned"].includes(String(input.eventType||"")))return fail(send,res,400,"Unsupported feed eventType."),true;
    if(!text(input.feedName,160)||!bounded(input.quantityKg,0.001,100000000))return fail(send,res,400,"feedName and positive quantityKg are required."),true;
    if(input.dryMatterPct!==undefined&&input.dryMatterPct!==null&&!bounded(input.dryMatterPct,0,100))return fail(send,res,400,"dryMatterPct must be between 0 and 100."),true;
    if(input.crudeProteinPct!==undefined&&input.crudeProteinPct!==null&&!bounded(input.crudeProteinPct,0,100))return fail(send,res,400,"crudeProteinPct must be between 0 and 100."),true;
    if(input.metabolizableEnergyMjKgDm!==undefined&&input.metabolizableEnergyMjKgDm!==null&&!bounded(input.metabolizableEnergyMjKgDm,0,100))return fail(send,res,400,"metabolizableEnergyMjKgDm must be between 0 and 100."),true;
    if(input.totalCostMxn!==undefined&&input.totalCostMxn!==null&&!bounded(input.totalCostMxn,0,1000000000))return fail(send,res,400,"totalCostMxn must be a non-negative value."),true;
    if(!FEED_SOURCE_CLASSES.has(String(input.sourceClass||"")))return fail(send,res,400,"Unsupported feed sourceClass."),true;
    const inserted=await client.query(
      "INSERT INTO nodaltra_livestock_feed_events(tenant_id,production_lot_id,occurred_at,event_type,feed_name,feed_batch_number,quantity_kg,dry_matter_pct,crude_protein_pct,metabolizable_energy_mj_kg_dm,total_cost_mxn,source_class,evidence_url,operator_user_id,notes) "+
      "SELECT $1,l.id,COALESCE($3::timestamptz,now()),$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15 FROM production_lots l "+
      "WHERE l.id=$2 AND l.tenant_id=$1 AND l.production_kind='livestock' RETURNING *",
      [identity.tenantId,lotId,input.occurredAt||null,input.eventType,input.feedName,input.feedBatchNumber||null,Number(input.quantityKg),
        optionalNumber(input.dryMatterPct),optionalNumber(input.crudeProteinPct),optionalNumber(input.metabolizableEnergyMjKgDm),optionalNumber(input.totalCostMxn),
        input.sourceClass,text(input.evidenceUrl,1500),identity.userId,text(input.notes,2000)]
    );
    if(!inserted.rows[0])return fail(send,res,404,"Livestock lot not found in this workspace."),true;
    return send(res,201,{feedEvent:inserted.rows[0],fcrEligibility:input.eventType==="consumed"&&finite(input.dryMatterPct),status:"recorded_not_model_calibrated"}),true;
  }

  if(method==="POST"&&path==="/api/v1/livestock/census-observations"){
    if(!WRITE_ROLES.has(identity.role))return fail(send,res,403,"Insufficient tenant role."),true;
    const input=await readBody(req);
    if(!UUID.test(String(input.productionLotId||"")))return fail(send,res,400,"A valid productionLotId is required."),true;
    for(const field of ["headCount","deathsSincePrevious","birthsSincePrevious","entriesSincePrevious","exitsSincePrevious"]){
      if(input[field]!==undefined&&(!Number.isInteger(Number(input[field]))||Number(input[field])<0))return fail(send,res,400,field+" must be a non-negative integer."),true;
    }
    if(input.headCount===undefined||!CENSUS_SOURCE_CLASSES.has(String(input.sourceClass||"")))return fail(send,res,400,"headCount and valid census sourceClass are required."),true;
    const inserted=await client.query(
      "INSERT INTO nodaltra_livestock_census_observations(tenant_id,production_lot_id,observed_at,head_count,deaths_since_previous,births_since_previous,entries_since_previous,exits_since_previous,source_class,evidence_url,operator_user_id,notes) "+
      "SELECT $1,l.id,COALESCE($3::timestamptz,now()),$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM production_lots l "+
      "WHERE l.id=$2 AND l.tenant_id=$1 AND l.production_kind='livestock' RETURNING *",
      [identity.tenantId,input.productionLotId,input.observedAt||null,Number(input.headCount),Number(input.deathsSincePrevious||0),Number(input.birthsSincePrevious||0),
        Number(input.entriesSincePrevious||0),Number(input.exitsSincePrevious||0),input.sourceClass,text(input.evidenceUrl,1500),identity.userId,text(input.notes,2000)]
    );
    if(!inserted.rows[0])return fail(send,res,404,"Livestock lot not found in this workspace."),true;
    return send(res,201,{censusObservation:inserted.rows[0],status:"recorded_not_model_calibrated"}),true;
  }

  return false;
}
