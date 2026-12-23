import test from "node:test";
import assert from "node:assert/strict";
import {parseNasaPowerDaily,fetchNasaPowerDaily} from "../src/agri/predictive/nasa-power.mjs";
import {deriveYieldUnitFromProductionUnit} from "../src/agri/predictive/siap-normalization.mjs";
import {parseMetNoForecast,fetchMetNoForecast} from "../src/agri/predictive/metno-forecast.mjs";
import {getMetNoForecastCached} from "../src/agri/predictive/forecast-repository.mjs";
import {calculateFao56Et0,buildRegionalClimateProfile,validateRegionalYieldModel,normalizeOfficialCropCycle,normalizeOfficialWaterModality} from "../src/agri/predictive/models.mjs";
import {getClimateWindow,makeLocationKey,officialCropAliases,getPublishedDemandSignals,splitDateRange,getNasaPowerHistory,getOfficialMunicipalYields} from "../src/agri/predictive/repository.mjs";

const location={municipality:"Querétaro",latitude:20.5933911,longitude:-100.3899572,elevationM:1832,coordinateType:"municipal_headquarters"};
const samplePayload={
  parameters:{PRECTOTCORR:{units:"mm/day"},ALLSKY_SFC_SW_DWN:{units:"kW-hr/m^2/day"}},
  properties:{parameter:{
    PRECTOTCORR:{"20240101":2.5,"20240102":-999},
    T2M:{"20240101":20,"20240102":19},
    T2M_MAX:{"20240101":28,"20240102":27},
    T2M_MIN:{"20240101":12,"20240102":11},
    RH2M:{"20240101":55,"20240102":60},
    WS2M:{"20240101":1.5,"20240102":1.2},
    ALLSKY_SFC_SW_DWN:{"20240101":18,"20240102":17}
  }}
};

test("SIAP yield-unit inference only converts recognized mass production units",()=>{
  assert.equal(deriveYieldUnitFromProductionUnit("Toneladas"),"t/ha");
  assert.equal(deriveYieldUnitFromProductionUnit("tonelada"),"t/ha");
  assert.equal(deriveYieldUnitFromProductionUnit("Kilogramos"),"kg/ha");
  assert.equal(deriveYieldUnitFromProductionUnit("kg"),"kg/ha");
  assert.equal(deriveYieldUnitFromProductionUnit("cajas"),null);
  assert.equal(deriveYieldUnitFromProductionUnit("miles de piezas"),null);
  assert.equal(deriveYieldUnitFromProductionUnit("cabezas"),null);
});

test("NASA POWER parser normalizes daily fields and missing-value sentinels",()=>{
  const rows=parseNasaPowerDaily(samplePayload);
  assert.equal(rows.length,2);
  assert.equal(rows[0].date,"2024-01-01");
  assert.equal(rows[0].precipitationMm,2.5);
  assert.equal(rows[1].precipitationMm,null);
  assert.equal(rows[0].temperatureMaxC,28);
  assert.equal(rows[0].solarRadiationOriginal,18);
  assert.equal(rows[0].solarRadiationOriginalUnits,"kW-hr/m^2/day");
  assert.equal(rows[0].solarRadiationMjm2,64.8);
});

test("NASA POWER converts shortwave radiation according to metadata units",()=>{
  const base=JSON.parse(JSON.stringify(samplePayload));
  base.parameters.ALLSKY_SFC_SW_DWN.units="MJ/m^2/day";
  assert.equal(parseNasaPowerDaily(base)[0].solarRadiationMjm2,18);
  base.parameters.ALLSKY_SFC_SW_DWN.units="W/m^2";
  assert.equal(parseNasaPowerDaily(base)[0].solarRadiationMjm2,1.5552);
  base.parameters.ALLSKY_SFC_SW_DWN.units="unknown";
  assert.equal(parseNasaPowerDaily(base)[0].solarRadiationMjm2,null);
});

