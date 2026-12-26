import test from "node:test";
import assert from "node:assert/strict";
import {validateTradeSignalQuery,buildComtradePreviewUrl,fetchImportDemandSignal,getCachedImportDemandSignal} from "../src/agri/trade-intelligence.mjs";

test("trade query validates country, HS6 and annual period",()=>{
  assert.deepEqual(validateTradeSignalQuery({country:"us",hsCode:"080440",year:"2025"}),{
    destinationCountryCode:"US",reporterCode:842,hsCode:"080440",year:2025
  });
  assert.deepEqual(validateTradeSignalQuery({country:"mx",hsCode:"100590",year:"2025"}),{
    destinationCountryCode:"MX",reporterCode:484,hsCode:"100590",year:2025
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


test("trade signal cache returns a fresh observation without calling the upstream provider",async()=>{
  const payload={source:"UN Comtrade",destinationCountryCode:"US",hsCode:"080440",year:2025};
  const client={query:async(sql)=>{
    assert.match(sql,/SELECT payload,expires_at,stale_until/);
    return {rows:[{payload,expires_at:"2026-12-26T12:00:00.000Z",stale_until:"2027-01-02T12:00:00.000Z"}]};
  }};
  const result=await getCachedImportDemandSignal(client,{country:"US",hsCode:"080440",year:2025},{
    now:new Date("2026-12-26T00:00:00.000Z"),
    fetcher:async()=>{throw new Error("Provider must not be called for a fresh cache row.");}
  });
  assert.equal(result.cacheStatus,"fresh_cache");
  assert.equal(result.source,"UN Comtrade");
});

test("trade signal cache serves a clearly labelled stale fallback during an upstream outage",async()=>{
  const payload={source:"UN Comtrade",destinationCountryCode:"CA",hsCode:"100590",year:2025};
  const statements=[];
  const client={query:async(sql)=>{
    statements.push(sql);
    if(sql.startsWith("SELECT payload")) {
      return {rows:[{payload,expires_at:"2026-12-25T00:00:00.000Z",stale_until:"2027-01-01T00:00:00.000Z"}]};
    }
    return {rows:[]};
  }};
  const result=await getCachedImportDemandSignal(client,{country:"CA",hsCode:"100590",year:2025},{
    now:new Date("2026-12-26T00:00:00.000Z"),
    fetcher:async()=>{throw new Error("Provider outage");}
  });
  assert.equal(result.cacheStatus,"stale_fallback");
  assert.ok(result.upstreamError);
  assert.ok(statements.some(sql=>sql.startsWith("UPDATE agri_trade_signal_cache")));
});

test("trade signal cache does not invent a stale result after its stale horizon",async()=>{
  const client={query:async(sql)=>sql.startsWith("SELECT payload")
    ? {rows:[{payload:{source:"UN Comtrade"},expires_at:"2026-12-20T00:00:00.000Z",stale_until:"2026-12-25T00:00:00.000Z"}]}
    : {rows:[]}
  };
  await assert.rejects(
    getCachedImportDemandSignal(client,{country:"US",hsCode:"080440",year:2025},{
      now:new Date("2026-12-26T00:00:00.000Z"),fetcher:async()=>{throw new Error("Provider outage");}
    }),
    /Provider outage/
  );
});

test("Mexico domestic import signal queries world imports only and does not invent Mexican partner share",async()=>{
  const requested=[];
  const result=await fetchImportDemandSignal({country:"MX",hsCode:"100590",year:2025},{
    fetcher:async url=>{
      const parsed=new URL(url);requested.push(parsed);
      return {ok:true,json:async()=>({data:[{primaryValue:500000,netWgt:250000,cmdDesc:"Maize, other than seed"}]})};
    },
    now:new Date("2026-12-25T18:00:00.000Z")
  });
  assert.equal(requested.length,1);
  assert.equal(requested[0].searchParams.get("partnerCode"),"0");
  assert.equal(result.destinationCountryCode,"MX");
  assert.equal(result.marketIntent,"domestic_import_substitution_signal");
  assert.equal(result.worldImportsUsd,500000);
  assert.equal(result.importsFromMexicoUsd,null);
  assert.equal(result.mexicoSharePct,null);
  assert.equal(result.importsFromMexicoNetWeightKg,null);
});
