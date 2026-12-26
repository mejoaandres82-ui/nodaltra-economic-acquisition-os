import test from "node:test";
import assert from "node:assert/strict";
import {validateTradeSignalQuery,buildComtradePreviewUrl,fetchImportDemandSignal} from "../src/agri/trade-intelligence.mjs";

test("trade query validates country, HS6 and annual period",()=>{
  assert.deepEqual(validateTradeSignalQuery({country:"us",hsCode:"080440",year:"2025"}),{
    destinationCountryCode:"US",reporterCode:842,hsCode:"080440",year:2025
  });
  assert.throws(()=>validateTradeSignalQuery({country:"XX",hsCode:"080440",year:2025}),/Unsupported destination/);
  assert.throws(()=>validateTradeSignalQuery({country:"US",hsCode:"8044",year:2025}),/six-digit/);
});
test("Comtrade request uses importer view, product HS code and partner Mexico",()=>{
  const url=new URL(buildComtradePreviewUrl({reporterCode:842,hsCode:"080440",year:2025,partnerCode:484}));
  assert.equal(url.searchParams.get("reporterCode"),"842");
  assert.equal(url.searchParams.get("partnerCode"),"484");
  assert.equal(url.searchParams.get("flowCode"),"M");
  assert.equal(url.searchParams.get("cmdCode"),"080440");
});
test("import signal compares world imports with imports sourced from Mexico",async()=>{
  const fetcher=async url=>{
    const parsed=new URL(url);
    const partner=parsed.searchParams.get("partnerCode");
    return {ok:true,json:async()=>({data:[{
      primaryValue:partner==="0"?1000000:250000,netWgt:partner==="0"?500000:100000,cmdDesc:"Avocados, fresh or dried"
    }]})};
  };
  const result=await fetchImportDemandSignal({country:"US",hsCode:"080440",year:2025},{fetcher});
  assert.equal(result.worldImportsUsd,1000000);
  assert.equal(result.importsFromMexicoUsd,250000);
  assert.equal(result.mexicoSharePct,25);
});