const metNoSample={
  properties:{
    meta:{updated_at:"2026-12-23T06:00:00Z",units:{air_temperature:"celsius",precipitation_amount:"mm"}},
    timeseries:[
      {time:"2026-12-23T12:00:00Z",data:{instant:{details:{air_temperature:22,relative_humidity:40,wind_speed:2,cloud_area_fraction:0.5}},next_1_hours:{details:{precipitation_amount:0.5,probability_of_precipitation:30}}}},
      {time:"2026-12-23T13:00:00Z",data:{instant:{details:{air_temperature:24,relative_humidity:38,wind_speed:2.5}},next_1_hours:{details:{precipitation_amount:1.5,probability_of_precipitation:60}}}},
      {time:"2026-12-23T18:00:00Z",data:{instant:{details:{air_temperature:26,relative_humidity:35,wind_speed:3}},next_6_hours:{details:{precipitation_amount:6,probability_of_precipitation:80,air_temperature_min:18,air_temperature_max:28}}}},
      {time:"2026-12-24T04:00:00Z",data:{instant:{details:{air_temperature:19,relative_humidity:60,wind_speed:1.5}},next_6_hours:{details:{precipitation_amount:6,probability_of_precipitation:70,air_temperature_min:16,air_temperature_max:22}}}},
      {time:"2026-12-24T10:00:00Z",data:{instant:{details:{air_temperature:21,relative_humidity:50,wind_speed:2}}}}
    ]
  }
};

test("MET Norway parser aggregates variable hourly/six-hour precipitation periods in Querétaro local days",()=>{
  const result=parseMetNoForecast(metNoSample,{now:new Date("2026-12-23T12:00:00Z")});
  assert.equal(result.status,"available");
  assert.equal(result.provider,"MET_NORWAY_LOCATIONFORECAST_2");
  const day23=result.forecastDays.find(day=>day.date==="2026-12-23");
  const day24=result.forecastDays.find(day=>day.date==="2026-12-24");
  assert.ok(day23);
  assert.ok(day24);
  assert.equal(day23.precipitationMm,10);
  assert.equal(day24.precipitationMm,4);
  assert.equal(day23.maxTemperatureC,28);
  assert.equal(day23.precipitationProbabilityPct,80);
  assert.equal(day23.cloudCoverPct,50);
  assert.equal(result.alerts.length,0);
});

test("MET Norway reuses a fresh shared forecast cache even before contact email is configured",async()=>{
  let calls=0;
  const now=new Date();
  const payload={status:"available",provider:"MET_NORWAY_LOCATIONFORECAST_2",forecastDays:[],forecastStart:"2026-12-23",forecastEnd:"2026-12-31"};
  const client={query:async(sql)=>{
    assert.ok(sql.startsWith("SELECT payload"));
    calls++;
    return {rows:[{
      payload,fetched_at:new Date(now.getTime()-3600000),
      expires_at:new Date(now.getTime()+3*3600000),model_updated_at:"2026-12-23T00:00:00Z"
    }]};
  }};
  const result=await getMetNoForecastCached(client,{location,contactEmail:"",now});
  assert.equal(result.status,"available");
  assert.equal(result.cache.hit,true);
  assert.equal(result.cache.stale,undefined);
  assert.equal(calls,1);
});

test("MET Norway preserves stale shared weather when refresh is not configured",async()=>{
  const now=new Date();
  const payload={status:"available",provider:"MET_NORWAY_LOCATIONFORECAST_2",forecastDays:[]};
  const client={query:async()=>({rows:[{
    payload,fetched_at:new Date(now.getTime()-8*3600000),
    expires_at:new Date(now.getTime()-4*3600000),model_updated_at:"2026-12-23T00:00:00Z"
  }]})};
  const result=await getMetNoForecastCached(client,{location,contactEmail:"",now});
  assert.equal(result.status,"available");
  assert.equal(result.cache.stale,true);
  assert.match(result.cache.refreshError,/not configured/i);
});

