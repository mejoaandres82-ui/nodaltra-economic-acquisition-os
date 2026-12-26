import test from "node:test";
import assert from "node:assert/strict";
import {
  validateFieldGeometry,
  handleFieldEvidenceApi,
  handleLivestockEvidenceApi
} from "../src/agri/predictive/field-evidence-http.mjs";

const tenantId="11111111-1111-4111-8111-111111111111";
const userId="22222222-2222-4222-8222-222222222222";
const seasonId="33333333-3333-4333-8333-333333333333";
const boundaryId="44444444-4444-4444-8444-444444444444";
const lotId="55555555-5555-4555-8555-555555555555";
const polygon={type:"Polygon",coordinates:[[[-100.4,20.7],[-100.39,20.7],[-100.39,20.71],[-100.4,20.71],[-100.4,20.7]]]};

function responseSender(){
  let result;
  return {send:(res,status,body)=>{result={status,body};return true;},get:()=>result};
}

test("GeoJSON Polygon validation requires closed WGS84 rings and creates deterministic hash",()=>{
  const first=validateFieldGeometry(polygon);
  const reordered=validateFieldGeometry({coordinates:polygon.coordinates,type:"Polygon"});
  assert.equal(first.valid,true);
  assert.equal(first.vertices,5);
  assert.equal(first.hash,reordered.hash);
  assert.match(first.hash,/^[a-f0-9]{64}$/);
});

test("GeoJSON validation rejects open, invalid and oversized rings",()=>{
  const open={type:"Polygon",coordinates:[[[-100,20],[-99,20],[-99,21],[-100,21]]]};
  assert.equal(validateFieldGeometry(open).valid,false);
  assert.equal(validateFieldGeometry({type:"Point",coordinates:[-100,20]}).valid,false);
  const tooMany=Array.from({length:5002},(_,i)=>[-100+i/100000,20]);
  tooMany[tooMany.length-1]=tooMany[0];
  assert.equal(validateFieldGeometry({type:"Polygon",coordinates:[tooMany]}).valid,false);
});

