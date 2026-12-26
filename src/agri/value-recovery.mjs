const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const units=new Set(["kg","ton","piece","head","liter","box","crate","dozen","hive"]);
const categories=new Set(["primary_product","off_spec_product","surplus","byproduct","agricultural_residue","livestock_manure","processing_side_stream","rejected_material","other"]);
const stages=new Set(["farm","harvest","collection","packing","storage","processing","livestock","other"]);
const qualityClasses=new Set(["unknown","food_grade_candidate","feed_grade_candidate","industrial_candidate","non_food","contaminated"]);
const measurementMethods=new Set(["producer_report","operator_weighing","calibrated_scale","laboratory_analysis","sensor","imported_record"]);
const sourceClasses=new Set(["producer_report","operator_verified","calibrated_instrument","laboratory","public_dataset","external_system"]);
const routes=new Set(["direct_food_sale","food_processing","animal_feed","industrial_ingredient","compost_soil_amendment","anaerobic_digestion","bioenergy","material_recycling","controlled_disposal"]);
const safetyStates=new Set(["not_assessed","pending_review","approved_food","approved_feed","approved_industrial","rejected"]);
const processCodes=new Set(["sorting_grading","cleaning","drying","milling","pressing","fermentation","composting","anaerobic_digestion","pelletizing","packing","other"]);

function text(value,name,max=180,{optional=false}={}) {
  const valueText=String(value??"").trim();
  if(optional && !valueText)return null;
  if(!valueText||valueText.length>max)throw new Error(name+" is required and must be at most "+max+" characters.");
  return valueText;
}
function nonNegative(value,name,{optional=false}={}) {
  if(optional && (value===undefined||value===null||value===""))return null;
  const number=Number(value);
  if(!Number.isFinite(number)||number<0)throw new Error(name+" must be a finite non-negative number.");
  return number;
}
function positive(value,name) {
  const number=nonNegative(value,name);
  if(number<=0)throw new Error(name+" must be greater than zero.");
  return number;
}
function dateTime(value,name,{optional=false}={}) {
  if(optional&&(value===undefined||value===null||value===""))return null;
  const parsed=new Date(value);
  if(Number.isNaN(parsed.getTime()))throw new Error(name+" must be a valid date-time.");
  return parsed.toISOString();
}
function httpsUrl(value,name,{optional=false}={}) {
  const url=text(value,name,1000,{optional});
  if(url===null)return null;
  let parsed;
  try{parsed=new URL(url);}catch{throw new Error(name+" must be a valid HTTPS URL.");}
  if(parsed.protocol!=="https:")throw new Error(name+" must use HTTPS.");
  return url;
}
function uuid(value,name,{optional=false}={}) {
  if(optional&&(value===undefined||value===null||value===""))return null;
  const result=text(value,name,64);
  if(!uuidPattern.test(result))throw new Error(name+" must be a valid UUID.");
  return result;
}