test("MET Norway forecast cache is shared across tenants and keyed by point, not altitude",async()=>{
  let cached=null,fetchCalls=0,insertArgs=null;
  const client={query:async(sql,args)=>{
    if(sql.startsWith("SELECT payload")){
      assert.ok(sql.includes("WHERE location_key=$1"));
      assert.equal(args.length,1);
      return {rows:cached?[cached]:[]};
    }
    if(sql.startsWith("INSERT INTO predictive_weather_forecast_cache")){
      assert.ok(sql.includes("VALUES(NULL,$1"));
      insertArgs=args;
      const payload=JSON.parse(args[7]);
      cached={
        payload,
        fetched_at:args[5],
        expires_at:args[6],
        model_updated_at:args[4]
      };
      return {rows:[{fetched_at:args[5],expires_at:args[6],model_updated_at:args[4]}]};
    }
    throw new Error("Unexpected cache query: "+sql);
  }};
  const now=new Date();
  const first=await getMetNoForecastCached(client,{
    tenantId:"tenant-a",location:{...location,latitude:20.5933911,longitude:-100.3899572,elevationM:1832},
    contactEmail:"ops@nodaltra.example",now,
    fetchImpl:async()=>{fetchCalls++;return {ok:true,status:200,json:async()=>metNoSample};}
  });
  const second=await getMetNoForecastCached(client,{
    tenantId:"tenant-b",location:{...location,latitude:20.59339,longitude:-100.38995,elevationM:2450},
    contactEmail:"ops@nodaltra.example",now,
    fetchImpl:async()=>{fetchCalls++;throw new Error("A shared cache hit must not call the provider again.");}
  });
  assert.equal(first.status,"available");
  assert.equal(second.status,"available");
  assert.equal(fetchCalls,1);
  assert.equal(second.cache.hit,true);
  assert.equal(insertArgs[0],"20.5934:-100.3900");
});

test("MET Norway adapter does not invent sea-level altitude when site elevation is unknown",async()=>{
  let requestedUrl=null;
  const result=await fetchMetNoForecast({
    location:{...location,elevationM:null},contactEmail:"operations@nodaltra.example",
    now:new Date("2026-12-23T12:00:00Z"),
    fetchImpl:async url=>{
      requestedUrl=new URL(url);
      return {ok:true,status:200,json:async()=>metNoSample};
    }
  });
  assert.equal(result.status,"available");
  assert.equal(requestedUrl.searchParams.has("altitude"),false);
});

test("MET Norway forecast adapter requires a contact email and sends an identifying User-Agent",async()=>{
  const disabled=await fetchMetNoForecast({location,contactEmail:""});
  assert.equal(disabled.status,"not_configured");
  let requestUrl=null,headers=null;
  const result=await fetchMetNoForecast({
    location,contactEmail:"support@nodaltra.mx",
    now:new Date("2026-12-23T12:00:00Z"),
    fetchImpl:async (url,options)=>{
      requestUrl=new URL(url);headers=options.headers;
      return {ok:true,status:200,json:async()=>metNoSample};
    }
  });
  assert.equal(requestUrl.searchParams.get("lat"),"20.5934");
  assert.equal(requestUrl.searchParams.get("lon"),"-100.39");
  assert.equal(requestUrl.searchParams.get("altitude"),"1832");
  assert.ok(headers["User-Agent"].includes("mailto:support@nodaltra.mx"));
  assert.equal(result.status,"available");
});

test("NASA POWER parser rejects incomplete payloads",()=>{
  assert.throws(()=>parseNasaPowerDaily({properties:{}}),/missing properties.parameter/i);
});

test("NASA POWER connector builds a bounded daily AG request",async()=>{
  let requestedUrl=null;
  const result=await fetchNasaPowerDaily({
    latitude:location.latitude,longitude:location.longitude,
    elevationM:location.elevationM,startDate:"2024-01-01",endDate:"2024-01-02",
    fetchImpl:async url=>{
      requestedUrl=new URL(url);
      return {ok:true,json:async()=>samplePayload};
    }
  });
  assert.equal(requestedUrl.searchParams.get("community"),"AG");
  assert.equal(requestedUrl.searchParams.get("time-standard"),"UTC");
  assert.equal(requestedUrl.searchParams.get("site-elevation"),String(location.elevationM));
  assert.equal(requestedUrl.searchParams.get("units"),"metric");
  assert.equal(result.recordCount,2);
  assert.equal(result.provider,"NASA_POWER");
});

