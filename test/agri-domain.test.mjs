import test from "node:test";
import assert from "node:assert/strict";
import {
  assessLossRisk, matchSupplyToDemand, validateProductionLot,
  validateMarketObservation, assessShipmentEvent
} from "../src/agri/domain.mjs";

test("production lot rejects reserved quantity above available quantity", () => {
  assert.throws(() => validateProductionLot({
    lotCode:"CROP-01",productionKind:"crop",commodity:"Jitomate",unit:"kg",
    availableQuantity:100,reservedQuantity:101
  }), /reservedQuantity/);
});

test("crop loss assessment prioritizes short shelf life and storage shortage", () => {
  const result = assessLossRisk({
    productionKind:"crop",availableQuantity:1000,reservedQuantity:150,
    daysToExpiry:2,storageCoverageRatio:0.8,committedDemandRatio:0.1,
    transportDelayDays:2
  });
  assert.equal(result.riskLevel,"critical");
  assert.equal(result.exposedQuantity,850);
  assert.equal(result.calibration,"heuristic_not_probability");
  assert.ok(result.factors.some(x=>x.code==="storage_gap"));
  assert.ok(result.recommendedActions.length >= 3);
});

test("livestock risk catches low feed cover and rising recorded mortality without diagnosing", () => {
  const result = assessLossRisk({
    productionKind:"livestock",availableQuantity:80,reservedQuantity:0,
    feedCoverDays:2,mortality30dPct:5.5,committedDemandRatio:0.2
  });
  assert.equal(result.riskLevel,"high");
  assert.ok(result.recommendedActions.some(x=>x.includes("animal-health professional")));
  assert.match(result.disclaimer,/not a probability/i);
});

test("incomplete risk inputs do not invent a probability or a loss volume", () => {
  const result = assessLossRisk({productionKind:"crop",availableQuantity:400});
  assert.equal(result.riskScore,0);
  assert.equal(result.exposedQuantity,400);
  assert.equal(result.factors.length,0);
});

test("supply matching only matches equal commodity and explicit kg/ton conversions", () => {
  const matches = matchSupplyToDemand(
    [{id:"l1",commodity:"Maíz",productionKind:"crop",unit:"ton",availableQuantity:3,reservedQuantity:0,qualityGrade:4}],
    [{id:"r1",commodity:"Maíz",productionKind:"crop",unit:"kg",quantity:2500,minimumQuality:3},
     {id:"r2",commodity:"Maíz",productionKind:"crop",unit:"box",quantity:1}]
  );
  assert.equal(matches.length,1);
  assert.equal(matches[0].requirementId,"r1");
});

test("market observation requires bounded, valid source classification", () => {
  assert.equal(validateMarketObservation({
    sourceClass:"public_reference",priceMinMxn:10,priceTypicalMxn:12,priceMaxMxn:14
  }).priceTypicalMxn,12);
  assert.throws(() => validateMarketObservation({
    sourceClass:"public_reference",priceMinMxn:15,priceTypicalMxn:12,priceMaxMxn:14
  }), /between min and max/);
  assert.throws(() => validateMarketObservation({
    sourceClass:"guess",priceMinMxn:1,priceTypicalMxn:2,priceMaxMxn:3
  }), /sourceClass/);
});

test("cold-chain temperature excursion raises a high-severity incident", () => {
  const result = assessShipmentEvent({
    eventType:"temperature_reading",temperatureC:12,
    minTemperatureC:2,maxTemperatureC:8,coldChainRequired:true
  });
  assert.equal(result.coldChainExcursion,true);
  assert.equal(result.severity,"high");
});

test("no cold-chain excursion is asserted when limits are unknown", () => {
  const result = assessShipmentEvent({
    eventType:"temperature_reading",temperatureC:12,
    minTemperatureC:null,maxTemperatureC:null,coldChainRequired:true
  });
  assert.equal(result.coldChainExcursion,false);
});


test("cross-tenant matching returns the public listing and buyer identifiers with normalized units", () => {
  const matches=matchSupplyToDemand(
    [{
      id:"public-offer-1",offerId:"public-offer-1",commodity:"Maíz",productionKind:"crop",
      unit:"ton",availableQuantity:2,reservedQuantity:0,qualityGrade:4,unitPriceMxn:8200,
      state:"Querétaro",availableFrom:"2026-12-23",availableUntil:"2026-12-30"
    }],
    [{
      id:"buyer-requirement-1",buyerId:"buyer-1",buyerName:"Comprador A",
      commodity:"Maíz",productionKind:"crop",unit:"kg",quantity:750,
      minimumQuality:3,targetPriceMxn:9,state:"Querétaro",
      neededFrom:"2026-12-24",neededUntil:"2026-12-29"
    }]
  );
  assert.equal(matches.length,1);
  assert.equal(matches[0].offerId,"public-offer-1");
  assert.equal(matches[0].buyerId,"buyer-1");
  assert.equal(matches[0].requestedQuantity,0.75);
  assert.equal(matches[0].unit,"ton");
  assert.equal(matches[0].locationMatch,true);
  assert.equal(matches[0].priceCheckRequired,false);
});

test("matching rejects conflicting dates, missing quality evidence and unsupported unit conversions", () => {
  const lot={id:"l1",commodity:"Leche",productionKind:"animal_product",unit:"liter",
    availableQuantity:1000,reservedQuantity:0,qualityGrade:null,availableFrom:"2026-12-30"};
  const requirements=[
    {id:"r-date",commodity:"Leche",productionKind:"animal_product",unit:"liter",quantity:100,
      neededUntil:"2026-12-20"},
    {id:"r-quality",commodity:"Leche",productionKind:"animal_product",unit:"liter",quantity:100,
      minimumQuality:4},
    {id:"r-unit",commodity:"Leche",productionKind:"animal_product",unit:"crate",quantity:5}
  ];
  assert.equal(matchSupplyToDemand([lot],requirements).length,0);
});


test("blank and null risk measurements are treated as missing instead of zero", () => {
  const crop = assessLossRisk({
    productionKind:"crop",availableQuantity:400,
    daysToExpiry:null,storageCoverageRatio:"",committedDemandRatio:null,transportDelayDays:null
  });
  assert.equal(crop.riskScore,0);
  assert.equal(crop.factors.length,0);
  assert.equal(crop.exposedQuantity,400);

  const livestock = assessLossRisk({
    productionKind:"livestock",availableQuantity:20,
    feedCoverDays:null,mortality30dPct:"",committedDemandRatio:"",transportDelayDays:null
  });
  assert.equal(livestock.riskScore,0);
  assert.equal(livestock.factors.length,0);
});

test("risk assessment rejects invalid or out-of-range measurements", () => {
  assert.throws(() => assessLossRisk({productionKind:"crop",daysToExpiry:"unknown"}), /daysToExpiry.*finite number/i);
  assert.throws(() => assessLossRisk({productionKind:"crop",storageCoverageRatio:-0.1}), /storageCoverageRatio.*at least 0/i);
  assert.throws(() => assessLossRisk({productionKind:"livestock",mortality30dPct:101}), /mortality30dPct.*at most 100/i);
  assert.throws(() => assessLossRisk({productionKind:"crop",committedDemandRatio:1.1}), /committedDemandRatio.*at most 1/i);
  assert.throws(() => assessLossRisk({productionKind:"crop",weatherRiskIndex:-1}), /weatherRiskIndex.*at least 0/i);
});

