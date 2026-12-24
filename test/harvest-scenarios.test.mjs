import test from "node:test";
import assert from "node:assert/strict";
import { createHarvestScenario, listHarvestScenarios } from "../src/agri/harvest-scenarios.mjs";
import { handleAgriOperationsApi } from "../src/agri/operations-http.mjs";

const tenantId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const seasonId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const input={
  scenarioName:"  Maíz temporal · escenario base  ",
  seasonId,
  areaHa:5,
  yieldKgHa:1800,
  lossPct:10,
  priceKg:20,
  costPerHa:15000,
  fixedCost:2000,
  handlingKg:1
};

function fakeClient({seasonExists=true}={}) {
  const calls=[];
  return {
    calls,
    async query(sql,params=[]) {
      calls.push({sql,params});
      if(sql.includes("SELECT id FROM field_seasons")) return {rows:seasonExists?[{id:seasonId}]:[]};
      if(sql.includes("INSERT INTO harvest_scenarios")) {
        return {rows:[{
          id:"dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          scenario_name:params[1],season_id:params[2],
          inputs:JSON.parse(params[3]),results:JSON.parse(params[4]),
          currency:"MXN",created_at:"2026-12-24T12:00:00.000Z"
        }]};
      }
      if(sql.includes("SELECT id,scenario_name,season_id,inputs,results,currency,created_at FROM harvest_scenarios")) {
        return {rows:[{id:"saved",scenario_name:"Saved scenario"}]};
      }
      return {rows:[]};
    }
  };
}

test("creates a tenant-scoped harvest scenario and recomputes all financial values server-side",async()=>{
  const client=fakeClient();
  const row=await createHarvestScenario(client,input,tenantId,userId);
  assert.equal(row.scenario_name,"Maíz temporal · escenario base");
  assert.equal(row.season_id,seasonId);
  assert.equal(row.currency,"MXN");
  assert.equal(row.results.grossKg,9000);
  assert.equal(row.results.lostKg,900);
  assert.equal(row.results.saleableKg,8100);
  assert.equal(row.results.totalCost,85100);
  assert.equal(row.results.revenue,162000);
  assert.equal(row.results.margin,76900);
  assert.equal(row.modelVersion,"producer-inputs-formula-v1");
  assert.equal(client.calls[1].params[0],tenantId);
  assert.equal(client.calls[1].params[5],userId);
  assert.ok(client.calls.some(x=>x.sql.includes("INSERT INTO audit_log")));
});

test("refuses to attach a season from another tenant",async()=>{
  const client=fakeClient({seasonExists:false});
  await assert.rejects(()=>createHarvestScenario(client,input,tenantId,userId),/Field season not found in this workspace/);
  assert.equal(client.calls.some(x=>x.sql.includes("INSERT INTO harvest_scenarios")),false);
});

test("rejects invalid inputs and empty scenario names before database writes",async()=>{
  for(const patch of [{areaHa:0},{lossPct:101},{priceKg:-1},{fixedCost:""},{scenarioName:" "}]) {
    const client=fakeClient();
    await assert.rejects(()=>createHarvestScenario(client,{...input,...patch},tenantId,userId));
    assert.equal(client.calls.some(x=>x.sql.includes("INSERT INTO harvest_scenarios")),false);
  }
});

test("lists saved scenarios through the RLS-scoped request client",async()=>{
  const client=fakeClient();
  const rows=await listHarvestScenarios(client);
  assert.equal(rows.length,1);
  assert.match(client.calls[0].sql,/FROM harvest_scenarios/);
  assert.match(client.calls[0].sql,/ORDER BY created_at DESC LIMIT 100/);
});

test("authenticated API only allows producer write roles to save scenarios",async()=>{
  let status=0,body=null,readCount=0;
  const send=(res,nextStatus,value)=>{status=nextStatus;body=value;return true;};
  const handled=await handleAgriOperationsApi({
    method:"POST",path:"/api/v1/harvest-scenarios",client:{query:async()=>({rows:[]})},
    identity:{role:"viewer",tenantId,userId},
    readBody:async()=>{readCount++;return input;},req:{},send,res:{}
  });
  assert.equal(handled,true);
  assert.equal(status,403);
  assert.match(body.error,/Insufficient tenant role/);
  assert.equal(readCount,0);
});