test("NASA POWER connector rejects date windows longer than twelve years",async()=>{
  await assert.rejects(()=>fetchNasaPowerDaily({
    latitude:20,longitude:-100,startDate:"2000-01-01",endDate:"2025-01-01",
    fetchImpl:async()=>{throw new Error("should not call fetch");}
  }),/limited to 12 years/i);
});

test("FAO-56 reference evapotranspiration is finite and non-negative",()=>{
  const et0=calculateFao56Et0({
    date:"2024-06-15",temperatureMeanC:24,temperatureMaxC:31,temperatureMinC:17,
    relativeHumidityPct:55,windSpeed2mMs:1.4,solarRadiationMjm2:21
  },location.latitude,location.elevationM);
  assert.ok(Number.isFinite(et0));
  assert.ok(et0>0&&et0<15);
});

test("municipality climate profile emits six evidence-linked recommendations",()=>{
  const records=[];
  for(let year=2023;year<=2024;year++){
    const start=new Date(Date.UTC(year,0,1));
    const end=new Date(Date.UTC(year,11,31));
    for(let date=new Date(start);date<=end;date.setUTCDate(date.getUTCDate()+1)){
      const month=date.getUTCMonth()+1;
      const rain=month>=6&&month<=9?4:month>=5&&month<=10?1:0.2;
      records.push({
        date:date.toISOString().slice(0,10),precipitationMm:rain,
        temperatureMeanC:month>=4&&month<=9?23:17,
        temperatureMaxC:month>=4&&month<=9?31:25,
        temperatureMinC:month>=4&&month<=9?15:8,
        relativeHumidityPct:55,windSpeed2mMs:1.3,solarRadiationMjm2:19
      });
    }
  }
  const result=buildRegionalClimateProfile({records,location,now:new Date("2026-12-23T12:00:00Z")});
  assert.equal(result.status,"limited_data");
  assert.equal(result.recommendations.length,6);
  assert.equal(result.waterBalanceAnomaly.status,"insufficient_data");
  assert.ok(result.recommendations.every(item=>item.evidence.length>0&&item.action.length>30));
  assert.equal(result.location.coordinateType,"municipal_headquarters");
  assert.ok(result.limitation || result.limitations.length>0);
});

test("water-balance anomaly compares the same three-month calendar window across at least eight years",()=>{
  const records=[];
  for(let year=2016;year<=2025;year++){
    for(let month=1;month<=12;month++){
      const days=new Date(Date.UTC(year,month,0)).getUTCDate();
      const rain=month>=5&&month<=10?2+(year-2016)*0.25:0.2;
      for(let day=1;day<=days;day++){
        records.push({
          date:new Date(Date.UTC(year,month-1,day)).toISOString().slice(0,10),
          precipitationMm:rain,temperatureMeanC:22,temperatureMaxC:29,temperatureMinC:15,
          relativeHumidityPct:55,windSpeed2mMs:1.2,solarRadiationMjm2:19
        });
      }
    }
  }
  const result=buildRegionalClimateProfile({records,location});
  assert.equal(result.recommendations.length,6);
  assert.equal(result.waterBalanceAnomaly.status,"exploratory");
  assert.ok(Number.isFinite(result.waterBalanceAnomaly.zScore));
  assert.ok(result.recommendations.some(item=>item.id==="regional_water_anomaly"));
});

test("published buyer demand aggregation filters active Querétaro demand and preserves units",async()=>{
  let capturedSql="",capturedParams=[];
  const client={query:async(sql,params)=>{
    capturedSql=sql;capturedParams=params;
    return {rows:[{
      commodity:"Maíz grano",production_kind:"crop",unit:"ton",destination_municipality:"Querétaro",
      requested_quantity:"12.500",requirement_count:3,buyer_workspace_count:2,
      target_price_min_mxn:"7500",target_price_max_mxn:"8200",first_needed_from:"2027-01-10",last_needed_until:"2027-01-31"
    }]};
  }};
  const result=await getPublishedDemandSignals(client,{municipality:"Querétaro",crop:"Maíz"});
  assert.equal(result.length,1);
  assert.equal(result[0].unit,"ton");
  assert.ok(capturedSql.includes("publication_status='published'"));
  assert.ok(capturedSql.includes("needed_until>=current_date"));
  assert.ok(capturedSql.includes("GROUP BY commodity,production_kind,unit,destination_municipality"));
  assert.deepEqual(capturedParams[1],["maiz","maiz grano","maiz de grano"]);
});

