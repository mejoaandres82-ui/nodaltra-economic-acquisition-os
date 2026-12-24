const BASE_URL="https://api.met.no/weatherapi/locationforecast/2.0/compact";
const TIME_ZONE="America/Mexico_City";
const PERIODS=[["next_1_hours",1],["next_6_hours",6],["next_12_hours",12]];
const finite=value=>value!==null&&value!==undefined&&Number.isFinite(Number(value));
const number=value=>finite(value)?Number(value):null;
const isoDay=ms=>{
  const parts=new Intl.DateTimeFormat("en-CA",{
    timeZone:TIME_ZONE,year:"numeric",month:"2-digit",day:"2-digit"
  }).formatToParts(new Date(ms));
  const values=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return values.year+"-"+values.month+"-"+values.day;
};
function localParts(ms){
  const parts=new Intl.DateTimeFormat("en-US",{
    timeZone:TIME_ZONE,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"
  }).formatToParts(new Date(ms));
  return Object.fromEntries(parts.map(x=>[x.type,x.value]));
}
function nextLocalMidnightUtc(ms){
  const current=localParts(ms);
  const nextDate=new Date(Date.UTC(Number(current.year),Number(current.month)-1,Number(current.day)+1));
  const desired=Date.UTC(nextDate.getUTCFullYear(),nextDate.getUTCMonth(),nextDate.getUTCDate(),0,0,0);
  let candidate=desired;
  for(let i=0;i<3;i++){
    const actual=localParts(candidate);
    const actualAsUtc=Date.UTC(Number(actual.year),Number(actual.month)-1,Number(actual.day),
      Number(actual.hour),Number(actual.minute),Number(actual.second));
    candidate+=desired-actualAsUtc;
  }
  return candidate;
}
function intervalFor(entry,fields){
  for(const [name,hours] of PERIODS){
    const details=entry?.data?.[name]?.details;
    if(details&&fields.some(field=>finite(details[field]))){
      return {name,hours,details};
    }
  }
  return null;
}
function ensureDay(map,day){
  if(!map.has(day)){
    map.set(day,{
      date:day,temperatures:[],periodMinTemperatures:[],periodMaxTemperatures:[],
      humidity:[],wind:[],gust:[],precipitationMm:0,hasPrecipitationPeriod:false,
      precipitationProbabilityPct:null,cloudCoverPct:null,intervalCount:0
    });
  }
  return map.get(day);
}
function addPeriodRange(map,startMs,hours,minTemperatureC,maxTemperatureC){
  const endMs=startMs+hours*3600000;
  let cursor=startMs;
  while(cursor<endMs){
    const day=isoDay(cursor);
    const boundary=Math.min(endMs,nextLocalMidnightUtc(cursor));
    const item=ensureDay(map,day);
    if(finite(minTemperatureC))item.periodMinTemperatures.push(Number(minTemperatureC));
    if(finite(maxTemperatureC))item.periodMaxTemperatures.push(Number(maxTemperatureC));
    cursor=boundary;
  }
}
function addIntervalProbability(map,startMs,hours,probabilityPct){
  if(!finite(probabilityPct))return;
  const endMs=startMs+hours*3600000;
  let cursor=startMs;
  while(cursor<endMs){
    const day=isoDay(cursor);
    const boundary=Math.min(endMs,nextLocalMidnightUtc(cursor));
    const item=ensureDay(map,day);
    item.precipitationProbabilityPct=Math.max(item.precipitationProbabilityPct??0,Number(probabilityPct));
    cursor=boundary;
  }
}
function addPeriodPrecipitation(map,startMs,hours,amountMm,probabilityPct){
  if(!finite(amountMm))return;
  const endMs=startMs+hours*3600000;
  const totalDuration=endMs-startMs;
  let cursor=startMs;
  while(cursor<endMs){
    const day=isoDay(cursor);
    const boundary=Math.min(endMs,nextLocalMidnightUtc(cursor));
    const fraction=(boundary-cursor)/totalDuration;
    const item=ensureDay(map,day);
    item.precipitationMm+=Number(amountMm)*fraction;
    item.hasPrecipitationPeriod=true;
    item.intervalCount+=1;
    if(finite(probabilityPct)){
      item.precipitationProbabilityPct=Math.max(item.precipitationProbabilityPct??0,Number(probabilityPct));
    }
    cursor=boundary;
  }
}
export function parseMetNoForecast(payload,{now=new Date()}={}){
  const series=payload?.properties?.timeseries;
  const updatedAt=payload?.properties?.meta?.updated_at||null;
  const units=payload?.properties?.meta?.units||{};
  if(!Array.isArray(series)||series.length<5)throw new Error("MET Norway forecast has too few time steps.");
  const days=new Map();
  for(const entry of series){
    const timestamp=Date.parse(entry?.time||"");
    if(!Number.isFinite(timestamp))continue;
    const day=isoDay(timestamp);
    const item=ensureDay(days,day);
    const instant=entry?.data?.instant?.details||{};
    for(const key of ["air_temperature","relative_humidity","wind_speed","wind_speed_of_gust","cloud_area_fraction"]){
      if(!finite(instant[key]))continue;
      const v=Number(instant[key]);
      if(key==="air_temperature")item.temperatures.push(v);
      else if(key==="relative_humidity")item.humidity.push(v);
      else if(key==="wind_speed")item.wind.push(v);
      else if(key==="wind_speed_of_gust")item.gust.push(v);
      else if(key==="cloud_area_fraction")item.cloudCoverPct=v*100;
    }
    const temperatureInterval=intervalFor(entry,["air_temperature_min","air_temperature_max"]);
    if(temperatureInterval){
      addPeriodRange(days,timestamp,temperatureInterval.hours,
        temperatureInterval.details.air_temperature_min,
        temperatureInterval.details.air_temperature_max);
    }
    const precipitationInterval=intervalFor(entry,["precipitation_amount"]);
    if(precipitationInterval){
      addPeriodPrecipitation(days,timestamp,precipitationInterval.hours,
        precipitationInterval.details.precipitation_amount,null);
    }
    const probabilityInterval=intervalFor(entry,["probability_of_precipitation"]);
    if(probabilityInterval){
      addIntervalProbability(days,timestamp,probabilityInterval.hours,
        probabilityInterval.details.probability_of_precipitation);
    }
  }
  const today=isoDay(now.getTime());
  const dailyForecast=[...days.values()].filter(day=>day.date>=today)
    .sort((a,b)=>a.date.localeCompare(b.date)).map(item=>{
    const maxTemperatureC=item.periodMaxTemperatures.length
      ?Math.max(...item.periodMaxTemperatures,...item.temperatures):item.temperatures.length?Math.max(...item.temperatures):null;
    const minTemperatureC=item.periodMinTemperatures.length
      ?Math.min(...item.periodMinTemperatures,...item.temperatures):item.temperatures.length?Math.min(...item.temperatures):null;
    const averageTemperatureC=item.temperatures.length
      ?item.temperatures.reduce((a,b)=>a+b,0)/item.temperatures.length:null;
    const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
    const precipitation=item.hasPrecipitationPeriod?Number(item.precipitationMm.toFixed(1)):null;
    const alerts=[];
    if(precipitation!==null&&precipitation>=20)alerts.push({
      code:"HEAVY_RAIN_SCREEN",severity:"watch",
      message:"Precipitación prevista elevada a escala del punto meteorológico; revisar drenaje, acceso, erosión y programación de labores."
    });
    if(maxTemperatureC!==null&&maxTemperatureC>=35)alerts.push({
      code:"HEAT_EXPOSURE_SCREEN",severity:"watch",
      message:"Temperatura máxima prevista alta; verificar etapa fenológica, disponibilidad de agua y recomendaciones específicas del cultivo."
    });
    if(minTemperatureC!==null&&minTemperatureC<=2)alerts.push({
      code:"COLD_EXPOSURE_SCREEN",severity:"watch",
      message:"Temperatura mínima prevista baja; revisar sensibilidad de la variedad y etapa fenológica."
    });
    return {
      date:item.date,
      minTemperatureC:minTemperatureC===null?null:Number(minTemperatureC.toFixed(1)),
      maxTemperatureC:maxTemperatureC===null?null:Number(maxTemperatureC.toFixed(1)),
      meanTemperatureC:averageTemperatureC===null?null:Number(averageTemperatureC.toFixed(1)),
      precipitationMm:precipitation,
      precipitationProbabilityPct:item.precipitationProbabilityPct===null?null:Number(item.precipitationProbabilityPct.toFixed(0)),
      meanRelativeHumidityPct:mean(item.humidity)===null?null:Number(mean(item.humidity).toFixed(1)),
      cloudCoverPct:item.cloudCoverPct===null?null:Number(item.cloudCoverPct.toFixed(1)),
      meanWindSpeedMs:mean(item.wind)===null?null:Number(mean(item.wind).toFixed(1)),
      maximumWindGustMs:item.gust.length?Number(Math.max(...item.gust).toFixed(1)):null,
      alerts,
      dataCoverage:{temperaturePoints:item.temperatures.length,precipitationIntervals:item.intervalCount}
    };
  });
  if(!dailyForecast.length)throw new Error("MET Norway forecast contains no future local days.");
  const alerts=dailyForecast.flatMap(day=>day.alerts.map(alert=>({...alert,date:day.date})));
  return {
    status:"available",
    provider:"MET_NORWAY_LOCATIONFORECAST_2",
    modelUpdatedAt:updatedAt,
    fetchedAt:now.toISOString(),
    timeZone:TIME_ZONE,
    forecastStart:dailyForecast[0].date,
    forecastEnd:dailyForecast.at(-1).date,
    forecastDays:dailyForecast,
    alerts,
    units:{
      temperature:units.air_temperature||"celsius",
      precipitation:units.precipitation_amount||"mm",
      relativeHumidity:units.relative_humidity||"%",
      windSpeed:units.wind_speed||"m/s"
    },
    source:{
      name:"MET Norway Locationforecast 2.0",
      url:"https://api.met.no/weatherapi/locationforecast/2.0/documentation",
      license:"CC BY 4.0",
      attribution:"Weather forecast data from MET Norway, licensed under CC BY 4.0. NODALTRA derived daily summaries and screening flags from the source forecast."
    },
    limitations:[
      "Pronóstico global de hasta nueve días; la calidad y el detalle del modelo no son uniformes en todas las regiones.",
      "Las coordenadas representan una cabecera municipal o un punto de predio, no la variabilidad dentro de la parcela.",
      "Los indicadores de lluvia, calor y frío son señales de revisión operativa, no alertas oficiales ni umbrales de daño de un cultivo específico.",
      "La precipitación de periodos de seis o doce horas que cruza medianoche se distribuye proporcionalmente entre días como aproximación."
    ]
  };
}

