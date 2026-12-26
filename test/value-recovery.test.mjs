import test from "node:test";
import assert from "node:assert/strict";
import {
  validateMaterialStream,suggestRecoveryRoutes,validateRecoveryAssessment,
  validateRecoveryTransformation,validateRecoveredProductReview,isRouteSafetyGateSatisfied,
  validateLossRecoveryAllocation,validateBuyerIdentityEvidence,validateBuyerCommercialEvidence,buyerLeadCanBeConverted
} from "../src/agri/value-recovery.mjs";
import { validateProductionLot } from "../src/agri/domain.mjs";

const producerId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const stream={material_category:"byproduct",quality_class:"food_grade_candidate",reviewed_quality_class:null,safety_status:"pending_review"};

test("material intake never accepts self-approval for food, feed or industrial use",()=>{
  const valid=validateMaterialStream({producerId,materialName:"Pulpa de fruta",materialCategory:"byproduct",sourceStage:"processing",quantity:100,unit:"kg"});
  assert.equal(valid.safetyStatus,"pending_review");
  assert.equal(valid.sourceClass,"producer_report");
  assert.throws(()=>validateMaterialStream({producerId,materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:100,unit:"kg",safetyStatus:"approved_food"}),/cannot self-approve/i);
});

test("material intake rejects invalid units, UUIDs and quantities",()=>{
  assert.throws(()=>validateMaterialStream({producerId,materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:5,availableQuantity:6,unit:"kg"}),/cannot exceed/i);
  assert.throws(()=>validateMaterialStream({producerId,materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:5,unit:"litres"}),/Unsupported unit/i);
  assert.throws(()=>validateMaterialStream({producerId:"bad",materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:5,unit:"kg"}),/valid UUID/i);
  assert.throws(()=>validateMaterialStream({producerId,materialName:"Pulpa",materialCategory:"byproduct",sourceStage:"processing",quantity:5,unit:"kg",confidenceScore:101}),/0 to 100/i);
});

test("primary stock and rejected inventory cannot be re-entered as a second material stream",()=>{
  for(const materialCategory of ["primary_product","surplus","off_spec_product","rejected_material"]) {
    assert.throws(()=>validateMaterialStream({
      producerId,materialName:"Inventario",materialCategory,sourceStage:"storage",
      quantity:10,unit:"kg",productionLotId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    }),/confirmed on-hand loss incident/i);
  }
});

test("laboratory and calibrated measurement evidence is explicit and timestamped",()=>{
  const input=validateMaterialStream({
    producerId,materialName:"Grano",materialCategory:"byproduct",sourceStage:"storage",
    quantity:100,unit:"kg",measurementMethod:"laboratory_analysis",sourceClass:"laboratory",
    evidenceUrl:"https://lab.example/report/1",observedAt:"2026-12-20T10:00:00-06:00"
  });
  assert.equal(input.sourceClass,"laboratory");
  assert.equal(input.observedAt,"2026-12-20T16:00:00.000Z");
  assert.throws(()=>validateMaterialStream({
    producerId,materialName:"Grano",materialCategory:"byproduct",sourceStage:"storage",
    quantity:100,unit:"kg",measurementMethod:"laboratory_analysis",sourceClass:"laboratory"
  }),/HTTPS evidence/i);
});

test("recoverable material allocation cannot duplicate or exceed a physical on-hand loss",()=>{
  assert.deepEqual(validateLossRecoveryAllocation({
    streamQuantity:30,lossQuantity:50,allocatedQuantity:10,streamUnit:"kg",lossUnit:"kg",
    inventoryImpact:"on_hand",disposition:"unknown"
  }),{quantity:30,allocatedQuantity:10,remainingAllocatableQuantity:10,unit:"kg"});
  assert.throws(()=>validateLossRecoveryAllocation({
    streamQuantity:41,lossQuantity:50,allocatedQuantity:10,streamUnit:"kg",lossUnit:"kg",
    inventoryImpact:"on_hand",disposition:"unknown"
  }),/cannot exceed/i);
  assert.throws(()=>validateLossRecoveryAllocation({
    streamQuantity:10,lossQuantity:50,allocatedQuantity:0,streamUnit:"kg",lossUnit:"ton",
    inventoryImpact:"on_hand",disposition:"unknown"
  }),/unit must match/i);
  assert.throws(()=>validateLossRecoveryAllocation({
    streamQuantity:10,lossQuantity:50,allocatedQuantity:0,streamUnit:"kg",lossUnit:"kg",
    inventoryImpact:"not_on_hand",disposition:"unknown"
  }),/physically on-hand/i);
  assert.throws(()=>validateLossRecoveryAllocation({
    streamQuantity:10,lossQuantity:50,allocatedQuantity:0,streamUnit:"kg",lossUnit:"kg",
    inventoryImpact:"on_hand",disposition:"discarded"
  }),/already been disposed/i);
});