test("SIAP water-modality aliases normalize temporal/rainfed and riego/irrigated",()=>{
  assert.equal(normalizeOfficialWaterModality("Temporal"),"rainfed");
  assert.equal(normalizeOfficialWaterModality("rainfed"),"rainfed");
  assert.equal(normalizeOfficialWaterModality("Riego"),"irrigated");
  assert.equal(normalizeOfficialWaterModality("irrigated"),"irrigated");
  assert.equal(normalizeOfficialWaterModality("secano"),"rainfed");
});

test("SIAP cycle aliases normalize PV and OI without mixing crop calendars",()=>{
  assert.equal(normalizeOfficialCropCycle("PV"),"spring_summer");
  assert.equal(normalizeOfficialCropCycle("Primavera-Verano (PV)"),"spring_summer");
  assert.equal(normalizeOfficialCropCycle("OI"),"autumn_winter");
  assert.equal(normalizeOfficialCropCycle("Otoño-Invierno"),"autumn_winter");
  assert.equal(normalizeOfficialCropCycle("Perenne"),"perennial");
});

test("SIAP cohort query keeps crop cycle and water modality separate",async()=>{
  let sql="",params=[];
  const client={query:async(query,args)=>{sql=query;params=args;return {rows:[]};}};
  await getOfficialMunicipalYields(client,{
    tenantId:"11111111-1111-4111-8111-111111111111",
    municipality:"Querétaro",crop:"Maíz",cropCycle:"PV",waterModality:"Temporal"
  });
  assert.ok(sql.includes("DISTINCT ON (reference_year,crop_cycle,water_modality)"));
  assert.ok(sql.includes("CASE source_code WHEN 'SIAP_AGRICULTURA' THEN 0 ELSE 1 END"));
  assert.ok(sql.includes("lower(replace(yield_unit"));
  assert.ok(sql.includes("SUM(yield_value*harvested_area_ha) AS weighted_yield_sum"));
  assert.ok(sql.includes("MAX(yield_value) AS single_yield_value"));
  assert.ok(sql.includes("WHEN source_record_count=1 THEN single_yield_value"));
  assert.ok(sql.includes("harvested_area_count=source_record_count AND harvested_area_ha>0"));
  assert.ok(sql.includes("COUNT(DISTINCT yield_unit)::integer AS yield_unit_count"));
  assert.deepEqual(params[3],["pv","spring_summer","primavera-verano","primavera verano","primavera-verano (pv)","primavera verano (pv)"]);
  assert.deepEqual(params[4],["rainfed","temporal"]);
});

test("SIAP crop aliases map maize grain and bean labels without introducing fodder categories",()=>{
  assert.deepEqual(officialCropAliases("Maíz"),["maiz","maiz grano","maiz de grano"]);
  assert.deepEqual(officialCropAliases("Fríjol grano"),["frijol","frijol grano","frijol en grano"]);
  assert.deepEqual(officialCropAliases("Maíz forrajero"),["maiz forrajero"]);
});

test("regional yield model refuses to apply May-October features to perennial or protected cycles",()=>{
  const rows=[
    {reference_year:2020,yield_value:3000,yield_unit:"kg/ha",crop_cycle:"perennial",water_modality:"irrigated"}
  ];
  const result=validateRegionalYieldModel(rows,[]);
  assert.equal(result.status,"insufficient_data");
  assert.equal(result.prediction,null);
  assert.match(result.reason,/perennes\/protegidos/i);
});

test("regional yield model refuses mixed crop cycles and water modalities",()=>{
  const rows=[
    {reference_year:2020,yield_value:3000,yield_unit:"kg/ha",crop_cycle:"spring_summer",water_modality:"rainfed"},
    {reference_year:2021,yield_value:3100,yield_unit:"kg/ha",crop_cycle:"autumn_winter",water_modality:"irrigated"}
  ];
  const result=validateRegionalYieldModel(rows,[]);
  assert.equal(result.status,"insufficient_data");
  assert.equal(result.prediction,null);
  assert.deepEqual(result.availableCohorts.cropCycles,["autumn_winter","spring_summer"]);
  assert.deepEqual(result.availableCohorts.waterModalities,["irrigated","rainfed"]);
});

