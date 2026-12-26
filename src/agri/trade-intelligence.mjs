const COUNTRY_REPORTER_CODES=Object.freeze({
  MX:484,US:842,CA:124,DE:276,NL:528,ES:724,JP:392,KR:410,CN:156,GB:826,FR:250,IT:380,
  BE:56,BR:76,AE:784,SA:682,AU:36,CH:756,SE:752,NO:578,DK:208,PL:616
});
const COMTRADE_BASE="https://comtradeapi.un.org/public/v1";
const CACHE_TTL_HOURS=24;
const CACHE_STALE_DAYS=7;

function countryCode(value) {
  const code=String(value||"").trim().toUpperCase();
  if(!Object.hasOwn(COUNTRY_REPORTER_CODES,code))throw new Error("Unsupported destination country. The initial connector supports US, CA, DE, NL, ES, JP, KR, CN, GB, FR, IT, BE, BR, AE, SA, AU, CH, SE, NO, DK and PL.");
  return code;
}
export function validateTradeSignalQuery({country,hsCode,year}) {
  const destinationCountryCode=countryCode(country);
  const normalizedHs=String(hsCode||"").replace(/\s/g,"");
  if(!/^\d{6}$/.test(normalizedHs))throw new Error("hsCode must be a six-digit HS code. Use the product's verified customs classification.");
  const period=Number(year);
  const currentYear=new Date().getUTCFullYear();
  if(!Number.isInteger(period)||period<2017||period>=currentYear) {
    throw new Error("year must be a completed annual period between 2017 and the previous calendar year.");
  }
  return {
    destinationCountryCode,reporterCode:COUNTRY_REPORTER_CODES[destinationCountryCode],
    hsCode:normalizedHs,year:period
  };
}
export function buildComtradePreviewUrl({reporterCode,hsCode,year,partnerCode}) {
  const url=new URL(COMTRADE_BASE+"/preview/C/A/HS");
  url.searchParams.set("reporterCode",String(reporterCode));
  url.searchParams.set("period",String(year));
  url.searchParams.set("partnerCode",String(partnerCode));
  url.searchParams.set("cmdCode",String(hsCode));
  url.searchParams.set("flowCode","M");
  return url.toString();
}
function sumMetric(rows,key) {
  const values=(Array.isArray(rows)?rows:[])
    .map(r=>r?.[key]).filter(v=>v!==null&&v!==undefined&&v!=="")
    .map(Number).filter(Number.isFinite);
  return values.length?values.reduce((a,b)=>a+b,0):null;
}
function description(rows) {
  return (Array.isArray(rows)?rows:[])
    .map(r=>r?.cmdDesc).find(v=>typeof v==="string"&&v.trim())||null;
}
async function fetchPreview(url,fetcher) {
  const response=await fetcher(url,{
    headers:{Accept:"application/json"},
    signal:AbortSignal.timeout(6000)
  });
  if(!response.ok)throw new Error("UN Comtrade preview unavailable (HTTP "+response.status+").");
  const payload=await response.json();
  if(payload?.error)throw new Error("UN Comtrade returned an error.");
  if(!Array.isArray(payload?.data))throw new Error("UN Comtrade response did not include a data array.");
  if(payload.data.length>500)throw new Error("UN Comtrade preview exceeded its documented 500-row limit.");
  return payload.data;
}
export async function fetchImportDemandSignal(query,{fetcher=fetch,now=new Date()}={}) {
  const q=validateTradeSignalQuery(query);
  const worldRows=await fetchPreview(buildComtradePreviewUrl({...q,partnerCode:0}),fetcher);
  const mexicoRows=q.destinationCountryCode==="MX"
    ? []
    : await fetchPreview(buildComtradePreviewUrl({...q,partnerCode:484}),fetcher);
  const worldValue=sumMetric(worldRows,"primaryValue");
  const mexicoValue=q.destinationCountryCode==="MX"?null:sumMetric(mexicoRows,"primaryValue");
  const worldWeight=sumMetric(worldRows,"netWgt");
  const mexicoWeight=q.destinationCountryCode==="MX"?null:sumMetric(mexicoRows,"netWgt");
  const share=worldValue>0&&mexicoValue!==null?Math.round((mexicoValue/worldValue)*10000)/100:null;
  const productDescription=description([...worldRows,...mexicoRows]);
  return {
    provider:"UN Comtrade",
    source:"UN Comtrade public preview API",
    sourceUrl:"https://comtrade.un.org/en/api-docs",
    destinationCountryCode:q.destinationCountryCode,
    marketIntent:q.destinationCountryCode==="MX"?"domestic_import_substitution_signal":"foreign_export_market_import_signal",
    reporterCode:q.reporterCode,
    partnerMexicoCode:484,
    hsCode:q.hsCode,
    productDescription,
    year:q.year,
    currency:"USD",
    weightUnit:"kg",
    worldImportsUsd:worldValue,
    importsFromMexicoUsd:mexicoValue,
    mexicoSharePct:share,
    worldImportsNetWeightKg:worldWeight,
    importsFromMexicoNetWeightKg:mexicoWeight,
    dataAvailable:worldRows.length>0||mexicoRows.length>0,
    observations:{worldRows:worldRows.length,mexicoRows:mexicoRows.length},
    retrievedAt:now.toISOString(),
    scope:q.destinationCountryCode==="MX"?"Annual total Mexican imports for one HS6 commodity code and one completed year; domestic import-substitution screening only.":"Annual reporter-side imports and imports with Mexico as partner for one HS6 commodity code and one completed year. Public preview only (maximum 500 rows per request).",
    caveat:q.destinationCountryCode==="MX"?"This is a country-level Mexican import signal for domestic import-substitution screening. It is not a named buyer, local procurement requirement, buyer contact, confirmed offer or purchase commitment. Imported products may not be technically or economically replaceable with local supply. An empty result means no preview rows were returned, not zero demand.":"This is a country-level import signal, not a list of companies, a confirmed buyer, a current offer or a purchase commitment. Trade values and weights are historical customs statistics; they do not confirm that a Mexican producer meets a buyer's quality, sanitary, tariff, origin, logistics or contract requirements. An empty result means no preview rows were returned, not zero demand."
  };
}

