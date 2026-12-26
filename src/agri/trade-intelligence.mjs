const COUNTRY_REPORTER_CODES=Object.freeze({
  US:842,CA:124,DE:276,NL:528,ES:724,JP:392,KR:410,CN:156,GB:826,FR:250,IT:380,
  BE:56,BR:76,AE:784,SA:682,AU:36,CH:756,SE:752,NO:578,DK:208,PL:616
});
const COMTRADE_BASE="https://comtradeapi.un.org/public/v1/preview/C/A/HS";

function countryCode(value) {
  const code=String(value||"").trim().toUpperCase();
  if(!Object.hasOwn(COUNTRY_REPORTER_CODES,code))throw new Error("Unsupported destination country code. Supported examples: US, CA, DE, NL, ES, JP, KR, CN, GB, FR, IT, BR, AE, AU.");
  return code;
}
export function validateTradeSignalQuery({country,hsCode,year}) {
  const destinationCountryCode=countryCode(country);
  const normalizedHs=String(hsCode||"").replace(/\s/g,"");
  if(!/^\d{6}$/.test(normalizedHs))throw new Error("hsCode must be a six-digit HS code. Use the product's verified customs classification.");
  const period=Number(year);
  if(!Number.isInteger(period)||period<2017||period>new Date().getUTCFullYear())throw new Error("year must be an available annual period between 2017 and the current year.");
  return {destinationCountryCode,reporterCode:COUNTRY_REPORTER_CODES[destinationCountryCode],hsCode:normalizedHs,year:period};
}
export function buildComtradePreviewUrl({reporterCode,hsCode,year,partnerCode}) {
  const url=new URL(COMTRADE_BASE);
  url.searchParams.set("reporterCode",String(reporterCode));
  url.searchParams.set("period",String(year));
  url.searchParams.set("partnerCode",String(partnerCode));
  url.searchParams.set("cmdCode",String(hsCode));
  url.searchParams.set("flowCode","M");
  return url.toString();
}
function sumMetric(rows,key) {
  const values=(Array.isArray(rows)?rows:[]).map(r=>r?.[key]).filter(v=>v!==null&&v!==undefined&&v!=="").map(Number).filter(Number.isFinite);
  return values.length?values.reduce((a,b)=>a+b,0):null;
}
function description(rows) {
  return (Array.isArray(rows)?rows:[]).map(r=>r?.cmdDesc).find(v=>typeof v==="string"&&v.trim())||null;
}
async function fetchPreview(url,fetcher) {
  const response=await fetcher(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error("UN Comtrade preview unavailable (HTTP "+response.status+").");
  const payload=await response.json();
  if(payload?.error)throw new Error("UN Comtrade returned an error.");
  return Array.isArray(payload?.data)?payload.data:[];
}
export async function fetchImportDemandSignal(query,{fetcher=fetch}={}) {
  const q=validateTradeSignalQuery(query);
  const [worldRows,mexicoRows]=await Promise.all([
    fetchPreview(buildComtradePreviewUrl({...q,partnerCode:0}),fetcher),
    fetchPreview(buildComtradePreviewUrl({...q,partnerCode:484}),fetcher)
  ]);
  const worldValue=sumMetric(worldRows,"primaryValue");
  const mexicoValue=sumMetric(mexicoRows,"primaryValue");
  const worldWeight=sumMetric(worldRows,"netWgt");
  const mexicoWeight=sumMetric(mexicoRows,"netWgt");
  const share=worldValue&&mexicoValue!==null?Math.round((mexicoValue/worldValue)*10000)/100:null;
  return {
    source:"UN Comtrade public preview API",
    sourceUrl:"https://comtrade.un.org/en/api-docs",
    destinationCountryCode:q.destinationCountryCode,
    reporterCode:q.reporterCode,
    hsCode:q.hsCode,
    productDescription:description([...worldRows,...mexicoRows]),
    year:q.year,
    worldImportsUsd:worldValue,
    importsFromMexicoUsd:mexicoValue,
    mexicoSharePct:share,
    worldImportsNetWeightKg:worldWeight,
    importsFromMexicoNetWeightKg:mexicoWeight,
    observations:{worldRows:worldRows.length,mexicoRows:mexicoRows.length},
    scope:"Annual reporter-side import declarations. Public preview only (maximum 500 rows). Missing values remain null.",
    caveat:"This is a country-level import signal, not a list of companies, a confirmed buyer, a current offer or a purchase commitment. Trade values are historical customs statistics and do not confirm that a particular Mexican producer meets quality, sanitary, tariff, origin, logistics or contract requirements."
  };
}
