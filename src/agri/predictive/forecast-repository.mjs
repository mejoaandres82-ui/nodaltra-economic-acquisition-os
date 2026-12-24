import { fetchMetNoForecast } from "./metno-forecast.mjs";

const FORECAST_CACHE_MIN_HOURS=4;
const expiry=(now,providerExpiresAt)=>{
  const minimum=now.getTime()+FORECAST_CACHE_MIN_HOURS*3600000;
  const providerExpiry=providerExpiresAt?Date.parse(providerExpiresAt):NaN;
  return new Date(Math.max(minimum,Number.isFinite(providerExpiry)?providerExpiry:0));
};
const forecastLocationKey=location=>{
  const latitude=Number(Number(location.latitude).toFixed(4)).toFixed(4);
  const longitude=Number(Number(location.longitude).toFixed(4)).toFixed(4);
  const elevation=location.elevationM===null||location.elevationM===undefined||
    location.elevationM===""?"surface-default":String(Number(location.elevationM));
  return [latitude,longitude,elevation].join(":");
};

export async function getMetNoForecastCached(client,{
  location,contactEmail,fetchImpl=fetch,now=new Date()
}){
  const locationKey=forecastLocationKey(location);
  const readCache=()=>client.query(
    "SELECT payload,fetched_at,expires_at,model_updated_at FROM predictive_weather_forecast_cache "+
    "WHERE location_key=$1 AND provider_code='MET_NORWAY_LOCATIONFORECAST_2' LIMIT 1",
    [locationKey]
  );
  let cached=await readCache();
  let row=cached.rows[0]||null;
  if(row&&new Date(row.expires_at)>now){
    return {...row.payload,cache:{hit:true,fetchedAt:row.fetched_at,expiresAt:row.expires_at}};
  }
  // withTenant() wraps this request in a PostgreSQL transaction. Lock only stale
  // or missing entries, then re-read: simultaneous workspaces share one refresh,
  // while ordinary cache hits remain concurrent read-only operations.
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
    ["nodaltra:metno:"+locationKey]
  );
  cached=await readCache();
  row=cached.rows[0]||null;
  if(row&&new Date(row.expires_at)>now){
    return {...row.payload,cache:{hit:true,fetchedAt:row.fetched_at,expiresAt:row.expires_at}};
  }
  const email=String(contactEmail||"").trim();
  if(!email){
    if(row){
      return {...row.payload,cache:{hit:true,stale:true,fetchedAt:row.fetched_at,
        expiresAt:row.expires_at,refreshError:"METNO_CONTACT_EMAIL is not configured; stale public forecast reused."}};
    }
    return {
      status:"not_configured",
      provider:"MET_NORWAY_LOCATIONFORECAST_2",
      reason:"Configura METNO_CONTACT_EMAIL con un correo corporativo monitoreado para habilitar el pronóstico y cumplir los términos del proveedor."
    };
  }
  try{
    const result=await fetchMetNoForecast({location,contactEmail:email,fetchImpl,now});
    if(result.status!=="available"){
      if(row)return {...row.payload,cache:{hit:true,stale:true,fetchedAt:row.fetched_at,
        expiresAt:row.expires_at,refreshError:result.reason||"Provider forecast unavailable."}};
      return result;
    }
    const fetchedAt=now.toISOString();
    const {rows}=await client.query(
      "INSERT INTO predictive_weather_forecast_cache(tenant_id,location_key,provider_code,latitude,longitude,elevation_m,model_updated_at,fetched_at,expires_at,payload) "+
      "VALUES(NULL,$1,'MET_NORWAY_LOCATIONFORECAST_2',$2,$3,$4,$5,$6,$7,$8::jsonb) "+
      "ON CONFLICT(location_key,provider_code) DO UPDATE SET "+
      "latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,elevation_m=EXCLUDED.elevation_m,"+
      "model_updated_at=EXCLUDED.model_updated_at,fetched_at=EXCLUDED.fetched_at,expires_at=EXCLUDED.expires_at,payload=EXCLUDED.payload "+
      "RETURNING fetched_at,expires_at,model_updated_at",
      [locationKey,result.location.latitude,result.location.longitude,result.location.elevationM,
        result.modelUpdatedAt,fetchedAt,expiry(now,result.providerExpiresAt),JSON.stringify(result)]
    );
    return {...result,cache:{hit:false,fetchedAt:rows[0].fetched_at,expiresAt:rows[0].expires_at}};
  }catch(error){
    if(row){
      return {...row.payload,cache:{hit:true,stale:true,fetchedAt:row.fetched_at,
        expiresAt:row.expires_at,refreshError:error.message}};
    }
    return {status:"unavailable",provider:"MET_NORWAY_LOCATIONFORECAST_2",reason:error.message};
  }
}
