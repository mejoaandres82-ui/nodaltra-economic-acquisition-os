import test from "node:test";
import assert from "node:assert/strict";
import {
  buildYieldBaseline,reconcileHarvest,validateLossIncident,
  validateAnimalHealthEvent,validateLivestockMovement,validateSettlement
} from "../src/agri/forecast.mjs";

test("yield baseline remains unavailable without five comparable seasons",()=>{
  const result=buildYieldBaseline({areaHectares:3,historicalYieldsKgHa:[1000,1100,1200,1300]});
  assert.equal(result.status,"insufficient_data");
  assert.equal(result.forecast,null);
});

test("yield baseline returns a descriptive historical range with enough seasons",()=>{
  const result=buildYieldBaseline({
    areaHectares:2,historicalYieldsKgHa:[1000,1100,1200,1300,1400,1500],
    currentCrop:"Maíz",productionSystem:"open_field"
  });
  assert.equal(result.status,"exploratory");
  assert.equal(result.sampleCycles,6);
  assert.ok(result.lowerQuantityKg<=result.expectedQuantityKg);
  assert.ok(result.upperQuantityKg>=result.expectedQuantityKg);
  assert.equal(result.calibrationStatus,"exploratory");
});

test("harvest reconciliation rejects unexplained volume",()=>{
  assert.deepEqual(reconcileHarvest({grossQuantity:100,saleableQuantity:80,rejectedQuantity:10,lostQuantity:10}),
    {grossQuantity:100,saleableQuantity:80,rejectedQuantity:10,lostQuantity:10});
  assert.throws(()=>reconcileHarvest({grossQuantity:100,saleableQuantity:80,rejectedQuantity:10,lostQuantity:5}),/balance mismatch/i);
});

test("loss incident separates stage, cause and on-hand inventory impact",()=>{
  const loss=validateLossIncident({quantityLost:5,stage:"storage",causeCategory:"storage",
    causeDetail:"Temperature excursion",unit:"kg",inventoryImpact:"on_hand",disposition:"discarded"});
  assert.equal(loss.inventoryImpact,"on_hand");
  assert.equal(loss.quantityLost,5);
  assert.throws(()=>validateLossIncident({quantityLost:0,stage:"storage",causeCategory:"storage",unit:"kg"}),/greater than zero/i);
});

test("livestock health events require controlled types and valid withdrawal period",()=>{
  const event=validateAnimalHealthEvent({eventType:"treatment",withdrawalDays:7,productOrProcedure:"Treatment"});
  assert.equal(event.withdrawalDays,7);
  assert.throws(()=>validateAnimalHealthEvent({eventType:"mortality"}),/Mortality outcome is required/);
  assert.throws(()=>validateAnimalHealthEvent({eventType:"treatment",withdrawalDays:-1}),/non-negative integer/);
});

test("authority-confirmed livestock movement requires an official reference",()=>{
  assert.throws(()=>validateLivestockMovement({
    origin:"Ranch A",destination:"Ranch B",movementReason:"Sale",
    officialStatus:"validated_by_authority"
  }),/official reference is required/i);
  const movement=validateLivestockMovement({
    origin:"Ranch A",destination:"Ranch B",movementReason:"Sale",
    officialStatus:"pending",officialSystem:"REEMO"
  });
  assert.equal(movement.officialStatus,"pending");
});

test("settlement arithmetic prevents negative producer payout",()=>{
  assert.deepEqual(validateSettlement({grossAmountMxn:1000,deductionsMxn:100,logisticsAmountMxn:50}),
    {grossAmountMxn:1000,deductionsMxn:100,logisticsAmountMxn:50,netAmountMxn:850});
  assert.throws(()=>validateSettlement({grossAmountMxn:100,deductionsMxn:80,logisticsAmountMxn:30}),/cannot exceed/i);
});