test("regional yield model refuses to predict from insufficient verified SIAP rows",()=>{
  const result=validateRegionalYieldModel([],[]);
  assert.equal(result.status,"insufficient_data");
  assert.equal(result.prediction,null);
});

test("regional yield model refuses incomplete seasonal climate features",()=>{
  const rows=[{reference_year:2024,yield_value:3200,yield_unit:"kg/ha",crop_cycle:"spring_summer"}];
  const climate=[
    {date:"2024-06-01",precipitationMm:2,temperatureMeanC:20,temperatureMaxC:25,temperatureMinC:15,
      et0Mm:3,gddBase10:10,hotDay35:false,frostDay0:false}
  ];
  const result=validateRegionalYieldModel(rows,climate);
  assert.equal(result.status,"insufficient_data");
  assert.equal(result.prediction,null);
});

test("climate cache key is stable and uses location/elevation precision",()=>{
  assert.equal(makeLocationKey(location),makeLocationKey({...location,latitude:20.59339113}));
});

test("NASA POWER history splits thirty years into contiguous bounded requests",()=>{
  const chunks=splitDateRange("1996-11-30","2026-11-30",10);
  assert.equal(chunks.length,3);
  assert.equal(chunks[0].startDate,"1996-11-30");
  assert.equal(chunks[2].endDate,"2026-11-30");
  for(let i=1;i<chunks.length;i++){
    const priorEnd=new Date(chunks[i-1].endDate+"T00:00:00Z");
    priorEnd.setUTCDate(priorEnd.getUTCDate()+1);
    assert.equal(chunks[i].startDate,priorEnd.toISOString().slice(0,10));
  }
  assert.throws(()=>splitDateRange("2026-99-99","2027-01-01",10),/Invalid ISO date range/i);
  assert.throws(()=>splitDateRange("2020-01-01","2021-01-01",13),/Invalid ISO date range/i);
});

test("NASA POWER 30-year ingestion merges contiguous chunks and persists exact record count",async()=>{
  let insertParams=null;
  let fetchCalls=0;
  const client={query:async(sql,params)=>{
    if(sql.startsWith("SELECT payload"))return {rows:[]};
    if(sql.startsWith("INSERT INTO predictive_climate_cache")){
      insertParams=params;
      return {rows:[{fetched_at:params[6],expires_at:params[7],record_count:params[5]}]};
    }
    throw new Error("Unexpected SQL in mocked climate repository test.");
  }};
  const fetchImpl=async url=>{
    fetchCalls+=1;
    const start=url.searchParams.get("start"),end=url.searchParams.get("end");
    const values={[start]:1,[end]:2};
    const parameter={};
    for(const name of ["PRECTOTCORR","T2M","T2M_MAX","T2M_MIN","RH2M","WS2M","ALLSKY_SFC_SW_DWN"]){
      parameter[name]=values;
    }
    return {ok:true,json:async()=>({properties:{parameter}})};
  };
  const history=await getNasaPowerHistory(client,{
    tenantId:"11111111-1111-4111-8111-111111111111",location,
    startDate:"1996-11-30",endDate:"2026-11-30",fetchImpl
  });
  assert.equal(fetchCalls,3);
  assert.equal(history.sourceUrls.length,3);
  assert.equal(history.records.length,6);
  assert.deepEqual(history.records.map(row=>row.date),[
    "1996-11-30","2006-11-30","2006-12-01","2016-12-01","2016-12-02","2026-11-30"
  ]);
  assert.equal(insertParams[5],6);
  const savedPayload=JSON.parse(insertParams[4]);
  assert.equal(savedPayload.records.length,6);
  assert.equal(savedPayload.recordCount,6);
});

test("30-year climate lookback ends on the last completed month",()=>{
  const window=getClimateWindow({now:new Date("2026-12-23T00:00:00Z")});
  assert.equal(window.endDate,"2026-11-30");
  assert.equal(window.startDate,"1996-11-30");
});
