import test from "node:test";
import assert from "node:assert/strict";
import {parseMetNoForecast,fetchMetNoForecast} from "../src/agri/predictive/metno-forecast.mjs";
import {getMetNoForecastCached} from "../src/agri/predictive/forecast-repository.mjs";

const location={
  municipality:"Querétaro",
  latitude:20.5933911,
  longitude:-100.3899572,
  elevationM:1832
};

const sample={
  properties:{
    meta:{
      updated_at:"2026-12-23T06:00:00Z",
      units:{air_temperature:"celsius",precipitation_amount:"mm"}
    },
    timeseries:[
      {time:"2026-12-23T12:00:00Z",data:{
        instant:{details:{air_temperature:22,relative_humidity:40,wind_speed:2,cloud_area_fraction:0.5}},
        next_1_hours:{details:{precipitation_amount:0.5,probability_of_precipitation:30}}
      }},
      {time:"2026-12-23T13:00:00Z",data:{
        instant:{details:{air_temperature:24,relative_humidity:38,wind_speed:2.5}},
        next_1_hours:{details:{precipitation_amount:1.5,probability_of_precipitation:60}}
      }},
      {time:"2026-12-23T18:00:00Z",data:{
        instant:{details:{air_temperature:26,relative_humidity:35,wind_speed:3}},
        next_6_hours:{details:{precipitation_amount:6,probability_of_precipitation:80,air_temperature_min:18,air_temperature_max:28}}
      }},
      {time:"2026-12-24T04:00:00Z",data:{
        instant:{details:{air_temperature:19,relative_humidity:60,wind_speed:1.5}},
        next_6_hours:{details:{precipitation_amount:6,probability_of_precipitation:70,air_temperature_min:16,air_temperature_max:22}}
      }},
      {time:"2026-12-24T10:00:00Z",data:{
        instant:{details:{air_temperature:21,relative_humidity:50,wind_speed:2}}
      }}
    ]
  }
};

test("MET Norway parser aggregates variable forecast periods into local Querétaro days",()=>{
  const result=parseMetNoForecast(sample,{now:new Date("2026-12-23T12:00:00Z")});
  assert.equal(result.status,"available");
  assert.equal(result.provider,"MET_NORWAY_LOCATIONFORECAST_2");
  const day23=result.forecastDays.find(day=>day.date==="2026-12-23");
  const day24=result.forecastDays.find(day=>day.date==="2026-12-24");
  assert.ok(day23);
  assert.ok(day24);
  assert.equal(day23.precipitationMm,10);
  assert.equal(day24.precipitationMm,4);
  assert.equal(day23.precipitationProbabilityPct,80);
  assert.equal(day23.cloudCoverPct,50);
  assert.equal(day23.maxTemperatureC,28);
});

test("MET Norway adapter requires a monitored contact, identifies itself and keeps provider Expires",async()=>{
  const disabled=await fetchMetNoForecast({location,contactEmail:""});
  assert.equal(disabled.status,"not_configured");
  let requestedUrl=null,headers=null;
  const result=await fetchMetNoForecast({
    location,contactEmail:"soporte@nodaltra.mx",
    now:new Date("2026-12-23T12:00:00Z"),
    fetchImpl:async(url,options)=>{
      requestedUrl=new URL(url);
      headers=options.headers;
      return {ok:true,status:200,headers:{get:name=>name.toLowerCase()==="expires"?"Wed, 23 Dec 2026 18:00:00 GMT":null},json:async()=>sample};
    }
  });
  assert.equal(requestedUrl.searchParams.get("lat"),"20.5934");
  assert.equal(requestedUrl.searchParams.get("lon"),"-100.39");
  assert.equal(requestedUrl.searchParams.get("altitude"),"1832");
  assert.ok(headers["User-Agent"].includes("mailto:soporte@nodaltra.mx"));
  assert.equal(result.status,"available");
  assert.equal(result.providerExpiresAt,"2026-12-23T18:00:00.000Z");
});

test("MET Norway does not invent sea-level altitude when the production site has no elevation",async()=>{
  let requestedUrl=null;
  const result=await fetchMetNoForecast({
    location:{...location,elevationM:null},contactEmail:"soporte@nodaltra.mx",
    now:new Date("2026-12-23T12:00:00Z"),
    fetchImpl:async(url)=>{requestedUrl=new URL(url);return {ok:true,status:200,json:async()=>sample};}
  });
  assert.equal(result.status,"available");
  assert.equal(requestedUrl.searchParams.has("altitude"),false);
});

test("MET Norway cache is shared across workspaces at the same point and altitude, but not across elevations",async()=>{
  const cache=new Map();
  let providerCalls=0;
  const now=new Date("2026-12-23T12:00:00Z");
  const lockQueries=[];
  const client={query:async(sql,args)=>{
    if(sql.includes("pg_advisory_xact_lock")){
      lockQueries.push(args[0]);
      return {rows:[{}]};
    }
    if(sql.startsWith("SELECT payload")){
      assert.ok(sql.includes("WHERE location_key=$1"));
      const row=cache.get(args[0]);
      return {rows:row?[row]:[]};
    }
    if(sql.startsWith("INSERT INTO predictive_weather_forecast_cache")){
      assert.ok(sql.includes("VALUES(NULL,$1"));
      const payload=JSON.parse(args[7]);
      const row={payload,fetched_at:args[5],expires_at:args[6],model_updated_at:args[4]};
      cache.set(args[0],row);
      return {rows:[{fetched_at:args[5],expires_at:args[6],model_updated_at:args[4]}]};
    }
    throw new Error("Unexpected query: "+sql);
  }};
  const fetchImpl=async()=>{providerCalls++;return {ok:true,status:200,headers:{get:()=>null},json:async()=>sample};};
  const first=await getMetNoForecastCached(client,{
    location:{...location,elevationM:1832},contactEmail:"soporte@nodaltra.mx",now,fetchImpl
  });
  const sameElevation=await getMetNoForecastCached(client,{
    location:{...location,latitude:20.59339,longitude:-100.38995,elevationM:1832},
    contactEmail:"soporte@nodaltra.mx",now,fetchImpl:async()=>{throw new Error("A shared cache hit must not call the provider again.");}
  });
  const otherElevation=await getMetNoForecastCached(client,{
    location:{...location,latitude:20.59339,longitude:-100.38995,elevationM:2450},
    contactEmail:"soporte@nodaltra.mx",now,fetchImpl
  });
  assert.equal(first.status,"available");
  assert.equal(sameElevation.status,"available");
  assert.equal(otherElevation.status,"available");
  assert.equal(providerCalls,2);
  assert.equal(sameElevation.cache.hit,true);
  assert.equal(otherElevation.cache.hit,false);
  assert.equal(cache.size,2);
  assert.equal(lockQueries.length,3);
  assert.notEqual(lockQueries[0],lockQueries[2]);
});

test("MET Norway reuses a fresh shared cache even when the contact email is not configured",async()=>{
  const now=new Date();
  const payload={status:"available",provider:"MET_NORWAY_LOCATIONFORECAST_2",forecastDays:[]};
  const client={query:async()=>({rows:[{
    payload,fetched_at:new Date(now.getTime()-3600000),
    expires_at:new Date(now.getTime()+3*3600000),model_updated_at:"2026-12-23T00:00:00Z"
  }]})};
  const result=await getMetNoForecastCached(client,{location,contactEmail:"",now});
  assert.equal(result.status,"available");
  assert.equal(result.cache.hit,true);
  assert.equal(result.cache.stale,undefined);
});

test("MET Norway preserves stale shared forecasts if refresh is not configured",async()=>{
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