export async function fetchMetNoForecast({
  location,contactEmail,fetchImpl=fetch,timeoutMs=18000,now=new Date()
}){
  const email=String(contactEmail||"").trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
    return {status:"not_configured",reason:"METNO_CONTACT_EMAIL must contain a monitored company contact email before requests are enabled."};
  }
  const latitude=Number(Number(location.latitude).toFixed(4));
  const longitude=Number(Number(location.longitude).toFixed(4));
  if(!Number.isFinite(latitude)||latitude<-90||latitude>90||
     !Number.isFinite(longitude)||longitude<-180||longitude>180){
    throw new Error("MET Norway latitude/longitude are invalid.");
  }
  const url=new URL(BASE_URL);
  url.searchParams.set("lat",String(latitude));
  url.searchParams.set("lon",String(longitude));
  if(location.elevationM!==null&&location.elevationM!==undefined&&Number.isInteger(Number(location.elevationM))&&Number(location.elevationM)>=-500&&Number(location.elevationM)<=9000){
    url.searchParams.set("altitude",String(Number(location.elevationM)));
  }
  const response=await fetchImpl(url,{
    headers:{
      accept:"application/json",
      "User-Agent":"NODALTRA-Agro-Intelligence/1.0 (+mailto:"+email+")"
    },
    signal:AbortSignal.timeout(timeoutMs)
  });
  if(response.status===204)return {status:"unavailable",reason:"MET Norway returned no forecast for this point."};
  if(!response.ok)throw new Error("MET Norway Locationforecast failed with HTTP "+response.status+".");
  const payload=await response.json();
  const parsed=parseMetNoForecast(payload,{now});
  const expiresHeader=response.headers?.get?.("expires")||null;
  const providerExpiry=expiresHeader?Date.parse(expiresHeader):NaN;
  const providerExpiresAt=Number.isFinite(providerExpiry)?new Date(providerExpiry).toISOString():null;
  return {...parsed,providerExpiresAt,location:{latitude,longitude,elevationM:location.elevationM??null}};
}