export function validateMaterialStream(input={}) {
  const category=text(input.materialCategory,"materialCategory",40);
  if(!categories.has(category))throw new Error("Unsupported materialCategory.");
  const sourceStage=text(input.sourceStage,"sourceStage",30);
  if(!stages.has(sourceStage))throw new Error("Unsupported sourceStage.");
  const unit=text(input.unit,"unit",12);
  if(!units.has(unit))throw new Error("Unsupported unit.");
  const qualityClass=text(input.qualityClass||"unknown","qualityClass",40);
  if(!qualityClasses.has(qualityClass))throw new Error("Unsupported qualityClass.");
  const requestedSafety=input.safetyStatus||"pending_review";
  if(!["not_assessed","pending_review"].includes(requestedSafety)) {
    throw new Error("A producer cannot self-approve food, feed or industrial safety status. Use the evidence review workflow.");
  }
  const method=text(input.measurementMethod||"producer_report","measurementMethod",40);
  if(!measurementMethods.has(method))throw new Error("Unsupported measurementMethod.");
  const sourceClass=text(input.sourceClass||"producer_report","sourceClass",40);
  if(!sourceClasses.has(sourceClass))throw new Error("Unsupported sourceClass.");
  const evidenceUrl=httpsUrl(input.evidenceUrl,"evidenceUrl",{optional:true});
  if(["laboratory","calibrated_instrument"].includes(sourceClass)&&!evidenceUrl) {
    throw new Error("Laboratory or calibrated-instrument measurements require an HTTPS evidence reference.");
  }
  if(sourceClass==="laboratory"&&method!=="laboratory_analysis") {
    throw new Error("Laboratory source class requires the laboratory_analysis measurement method.");
  }
  if(sourceClass==="calibrated_instrument"&&!["calibrated_scale","sensor"].includes(method)) {
    throw new Error("Calibrated-instrument source class requires a calibrated_scale or sensor measurement method.");
  }
  const quantity=positive(input.quantity,"quantity");
  const availableQuantity=input.availableQuantity===undefined||input.availableQuantity===""?quantity:nonNegative(input.availableQuantity,"availableQuantity");
  if(availableQuantity>quantity)throw new Error("availableQuantity cannot exceed quantity.");
  const moisturePct=nonNegative(input.moisturePct,"moisturePct",{optional:true});
  if(moisturePct!==null&&moisturePct>100)throw new Error("moisturePct cannot exceed 100.");
  const temperatureC=input.temperatureC===undefined||input.temperatureC===""?null:Number(input.temperatureC);
  if(temperatureC!==null&&!Number.isFinite(temperatureC))throw new Error("temperatureC must be finite.");
  const confidenceScore=input.confidenceScore===undefined||input.confidenceScore===""?null:nonNegative(input.confidenceScore,"confidenceScore");
  if(confidenceScore!==null&&(!Number.isInteger(confidenceScore)||confidenceScore>100))throw new Error("confidenceScore must be an integer from 0 to 100.");
  const producerId=uuid(input.producerId,"producerId");
  const productionLotId=uuid(input.productionLotId,"productionLotId",{optional:true});
  const sourceLossIncidentId=uuid(input.sourceLossIncidentId,"sourceLossIncidentId",{optional:true});
  if(["primary_product","surplus","off_spec_product","rejected_material"].includes(category)&&!sourceLossIncidentId) {
    throw new Error("Primary, surplus, off-spec and rejected stock must be allocated from a confirmed on-hand loss incident; do not create duplicate inventory.");
  }
  const observedAt=dateTime(input.observedAt,"observedAt",{optional:true})||new Date().toISOString();
  const generatedAt=dateTime(input.generatedAt,"generatedAt",{optional:true})||new Date().toISOString();
  const availableFrom=dateTime(input.availableFrom,"availableFrom",{optional:true});
  return {
    producerId,productionLotId,sourceLossIncidentId,
    materialName:text(input.materialName,"materialName",180),
    materialCategory:category,sourceStage,quantity,availableQuantity,unit,
    qualityClass,safetyStatus:requestedSafety,measurementMethod:method,sourceClass,confidenceScore,
    observedAt,moisturePct,temperatureC,
    expiresAt:dateTime(input.expiresAt,"expiresAt",{optional:true}),
    generatedAt,availableFrom,
    locationText:text(input.locationText,"locationText",300,{optional:true}),
    storageRequirements:text(input.storageRequirements,"storageRequirements",1000,{optional:true}),
    evidenceUrl,
    notes:text(input.notes,"notes",2000,{optional:true})
  };
}

export function validateLossRecoveryAllocation(input={}) {
  const quantity=positive(input.streamQuantity,"streamQuantity");
  const lost=positive(input.lossQuantity,"lossQuantity");
  const allocated=nonNegative(input.allocatedQuantity??0,"allocatedQuantity");
  const unit=text(input.streamUnit,"streamUnit",12);
  if(unit!==text(input.lossUnit,"lossUnit",12))throw new Error("Recoverable stream unit must match the loss incident unit.");
  if(input.inventoryImpact!=="on_hand")throw new Error("Only a physically on-hand loss can become a recoverable material stream.");
  if(["discarded","composted","animal_feed","processed","donated","discounted_sale","recovered"].includes(input.disposition)) {
    throw new Error("The loss has already been disposed, sold or recovered and cannot be allocated again.");
  }
  if(allocated+quantity>lost)throw new Error("Material streams allocated from this loss cannot exceed the confirmed loss quantity.");
  return {quantity,allocatedQuantity:allocated,remainingAllocatableQuantity:Math.round((lost-allocated-quantity)*1000)/1000,unit};
}

