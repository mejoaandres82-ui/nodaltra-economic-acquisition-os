#!/usr/bin/env node
import { fromUrl } from "geotiff";
import proj4 from "proj4";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  SENTINEL2_PROCESSING_VERSION,
} from "../src/agri/predictive/sentinel2-processing.mjs";
import { validateFieldGeometry } from "../src/agri/predictive/field-evidence-http.mjs";

const STAC="https://planetarycomputer.microsoft.com/api/stac/v1";
const SAS="https://planetarycomputer.microsoft.com/api/sas/v1/token/sentinel-2-l2a";
const SUPABASE="https://api.supabase.com/v1";
const PROJECT_DEFAULT="xsiwxnjrfnnlujgfctsn";
const MAX_SCENES_HARD_LIMIT=40;
const MAX_WINDOW_PIXELS=1000000;
const PROJECTED_CRS="EPSG:32614";
const UTM14="+proj=utm +zone=14 +datum=WGS84 +units=m +no_defs +type=crs";
proj4.defs(PROJECTED_CRS,UTM14);

function parseArgs(argv){
  const args={};
  for(let i=0;i<argv.length;i++){
    if(!argv[i].startsWith("--"))continue;
    const key=argv[i].slice(2);
    const value=argv[i+1]&&!argv[i+1].startsWith("--")?argv[++i]:true;
    args[key]=value;
  }
  return args;
}
function sqlString(value){return "'"+String(value).replaceAll("'","''")+"'";}
function rows(payload){
  if(Array.isArray(payload))return payload;
  for(const key of ["result","data","rows","results"]){
    if(Array.isArray(payload?.[key]))return payload[key];
    if(Array.isArray(payload?.[key]?.rows))return payload[key].rows;
  }
  return [];
}
function isUuid(value){return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value||""));}
function validDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value||"")))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
function canonicalDate(value){return new Date(value).toISOString().slice(0,10);}
function requestTimeout(ms=90000){return AbortSignal.timeout(ms);}
async function fetchJson(url,{method="GET",body,headers={},retries=3,timeoutMs=90000}={}){
  let lastError;
  for(let attempt=0;attempt<=retries;attempt++){
    try{
      const response=await fetch(url,{
        method,headers:{accept:"application/json",...headers,...(body?{"content-type":"application/json"}:{})},
        ...(body?{body:JSON.stringify(body)}:{}),signal:requestTimeout(timeoutMs)
      });
      if(response.status===429||response.status>=500){
        const retryAfter=Number(response.headers.get("retry-after"))||Math.ceil(0.8*Math.pow(2,attempt));
        throw Object.assign(new Error("HTTP "+response.status+" from "+new URL(url).hostname),{retryable:true,retryAfter});
      }
      if(!response.ok)throw new Error("HTTP "+response.status+" from "+new URL(url).hostname);
      return await response.json();
    }catch(error){
      lastError=error;
      if(attempt>=retries||(!error.retryable&&!(error.name==="AbortError"||error.name==="TimeoutError")))break;
      await new Promise(resolve=>setTimeout(resolve,Math.min(10000,(error.retryAfter||Math.pow(2,attempt))*1000)));
    }
  }
  throw lastError||new Error("HTTP request failed.");
}
async function databaseQuery(projectRef,token,sql,{readOnly=false}={}){
  const payload=await fetchJson(SUPABASE+"/projects/"+encodeURIComponent(projectRef)+"/database/query",{
    method:"POST",headers:{Authorization:"Bearer "+token},body:{query:sql,...(readOnly?{read_only:true}:{})}
  });
  if(payload?.success===false){
    const message=(payload.errors||[]).map(item=>item.message||item.code).join("; ")||payload.message||"Supabase query failed.";
    throw new Error("Supabase Database API: "+message);
  }
  return rows(payload);
}
export function projectCoordinate([longitude,latitude]){
  if(longitude < -102 || longitude >= -96 || latitude < 0 || latitude > 50){
    throw new Error("This processor currently accepts Querétaro field boundaries in UTM zone 14N only (longitude -102 to -96, northern hemisphere).");
  }
  return proj4("EPSG:4326",PROJECTED_CRS,[longitude,latitude]);
}
export function projectGeometry(geometry){
  const map=coordinates=>{
    if(Array.isArray(coordinates)&&coordinates.length>=2&&Number.isFinite(Number(coordinates[0]))&&Number.isFinite(Number(coordinates[1]))){
      return projectCoordinate([Number(coordinates[0]),Number(coordinates[1])]);
    }
    return coordinates.map(map);
  };
  return {...geometry,coordinates:map(geometry.coordinates)};
}
export function itemBaseline(item){
  const raw=item?.properties?.["s2:processing_baseline"]??item?.properties?.["processing:version"];
  const match=String(raw??"").trim().match(/^(\d{1,2})\.(\d{1,2})$/);
  if(!match)return null;
  return {major:Number(match[1]),minor:Number(match[2]),text:match[1].padStart(2,"0")+"."+match[2].padStart(2,"0")};
}
export function signedAssetHref(href,token){
  if(!/^https:\/\/[^/]+\.blob\.core\.windows\.net\//i.test(String(href||"")))throw new Error("Sentinel-2 asset URL is not a Microsoft Planetary Computer Azure Blob asset.");
  const url=new URL(href);
  const existing=url.search?url.search.slice(1)+"&":"";
  url.search="?"+existing+String(token).replace(/^\?/,"");
  return url.toString();
}
function assetMetadata(item,key){
  const asset=item.assets?.[key];
  if(!asset?.href)throw new Error("STAC item is missing required asset "+key+".");
  const epsg=Number(asset["proj:epsg"]??item.properties?.["proj:epsg"]);
  if(epsg!==32614)throw new Error("STAC asset "+key+" has EPSG:"+epsg+"; only EPSG:32614 is enabled for Querétaro.");
  const transform=asset["proj:transform"],shape=asset["proj:shape"];
  if(!Array.isArray(transform)||transform.length!==6||!transform.every(Number.isFinite)||
     !Array.isArray(shape)||shape.length!==2||!shape.every(value=>Number.isInteger(value)&&value>0)){
    throw new Error("STAC asset "+key+" is missing valid proj:transform/proj:shape metadata.");
  }
  return {href:asset.href,transform,shape,gsd:Number(asset.gsd)||null};
}
function collectCoordinates(geometry,output=[]){
  const visit=coordinates=>{
    if(Array.isArray(coordinates)&&coordinates.length>=2&&Number.isFinite(Number(coordinates[0]))&&Number.isFinite(Number(coordinates[1]))){
      output.push(coordinates);
      return;
    }
    for(const child of coordinates||[])visit(child);
  };
  visit(geometry.coordinates);
  return output;
}
function transformInverse(transform,x,y){
  const [a,b,c,d,e,f]=transform,det=a*e-b*d;
  if(Math.abs(det)<1e-12)throw new Error("STAC asset transform is not invertible.");
  const dx=x-c,dy=y-f;
  return [(e*dx-b*dy)/det,(-d*dx+a*dy)/det];
}
function transformPixelCenter(transform,column,row){
  const [a,b,c,d,e,f]=transform,cc=column+0.5,rr=row+0.5;
  return [a*cc+b*rr+c,d*cc+e*rr+f];
}
function calculateWindow(geometry,asset){
  const positions=collectCoordinates(geometry).map(point=>transformInverse(asset.transform,point[0],point[1]));
  if(!positions.length)throw new Error("Projected parcel geometry is empty.");
  const left=Math.max(0,Math.floor(Math.min(...positions.map(p=>p[0])))-1);
  const top=Math.max(0,Math.floor(Math.min(...positions.map(p=>p[1])))-1);
  const right=Math.min(asset.shape[1],Math.ceil(Math.max(...positions.map(p=>p[0])))+1);
  const bottom=Math.min(asset.shape[0],Math.ceil(Math.max(...positions.map(p=>p[1])))+1);
  if(right<=left||bottom<=top)return null;
  const pixels=(right-left)*(bottom-top);
  if(pixels>MAX_WINDOW_PIXELS)throw new Error("Parcel is too large for the configured local COG window ("+pixels+" pixels).");
  return {window:[left,top,right,bottom],left,top,width:right-left,height:bottom-top,pixels};
}
async function readBand(item,key,sasToken,projectedGeometry){
  const asset=assetMetadata(item,key),window=calculateWindow(projectedGeometry,asset);
  if(!window)return null;
  const source=await fromUrl(signedAssetHref(asset.href,sasToken));
  const image=await source.getImage();
  const rasters=await image.readRasters({window:window.window});
  const data=rasters[0];
  if(!data||data.length!==window.width*window.height)throw new Error("GeoTIFF "+key+" returned an unexpected raster window size.");
  return {...asset,...window,data};
}
function sampleAtWorld(band,x,y){
  const [column,row]=transformInverse(band.transform,x,y);
  const localColumn=Math.floor(column)-band.left,localRow=Math.floor(row)-band.top;
  if(localColumn<0||localRow<0||localColumn>=band.width||localRow>=band.height)return null;
  return Number(band.data[localRow*band.width+localColumn]);
}
function reflectance(dn,offset){
  if(!Number.isFinite(dn)||dn===0)return null;
  return (dn+offset)/10000;
}
function mean(values){
  return values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
}
function median(values){
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
}
function spectralIndices({blue,green,red,nir,redEdge,narrowNir}){
  const divide=(n,d)=>Math.abs(d)<1e-8?null:n/d;
  return {
    ndvi:divide(nir-red,nir+red),
    evi:divide(2.5*(nir-red),nir+6*red-7.5*blue+1),
    ndwi:divide(green-nir,green+nir),
    ndre:divide(narrowNir-redEdge,narrowNir+redEdge)
  };
}
async function processItem(item,{geometryProjected,sasToken,maxCloudPct,minValidPixelPct}){
  const cloudCover=Number(item.properties?.["eo:cloud_cover"]);
  if(Number.isFinite(cloudCover)&&cloudCover>maxCloudPct)return {status:"skipped_cloud_cover",itemId:item.id,cloudCoverPct:cloudCover};
  const baseline=itemBaseline(item);
  if(!baseline)return {status:"skipped_missing_processing_baseline",itemId:item.id};
  const offset=baseline.major>=4?-1000:0;
  const keys=["B02","B03","B04","B05","B08","B8A","SCL"],bands={};
  for(const key of keys){
    bands[key]=await readBand(item,key,sasToken,geometryProjected);
    if(!bands[key])return {status:"skipped_no_raster_intersection",itemId:item.id,asset:key};
  }
  const red=bands.B04,results={ndvi:[],ndviMedian:[],evi:[],ndwi:[],ndre:[]};
  let polygonPixels=0,clearPixels=0;
  for(let row=0;row<red.height;row++){
    for(let column=0;column<red.width;column++){
      const world=transformPixelCenter(red.transform,red.left+column,red.top+row);
      if(!pointInProjectedGeometry(world,geometryProjected))continue;
      polygonPixels++;
      const scl=sampleAtWorld(bands.SCL,world[0],world[1]);
      if(scl!==4&&scl!==5)continue;
      const raw={
        blue:sampleAtWorld(bands.B02,world[0],world[1]),
        green:sampleAtWorld(bands.B03,world[0],world[1]),
        red:sampleAtWorld(bands.B04,world[0],world[1]),
        nir:sampleAtWorld(bands.B08,world[0],world[1]),
        redEdge:sampleAtWorld(bands.B05,world[0],world[1]),
        narrowNir:sampleAtWorld(bands.B8A,world[0],world[1])
      };
      const physical=Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,reflectance(value,offset)]));
      if(Object.values(physical).some(value=>value===null||!Number.isFinite(value)))continue;
      clearPixels++;
      const indices=spectralIndices(physical);
      for(const [key,value] of Object.entries(indices))if(Number.isFinite(value))results[key].push(value);
    }
  }
  const validPixelPct=polygonPixels?clearPixels/polygonPixels*100:0;
  if(polygonPixels<4)return {status:"skipped_insufficient_polygon_pixels",itemId:item.id,polygonPixels,validPixelPct};
  if(validPixelPct<minValidPixelPct)return {status:"skipped_low_valid_pixel_coverage",itemId:item.id,polygonPixels,clearPixels,validPixelPct};
  const itemUrl=item.links?.find(link=>link.rel==="self")?.href||
    "https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-2-l2a/items/"+encodeURIComponent(item.id);
  const sourceHash=createHash("sha256").update(JSON.stringify({
    id:item.id,datetime:item.properties?.datetime,baseline:baseline.text,assets:keys.map(key=>item.assets[key]?.href)
  })).digest("hex");
  const round=value=>Number.isFinite(value)?Number(value.toFixed(6)):null;
  return {
    status:"processed",
    itemId:item.id,
    observation:{
      providerCode:"sentinel_2_l2a",
      providerItemId:item.id,
      acquiredAt:item.properties?.datetime,
      cloudCoverPct:Number.isFinite(cloudCover)?cloudCover:null,
      validPixelPct:Number(validPixelPct.toFixed(2)),
      pixelSizeM:Number(bands.B04.gsd)||10,
      ndviMean:round(mean(results.ndvi)),
      ndviMedian:round(median(results.ndvi)),
      eviMean:round(mean(results.evi)),
      ndreMean:round(mean(results.ndre)),
      ndwiMean:round(mean(results.ndwi)),
      sourceUri:itemUrl,
      processingVersion:SENTINEL2_PROCESSING_VERSION,
      indexDefinitions:{
        reflectance:"(DN + BOA_ADD_OFFSET) / QUANTIFICATION_VALUE",
        quantificationValue:10000,
        boaAddOffsetDn:offset,
        processingBaseline:baseline.text,
        ndvi:"(B08 - B04) / (B08 + B04)",
        evi:"2.5 * (B08 - B04) / (B08 + 6*B04 - 7.5*B02 + 1)",
        ndre:"(B8A - B05) / (B8A + B05), 20m bands resampled by nearest-neighbour sampling onto the 10m B04 grid",
        ndwi:"(B03 - B08) / (B03 + B08)",
        validSclClasses:[4,5],
        excludedSclClasses:[0,1,2,3,6,7,8,9,10,11],
        polygonPixels,clearPixels,
        indexPixelCounts:Object.fromEntries(Object.entries(results).map(([key,value])=>[key,value.length])),
        nativeBandResolutionsM:Object.fromEntries(keys.map(key=>[key,bands[key].gsd])),
        method:"local_node_geotiff_cog_windowed_read"
      },
      sourceMetadata:{
        stacCollection:"sentinel-2-l2a",
        stacItemId:item.id,
        platform:item.properties?.platform||item.properties?.["constellation"]||null,
        processingBaseline:baseline.text,
        cloudCoverScenePct:Number.isFinite(cloudCover)?cloudCover:null,
        sourceItemSha256:sourceHash,
        sourceItemUrl:itemUrl,
        projEpsg:32614,
        reflectanceQuantificationValue:10000,
        boaAddOffsetDn:offset
      }
    }
  };
}
function pointInRing(point,ring){
  const [x,y]=point;let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [xi,yi]=ring[i],[xj,yj]=ring[j];
    const dx=xj-xi,dy=yj-yi,cross=(x-xi)*dy-(y-yi)*dx;
    if(Math.abs(cross)<1e-7&&x>=Math.min(xi,xj)-1e-7&&x<=Math.max(xi,xj)+1e-7&&y>=Math.min(yi,yj)-1e-7&&y<=Math.max(yi,yj)+1e-7)return true;
    if(((yi>y)!==(yj>y))&&(x<(dx*(y-yi))/(dy||1e-30)+xi))inside=!inside;
  }
  return inside;
}
function pointInProjectedGeometry(point,geometry){
  const polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.coordinates;
  return polygons.some(polygon=>polygon.length&&pointInRing(point,polygon[0])&&!polygon.slice(1).some(ring=>pointInRing(point,ring)));
}
async function collectItems(geometry,{fromDate,toDate,maxItems,maxCloudPct}){
  const body={
    collections:["sentinel-2-l2a"],
    intersects:geometry,
    datetime:fromDate+"/"+toDate,
    limit:100,
    query:{"eo:cloud_cover":{lt:maxCloudPct}}
  };
  const result=await fetchJson(STAC+"/search",{method:"POST",body});
  const features=Array.isArray(result.features)?result.features:[];
  return features
    .filter(item=>item?.id&&item?.assets)
    .sort((a,b)=>String(b.properties?.datetime||"").localeCompare(String(a.properties?.datetime||"")))
    .slice(0,maxItems);
}
async function getCollectionToken(){
  const payload=await fetchJson(SAS);
  if(typeof payload.token!=="string"||payload.token.length<10)throw new Error("Planetary Computer did not return a valid Sentinel-2 collection SAS token.");
  const expiry=payload["msft:expiry"];
  if(expiry&&new Date(expiry).getTime()<=Date.now()+60000)throw new Error("Planetary Computer SAS token expires too soon.");
  return payload.token;
}
export async function runSentinel2Ingestion(){
  const args=parseArgs(process.argv.slice(2));
  const projectRef=String(args["project-ref"]||process.env.NODALTRA_SUPABASE_PROJECT_REF||PROJECT_DEFAULT);
  const tenantId=String(args["tenant-id"]||process.env.NODALTRA_TENANT_ID||"");
  const seasonId=String(args["season-id"]||process.env.NODALTRA_FIELD_SEASON_ID||"");
  const token=String(process.env.SUPABASE_ACCESS_TOKEN||"").trim().replace(/^Bearer\s+/i,"");
  const maxItems=Math.max(1,Math.min(MAX_SCENES_HARD_LIMIT,Number(args["max-items"]||20)));
  const maxCloudPct=Math.max(0,Math.min(100,Number(args["max-cloud-pct"]||30)));
  const minValidPixelPct=Math.max(0,Math.min(100,Number(args["min-valid-pixel-pct"]||50)));
  const write=args.write===true;
  if(!/^[a-z0-9]{20}$/.test(projectRef))throw new Error("Invalid Supabase project ref.");
  if(!isUuid(tenantId)||!isUuid(seasonId))throw new Error("Supply --tenant-id and --season-id UUIDs or their NODALTRA_* environment variables.");
  if(!token)throw new Error("SUPABASE_ACCESS_TOKEN is required. Reuse the existing scoped PAT; it is never read from command arguments.");
  const [fromOverride,toOverride]=[args.from||null,args.to||null];
  if(fromOverride&&!validDate(fromOverride))throw new Error("--from must be YYYY-MM-DD.");
  if(toOverride&&!validDate(toOverride))throw new Error("--to must be YYYY-MM-DD.");

  const selected=rows(await databaseQuery(projectRef,token,
    "SELECT b.id AS boundary_id,b.geometry_geojson,b.boundary_area_ha,b.boundary_sha256,b.review_status,"+
    "fs.id AS season_id,fs.crop,fs.variety,fs.cycle,fs.planted_at,fs.expected_harvest_start,fs.expected_harvest_end "+
    "FROM nodaltra_field_boundaries b JOIN field_seasons fs ON fs.id=b.season_id AND fs.tenant_id=b.tenant_id "+
    "WHERE b.tenant_id="+sqlString(tenantId)+" AND b.season_id="+sqlString(seasonId)+" AND b.review_status='verified' "+
    "ORDER BY b.reviewed_at DESC LIMIT 1",{readOnly:true}
  ))[0];
  if(!selected)throw new Error("No verified field boundary exists for this tenant/season. Submit a real boundary and approve it before Sentinel-2 processing.");
  const checked=validateFieldGeometry(selected.geometry_geojson);
  if(!checked.valid)throw new Error("Stored parcel geometry failed validation: "+checked.error);
  if(checked.hash!==selected.boundary_sha256)throw new Error("Stored boundary SHA-256 does not match the canonical GeoJSON. Reconcile the boundary before imagery processing.");
  const fromDate=fromOverride||selected.planted_at||selected.expected_harvest_start;
  const today=canonicalDate(new Date());
  const toDate=toOverride||selected.expected_harvest_end||today;
  if(!fromDate||!validDate(String(fromDate).slice(0,10)))throw new Error("The field season needs a verified planting/start date before satellite analysis.");
  const boundedTo=canonicalDate(new Date(toDate)>new Date(today)?today:toDate);
  const normalizedFrom=String(fromDate).slice(0,10);
  if(!validDate(normalizedFrom)||!validDate(boundedTo)||boundedTo<normalizedFrom)throw new Error("Satellite date window is invalid or ends before planting.");
  const span=(new Date(boundedTo+"T00:00:00Z")-new Date(normalizedFrom+"T00:00:00Z"))/86400000;
  if(span>550)throw new Error("Satellite query is limited to 550 days per execution. Process long-lived/perennial cycles in separate windows.");
  const geometryProjected=projectGeometry(selected.geometry_geojson);
  const items=await collectItems(selected.geometry_geojson,{fromDate:normalizedFrom,toDate:boundedTo,maxItems,maxCloudPct});
  if(!items.length)throw new Error("Planetary Computer returned no Sentinel-2 L2A scenes for this parcel/date/cloud filter.");
  const sasToken=await getCollectionToken();
  const results=[];
  for(const item of items){
    try{
      results.push(await processItem(item,{geometryProjected,sasToken,maxCloudPct,minValidPixelPct}));
    }catch(error){
      results.push({status:"failed",itemId:item.id,error:error.message});
    }
  }
  const successful=results.filter(result=>result.status==="processed");
  let inserted=0;
  if(write){
    if(!successful.length)throw new Error("No valid Sentinel-2 observations passed the coverage/data-quality gates; no rows written.");
    for(const result of successful){
      const observation=result.observation;
      const sql=
        "INSERT INTO nodaltra_satellite_observations(tenant_id,boundary_id,season_id,provider_code,provider_item_id,acquired_at,cloud_cover_pct,valid_pixel_pct,pixel_size_m,ndvi_mean,ndvi_median,evi_mean,ndre_mean,ndwi_mean,source_uri,processing_version,index_definitions,source_metadata) "+
        "VALUES("+[
          sqlString(tenantId),sqlString(selected.boundary_id),sqlString(selected.season_id),sqlString(observation.providerCode),
          sqlString(observation.providerItemId),sqlString(observation.acquiredAt),observation.cloudCoverPct===null?"NULL":String(observation.cloudCoverPct),
          String(observation.validPixelPct),String(observation.pixelSizeM),
          observation.ndviMean===null?"NULL":String(observation.ndviMean),observation.ndviMedian===null?"NULL":String(observation.ndviMedian),
          observation.eviMean===null?"NULL":String(observation.eviMean),observation.ndreMean===null?"NULL":String(observation.ndreMean),
          observation.ndwiMean===null?"NULL":String(observation.ndwiMean),sqlString(observation.sourceUri),sqlString(observation.processingVersion),
          sqlString(JSON.stringify(observation.indexDefinitions))+"::jsonb",sqlString(JSON.stringify(observation.sourceMetadata))+"::jsonb"
        ].join(",")+") ON CONFLICT(tenant_id,boundary_id,provider_code,provider_item_id,processing_version) DO NOTHING RETURNING id";
      const saved=rows(await databaseQuery(projectRef,token,sql));
      if(saved.length)inserted++;
    }
  }
  process.stdout.write(JSON.stringify({
    status:write?"completed":"dry_run",
    databaseWrites:write,
    projectRef,
    tenantId,
    fieldSeasonId:seasonId,
    boundaryId:selected.boundary_id,
    boundaryAreaHectares:Number(selected.boundary_area_ha),
    boundarySha256:selected.boundary_sha256,
    dateWindow:{from:normalizedFrom,to:boundedTo},
    provider:"Microsoft Planetary Computer / Sentinel-2 Level-2A",
    stacCollection:"sentinel-2-l2a",
    processingVersion:SENTINEL2_PROCESSING_VERSION,
    sceneLimit:maxItems,
    maxSceneCloudCoverPct:maxCloudPct,
    minimumParcelValidPixelPct:minValidPixelPct,
    scenesReturned:items.length,
    scenesProcessed:successful.length,
    rowsInserted:inserted,
    results:results.map(result=>({
      status:result.status,itemId:result.itemId,cloudCoverPct:result.observation?.cloudCoverPct??result.cloudCoverPct??null,
      validPixelPct:result.observation?.validPixelPct??result.validPixelPct??null,
      ndviMean:result.observation?.ndviMean??null,eviMean:result.observation?.eviMean??null,
      ndreMean:result.observation?.ndreMean??null,ndwiMean:result.observation?.ndwiMean??null,
      error:result.error??null
    })),
    notice:"Only derived parcel statistics and metadata are stored. Raw imagery is read from public COG assets and is not copied to R2 or PostgreSQL. Satellite indices are not yield estimates or agronomic prescriptions."
  },null,2)+"\n");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  runSentinel2Ingestion().catch(error=>{
    process.stderr.write("Sentinel-2 processing failed: "+String(error.message||error).replace(/Bearer\s+\S+/gi,"Bearer [REDACTED]")+"\n");
    process.exitCode=1;
  });
}
