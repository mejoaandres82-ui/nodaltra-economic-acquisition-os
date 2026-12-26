import { readFile } from "node:fs/promises";
import {
  buildRegionalClimateProfile, validateRegionalYieldModel
} from "./models.mjs";
import {
  getClimateWindow,getNasaPowerHistory,getOfficialMunicipalYields,getPublishedDemandSignals,listOfficialCropCohorts,officialCropAliases,
  savePredictiveRun,listPredictiveRuns
} from "./repository.mjs";
import { buildYieldBaseline } from "../forecast.mjs";
import { getMetNoForecastCached } from "./forecast-repository.mjs";
import { handleFieldEvidenceApi } from "./field-evidence-http.mjs";

const writeRoles=new Set(["owner","admin","operator"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(send,res,status,message)=>send(res,status,{error:message});
const municipalities=JSON.parse(await readFile(new URL("../../../config/queretaro-municipalities.json",import.meta.url),"utf8"));
const normalizeMunicipality=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim();
const municipalityByName=new Map(municipalities.map(item=>[normalizeMunicipality(item.municipality),item]));
const normalizeCycle=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const canonicalCycle=value=>{const cycle=normalizeCycle(value);if(["pv","spring_summer","primavera-verano","primavera verano","primavera verano (pv)"].includes(cycle))return "spring_summer";if(["oi","autumn_winter","otoño-invierno","otono-invierno","otono invierno"].includes(cycle))return "autumn_winter";return cycle;};
const canonicalWater=value=>{const mode=normalizeCycle(value);if(["rainfed","temporal","secano"].includes(mode))return "rainfed";if(["irrigated","riego","irrigado"].includes(mode))return "irrigated";return mode;};

function allowed(identity,send,res) {
  if (!writeRoles.has(identity.role)) { fail(send,res,403,"Insufficient tenant role."); return false; }
  return true;
}
function dateWindow() {
  return getClimateWindow({now:new Date(),years:30});
}

async function localYieldBaseline(client,{tenantId,season}) {
  const historical=await client.query(
    "SELECT fs.id,fs.area_hectares,SUM(CASE WHEN h.unit='kg' THEN h.gross_quantity WHEN h.unit='ton' THEN h.gross_quantity*1000 ELSE NULL END) AS gross_kg "+
    "FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id "+
    "JOIN harvest_events h ON h.season_id=fs.id AND h.tenant_id=fs.tenant_id "+
    "WHERE fs.tenant_id=$1 AND fs.status='closed' AND lower(fs.crop)=lower($2) "+
    "AND fs.production_system=$3 AND lower(ps.municipality)=lower($4) "+
    "AND fs.cycle IS NOT DISTINCT FROM $5 AND fs.irrigation_method IS NOT DISTINCT FROM $6 AND fs.soil_type IS NOT DISTINCT FROM $7 "+
    "GROUP BY fs.id,fs.area_hectares HAVING COUNT(*) FILTER (WHERE h.unit NOT IN ('kg','ton'))=0",
    [tenantId,season.crop,season.production_system,season.municipality,season.cycle,season.irrigation_method,season.soil_type]
  );
  const yields=historical.rows.map(row=>Number(row.gross_kg)/Number(row.area_hectares))
    .filter(value=>Number.isFinite(value)&&value>0);
  return buildYieldBaseline({
    areaHectares:season.area_hectares,historicalYieldsKgHa:yields,currentCrop:season.crop,
    productionSystem:season.production_system,minimumCycles:5
  });
}

export async function handlePredictiveApi({method,path,url,client,identity,readBody,req,send,res}) {
  const fieldEvidenceHandled=await handleFieldEvidenceApi({method,path,url,client,identity,readBody,req,send,res});
  if(fieldEvidenceHandled)return true;
  if (method==="GET" && path==="/api/v1/predictive/municipalities") {
    return send(res,200,{municipalities,coordinateDisclaimer:"Referencias operativas de cabeceras municipales sembradas por NODALTRA; no son centroides oficiales de polígonos ni coordenadas de parcelas. Los predios con GPS registrado usan su propio punto."});
  }

  if (method==="GET" && path==="/api/v1/predictive/crop-catalog") {
    const municipalityName=String(url.searchParams.get("municipality")||"").trim();
    const location=municipalityByName.get(normalizeMunicipality(municipalityName));
    if(!location)return fail(send,res,400,"Selecciona uno de los 18 municipios válidos de Querétaro."),true;
    const cohorts=await listOfficialCropCohorts(client,{tenantId:identity.tenantId,municipality:location.municipality});
    return send(res,200,{municipality:location.municipality,cohorts,caveat:"El catálogo solo incluye cohortes con datos oficiales importados y unidades de rendimiento compatibles; no indica disponibilidad actual ni recomienda sembrar."});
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
    const location=municipalityByName.get(normalizeMunicipality(municipalityName));
    if (!location) return fail(send,res,400,"Selecciona uno de los 18 municipios válidos de Querétaro."),true;
    let season=null;
    if (input.fieldSeasonId) {
      if (!uuid.test(input.fieldSeasonId)) return fail(send,res,400,"Invalid field season ID."),true;
      const found=await client.query(
        "SELECT fs.*,ps.municipality,ps.state,ps.latitude,ps.longitude,ps.elevation_m,ps.name AS site_name FROM field_seasons fs "+
        "JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id "+
        "WHERE fs.id=$1 AND fs.tenant_id=$2 LIMIT 1",
        [input.fieldSeasonId,identity.tenantId]
      );
      if (!found.rows[0]) return fail(send,res,404,"Field season not found in this tenant."),true;
      season=found.rows[0];
      if (normalizeMunicipality(season.municipality)!==normalizeMunicipality(location.municipality)) {
        return fail(send,res,400,"Field season municipality does not match the requested municipality."),true;
      }
      if(input.cropCycle&&season.cycle&&canonicalCycle(input.cropCycle)!==canonicalCycle(season.cycle)) {
        return fail(send,res,400,"Selected SIAP crop cycle does not match the selected field season."),true;
      }
      const seasonWaterModality=season.irrigation_method==="rainfed"?"rainfed":
        season.irrigation_method?"irrigated":null;
      if(input.waterModality&&seasonWaterModality&&canonicalWater(input.waterModality)!==canonicalWater(seasonWaterModality)) {
        return fail(send,res,400,"Selected SIAP water modality does not match the selected field season."),true;
      }
    }
    if(season&&input.crop){
      const requestedLabels=new Set(officialCropAliases(input.crop));
      const seasonLabels=officialCropAliases(season.crop);
      if(!seasonLabels.some(value=>requestedLabels.has(value))){
        return fail(send,res,400,"Requested crop does not match the selected field season."),true;
      }
    }
    const crop=String(season?.crop||input.crop||"").trim().slice(0,100)||null;
    const {startDate,endDate}=dateWindow();
    const siteCoordinates=Boolean(season&&season.latitude!==null&&season.latitude!==undefined&&season.longitude!==null&&season.longitude!==undefined&&Number.isFinite(Number(season.latitude))&&Number.isFinite(Number(season.longitude)));
    const measuredSiteElevation=season&&season.elevation_m!==null&&season.elevation_m!==undefined&&Number.isFinite(Number(season.elevation_m))?Number(season.elevation_m):null;
    const elevationSource=siteCoordinates?(measuredSiteElevation===null?"municipal_headquarters_proxy":"producer_site_reported"):"municipal_headquarters_reference";
    const climateLocation=siteCoordinates?{...location,latitude:Number(season.latitude),longitude:Number(season.longitude),elevationM:measuredSiteElevation??Number(location.elevationM),elevationSource,coordinateType:"production_site",siteName:season.site_name}:{...location,coordinateType:"municipal_headquarters",elevationSource};
    const forecastLocation=siteCoordinates?{...location,latitude:Number(season.latitude),longitude:Number(season.longitude),elevationM:measuredSiteElevation,coordinateType:"production_site",siteName:season.site_name}:{...location,coordinateType:"municipal_headquarters"};
    const [climate,shortRangeForecast]=await Promise.all([
      getNasaPowerHistory(client,{tenantId:identity.tenantId,location:climateLocation,startDate,endDate}),
      getMetNoForecastCached(client,{location:forecastLocation,contactEmail:process.env.METNO_CONTACT_EMAIL})
    ]);
    const model=buildRegionalClimateProfile({records:climate.records,location:climateLocation});
    model.dataFreshness={
      fetchedAt:climate.fetchedAt,cacheHit:climate.cache?.hit===true,
      staleCache:climate.cache?.stale===true,requestedEndDate:endDate,observedEndDate:climate.endDate,
      geography:climateLocation.coordinateType,elevationSource,
      shortRangeForecastCacheHit:shortRangeForecast.cache?.hit===true,shortRangeForecastStale:shortRangeForecast.cache?.stale===true
    };
    if(siteCoordinates&&measuredSiteElevation===null){
      model.dataQuality.push("El predio tiene coordenadas registradas, pero no altitud medida. ET0 usa la elevación de cabecera municipal como proxy; registra la altitud del predio para mejorar la corrección de presión.");
    }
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
        cropCycle:selectedCycle,waterModality:selectedWaterModality,
        commodityCode:input.commodityCode||null,variety:input.variety||null
      });
      officialYieldRows=officialRows.length;
      const officialSourceMap=new Map();
      for(const row of officialRows.filter(item=>item.source_file_sha256)){
        const key=row.source_code+":"+row.source_file_sha256;
        const existing=officialSourceMap.get(key);
        const year=Number(row.reference_year);
        if(existing){
          existing.firstReferenceYear=Math.min(existing.firstReferenceYear,year);
          existing.lastReferenceYear=Math.max(existing.lastReferenceYear,year);
        }else{
          officialSourceMap.set(key,{
            sourceCode:row.source_code,
            datasetVersion:row.dataset_version,
            sourceUrl:row.source_url,
            fileSha256:row.source_file_sha256,
            firstReferenceYear:year,
            lastReferenceYear:year
          });
        }
      }
      const officialSourceFiles=[...officialSourceMap.values()];
      for(const source of officialSourceFiles){
        const existing=model.sourceRefs.find(item=>item.code===source.sourceCode&&item.fileSha256===source.fileSha256);
        if(!existing)model.sourceRefs.push({
          code:source.sourceCode,
          publisher:source.sourceCode==="SIACON"?"SIAP / SIACON":"SIAP",
          url:source.sourceUrl,
          datasetVersion:source.datasetVersion,
          fileSha256:source.fileSha256,
          use:"Archivo oficial importado para cohortes de rendimiento municipal."
        });
      }
      officialYieldModel=validateRegionalYieldModel(officialRows,deriveRegionalClimateRows(climate.records,location));
      model.yieldModel={
        scope:"municipal_crop",
        crop,
        selectedCohort:{cropCycle:selectedCycle,waterModality:selectedWaterModality},
        officialRows:officialYieldRows,
        sourceFiles:officialSourceFiles,
        result:officialYieldModel,
        warning:"MODELO BETA. Compara Ridge climático, Ridge con rendimiento anterior, Random Forest superficial y KNN mediante ventanas temporales expansivas. La selección se realiza antes de un bloque cronológico final; sólo se publica si mejora al menos 10% el error frente a la mediana móvil de tres observaciones, con R² positivo y sesgo absoluto <=20%. No es un pronóstico parcelario ni un intervalo probabilístico garantizado."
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
    const marketDemandSignals=await getPublishedDemandSignals(client,{
      municipality:location.municipality,crop,limit:30
    });
    model.marketDemandSignals={
      asOfDate:new Date().toISOString(),
      scope:"published_active_b2b_demands_for_queretaro_municipality",
      count:marketDemandSignals.length,
      signals:marketDemandSignals,
      caveat:"Snapshot of published and unexpired marketplace requirements only. Not total market demand, historical trend or a forecast; price fields are buyer target-price ranges, not completed transaction prices."
    };
    const demandRequirementCount=marketDemandSignals.reduce((sum,row)=>sum+Number(row.requirement_count||0),0);
    const demandWorkspaceCount=marketDemandSignals.reduce((sum,row)=>sum+Number(row.buyer_workspace_count||0),0);
    const demandProducts=[...new Set(marketDemandSignals.map(row=>row.commodity))].slice(0,5);
    model.recommendations.push({
      id:"published_buyer_demand",
      title:"Contrastar la siembra con requerimientos B2B vigentes",
      priority:marketDemandSignals.length?"high":"medium",
      type:"commercial_demand",
      status:marketDemandSignals.length?"evidence_available":"no_published_signal",
      observation:marketDemandSignals.length
        ?"Hay "+demandRequirementCount+" requerimientos publicados agrupados en "+marketDemandSignals.length+" combinaciones producto/unidad/destino, desde "+demandWorkspaceCount+" espacios compradores. Productos observados: "+demandProducts.join(", ")+"."
        :"No hay requerimientos B2B publicados y vigentes para este municipio en el marketplace consultado. La ausencia de publicaciones no demuestra ausencia de demanda.",
      action:"Antes de aumentar o cambiar superficie, validar con el comprador calidad, unidad, volumen, precio objetivo, destino y fecha; buscar compromisos repetibles y no sembrar sólo porque exista un requerimiento abierto.",
      rationale:"La oferta planeada debe contrastarse con necesidades verificables de compra. Esta señal procede de requerimientos vigentes de la red NODALTRA; no se extrapola a demanda estatal total.",
      evidence:["NODALTRA_PUBLIC_B2B_DEMAND"],
      evidenceRefs:[{code:"NODALTRA_PUBLIC_B2B_DEMAND",publisher:"NODALTRA B2B Marketplace",url:null}],
      confidence:marketDemandSignals.length?"published_platform_snapshot":"no_published_signal"
    });
    model.sourceRefs.push({
      code:"NODALTRA_PUBLIC_B2B_DEMAND",publisher:"NODALTRA B2B Marketplace",url:null,
      use:"Requerimientos compradores publicados y vigentes agregados por producto, unidad y municipio de destino; snapshot, no tendencia histórica."
    });
    model.shortRangeForecast=shortRangeForecast;
    model.sourceRefs.push({code:"MET_NORWAY_LOCATIONFORECAST_2",publisher:"MET Norway",url:"https://api.met.no/weatherapi/locationforecast/2.0/documentation",license:"CC BY 4.0",use:"Pronóstico global de hasta nueve días; agregados diarios derivados por NODALTRA."});
    const forecastAlerts=shortRangeForecast.status==="available"?(shortRangeForecast.alerts||[]):[];
    const forecastAlertDays=[...new Set(forecastAlerts.map(item=>item.date))];
    model.recommendations.push({
      id:"short_range_weather_forecast",title:"Programar labores con el pronóstico meteorológico de nueve días",
      priority:forecastAlerts.length?"high":"medium",type:"short_range_weather",status:shortRangeForecast.status||"unavailable",
      observation:shortRangeForecast.status==="available"?"Pronóstico MET Norway actualizado "+(shortRangeForecast.modelUpdatedAt||"sin marca de actualización")+". Horizonte "+shortRangeForecast.forecastStart+" a "+shortRangeForecast.forecastEnd+". Días con señales generales de lluvia intensa, calor o frío: "+(forecastAlertDays.join(", ")||"ninguno según el cribado")+".":shortRangeForecast.reason||"El proveedor de pronóstico de corto plazo no está disponible.",
      action:"Consultar la previsión antes de labores de campo, aplicaciones, cosecha y transporte. Confirmar condiciones con el productor y con SMN; no tratar estas señales como alertas oficiales ni como umbrales de daño específicos del cultivo.",
      rationale:"MET Norway publica un pronóstico global de hasta nueve días. NODALTRA agrega intervalos de precipitación de 1, 6 o 12 horas en días locales de Querétaro.",
      evidence:["MET_NORWAY_LOCATIONFORECAST_2"],evidenceRefs:[{code:"MET_NORWAY_LOCATIONFORECAST_2",publisher:"MET Norway",url:"https://api.met.no/weatherapi/locationforecast/2.0/documentation"}],
      confidence:shortRangeForecast.status==="available"?"provider_forecast_regional":"not_available"
    });
    model.dataProvenance={
      climateProvider:"NASA_POWER_DAILY",climateStartDate:climate.startDate,climateEndDate:climate.endDate,
      geography:climateLocation.coordinateType,elevationSource,shortRangeForecastProvider:shortRangeForecast.provider||null,
      shortRangeForecastLocationType:forecastLocation.coordinateType,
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