export function suggestRecoveryRoutes(stream) {
  const category=stream.material_category||stream.materialCategory;
  const quality=stream.reviewed_quality_class||stream.reviewedQualityClass||stream.quality_class||stream.qualityClass||"unknown";
  const safety=stream.safety_status||stream.safetyStatus||"pending_review";
  const routesOut=[];
  const add=(routeCode,readiness,reason)=>routesOut.push({routeCode,readiness,reason});
  if(safety==="rejected"||quality==="contaminated") {
    add("controlled_disposal","requires_specialist_review","El material está rechazado o contaminado: no ofrecerlo para alimentos, alimento animal, compost ni uso industrial sin una ruta autorizada de gestión.");
    return routesOut;
  }
  if(safety==="approved_food" && quality==="food_grade_candidate") {
    add("direct_food_sale","candidate","La revisión documentada indica aptitud alimentaria; confirmar especificación del comprador, conservación y requisitos del destino.");
  } else {
    add("direct_food_sale","blocked_pending_evidence","No se permite ofrecer como alimento hasta contar con aprobación sanitaria y de calidad documentada.");
  }
  add("food_processing","requires_human_review","Evaluar rendimiento, inocuidad, vida útil, proceso autorizado, empaque y costo de transformación antes de cotizar.");
  if(safety==="approved_feed" && quality==="feed_grade_candidate") {
    add("animal_feed","candidate","La revisión documentada permite evaluar uso pecuario; verificar especie, composición, contaminantes, regulación y formulación con especialista.");
  } else {
    add("animal_feed","blocked_pending_evidence","No destinar a alimentación animal hasta tener evaluación y aprobación aplicable, análisis y formulación especializada.");
  }
  add("industrial_ingredient","requires_human_review","Verificar especificación industrial, contaminantes, pretratamiento, rendimiento, volumen mínimo y comprador.");
  if(["byproduct","agricultural_residue","livestock_manure","processing_side_stream","surplus","off_spec_product"].includes(category)) {
    add("compost_soil_amendment","requires_human_review","Requiere caracterización, control de patógenos/contaminantes, maduración, regulación y comprador o uso autorizado.");
    add("anaerobic_digestion","requires_human_review","Requiere prueba de potencial bioquímico de metano, mezcla de sustratos, logística, permisos y operador de digestión.");
    add("bioenergy","requires_human_review","Requiere poder calorífico, humedad, emisiones, pretratamiento, equipo compatible y permisos.");
  }
  if(["agricultural_residue","processing_side_stream","rejected_material","other"].includes(category)) {
    add("material_recycling","requires_human_review","Verificar composición, limpieza, contaminantes y una planta receptora con especificación aceptada.");
  }
  add("controlled_disposal","last_resort","Comparar disposición autorizada contra recuperación; registrar costo, evidencia, responsable y cantidad final.");
  return routesOut;
}