test("contaminated or rejected stream has no food, feed or industrial route",()=>{
  const routes=suggestRecoveryRoutes({...stream,quality_class:"contaminated"});
  assert.deepEqual(routes.map(x=>x.routeCode),["controlled_disposal"]);
  const rejected=suggestRecoveryRoutes({...stream,safety_status:"rejected"});
  assert.deepEqual(rejected.map(x=>x.routeCode),["controlled_disposal"]);
});

test("route approvals require independently reviewed quality class compatible with intended use",()=>{
  assert.equal(isRouteSafetyGateSatisfied("direct_food_sale",{safety_status:"approved_food",reviewed_quality_class:"food_grade_candidate"}),true);
  assert.equal(isRouteSafetyGateSatisfied("direct_food_sale",{safety_status:"approved_food",reviewed_quality_class:"unknown"}),false);
  assert.equal(isRouteSafetyGateSatisfied("animal_feed",{safety_status:"approved_feed",reviewed_quality_class:"food_grade_candidate"}),false);
  assert.equal(isRouteSafetyGateSatisfied("animal_feed",{safety_status:"approved_feed",reviewed_quality_class:"feed_grade_candidate"}),true);
  assert.equal(isRouteSafetyGateSatisfied("industrial_ingredient",{safety_status:"approved_industrial",reviewed_quality_class:"non_food"}),true);
  assert.equal(isRouteSafetyGateSatisfied("controlled_disposal",{safety_status:"rejected"}),true);
});

test("net recovery value is calculated only when gross value and every cost bucket exist",()=>{
  const reviewed={...stream,safety_status:"approved_food",reviewed_quality_class:"food_grade_candidate"};
  const v=validateRecoveryAssessment({
    routeCode:"food_processing",rationale:"Probar pulpa en proceso industrial con análisis y lote piloto.",
    grossValueMxn:10000,processingCostMxn:1000,packagingCostMxn:200,logisticsCostMxn:300,
    certificationCostMxn:100,otherCostMxn:400
  },reviewed);
  assert.equal(v.netValueMxn,8000);
  assert.equal(v.suitabilityStatus,"candidate");
  const incomplete=validateRecoveryAssessment({routeCode:"food_processing",rationale:"Evaluar procesamiento en instalación habilitada."},stream);
  assert.equal(incomplete.netValueMxn,null);
  assert.equal(incomplete.suitabilityStatus,"requires_review");
});

test("a transformation requires approval, compatible safety and reconciled material balance",()=>{
  const source={...stream,unit:"kg",available_quantity:"100",safety_status:"approved_food",reviewed_quality_class:"food_grade_candidate"};
  const approved={suitability_status:"approved",route_code:"food_processing"};
  const valid=validateRecoveryTransformation({
    lotCode:"REC-01",productName:"Pulpa estabilizada",assessmentId:"ignored",unit:"kg",
    inputQuantity:50,addedInputsQuantity:10,outputQuantity:45,residualQuantity:15,
    processCode:"drying",processDescription:"Secado controlado y empaque del lote."
  },source,approved);
  assert.equal(valid.outputQuantity,45);
  assert.equal(valid.intendedUse,"food");
  assert.throws(()=>validateRecoveryTransformation({
    lotCode:"REC-02",productName:"Pulpa",unit:"kg",inputQuantity:50,addedInputsQuantity:0,
    outputQuantity:40,residualQuantity:5,processCode:"drying",
    processDescription:"Secado del material."
  },source,approved),/balance mismatch/i);
  assert.throws(()=>validateRecoveryTransformation({
    lotCode:"REC-03",productName:"Pulpa",unit:"kg",inputQuantity:101,addedInputsQuantity:0,
    outputQuantity:80,residualQuantity:21,processCode:"drying",
    processDescription:"Secado del material."
  },source,approved),/exceeds/i);
  assert.throws(()=>validateRecoveryTransformation({
    lotCode:"REC-04",productName:"Pulpa",unit:"kg",inputQuantity:20,addedInputsQuantity:0,
    outputQuantity:20,residualQuantity:0,processCode:"drying",
    processDescription:"Secado del material."
  },{...source,reviewed_quality_class:"unknown"},approved),/reviewed safety status/i);
  assert.throws(()=>validateRecoveryTransformation({
    lotCode:"REC-05",productName:"Pulpa",unit:"kg",inputQuantity:20,addedInputsQuantity:0,
    outputQuantity:20,residualQuantity:0,processCode:"drying",
    processDescription:"Secado del material."
  },source,{suitability_status:"candidate",route_code:"food_processing"}),/must be approved/i);
});

