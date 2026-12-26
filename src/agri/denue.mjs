const API_BASE="https://www.inegi.org.mx/app/api/denue/v1/consulta";
const MAX_RANGE=100;
const MAX_RESPONSE_BYTES=2_000_000;

function requiredText(value,name,max=120) {
  const v=String(value??"").trim();
  if(!v||v.length>max)throw new Error(name+" is required and must be at most "+max+" characters.");
  return v;
}
function pageRange(from,to) {
  const start=Number(from??1),end=Number(to??100);
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end-start+1>MAX_RANGE) {
    throw new Error("DENUE page range must be sequential, positive and limited to 100 records.");
  }
  return {from:start,to:end};
}
export function validateDenueSearchQuery(input={}) {
  const condition=requiredText(input.condition,"condition",100);
  if(/^todos$/i.test(condition))throw new Error("Use a specific activity, company or product keyword; bulk directory harvesting is not supported.");
  if(/[\r\n]/.test(condition))throw new Error("condition must be a single line.");
  const stateCode=String(input.stateCode??"00").trim();
  if(!/^(00|0[1-9]|[12][0-9]|3[0-2])$/.test(stateCode))throw new Error("stateCode must be 00 or a valid two-digit Mexican state code.");
  const range=pageRange(input.from,input.to);
  return {condition,stateCode,...range};
}
function normalizeWebsite(value) {
  const raw=String(value??"").trim();
  if(!raw)return null;
  try {
    const candidate=/^https:\/\//i.test(raw)?raw:/^www\./i.test(raw)?"https://"+raw:null;
    if(!candidate)return null;
    const url=new URL(candidate);
    return url.protocol==="https:"?url.toString():null;
  } catch { return null; }
}
export function normalizeDenueRecord(row={}) {
  const id=String(row.Id??"").trim();
  const name=String(row.Nombre??"").trim();
  if(!/^\d{1,12}$/.test(id)||name.length<2)throw new Error("DENUE returned an establishment without a valid ID or name.");
  const location=String(row.Ubicacion??"").trim();
  const pieces=location.split(",").map(x=>x.trim()).filter(Boolean);
  return {
    sourceExternalId:id,
    denueClee:String(row.CLEE??"").trim()||null,
    companyName:String(row.Razon_social??"").trim()||name,
    establishmentName:name,
    industry:String(row.Clase_actividad??"").trim()||null,
    employeeBand:String(row.Estrato??"").trim()||null,
    countryCode:"MX",
    countryName:"México",
    regionName:pieces[0]||null,
    cityName:pieces[1]||null,
    locationText:location||null,
    addressText:[
      row.Tipo_vialidad,row.Calle,row.Num_Exterior,row.Num_Interior,row.Colonia,row.CP
    ].map(x=>String(x??"").trim()).filter(Boolean).join(" "),
    publicPhone:String(row.Telefono??"").trim()||null,
    publicEmail:String(row.Correo_e??"").trim().toLowerCase()||null,
    listedWebsite:String(row.Sitio_internet??"").trim()||null,
    websiteUrl:normalizeWebsite(row.Sitio_internet),
    latitude:String(row.Latitud??"").trim()!==""&&Number.isFinite(Number(row.Latitud))?Number(row.Latitud):null,
    longitude:String(row.Longitud??"").trim()!==""&&Number.isFinite(Number(row.Longitud))?Number(row.Longitud):null,
    sourceName:"INEGI DENUE",
    sourceUrl:"https://www.inegi.org.mx/servicios/api_denue.html",
    sourceType:"public_registry",
    sourceCheckedAt:new Date().toISOString(),
    buyerSegment:"other",
    verificationStatus:"unverified",
    commercialReadiness:"identity_only",
    status:"identified",
    caveat:"Establecimiento identificado en DENUE. Su actividad y presencia comercial no prueban que importe, compre o tenga una necesidad de abastecimiento."
  };
}
async function requestJson(url,token,fetcher) {
  if(!token)throw new Error("DENUE_API_TOKEN is not configured. Add the INEGI-issued token as a secret; never commit it to Git.");
  const response=await fetcher(url,{
    headers:{Accept:"application/json"},
    signal:AbortSignal.timeout(8000)
  });
  if(!response.ok)throw new Error("INEGI DENUE unavailable (HTTP "+response.status+").");
  const raw=await response.text();
  if(new TextEncoder().encode(raw).byteLength>MAX_RESPONSE_BYTES)throw new Error("DENUE response exceeded the 2 MB safety limit.");
  let payload;
  try{payload=JSON.parse(raw);}catch{throw new Error("DENUE returned an invalid JSON response.");}
  if(!Array.isArray(payload))throw new Error("DENUE did not return an establishment list.");
  return payload;
}
export async function searchDenueEstablishments(query,{token,fetcher=fetch}={}) {
  const q=validateDenueSearchQuery(query);
  if(!token)throw new Error("DENUE_API_TOKEN is not configured. Add the INEGI-issued token as a secret; never commit it to Git.");
  const url=API_BASE+"/BuscarEntidad/"+encodeURIComponent(q.condition)+"/"+q.stateCode+"/"+q.from+"/"+q.to+"/"+encodeURIComponent(token);
  const results=await requestJson(url,token,fetcher);
  return {
    source:"INEGI DENUE",
    sourceUrl:"https://www.inegi.org.mx/servicios/api_denue.html",
    query:q,
    searchedAt:new Date().toISOString(),
    resultCount:results.length,
    results:results.map(normalizeDenueRecord),
    caveat:"DENUE identifica establecimientos y su actividad económica; no certifica que sean compradores. Revisar identidad, vigencia, contacto y capacidad comercial por separado."
  };
}
export async function fetchDenueEstablishment(establishmentId,{token,fetcher=fetch}={}) {
  const id=requiredText(establishmentId,"establishmentId",12);
  if(!/^\d{1,12}$/.test(id))throw new Error("establishmentId must be a numeric DENUE identifier.");
  if(!token)throw new Error("DENUE_API_TOKEN is not configured. Add the INEGI-issued token as a secret; never commit it to Git.");
  const payload=await requestJson(API_BASE+"/Ficha/"+id+"/"+encodeURIComponent(token),token,fetcher);
  if(!payload.length)throw new Error("DENUE establishment was not found.");
  const row=normalizeDenueRecord(payload[0]);
  if(row.sourceExternalId!==id)throw new Error("DENUE returned a different establishment identifier.");
  return row;
}
