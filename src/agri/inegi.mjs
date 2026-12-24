const INDICATORS = [
  ["INEGI_INPC","INEGI_INPC_SERIES_ID","INPC general"],
  ["INEGI_AGRO","INEGI_AGRO_SERIES_ID","Agropecuarios"],
  ["INEGI_FRUITS_VEGETABLES","INEGI_FRUITS_VEGETABLES_SERIES_ID","Frutas y verduras"],
  ["INEGI_LIVESTOCK","INEGI_LIVESTOCK_SERIES_ID","Pecuarios"]
];

export function configuredInegiIndicators(env=process.env) {
  return INDICATORS.map(([code,key,label]) => ({
    code,label,indicatorId:env[key] || null,
    status:env.INEGI_API_TOKEN && env[key] ? "configured" : "not_configured"
  }));
}

async function fetchSeries(indicatorId,token) {
  const url = "https://www.inegi.org.mx/app/api/indicadores/desarrolladores/jsonxml/INDICATOR/" +
    encodeURIComponent(indicatorId) + "/es/00/true/BISE/2.0/" + encodeURIComponent(token) + "?type=json";
  const response = await fetch(url,{ signal:AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("INEGI API responded with HTTP " + response.status);
  const payload = await response.json();
  const series = payload?.Series?.[0];
  const observation = series?.OBSERVATIONS?.at(-1);
  if (!series || !observation || observation.OBS_VALUE === undefined) throw new Error("INEGI returned no observation for the configured series.");
  const value = Number(observation.OBS_VALUE);
  if (!Number.isFinite(value)) throw new Error("INEGI returned a non-numeric observation.");
  return {
    indicatorId:String(indicatorId),
    indicatorName:series.INDICADOR || String(indicatorId),
    value,period:String(observation.TIME_PERIOD || ""),
    unit:String(series.UNIT || "unknown"),
    lastUpdate:String(series.LASTUPDATE || ""),
    geography:String(observation.COBER_GEO || "00")
  };
}

export async function fetchConfiguredInegi(env=process.env) {
  const token = env.INEGI_API_TOKEN;
  const configured = configuredInegiIndicators(env);
  if (!token) return configured.map(item=>({...item,status:"not_configured",reason:"INEGI_API_TOKEN is missing."}));
  return Promise.all(configured.map(async item => {
    if (!item.indicatorId) return {...item,status:"not_configured",reason:"Verified INEGI indicator ID is missing."};
    try {
      const series = await fetchSeries(item.indicatorId,token);
      return {...item,status:"connected",series,sourceUrl:"https://inegi.org.mx/servicios/api-indicadores/"};
    } catch (error) {
      return {...item,status:"error",reason:error.message};
    }
  }));
}
