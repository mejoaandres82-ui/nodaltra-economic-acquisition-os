import test from "node:test";
import assert from "node:assert/strict";
import {validateMaterialStream,suggestRecoveryRoutes,validateRecoveryAssessment,isRouteSafetyGateSatisfied} from "../src/agri/value-recovery.mjs";

const producerId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const stream={material_category:"byproduct",quality_class:"food_grade_candidate",safety_status:"pending_review"};

test("material intake never accepts self-approval for food or feed use",()=>{
  const valid=validateMaterialStream({producerId,materialName:"Pulpa de fruta",materialCategory:"byproduct",sourceStage:"processing",quantity:100,unit:"kg"});
  assert.equal(valid.safetyStatus,"pending_review");
  assert.throws(()=>validateMaterialStream({producerId,materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:100,unit:"kg",safetyStatus:"approved_food"}),/cannot self-approve/i);
});
test("material intake rejects unbalanced, invalid and unsupported quantities",()=>{
  assert.throws(()=>validateMaterialStream({producerId,materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:5,availableQuantity:6,unit:"kg"}),/cannot exceed/i);
  assert.throws(()=>validateMaterialStream({producerId,materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:5,unit:"litres"}),/Unsupported unit/i);
  assert.throws(()=>validateMaterialStream({producerId:"bad",materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:5,unit:"kg"}),/valid UUID/i);
});
test("contaminated stream is blocked from all routes except controlled disposal",()=>{
  const routes=suggestRecoveryRoutes({...stream,quality_class:"contaminated"});
  assert.deepEqual(routes.map(x=>x.routeCode),["controlled_disposal"]);
});
test("food and feed routes remain blocked until reviewer has approved matching use",()=>{
  assert.equal(isRouteSafetyGateSatisfied("direct_food_sale","pending_review"),false);
  assert.equal(isRouteSafetyGateSatisfied("animal_feed","pending_review"),false);
  assert.equal(isRouteSafetyGateSatisfied("direct_food_sale","approved_food"),true);
  assert.equal(isRouteSafetyGateSatisfied("animal_feed","approved_feed"),true);
});
test("net value is calculated only when gross value and all cost buckets are supplied",()=>{
  const v=validateRecoveryAssessment({routeCode:"food_processing",rationale:"Probar pulpa en proceso industrial con análisis y lote piloto.",grossValueMxn:10000,processingCostMxn:1000,packagingCostMxn:200,logisticsCostMxn:300,certificationCostMxn:100,otherCostMxn:400},stream);
  assert.equal(v.netValueMxn,8000);
  assert.equal(v.suitabilityStatus,"requires_review");
  const incomplete=validateRecoveryAssessment({routeCode:"food_processing",rationale:"Evaluar procesamiento en instalación habilitada."},stream);
  assert.equal(incomplete.netValueMxn,null);
});
test("rejected material cannot be assigned a disposal-avoidance food route",()=>{
  const rejected={...stream,safety_status:"rejected"};
  assert.deepEqual(suggestRecoveryRoutes(rejected).map(x=>x.routeCode),["controlled_disposal"]);
  assert.throws(()=>validateRecoveryAssessment({routeCode:"food_processing",rationale:"Reutilizar material"},rejected),/not available/i);
});