export async function getCachedImportDemandSignal(client,query,{fetcher=fetch,now=new Date()}={}) {
  const q=validateTradeSignalQuery(query);
  const cacheKey=["UNCOMTRADE",q.destinationCountryCode,q.hsCode,q.year].join(":");
  const cached=await client.query(
    "SELECT payload,expires_at,stale_until FROM agri_trade_signal_cache WHERE cache_key=$1 AND tenant_id IS NULL",
    [cacheKey]
  );
  const row=cached.rows[0];
  if(row&&new Date(row.expires_at).getTime()>now.getTime()) {
    return {...row.payload,cacheStatus:"fresh_cache",cacheExpiresAt:new Date(row.expires_at).toISOString()};
  }
  try {
    const payload=await fetchImportDemandSignal({country:q.destinationCountryCode,hsCode:q.hsCode,year:q.year},{fetcher,now});
    const saved=await client.query(
      "INSERT INTO agri_trade_signal_cache(cache_key,tenant_id,payload,fetched_at,expires_at,stale_until,source_url,last_error) " +
      "VALUES($1,NULL,$2::jsonb,$3,$3+($4||' hours')::interval,$3+($5||' days')::interval,$6,NULL) " +
      "ON CONFLICT(cache_key) DO UPDATE SET tenant_id=NULL,payload=EXCLUDED.payload,fetched_at=EXCLUDED.fetched_at," +
      "expires_at=EXCLUDED.expires_at,stale_until=EXCLUDED.stale_until,source_url=EXCLUDED.source_url,last_error=NULL " +
      "RETURNING expires_at",
      [cacheKey,JSON.stringify(payload),now.toISOString(),String(CACHE_TTL_HOURS),String(CACHE_STALE_DAYS),payload.sourceUrl]
    );
    return {...payload,cacheStatus:"refreshed",cacheExpiresAt:new Date(saved.rows[0].expires_at).toISOString()};
  } catch(error) {
    if(row&&new Date(row.stale_until).getTime()>now.getTime()) {
      await client.query("UPDATE agri_trade_signal_cache SET last_error=$2 WHERE cache_key=$1",[cacheKey,String(error?.message||error).slice(0,500)]).catch(()=>{});
      return {
        ...row.payload,cacheStatus:"stale_fallback",
        cacheExpiresAt:new Date(row.expires_at).toISOString(),
        upstreamError:"The provider is temporarily unavailable; the last validated observation is being served."
      };
    }
    throw error;
  }
}