test("A verified boundary must be created inside the caller tenant and is pending review",async()=>{
  const calls=[];
  const client={query:async(sql,params)=>{
    calls.push({sql,params});
    if(sql.includes("FROM field_seasons fs"))return {rows:[{id:seasonId,site_id:"66666666-6666-4666-8666-666666666666",area_hectares:5,status:"growing"}]};
    if(sql.includes("INSERT INTO nodaltra_field_boundaries"))return {rows:[{id:boundaryId,review_status:"pending",boundary_sha256:params[5]}]};
    throw new Error("Unexpected query: "+sql);
  }};
  const sender=responseSender();
  await handleFieldEvidenceApi({
    method:"POST",path:"/api/v1/predictive/field-boundaries",url:new URL("https://staging.example/api/v1/predictive/field-boundaries"),
    client,identity:{tenantId,userId,role:"operator"},readBody:async()=>({fieldSeasonId:seasonId,areaHectares:4.8,geometryGeojson:polygon,sourceClass:"producer_geojson"}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,201);
  assert.equal(sender.get().body.boundary.review_status,"pending");
  assert.equal(calls.length,2);
  assert.equal(calls[0].params[1],tenantId);
});

test("A boundary cannot be verified without explicit evidence confirmation",async()=>{
  const sender=responseSender();
  await handleFieldEvidenceApi({
    method:"PATCH",path:"/api/v1/predictive/field-boundaries/"+boundaryId+"/review",url:new URL("https://staging.example"),
    client:{query:async()=>{throw new Error("Database must not be called");}},
    identity:{tenantId,userId,role:"admin"},readBody:async()=>({status:"verified",evidenceConfirmed:false}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,400);
});

test("Soil profiles require a verified boundary and physically plausible texture/water values",async()=>{
  const sender=responseSender();
  const client={query:async(sql)=>{
    if(sql.includes("INSERT INTO nodaltra_field_soil_profiles"))return {rows:[]};
    throw new Error("Unexpected query");
  }};
  await handleFieldEvidenceApi({
    method:"POST",path:"/api/v1/predictive/soil-profiles",url:new URL("https://staging.example"),
    client,identity:{tenantId,userId,role:"operator"},readBody:async()=>({
      boundaryId,sampleCode:"S-01",sampledAt:"2026-10-01",layerTopCm:0,layerBottomCm:30,
      sandPct:40,siltPct:35,clayPct:25,fieldCapacityVv:0.32,wiltingPointVv:0.16,
      samplingMethod:"laboratory",sourceClass:"official_lab"
    }),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,409);
});

test("Livestock weight and feed APIs do not represent data capture as a calibrated prediction",async()=>{
  const sender=responseSender();
  const client={query:async(sql,params)=>{
    if(sql.includes("INSERT INTO nodaltra_livestock_weight_observations"))return {rows:[{id:"weight-1",weight_kg:420}]};
    if(sql.includes("INSERT INTO nodaltra_livestock_feed_events"))return {rows:[{id:"feed-1",dry_matter_kg:8.8}]};
    if(sql.includes("INSERT INTO nodaltra_livestock_census_observations"))return {rows:[{id:"census-1",head_count:20}]};
    throw new Error("Unexpected query");
  }};
  await handleLivestockEvidenceApi({
    method:"POST",path:"/api/v1/livestock/weight-observations",client,
    identity:{tenantId,userId,role:"operator"},readBody:async()=>({
      productionLotId:lotId,subjectType:"batch_average",weightKg:420,
      measurementMethod:"platform_scale",sourceClass:"measured"
    }),req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,201);
  assert.equal(sender.get().body.status,"recorded_not_model_calibrated");

  const sender2=responseSender();
  await handleLivestockEvidenceApi({
    method:"POST",path:"/api/v1/livestock/feed-events",client,
    identity:{tenantId,userId,role:"operator"},readBody:async()=>({
      productionLotId:lotId,eventType:"consumed",feedName:"Dieta lote 01",quantityKg:10,
      dryMatterPct:88,sourceClass:"measured"
    }),req:{},send:sender2.send,res:{}
  });
  assert.equal(sender2.get().status,201);
  assert.equal(sender2.get().body.fcrEligibility,true);
  assert.equal(sender2.get().body.status,"recorded_not_model_calibrated");

  const sender3=responseSender();
  await handleLivestockEvidenceApi({
    method:"POST",path:"/api/v1/livestock/feed-events",client,
    identity:{tenantId,userId,role:"operator"},readBody:async()=>({
      productionLotId:lotId,eventType:"offered",feedName:"Etiqueta alimento",quantityKg:10,
      dryMatterPct:88,sourceClass:"feed_label"
    }),req:{},send:sender3.send,res:{}
  });
  assert.equal(sender3.get().status,201);

  const sender4=responseSender();
  await handleLivestockEvidenceApi({
    method:"POST",path:"/api/v1/livestock/census-observations",client,
    identity:{tenantId,userId,role:"operator"},readBody:async()=>({
      productionLotId:lotId,headCount:20,deathsSincePrevious:1,
      sourceClass:"physical_count"
    }),req:{},send:sender4.send,res:{}
  });
  assert.equal(sender4.get().status,201);
});


test("Sentinel-2 observations are persisted only through a verified boundary in the authenticated tenant",async()=>{
  const sender=responseSender();
  const calls=[];
  const observation={
    providerCode:"sentinel_2_l2a",
    providerItemId:"S2A_MSIL2A_20261220T164901_N0511_R126_T14QMG_20261220T203020",
    acquiredAt:"2026-12-20T16:49:01Z",
    cloudCoverPct:12.5,
    validPixelPct:84.3,
    pixelSizeM:10,
    ndviMean:0.64,
    ndviMedian:0.65,
    eviMean:0.42,
    ndreMean:0.31,
    ndwiMean:-0.22,
    sourceUri:"https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-2-l2a/items/S2A-test",
    processingVersion:"nodaltra-sentinel2-l2a-index-v1.0.0",
    indexDefinitions:{ndvi:"(B08-B04)/(B08+B04)",boaAddOffsetDn:-1000},
    sourceMetadata:{processingBaseline:"05.11",projEpsg:32614}
  };
  const client={query:async(sql,params)=>{
    calls.push({sql,params});
    if(sql.includes("FROM nodaltra_field_boundaries b JOIN field_seasons"))return {rows:[{id:boundaryId,season_id:seasonId}]};
    if(sql.includes("INSERT INTO nodaltra_satellite_observations"))return {rows:[{id:"satellite-1"}]};
    throw new Error("Unexpected query: "+sql);
  }};
  await handleFieldEvidenceApi({
    method:"POST",path:"/api/v1/predictive/satellite-observations",
    url:new URL("https://staging.example/api/v1/predictive/satellite-observations"),
    client,identity:{tenantId,userId,role:"operator"},
    readBody:async()=>({boundaryId,seasonId,observations:[observation]}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,201);
  assert.equal(sender.get().body.inserted,1);
  assert.equal(calls.length,2);
  assert.equal(calls[0].params[2],tenantId);
  assert.equal(calls[1].params[0],tenantId);
  assert.equal(calls[1].params[1],boundaryId);
  assert.equal(calls[1].params[2],seasonId);
  assert.match(calls[1].sql,/ON CONFLICT/);
});

test("Sentinel-2 insert rejects invalid scene provenance and scenes below quality gates",async()=>{
  const sender=responseSender();
  const calls=[];
  const client={query:async(sql,params)=>{
    calls.push(sql);
    return {rows:[{id:boundaryId}]};
  }};
  const valid={
    providerCode:"sentinel_2_l2a",providerItemId:"scene",
    acquiredAt:"2026-12-20T16:49:01Z",cloudCoverPct:10,validPixelPct:80,pixelSizeM:10,
    ndviMean:0.5,sourceUri:"https://planetarycomputer.microsoft.com/api/stac/v1/items/scene",
    processingVersion:"nodaltra-sentinel2-l2a-index-v1.0.0",indexDefinitions:{},sourceMetadata:{}
  };
  await handleFieldEvidenceApi({
    method:"POST",path:"/api/v1/predictive/satellite-observations",
    url:new URL("https://staging.example/api/v1/predictive/satellite-observations"),
    client,identity:{tenantId,userId,role:"operator"},
    readBody:async()=>({boundaryId,seasonId,observations:[{...valid,validPixelPct:49}]}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,400);
  assert.equal(calls.length,1);
});

test("Only an authenticated owner, admin or operator may write satellite observations",async()=>{
  const sender=responseSender();
  let queried=false;
  await handleFieldEvidenceApi({
    method:"POST",path:"/api/v1/predictive/satellite-observations",
    url:new URL("https://staging.example/api/v1/predictive/satellite-observations"),
    client:{query:async()=>{queried=true;return {rows:[]};}},
    identity:{tenantId,userId,role:"viewer"},readBody:async()=>({}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,403);
  assert.equal(queried,false);
});


test("Sentinel-2 upload validates the entire batch before writing any scene",async()=>{
  const sender=responseSender();
  let inserts=0;
  const client={query:async(sql)=>{
    if(sql.includes("FROM nodaltra_field_boundaries b JOIN field_seasons"))return {rows:[{id:boundaryId,season_id:seasonId}]};
    if(sql.includes("INSERT INTO nodaltra_satellite_observations")){inserts++;return {rows:[{id:"satellite-1"}]};}
    throw new Error("Unexpected query");
  }};
  const base={
    providerCode:"sentinel_2_l2a",
    acquiredAt:"2026-12-20T16:49:01Z",
    cloudCoverPct:10,
    validPixelPct:80,
    pixelSizeM:10,
    ndviMean:0.5,
    sourceUri:"https://planetarycomputer.microsoft.com/api/stac/v1/items/scene",
    processingVersion:"nodaltra-sentinel2-l2a-index-v1.0.0",
    indexDefinitions:{ndvi:"index"},
    sourceMetadata:{processingBaseline:"05.11",projEpsg:32614}
  };
  await handleFieldEvidenceApi({
    method:"POST",path:"/api/v1/predictive/satellite-observations",
    url:new URL("https://staging.example/api/v1/predictive/satellite-observations"),
    client,identity:{tenantId,userId,role:"operator"},
    readBody:async()=>({boundaryId,seasonId,observations:[
      {...base,providerItemId:"scene-valid"},
      {...base,providerItemId:"scene-invalid",validPixelPct:20}
    ]}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,400);
  assert.equal(inserts,0);
});

test("Authenticated field-evidence GET returns GeoJSON only for the caller's own season",async()=>{
  const sender=responseSender();
  const calls=[];
  const client={query:async(sql)=>{
    calls.push(sql);
    if(sql.includes("SELECT id,crop,variety,cycle"))return {rows:[{id:seasonId,crop:"Maíz"}]};
    if(sql.includes("SELECT id,site_id,season_id,geometry_geojson"))return {rows:[{id:boundaryId,season_id:seasonId,review_status:"verified",geometry_geojson:polygon}]};
    if(sql.includes("FROM nodaltra_field_soil_profiles"))return {rows:[]};
    if(sql.includes("FROM nodaltra_satellite_observations"))return {rows:[]};
    if(sql.includes("FROM harvest_events"))return {rows:[{id:"harvest-1",gross_quantity:100,saleable_quantity:90,rejected_quantity:5,lost_quantity:5,unit:"kg"}]};
    if(sql.includes("FROM field_observations"))return {rows:[{id:"field-observation-1",observation_type:"soil",source_class:"producer_sensor"}]};
    throw new Error("Unexpected query: "+sql);
  }};
  await handleFieldEvidenceApi({
    method:"GET",path:"/api/v1/predictive/field-evidence",
    url:new URL("https://staging.example/api/v1/predictive/field-evidence?seasonId="+seasonId),
    client,identity:{tenantId,userId,role:"viewer"},readBody:async()=>({}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,200);
  assert.deepEqual(sender.get().body.boundaries[0].geometry_geojson,polygon);
  assert.equal(sender.get().body.harvestOutcomes.length,1);
  assert.equal(sender.get().body.fieldObservations.length,1);
  assert.equal(sender.get().body.captureReadiness.harvestOutcomeCount,1);
  assert.equal(calls[0].includes("tenant_id=$2"),true);
});


test("Verifying a replacement parcel boundary supersedes the prior verified boundary and records an audit event",async()=>{
  const sender=responseSender();
  const calls=[];
  const client={query:async(sql,params)=>{
    calls.push({sql,params});
    if(sql.includes("SELECT id,season_id FROM nodaltra_field_boundaries"))return {rows:[{id:boundaryId,season_id:seasonId}]};
    if(sql.includes("review_status='superseded'"))return {rows:[]};
    if(sql.includes("RETURNING id,season_id,site_id,boundary_area_ha"))return {rows:[{id:boundaryId,season_id:seasonId,review_status:"verified"}]};
    if(sql.includes("INSERT INTO audit_log"))return {rows:[]};
    throw new Error("Unexpected query: "+sql);
  }};
  await handleFieldEvidenceApi({
    method:"PATCH",path:"/api/v1/predictive/field-boundaries/"+boundaryId+"/review",
    url:new URL("https://staging.example"),
    client,identity:{tenantId,userId,role:"owner"},
    readBody:async()=>({status:"verified",evidenceConfirmed:true,reviewNote:"Levantamiento cotejado con el predio."}),
    req:{},send:sender.send,res:{}
  });
  assert.equal(sender.get().status,200);
  assert.equal(sender.get().body.boundary.review_status,"verified");
  assert.ok(calls.some(call=>call.sql.includes("review_status='superseded'")&&call.params[1]===tenantId));
  assert.ok(calls.some(call=>call.sql.includes("INSERT INTO audit_log")));
});


test("Livestock dossier separates longitudinal measurements from model calibration",async()=>{
  const sender=responseSender();
  const client={query:async(sql)=>{
    if(sql.includes("FROM production_lots WHERE id=$1"))return {rows:[{id:lotId,commodity:"Bovino",status:"in_production"}],rowCount:1};
    if(sql.includes("FROM nodaltra_livestock_weight_observations"))return {
      rows:[{id:"w1",observed_at:"2026-08-01T12:00:00Z",weight_kg:380,source_class:"measured"},
            {id:"w2",observed_at:"2026-09-01T12:00:00Z",weight_kg:410,source_class:"measured"}],rowCount:2
    };
    if(sql.includes("FROM nodaltra_livestock_feed_events"))return {
      rows:[{id:"f1",event_type:"consumed",dry_matter_kg:"90",source_class:"measured"}],rowCount:1
    };
    if(sql.includes("FROM nodaltra_livestock_census_observations"))return {
      rows:[{id:"c1",deaths_since_previous:1,observed_at:"2026-08-01T12:00:00Z"},
            {id:"c2",deaths_since_previous:0,observed_at:"2026-09-01T12:00:00Z"}],rowCount:2
    };
    throw new Error("Unexpected query: "+sql);
  }};
  await handleLivestockEvidenceApi({
    method:"GET",path:"/api/v1/livestock/evidence",client,
    identity:{tenantId,userId,role:"viewer"},
    readBody:async()=>({}),
    req:{url:"/api/v1/livestock/evidence?productionLotId="+lotId},
    send:sender.send,res:{}
  });
  assert.equal(sender.get().status,200);
  assert.equal(sender.get().body.captureReadiness.weightObservationCount,2);
  assert.equal(sender.get().body.captureReadiness.totalRecordedDryMatterKg,90);
  assert.equal(sender.get().body.captureReadiness.totalRecordedDeaths,1);
  assert.equal(sender.get().body.modelReadiness.status,"not_calibrated");
  assert.match(sender.get().body.modelReadiness.feedConversion,/blocked/);
});
