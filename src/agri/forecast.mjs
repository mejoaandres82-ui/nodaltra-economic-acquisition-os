const kgPerUnit = (quantity,unit) => unit==="kg" ? Number(quantity) : unit==="ton" ? Number(quantity)*1000 : null;
const percentile = (values,p) => {
  const sorted=[...values].sort((a,b)=>a-b);
  if (!sorted.length) return null;
  const index=(sorted.length-1)*p;
  const lower=Math.floor(index),upper=Math.ceil(index);
  if (lower===upper) return sorted[lower];
  return sorted[lower]+(sorted[upper]-sorted[lower])*(index-lower);
};

export function buildYieldBaseline({areaHectares,historicalYieldsKgHa,currentCrop,productionSystem,minimumCycles=5}) {
  const area=Number(areaHectares);
  if (!Number.isFinite(area)||area<=0) throw new Error("areaHectares must be positive.");
  const valid=(historicalYieldsKgHa||[]).map(Number).filter(v=>Number.isFinite(v)&&v>0);
  if (valid.length<minimumCycles) return {
    status:"insufficient_data",forecast:null,requiredCycles:minimumCycles,availableCycles:valid.length,
    explanation:"At least "+minimumCycles+" comparable closed seasons with actual harvest outcomes are required.",
    modelVersion:"yield-baseline-v1",method:"historical_percentile_baseline"
  };
  const low=percentile(valid,0.2),median=percentile(valid,0.5),high=percentile(valid,0.8);
  return {
    status:"exploratory",modelVersion:"yield-baseline-v1",method:"historical_percentile_baseline",
    crop:currentCrop,productionSystem,
    sampleCycles:valid.length,
    yieldKgHa:{p20:low,p50:median,p80:high},
    expectedQuantityKg:Math.round(median*area*100)/100,
    lowerQuantityKg:Math.round(low*area*100)/100,
    upperQuantityKg:Math.round(high*area*100)/100,
    areaHectares:area,
    calibrationStatus:"exploratory",
    explanation:"Descriptive historical range; not a calibrated probability interval. Weather, pests, irrigation, input timing and field condition are not yet modelled."
  };
}

export function reconcileHarvest({grossQuantity,saleableQuantity,rejectedQuantity=0,lostQuantity=0}) {
  const values=[grossQuantity,saleableQuantity,rejectedQuantity,lostQuantity].map(Number);
  if (values.some(v=>!Number.isFinite(v)||v<0)) throw new Error("Harvest quantities must be finite and non-negative.");
  const [gross,saleable,rejected,lost]=values;
  const classified=saleable+rejected+lost;
  if (Math.abs(classified-gross)>0.001) throw new Error("Harvest balance mismatch: saleable + rejected + lost must equal gross.");
  return {grossQuantity:gross,saleableQuantity:saleable,rejectedQuantity:rejected,lostQuantity:lost};
}

export function validateLossIncident(input) {
  const quantity=Number(input.quantityLost);
  if (!Number.isFinite(quantity)||quantity<=0) throw new Error("quantityLost must be greater than zero.");
  const stages=new Set(["preharvest","harvest","on_farm_handling","packing","storage","transport","processing","buyer_rejection"]);
  const causes=new Set(["weather","pest","disease","water","labour","handling","quality","storage","transport","market","theft","other"]);
  const inventoryImpacts=new Set(["not_on_hand","on_hand"]);
  if (!stages.has(input.stage)) throw new Error("Unsupported loss stage.");
  if (!causes.has(input.causeCategory)) throw new Error("Unsupported loss cause category.");
  const inventoryImpact=input.inventoryImpact || "not_on_hand";
  if (!inventoryImpacts.has(inventoryImpact)) throw new Error("Unsupported inventoryImpact.");
  return {
    quantityLost:quantity,stage:input.stage,causeCategory:input.causeCategory,
    causeDetail:String(input.causeDetail||"").trim(),
    inventoryImpact,unit:String(input.unit||"").trim(),
    estimatedValueLostMxn:input.estimatedValueLostMxn===undefined||input.estimatedValueLostMxn===null?null:Number(input.estimatedValueLostMxn),
    disposition:input.disposition||"unknown",
    evidenceUrl:input.evidenceUrl||null,correctiveAction:input.correctiveAction||null
  };
}

export function validateAnimalHealthEvent(input) {
  const allowed=new Set(["vaccination","treatment","veterinary_visit","test_result","reproductive_event","mortality","weight_check","other"]);
  if (!allowed.has(input.eventType)) throw new Error("Unsupported animal health event.");
  const withdrawalDays=input.withdrawalDays===undefined||input.withdrawalDays===null||input.withdrawalDays===""?null:Number(input.withdrawalDays);
  if (withdrawalDays!==null&&(!Number.isInteger(withdrawalDays)||withdrawalDays<0)) throw new Error("withdrawalDays must be a non-negative integer.");
  if (input.eventType==="mortality"&&!String(input.outcome||"").trim()) throw new Error("Mortality outcome is required.");
  return {eventType:input.eventType,withdrawalDays,productOrProcedure:input.productOrProcedure||null,
    activeIngredient:input.activeIngredient||null,dosage:input.dosage||null,batchNumber:input.batchNumber||null,
    veterinarianName:input.veterinarianName||null,professionalLicense:input.professionalLicense||null,
    diagnosisReference:input.diagnosisReference||null,outcome:input.outcome||null,evidenceUrl:input.evidenceUrl||null,notes:input.notes||null};
};

export function validateLivestockMovement(input) {
  const allowed=new Set(["not_checked","pending","validated_by_authority","rejected","expired"]);
  const officialStatus=input.officialStatus||"not_checked";
  if (!allowed.has(officialStatus)) throw new Error("Invalid official movement status.");
  if (!input.origin||!input.destination||!input.movementReason) throw new Error("Origin, destination and movementReason are required.");
  if (officialStatus==="validated_by_authority"&&!input.officialMovementReference&&!input.sanitaryCertificateReference) {
    throw new Error("An official reference is required before marking an authority validation.");
  }
  return {origin:String(input.origin).trim(),destination:String(input.destination).trim(),
    movementReason:String(input.movementReason).trim(),officialSystem:input.officialSystem||null,
    officialMovementReference:input.officialMovementReference||null,
    sanitaryCertificateReference:input.sanitaryCertificateReference||null,officialStatus,
    evidenceUrl:input.evidenceUrl||null,notes:input.notes||null};
}

export function validateSettlement(input) {
  const gross=Number(input.grossAmountMxn),deductions=Number(input.deductionsMxn||0),logistics=Number(input.logisticsAmountMxn||0);
  if (![gross,deductions,logistics].every(Number.isFinite)||gross<0||deductions<0||logistics<0) throw new Error("Settlement amounts must be non-negative numbers.");
  const net=Number((gross-deductions-logistics).toFixed(2));
  if (net<0) throw new Error("Deductions and logistics cannot exceed gross settlement.");
  return {grossAmountMxn:gross,deductionsMxn:deductions,logisticsAmountMxn:logistics,netAmountMxn:net};
}

export function forecastUnitYield(harvestEvents) {
  const values=[];
  for (const event of harvestEvents||[]) {
    const kg=kgPerUnit(event.grossQuantity??event.gross_quantity,event.unit);
    const area=Number(event.areaHectares??event.area_hectares);
    if (kg!==null&&Number.isFinite(area)&&area>0) values.push(kg/area);
  }
  return values;
}
