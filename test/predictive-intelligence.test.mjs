import test from "node:test";
import assert from "node:assert/strict";
import {parseNasaPowerDaily,fetchNasaPowerDaily} from "../src/agri/predictive/nasa-power.mjs";
import {calculateFao56Et0,buildRegionalClimateProfile,deriveRegionalClimateRows,validateRegionalYieldModel} from "../src/agri/predictive/models.mjs";
import {getClimateWindow,makeLocationKey,officialCropAliases,getOfficialMunicipalYields,getPublishedDemandSignals,splitDateRange,getNasaPowerHistory} from "../src/agri/predictive/repository.mjs";

const location={municipality:"Querétaro",latitude:20.5933911,longitude:-100.3899572,elevationM:1832,coordinateType:"municipal_headquarters"};
const samplePayload={
  header:{parameters:{PRECTOTCORR:{units:"mm/day"}}},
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

test("NASA POWER parser normalizes daily fields and missing-value sentinels",()=>{
  const rows=parseNasaPowerDaily(samplePayload);
  assert.equal(rows.length,2);
  assert.equal(rows[0].date,"2024-01-01");
  assert.equal(rows[0].precipitationMm,2.5);
  assert.equal(rows[1].precipitationMm,null);
  assert.equal(rows[0].temperatureMaxC,28);
  assert.equal(rows[0].solarRadiationKwhM2Day,18);
  assert.equal(rows[0].solarRadiationMjm2,64.8);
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
  assert.equal(result.recordCount,2);
  assert.equal(result.provider,"NASA_POWER");
});

test("NASA POWER connector rejects date windows longer than twelve years",async()=>{
  await assert.rejects(()=>fetchNasaPowerDaily({
    latitude:20,longitude:-100,startDate:"2000-01-01",endDate:"2025-01-01",
    fetchImpl:async()=>{throw new Error("should not call fetch");}
  }),/limited to 12 years/i);
});

test("raw NASA POWER rows are converted to year/month, ET0 and degree-day features",()=>{
  const rows=deriveRegionalClimateRows([{
    date:"2024-06-15",precipitationMm:3,temperatureMeanC:24,temperatureMaxC:31,
    temperatureMinC:17,relativeHumidityPct:55,windSpeed2mMs:1.4,solarRadiationMjm2:21
  }],location);
  assert.equal(rows.length,1);
  assert.equal(rows[0].year,2024);
  assert.equal(rows[0].month,6);
  assert.ok(Number.isFinite(rows[0].et0Mm));
  assert.equal(rows[0].gddBase10,14);
});

test("official municipal yield query selects agricultural records and source hashes",async()=>{
  let capturedSql="";
  const client={query:async sql=>{
    capturedSql=sql;
    return {rows:[]};
  }};
  await getOfficialMunicipalYields(client,{
    tenantId:"11111111-1111-4111-8111-111111111111",
    municipality:"Querétaro",crop:"Maíz",cropCycle:"spring_summer",waterModality:"rainfed"
  });
  assert.ok(capturedSql.includes("production_kind='crop'"));
  assert.ok(capturedSql.includes("dataset_version"));
  assert.ok(capturedSql.includes("source_file_sha256"));
  assert.ok(capturedSql.includes("commodity_code"));
  assert.ok(capturedSql.includes("variety_or_species"));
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
          date:new Date(Date.UTC(year,month-1,day)).toISOString().slice(0,10),year,month,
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

test("official yield model consolidates identical SIAP and SIACON rows to one observation per year",()=>{
  const climate=[];
  const rows=[];
  for(let year=2004;year<2024;year++){
    for(let month=5;month<=10;month++){
      const days=new Date(Date.UTC(year,month,0)).getUTCDate();
      for(let day=1;day<=days;day++){
        climate.push({
          date:new Date(Date.UTC(year,month-1,day)).toISOString().slice(0,10),year,month,
          precipitationMm:month>=6&&month<=9?3:1,
          temperatureMeanC:22,temperatureMaxC:30,temperatureMinC:14,
          relativeHumidityPct:55,windSpeed2mMs:1.2,solarRadiationMjm2:19,
          et0Mm:3,gddBase10:12,hotDay35:false,frostDay0:false
        });
      }
    }
    const yieldValue=3200+(year-2004)*25;
    rows.push({
      reference_year:year,yield_value:yieldValue,yield_unit:"kg/ha",
      crop_cycle:"spring_summer",water_modality:"rainfed",
      source_code:"SIAP_AGRICULTURA",source_file_sha256:"a".repeat(64)
    });
    rows.push({
      reference_year:year,yield_value:yieldValue,yield_unit:"kg/ha",
      crop_cycle:"primavera-verano",water_modality:"temporal",
      source_code:"SIACON",source_file_sha256:"b".repeat(64)
    });
  }
  const result=validateRegionalYieldModel(rows,climate);
  assert.equal(result.sourceRows,40);
  assert.equal(result.validSourceRows,40);
  assert.equal(result.deduplicatedRows,20);
  assert.equal(result.distinctYears,20);
  assert.equal(result.trainingRows,16);
  assert.equal(result.validationRows,4);
  assert.notEqual(result.status,"insufficient_data");
});

test("official yield model blocks discordant SIAP/SIACON values in the same year",()=>{
  const rows=[
    {reference_year:2020,yield_value:3000,yield_unit:"kg/ha",crop_cycle:"spring_summer",water_modality:"rainfed",source_code:"SIAP_AGRICULTURA"},
    {reference_year:2020,yield_value:4200,yield_unit:"kg/ha",crop_cycle:"spring_summer",water_modality:"rainfed",source_code:"SIACON"}
  ];
  const result=validateRegionalYieldModel(rows,[]);
  assert.equal(result.status,"insufficient_data");
  assert.equal(result.prediction,null);
  assert.equal(result.conflictingYears.length,1);
  assert.equal(result.conflictingYears[0].year,2020);
  assert.deepEqual(result.conflictingYears[0].sources,["SIAP_AGRICULTURA","SIACON"]);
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