function routeSafetyGate(routeCode,streamOrSafetyStatus,reportedQualityClass) {
  if(routeCode==="controlled_disposal")return true;
  const stream=streamOrSafetyStatus&&typeof streamOrSafetyStatus==="object"?streamOrSafetyStatus:null;
  const safetyStatus=stream?(stream.safety_status||stream.safetyStatus):streamOrSafetyStatus;
  const reviewedQuality=stream?(stream.reviewed_quality_class||stream.reviewedQualityClass):reportedQualityClass;
  if(routeCode==="direct_food_sale"||routeCode==="food_processing") {
    return safetyStatus==="approved_food"&&reviewedQuality==="food_grade_candidate";
  }
  if(routeCode==="animal_feed") {
    return safetyStatus==="approved_feed"&&reviewedQuality==="feed_grade_candidate";
  }
  if(["industrial_ingredient","compost_soil_amendment","anaerobic_digestion","bioenergy","material_recycling"].includes(routeCode)) {
    return safetyStatus==="approved_industrial"&&["industrial_candidate","non_food"].includes(reviewedQuality);
  }
  return false;
}
export function intendedUseForRoute(routeCode) {
  if(["direct_food_sale","food_processing"].includes(routeCode))return "food";
  if(routeCode==="animal_feed")return "feed";
  if(["industrial_ingredient","compost_soil_amendment","anaerobic_digestion","bioenergy","material_recycling"].includes(routeCode))return "industrial";
  return null;
}

export function validateRecoveryAssessment(input={},stream) {
  const routeCode=text(input.routeCode,"routeCode",50);
  if(!routes.has(routeCode))throw new Error("Unsupported routeCode.");
  if(!stream)throw new Error("Material stream not found.");
  const option=suggestRecoveryRoutes(stream).find(x=>x.routeCode===routeCode);
  if(!option)throw new Error("This route is not available for a rejected or contaminated material stream.");
  const rationale=text(input.rationale,"rationale",3000);
  const gross=nonNegative(input.grossValueMxn,"grossValueMxn",{optional:true});
  const costs={
    processingCostMxn:nonNegative(input.processingCostMxn,"processingCostMxn",{optional:true}),
    packagingCostMxn:nonNegative(input.packagingCostMxn,"packagingCostMxn",{optional:true}),
    logisticsCostMxn:nonNegative(input.logisticsCostMxn,"logisticsCostMxn",{optional:true}),
    certificationCostMxn:nonNegative(input.certificationCostMxn,"certificationCostMxn",{optional:true}),
    otherCostMxn:nonNegative(input.otherCostMxn,"otherCostMxn",{optional:true})
  };
  const completeCosts=Object.values(costs).every(v=>v!==null);
  const netValueMxn=gross!==null&&completeCosts?Math.round((gross-Object.values(costs).reduce((a,b)=>a+b,0))*100)/100:null;
  const ready=routeSafetyGate(routeCode,stream);
  return {
    routeCode,rationale,
    suitabilityStatus:ready?"candidate":"requires_review",
    expectedOutputQuantity:nonNegative(input.expectedOutputQuantity,"expectedOutputQuantity",{optional:true}),
    outputUnit:text(input.outputUnit,"outputUnit",12,{optional:true}),
    grossValueMxn:gross,...costs,netValueMxn,
    costBasis:["operator_quote","supplier_quote","historical_actual","verified_offer"].includes(input.costBasis)?input.costBasis:"incomplete",
    assumptions:input.assumptions&&typeof input.assumptions==="object"&&!Array.isArray(input.assumptions)?input.assumptions:{},
    evidenceUrl:httpsUrl(input.evidenceUrl,"evidenceUrl",{optional:true}),
    safetyGateSatisfied:ready,
    intendedUse:intendedUseForRoute(routeCode),
    recommendation:option.reason,
    netValueCaveat:netValueMxn===null?"No se calcula valor neto: falta valor bruto o al menos uno de los costos de proceso, empaque, logística, certificación y otros.":"Estimación aritmética basada exclusivamente en los importes capturados; no es una oferta ni una venta garantizada."
  };
}

