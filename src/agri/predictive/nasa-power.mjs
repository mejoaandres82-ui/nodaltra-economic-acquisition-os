const BASE_URL = "https://power.larc.nasa.gov/api/temporal/daily/point";
const PARAMETERS = [
  "PRECTOTCORR",
  "T2M_MAX",
  "T2M_MIN",
  "T2M",
  "RH2M",
  "WS2M",
  "ALLSKY_SFC_SW_DWN"
];

const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value));
const compactDate = value => String(value).replaceAll("-","");
const finiteOrNull = value => {
  const number = Number(value);
  return Number.isFinite(number) && number > -900 ? number : null;
};

function solarRadiationToMjm2(value,units) {
  const number=finiteOrNull(value);
  if(number===null)return null;
  const unit=String(units||"").toLowerCase().replace(/\s+/g,"");
  let normalized=null;
  if(unit.includes("kwh")||unit.includes("kw-hr")||unit.includes("kwhr"))normalized=number*3.6;
  else if(unit.includes("mj/")||unit==="mj/m2/day"||unit==="mj/m^2/day")normalized=number;
  else if(unit==="w/m2"||unit==="w/m^2"||unit.includes("watt/m"))normalized=number*0.0864;
  else if(unit.includes("wh/m")&&!unit.includes("kwh"))normalized=number*0.0036;
  return normalized===null?null:Number(normalized.toFixed(6));
}

export function parseNasaPowerDaily(payload) {
  const parameters = payload?.properties?.parameter;
  const metadata = payload?.parameters || payload?.header?.parameters || {};
  const solarUnits = metadata?.ALLSKY_SFC_SW_DWN?.units || null;
  if (!parameters || typeof parameters !== "object") {
    throw new Error("NASA POWER response is missing properties.parameter.");
  }
  const dateKeys = [...new Set(Object.values(parameters).flatMap(values =>
    values && typeof values === "object" ? Object.keys(values) : []
  ))].sort();
  if (!dateKeys.length) throw new Error("NASA POWER response contains no daily observations.");

  return dateKeys.map(key => {
    if (!/^\d{8}$/.test(key)) throw new Error("NASA POWER returned an invalid date key.");
    const get = name => finiteOrNull(parameters[name]?.[key]);
    const solarRadiationOriginal=get("ALLSKY_SFC_SW_DWN");
    const solarRadiationMjm2=solarRadiationToMjm2(solarRadiationOriginal,solarUnits);
    return {
      date: key.slice(0,4)+"-"+key.slice(4,6)+"-"+key.slice(6,8),
      precipitationMm: get("PRECTOTCORR"),
      temperatureMeanC: get("T2M"),
      temperatureMaxC: get("T2M_MAX"),
      temperatureMinC: get("T2M_MIN"),
      relativeHumidityPct: get("RH2M"),
      windSpeed2mMs: get("WS2M"),
      solarRadiationOriginal,
      solarRadiationOriginalUnits:solarUnits,
      solarRadiationMjm2
    };
  });
}

export async function fetchNasaPowerDaily({
  latitude, longitude, elevationM, startDate, endDate, fetchImpl = fetch, timeoutMs = 25000
}) {
  const lat = Number(latitude), lon = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error("latitude is invalid.");
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error("longitude is invalid.");
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
    throw new Error("startDate and endDate must be valid ISO dates.");
  }
  const rangeDays = (Date.parse(endDate+"T00:00:00Z") - Date.parse(startDate+"T00:00:00Z")) / 86400000;
  if (rangeDays > 366 * 12) throw new Error("NASA POWER request is limited to 12 years per call.");

  const url = new URL(BASE_URL);
  url.searchParams.set("parameters", PARAMETERS.join(","));
  url.searchParams.set("community", "AG");
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("latitude", String(lat));
  if (elevationM!==null && elevationM!==undefined && Number.isFinite(Number(elevationM))) url.searchParams.set("site-elevation", String(Number(elevationM)));
  url.searchParams.set("start", compactDate(startDate));
  url.searchParams.set("end", compactDate(endDate));
  url.searchParams.set("format", "JSON");
  url.searchParams.set("time-standard", "UTC");
  url.searchParams.set("units", "metric");

  const response = await fetchImpl(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    throw new Error("NASA POWER request failed with HTTP "+response.status+".");
  }
  const payload = await response.json();
  const records = parseNasaPowerDaily(payload);
  const parameterMetadata = payload?.parameters || payload?.header?.parameters || {};
  return {
    provider: "NASA_POWER",
    sourceUrl: url.toString(),
    fetchedAt: new Date().toISOString(),
    latitude: lat,
    longitude: lon,
    elevationM: elevationM!==null && elevationM!==undefined && Number.isFinite(Number(elevationM)) ? Number(elevationM) : null,
    startDate,
    endDate,
    recordCount: records.length,
    parameterMetadata,
    records
  };
}

export const NASA_POWER_PARAMETERS = PARAMETERS;
