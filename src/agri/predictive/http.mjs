import { readFile } from "node:fs/promises";
import {
  buildRegionalClimateProfile, validateRegionalYieldModel
} from "./models.mjs";
import {
  getClimateWindow,getNasaPowerHistory,getOfficialMunicipalYields,
  savePredictiveRun,listPredictiveRuns
} from "./repository.mjs";
import { buildYieldBaseline } from "../forecast.mjs";

const writeRoles=new Set(["owner","admin","operator"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(send,res,status,message)=>send(res,status,{error:message});
const municipalities=JSON.parse(await readFile(new URL("../../../config/queretaro-municipalities.json",import.meta.url),"utf8"));
const municipalityByName=new Map(municipalities.map(item=>[item.municipality.toLocaleLowerCase("es-MX"),item]));

function allowed(identity,send,res) {
  if (!writeRoles.has(identity.role)) { fail(send,res,403,"Insufficient tenant role."); return false; }
  return true;
}
function dateWindow() {
  return getClimateWindow({now:new Date(),years:10,lagDays:7});
}

async function localYieldBaseline(client,{tenantId,season}) {
  const historical=await client.query(
    "SELECT fs.id,fs.area_hectares,SUM(CASE WHEN h.unit='kg' THEN h.gross_quantity WHEN h.unit='ton' THEN h.gross_quantity*1000 ELSE NULL END) AS gross_kg "+
    "FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id "+
    "JOIN harvest_events h ON h.season_id=fs.id AND h.tenant_id=fs.tenant_id "+
    "WHERE fs.tenant_id=$1 AND fs.status='closed' AND lower(fs.crop)=lower($2) "+
    "AND fs.production_system=$3 AND lower(ps.municipality)=lower($4) "+
    "GROUP BY fs.id,fs.area_hectares HAVING COUNT(*) FILTER (WHERE h.unit NOT IN ('kg','ton'))=0",
    [tenantId,season.crop,season.production_system,season.municipality]
  );
  const yields=historical.rows.map(row=>Number(row.gross_kg)/Number(row.area_hectares))
    .filter(value=>Number.isFinite(value)&&value>0);
  return buildYieldBaseline({
    areaHectares:season.area_hectares,historicalYieldsKgHa:yields,currentCrop:season.crop,
    productionSystem:season.production_system,minimumCycles:5
  });
}

export async function handlePredictiveApi({method,path,url,client,identity,readBody,req,send,res}) {
  if (method==="GET" && path==="/api/v1/predictive/municipalities") {
    return send(res,200,{municipalities,coordinateDisclaimer:"Coordenadas de cabeceras municipales según INEGI; no son centroides de polígonos ni coordenadas de parcelas."});
  }

  if (method==="GET" && path==="/api/v1/predictive/runs") {
    return send(res,200,{runs:await listPredictiveRuns(client,{
      municipality:url.searchParams.get("municipality")||null,
      limit:url.searchParams.get("limit")||20
    })});
  }

  if (method==="POST" && path==="/api/v1/predictive/assess") {
    if (!allowed(identity,send,res)) return true;
    const input=await readBody(req);
    const municipalityName=String(input.municipality||"").trim();
    const location=municipalityByName.get(municipalityName.toLocaleLowerCase("es-MX"));
    if (!location) return fail(send,res,400,"Selecciona uno de los 18 municipios válidos de Querétaro."),true;
    let season=null;
    if (input.fieldSeasonId) {
      if (!uuid.test(input.fieldSeasonId)) return fail(send,res,400,"Invalid field season ID."),true;
      const found=await client.query(
        "SELECT fs.*,ps.municipality,ps.state FROM field_seasons fs "+
        "JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id "+
        "WHERE fs.id=$1 AND fs.tenant_id=$2 LIMIT 1",
        [input.fieldSeasonId,identity.tenantId]
      );
      if (!found.rows[0]) return fail(send,res,404,"Field season not found in this tenant."),true;
      season=found.rows[0];
      if (season.municipality.toLocaleLowerCase("es-MX")!==location.municipality.toLocaleLowerCase("es-MX")) {
        return fail(send,res,400,"Field season municipality does not match the requested municipality."),true;
      }
      if(input.cropCycle&&season.cycle&&input.cropCycle!==season.cycle) {
        return fail(send,res,400,"Selected SIAP crop cycle does not match the selected field season."),true;
      }
      const seasonWaterModality=season.irrigation_method==="rainfed"?"rainfed":
        season.irrigation_method?"irrigated":null;
      if(input.waterModality&&seasonWaterModality&&input.waterModality!==seasonWaterModality) {
        return fail(send,res,400,"Selected SIAP water modality does not match the selected field season."),true;
      }
    }
    const crop=String(input.crop||season?.crop||"").trim().slice(0,100)||null;
    const {startDate,endDate}=dateWindow();
    const climate=await getNasaPowerHistory(client,{
      tenantId:identity.tenantId,location,startDate,endDate
    });
    const model=buildRegionalClimateProfile({records:climate.records,location});
    model.dataFreshness={
      fetchedAt:climate.fetchedAt,cacheHit:climate.cache?.hit===true,
      staleCache:climate.cache?.stale===true,requestedEndDate:endDate,
      observedEndDate:climate.endDate
    };
    model.recommendations=model.recommendations.map(item=>({
      ...item,evidenceRefs:item.evidence.map(code=>model.sourceRefs.find(source=>source.code===code)||
        {code,publisher:"Research / official source registry",url:null})
    }));

    let officialYieldModel=null;
    let localBaseline=null;
    let officialYieldRows=0;
    if (crop) {
      const selectedCycle=input.cropCycle||season?.cycle||null;
      const selectedWaterModality=input.waterModality||
        (season?.irrigation_method==="rainfed"?"rainfed":
          season?.irrigation_method?"irrigated":null);
      const officialRows=await getOfficialMunicipalYields(client,{
        tenantId:identity.tenantId,municipality:location.municipality,crop,
        cropCycle:selectedCycle,waterModality:selectedWaterModality
      });
      officialYieldRows=officialRows.length;
      officialYieldModel=validateRegionalYieldModel(officialRows,climate.records);
      model.yieldModel={
        scope:"municipal_crop",
        crop,
        selectedCohort:{cropCycle:selectedCycle,waterModality:selectedWaterModality},
        officialRows:officialYieldRows,
        result:officialYieldModel,
        warning:"Modelo municipal experimental; no sustituye un pronóstico de parcela. Sólo se expone si supera validación cronológica frente al baseline."
      };
    }
    if (season) {
      localBaseline=await localYieldBaseline(client,{tenantId:identity.tenantId,season});
      model.fieldSeasonContext={
        fieldSeasonId:season.id,crop:season.crop,productionSystem:season.production_system,
        areaHectares:Number(season.area_hectares),
        localHarvestBaseline:localBaseline,
        warning:"El histórico de la empresa se mantiene separado de las estadísticas SIAP; no se mezclan ambos niveles de observación."
      };
    }
    model.dataProvenance={
      climateProvider:"NASA_POWER_DAILY",
      climateStartDate:climate.startDate,climateEndDate:climate.endDate,
      geography:"municipal_headquarters",
      cropYieldSource:crop?"official_production_statistics_SIAP_or_SIACON":null,
      localHarvestSource:season?"tenant_harvest_events":null
    };
    const saved=await savePredictiveRun(client,{
      tenantId:identity.tenantId,identity,model,municipality:location.municipality,
      geographyType:season?"field_season":"municipality",
      seasonId:season?.id||null,crop
    });
    return send(res,200,{
      runId:saved.id,createdAt:saved.created_at,climateCache:climate.cache,
      officialYieldRows,model
    });
  }
  return false;
}