export function validateRecoveryTransformation(input={},stream,assessment) {
  if(!stream)throw new Error("Material stream not found.");
  if(!assessment||assessment.suitability_status!=="approved")throw new Error("A recovery route must be approved before transforming material.");
  if(!routeSafetyGate(assessment.route_code,stream))throw new Error("The input material does not have a compatible reviewed safety status and quality classification.");
  const intendedUse=intendedUseForRoute(assessment.route_code);
  if(!intendedUse)throw new Error("Controlled disposal cannot generate a saleable recovered product.");
  const unit=text(input.unit||stream.unit,"unit",12);
  if(unit!==stream.unit)throw new Error("Unit conversion is not supported in transformation v1. Input and output must use the source stream unit.");
  const inputQuantity=positive(input.inputQuantity,"inputQuantity");
  if(inputQuantity>Number(stream.available_quantity))throw new Error("inputQuantity exceeds the unreserved, available material stream quantity.");
  const addedInputsQuantity=nonNegative(input.addedInputsQuantity??0,"addedInputsQuantity");
  const outputQuantity=positive(input.outputQuantity,"outputQuantity");
  const residualQuantity=nonNegative(input.residualQuantity??0,"residualQuantity");
  const massIn=Math.round((inputQuantity+addedInputsQuantity)*1000);
  const massOut=Math.round((outputQuantity+residualQuantity)*1000);
  if(massIn!==massOut)throw new Error("Material balance mismatch: input + added inputs must equal output + residual within the recorded unit precision.");
  const processCode=text(input.processCode,"processCode",40);
  if(!processCodes.has(processCode))throw new Error("Unsupported processCode.");
  return {
    lotCode:text(input.lotCode,"lotCode",80),
    productName:text(input.productName,"productName",100),
    inputQuantity,addedInputsQuantity,outputQuantity,residualQuantity,unit,processCode,
    processDescription:text(input.processDescription,"processDescription",2000),
    processorName:text(input.processorName,"processorName",180,{optional:true}),
    processedAt:dateTime(input.processedAt,"processedAt",{optional:true})||new Date().toISOString(),
    evidenceUrl:httpsUrl(input.evidenceUrl,"evidenceUrl",{optional:true}),
    intendedUse
  };
}

export function validateRecoveredProductReview(input={},control) {
  if(!control)throw new Error("Recovered product control record not found.");
  const status=text(input.status,"status",20);
  if(!["approved","rejected"].includes(status))throw new Error("Review status must be approved or rejected.");
  if(input.evidenceConfirmed!==true)throw new Error("The reviewer must confirm the original product test or certificate.");
  const evidenceUrl=httpsUrl(input.evidenceUrl,"evidenceUrl");
  const testOrCertificateReference=text(input.testOrCertificateReference,"testOrCertificateReference",180);
  const qualityClass=text(input.qualityClass,"qualityClass",40);
  if(!qualityClasses.has(qualityClass))throw new Error("Unsupported recovered product qualityClass.");
  if(status==="approved") {
    const expected=control.intended_use==="food"?"food_grade_candidate":control.intended_use==="feed"?"feed_grade_candidate":"industrial_candidate";
    if(qualityClass!==expected)throw new Error("Recovered product qualityClass does not match its intended use.");
  }
  return {
    status,evidenceUrl,testOrCertificateReference,qualityClass,
    reviewNote:text(input.reviewNote,"reviewNote",1500,{optional:true})
  };
}

export const isRouteSafetyGateSatisfied=routeSafetyGate;
export const validateHttpsEvidence=httpsUrl;


export function validateBuyerIdentityEvidence(input={}) {
  if(input.evidenceConfirmed!==true) {
    throw new Error("Buyer identity review requires confirmation against an independent legal or official source.");
  }
  return {
    evidenceUrl:httpsUrl(input.evidenceUrl,"evidenceUrl"),
    reviewNote:text(input.reviewNote,"reviewNote",1500,{optional:true})
  };
}

export function validateBuyerCommercialEvidence(input={}) {
  if(input.evidenceConfirmed!==true) {
    throw new Error("Commercial qualification requires confirmation of procurement capability or a documented buyer requirement.");
  }
  return {
    evidenceUrl:httpsUrl(input.commercialEvidenceUrl,"commercialEvidenceUrl"),
    reviewNote:text(input.reviewNote,"reviewNote",1500,{optional:true})
  };
}

export function buyerLeadCanBeConverted(lead={}) {
  return lead.verification_status==="verified"
    &&Boolean(lead.verification_evidence_url)
    &&lead.commercial_readiness==="commercially_qualified"
    &&Boolean(lead.commercial_evidence_url)
    &&!lead.converted_buyer_id;
}
