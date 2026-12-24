import test from "node:test";
import assert from "node:assert/strict";
import {evaluateHarvest} from "../public/harvest-scenario.mjs";
const base={areaHa:2,yieldKgHa:1000,lossPct:10,priceKg:20,costPerHa:5000,fixedCost:1000,handlingKg:2};
test("calculates saleable volume, costs and break-even",()=>{const r=evaluateHarvest(base);assert.equal(r.saleableKg,1800);assert.equal(r.totalCost,14600);assert.equal(r.margin,21400);assert.equal(r.breakEvenPrice,14600/1800);});
test("zero saleable volume has no break-even price",()=>{const r=evaluateHarvest({...base,lossPct:100});assert.equal(r.breakEvenPrice,null);assert.equal(r.revenue,0);});
test("rejects missing, negative, invalid and out-of-range values",()=>{for(const patch of [{areaHa:0},{lossPct:101},{priceKg:-1},{fixedCost:""},{yieldKgHa:Infinity}])assert.throws(()=>evaluateHarvest({...base,...patch}));});