test("recovered product review requires evidence and intended-use-matched quality class",()=>{
  const control={intended_use:"feed"};
  assert.throws(()=>validateRecoveredProductReview({
    status:"approved",evidenceConfirmed:true,evidenceUrl:"https://lab.example/report/2",
    testOrCertificateReference:"LAB-2",qualityClass:"food_grade_candidate"
  },control),/does not match/i);
  const valid=validateRecoveredProductReview({
    status:"approved",evidenceConfirmed:true,evidenceUrl:"https://lab.example/report/3",
    testOrCertificateReference:"LAB-3",qualityClass:"feed_grade_candidate"
  },control);
  assert.equal(valid.status,"approved");
  assert.throws(()=>validateRecoveredProductReview({
    status:"approved",evidenceConfirmed:false,evidenceUrl:"https://lab.example/report/4",
    testOrCertificateReference:"LAB-4",qualityClass:"feed_grade_candidate"
  },control),/confirm the original/i);
});

test("generic production-lot intake cannot create a recovered-material lot outside a transformation",()=>{
  assert.throws(()=>validateProductionLot({
    lotCode:"REC-MANUAL-01",productionKind:"recovered_material",commodity:"Pulpa recuperada",
    unit:"kg",actualQuantity:10,availableQuantity:10
  }),/only be created by an approved material transformation/i);
});

test("buyer legal identity and commercial procurement evidence are distinct required proofs",()=>{
  assert.throws(()=>validateBuyerIdentityEvidence({
    evidenceConfirmed:false,evidenceUrl:"https://registry.example/company/1"
  }),/independent legal or official source/i);
  const identity=validateBuyerIdentityEvidence({
    evidenceConfirmed:true,evidenceUrl:"https://registry.example/company/1"
  });
  assert.equal(identity.evidenceUrl,"https://registry.example/company/1");

  assert.throws(()=>validateBuyerCommercialEvidence({
    evidenceConfirmed:false,commercialEvidenceUrl:"https://buyer.example/procurement-requirement/1"
  }),/procurement capability/i);
  const commercial=validateBuyerCommercialEvidence({
    evidenceConfirmed:true,commercialEvidenceUrl:"https://buyer.example/procurement-requirement/1"
  });
  assert.equal(commercial.evidenceUrl,"https://buyer.example/procurement-requirement/1");
});

test("a buyer lead cannot become a transaction buyer from identity-only or source-list evidence",()=>{
  assert.equal(buyerLeadCanBeConverted({
    verification_status:"verified",
    verification_evidence_url:"https://registry.example/company/1",
    commercial_readiness:"identity_only",
    commercial_evidence_url:null
  }),false);
  assert.equal(buyerLeadCanBeConverted({
    verification_status:"verified",
    verification_evidence_url:"https://registry.example/company/1",
    commercial_readiness:"commercially_qualified",
    commercial_evidence_url:"https://buyer.example/procurement-requirement/1"
  }),true);
  assert.equal(buyerLeadCanBeConverted({
    verification_status:"verified",
    verification_evidence_url:"https://registry.example/company/1",
    commercial_readiness:"commercially_qualified",
    commercial_evidence_url:"https://buyer.example/procurement-requirement/1",
    converted_buyer_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  }),false);
});
