import test from "node:test";
import assert from "node:assert/strict";
import {
  validateDenueSearchQuery,normalizeDenueRecord,
  searchDenueEstablishments,fetchDenueEstablishment
} from "../src/agri/denue.mjs";

const token="fake-inegi-token";
const record={
  CLEE:"2200100000000001",Id:"1234567",Nombre:"MOLINO EJEMPLO",
  Razon_social:"MOLINOS EJEMPLO SA DE CV",Clase_actividad:"Elaboración de harina de maíz",
  Estrato:"31 a 50 personas",Tipo_vialidad:"CARRETERA",Calle:"QUERETARO-TEQUISQUIAPAN",
  Num_Exterior:"100",Num_Interior:"",Colonia:"CENTRO",CP:"76240",
  Ubicacion:"QUERETARO, El Marqués, La Griega",Telefono:"4420000000",
  Correo_e:"COMPRAS@EJEMPLO.MX",Sitio_internet:"WWW.EJEMPLO.MX",
  Latitud:"20.123456",Longitud:"-100.123456"
};

test("DENUE query requires a specific condition and caps page size",()=>{
  assert.deepEqual(validateDenueSearchQuery({condition:"molinos",stateCode:"22",from:1,to:50}),{
    condition:"molinos",stateCode:"22",from:1,to:50
  });
  assert.throws(()=>validateDenueSearchQuery({condition:"todos",stateCode:"22"}),/specific activity/i);
  assert.throws(()=>validateDenueSearchQuery({condition:"molinos",stateCode:"33"}),/stateCode/i);
  assert.throws(()=>validateDenueSearchQuery({condition:"molinos",stateCode:"22",from:1,to:101}),/limited to 100/i);
});

test("DENUE normalization records establishment identity, activity and public contact as an unverified prospect",()=>{
  const result=normalizeDenueRecord(record);
  assert.equal(result.sourceExternalId,"1234567");
  assert.equal(result.denueClee,"2200100000000001");
  assert.equal(result.companyName,"MOLINOS EJEMPLO SA DE CV");
  assert.equal(result.industry,"Elaboración de harina de maíz");
  assert.equal(result.countryCode,"MX");
  assert.equal(result.regionName,"QUERETARO");
  assert.equal(result.cityName,"El Marqués");
  assert.equal(result.publicEmail,"compras@ejemplo.mx");
  assert.equal(result.websiteUrl,"https://www.ejemplo.mx/");
  assert.equal(result.verificationStatus,"unverified");
  assert.equal(result.commercialReadiness,"identity_only");
  assert.equal(result.buyerSegment,"other");
});

test("DENUE search calls only the official endpoint with a bounded query",async()=>{
  let requestedUrl="";
  const result=await searchDenueEstablishments({condition:"molinos",stateCode:"22",from:1,to:50},{
    token,fetcher:async(url)=>{
      requestedUrl=String(url);
      return {ok:true,text:async()=>JSON.stringify([record])};
    }
  });
  assert.match(requestedUrl,/inegi\.org\.mx\/app\/api\/denue\/v1\/consulta\/BuscarEntidad/);
  assert.match(requestedUrl,/\/22\/1\/50\//);
  assert.ok(requestedUrl.endsWith(encodeURIComponent(token)));
  assert.equal(result.resultCount,1);
  assert.equal(result.results[0].sourceExternalId,"1234567");
});

test("DENUE record import re-reads the official Ficha rather than trusting a browser-supplied profile",async()=>{
  let requestedUrl="";
  const result=await fetchDenueEstablishment("1234567",{
    token,fetcher:async(url)=>{
      requestedUrl=String(url);
      return {ok:true,text:async()=>JSON.stringify([record])};
    }
  });
  assert.match(requestedUrl,/\/Ficha\/1234567\//);
  assert.equal(result.sourceExternalId,"1234567");
  await assert.rejects(fetchDenueEstablishment("1234567",{token:"",fetcher:async()=>{throw new Error("should not run");}}),/DENUE_API_TOKEN/);
  await assert.rejects(fetchDenueEstablishment("not-an-id",{token,fetcher:async()=>{throw new Error("should not run");}}),/numeric DENUE identifier/i);
});

test("DENUE rejects malformed or oversized responses and keeps blank coordinates null",async()=>{
  const blank={...record,Latitud:"",Longitud:""};
  assert.equal(normalizeDenueRecord(blank).latitude,null);
  assert.equal(normalizeDenueRecord(blank).longitude,null);
  await assert.rejects(searchDenueEstablishments({condition:"molinos",stateCode:"22"},{token,fetcher:async()=>({ok:true,text:async()=>"not-json"})}),/invalid JSON/i);
  await assert.rejects(searchDenueEstablishments({condition:"molinos",stateCode:"22"},{token,fetcher:async()=>({ok:true,text:async()=>JSON.stringify({records:[]})})}),/did not return an establishment list/i);
});
