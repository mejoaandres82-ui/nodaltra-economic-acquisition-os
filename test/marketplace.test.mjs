import test from "node:test";
import assert from "node:assert/strict";
import {
  listMarketplaceMatches,
  publishMarketplaceOffer,
  createMarketplaceOrder,
  transitionMarketplaceOrder,
  reconcileMarketplaceDelivery
} from "../src/agri/marketplace.mjs";

const tenantA="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const tenantB="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const tenantC="cccccccc-cccc-4ccc-8ccc-cccccccccccc";

test("marketplace module exports the full cross-tenant order lifecycle",()=>{
  for(const fn of [listMarketplaceMatches,publishMarketplaceOffer,createMarketplaceOrder,
    transitionMarketplaceOrder,reconcileMarketplaceDelivery]) assert.equal(typeof fn,"function");
});

test("cross-company matching separates buyer opportunities from seller opportunities",async()=>{
  const queries=[];
  const client={query:async(sql,params=[])=>{
    queries.push({sql,params});
    if(sql.includes("FROM public_marketplace_offers p")){
      return {rows:[
        {id:"public-external",tenant_id:tenantB,offer_id:"offer-external",production_lot_id:"lot-external",
         producer_display_name:"Productor externo",commodity:"Maíz",production_kind:"crop",unit:"ton",
         available_quantity:"3",quality_grade:4,unit_price_mxn:"8200",state:"Querétaro",municipality:"Colón",
         available_from:"2026-12-22",available_until:"2026-12-31"},
        {id:"public-own",tenant_id:tenantA,offer_id:"offer-own",production_lot_id:"lot-own",
         producer_display_name:"Mi productor",commodity:"Frijol",production_kind:"crop",unit:"kg",
         available_quantity:"1500",quality_grade:5,unit_price_mxn:"24",state:"Querétaro",municipality:"El Marqués",
         available_from:"2026-12-22",available_until:"2026-12-31"}
      ]};
    }
    if(sql.includes("JOIN buyer_requirements r")&&sql.includes("WHERE d.tenant_id=$1")){
      return {rows:[
        {public_demand_id:"demand-own-public",tenant_id:tenantA,requirement_id:"demand-own",
         internal_requirement_id:"demand-own",buyer_id:"buyer-own",buyer_name:"Mi comprador",
         commodity:"Maíz",production_kind:"crop",unit:"kg",quantity:"750",minimum_quality:3,
         target_price_mxn:"9",needed_from:"2026-12-23",needed_until:"2026-12-30",
         destination_state:"Querétaro",destination_municipality:"Querétaro"}
      ]};
    }
    if(sql.includes("FROM public_marketplace_demands WHERE tenant_id<>$1")){
      return {rows:[
        {public_demand_id:"demand-external",tenant_id:tenantC,buyer_name:"Comprador externo",
         commodity:"Frijol",production_kind:"crop",quantity:"1000",unit:"kg",minimum_quality:4,
         target_price_mxn:"25",needed_from:"2026-12-23",needed_until:"2026-12-30",
         destination_state:"Querétaro",destination_municipality:"El Marqués"}
      ]};
    }
    throw new Error("Unexpected query: "+sql);
  }};
  const result=await listMarketplaceMatches(client,tenantA);
  assert.equal(result.buyerSide.length,1);
  assert.equal(result.buyerSide[0].publicOfferId,"public-external");
  assert.equal(result.buyerSide[0].buyerId,"buyer-own");
  assert.equal(result.buyerSide[0].requestedQuantity,0.75);
  assert.equal(result.buyerSide[0].unit,"ton");
  assert.equal(result.buyerSide[0].priceCheckRequired,false);
  assert.equal(result.sellerSide.length,1);
  assert.equal(result.sellerSide[0].publicDemandId,"demand-external");
  assert.equal(result.sellerSide[0].buyerName,"Comprador externo");
  assert.equal(result.sellerSide[0].publicOfferId,"public-own");
  assert.equal(queries.length,3);
});

test("marketplace matching does not expose a tenant's offer as an external buyer opportunity",async()=>{
  const client={query:async(sql)=>{
    if(sql.includes("FROM public_marketplace_offers p"))return {rows:[
      {id:"public-own",tenant_id:tenantA,offer_id:"offer-own",production_lot_id:"lot-own",
       producer_display_name:"Mi productor",commodity:"Maíz",production_kind:"crop",unit:"kg",
       available_quantity:"1000",quality_grade:4,unit_price_mxn:"10",state:"Querétaro",municipality:"Querétaro"}
    ]};
    if(sql.includes("JOIN buyer_requirements r"))return {rows:[
      {public_demand_id:"demand-own",tenant_id:tenantA,requirement_id:"r1",internal_requirement_id:"r1",
       buyer_id:"b1",buyer_name:"Comprador propio",commodity:"Maíz",production_kind:"crop",unit:"kg",
       quantity:"100",minimum_quality:2,target_price_mxn:"12",destination_state:"Querétaro"}
    ]};
    if(sql.includes("FROM public_marketplace_demands WHERE tenant_id<>$1"))return {rows:[]};
    throw new Error("Unexpected query");
  }};
  const result=await listMarketplaceMatches(client,tenantA);
  assert.equal(result.buyerSide.length,0);
  assert.equal(result.sellerSide.length,0);
});
