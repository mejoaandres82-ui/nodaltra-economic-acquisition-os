const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const units=new Set(["kg","ton","piece","head","liter","box","crate","dozen","hive"]);
const categories=new Set(["primary_product","off_spec_product","surplus","byproduct","agricultural_residue","livestock_manure","processing_side_stream","rejected_material","other"]);
const stages=new Set(["farm","harvest","collection","packing","storage","processing","livestock","other"]);
const qualityClasses=new Set(["unknown","food_grade_candidate","feed_grade_candidate","industrial_candidate","non_food","contaminated"]);
const routes=new Set(["direct_food_sale","food_processing","animal_feed","industrial_ingredient","compost_soil_amendment","anaerobic_digestion","bioenergy","material_recycling","controlled_disposal"]);
const safetyStates=new Set(["not_assessed","pending_review","approved_food","approved_feed","approved_industrial","rejected"]);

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
function httpsUrl(value,name,{optional=false}={}) {
  const url=text(value,name,1000,{optional});
  if(url===null)return null;
  let parsed;
  try{parsed=new URL(url);}catch{throw new Error(name+" must be a valid HTTPS URL.");}
  if(parsed.protocol!=="https:")throw new Error(name+" must use HTTPS.");
  return url;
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
  const quantity=positive(input.quantity,"quantity");
  const availableQuantity=input.availableQuantity===undefined||input.availableQuantity===""?quantity:nonNegative(input.availableQuantity,"availableQuantity");
  if(availableQuantity>quantity)throw new Error("availableQuantity cannot exceed quantity.");
  const moisturePct=nonNegative(input.moisturePct,"moisturePct",{optional:true});
  if(moisturePct!==null&&moisturePct>100)throw new Error("moisturePct cannot exceed 100.");
  const temperatureC=input.temperatureC===undefined||input.temperatureC===""?null:Number(input.temperatureC);
  if(temperatureC!==null&&!Number.isFinite(temperatureC))throw new Error("temperatureC must be finite.");
  const producerId=text(input.producerId,"producerId",64);
  if(!uuidPattern.test(producerId))throw new Error("producerId must be a valid UUID.");
  const productionLotId=input.productionLotId?text(input.productionLotId,"productionLotId",64):null;
  if(productionLotId&&!uuidPattern.test(productionLotId))throw new Error("productionLotId must be a valid UUID.");
  return {
    producerId,productionLotId,
    materialName:text(input.materialName,"materialName",180),
    materialCategory:category,sourceStage,quantity,availableQuantity,unit,
    qualityClass,safetyStatus:requestedSafety,moisturePct,temperatureC,
    expiresAt:input.expiresAt||null,generatedAt:input.generatedAt||null,availableFrom:input.availableFrom||null,
    locationText:text(input.locationText,"locationText",300,{optional:true}),
    storageRequirements:text(input.storageRequirements,"storageRequirements",1000,{optional:true}),
    evidenceUrl:httpsUrl(input.evidenceUrl,"evidenceUrl",{optional:true}),
    notes:text(input.notes,"notes",2000,{optional:true})
  };
}

export function suggestRecoveryRoutes(stream) {
  const category=stream.material_category||stream.materialCategory;
  const quality=stream.quality_class||stream.qualityClass||"unknown";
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
  if(safety==="approved_industrial" || ["industrial_candidate","non_food"].includes(quality)) {
    add("industrial_ingredient","requires_human_review","Verificar especificación industrial, contaminantes, pretratamiento, rendimiento, volumen mínimo y comprador.");
  } else {
    add("industrial_ingredient","requires_human_review","Ruta industrial posible sólo después de caracterización del material y aceptación de una especificación por el comprador.");
  }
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

function routeSafetyGate(routeCode,safetyStatus) {
  if(routeCode==="direct_food_sale"||routeCode==="food_processing")return safetyStatus==="approved_food";
  if(routeCode==="animal_feed")return safetyStatus==="approved_feed";
  if(["industrial_ingredient","compost_soil_amendment","anaerobic_digestion","bioenergy","material_recycling"].includes(routeCode))return safetyStatus==="approved_industrial";
  return false;
}

export function validateRecoveryAssessment(input={},stream) {
  const routeCode=text(input.routeCode,"routeCode",50);
  if(!routes.has(routeCode))throw new Error("Unsupported routeCode.");
  if(!stream)throw new Error("Material stream not found.");
  const options=suggestRecoveryRoutes(stream);
  const option=options.find(x=>x.routeCode===routeCode);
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
  const ready=routeSafetyGate(routeCode,stream.safety_status||stream.safetyStatus);
  return {
    routeCode,rationale,
    suitabilityStatus:ready?"candidate":"requires_review",
    expectedOutputQuantity:nonNegative(input.expectedOutputQuantity,"expectedOutputQuantity",{optional:true}),
    outputUnit:text(input.outputUnit,"outputUnit",12,{optional:true}),
    grossValueMxn:gross,...costs,netValueMxn,
    costBasis:input.costBasis==="operator_quote"||input.costBasis==="supplier_quote"||input.costBasis==="historical_actual"||input.costBasis==="verified_offer"?input.costBasis:"incomplete",
    assumptions:input.assumptions&&typeof input.assumptions==="object"&&!Array.isArray(input.assumptions)?input.assumptions:{},
    evidenceUrl:httpsUrl(input.evidenceUrl,"evidenceUrl",{optional:true}),
    safetyGateSatisfied:ready,
    recommendation:option.reason,
    netValueCaveat:netValueMxn===null?"No se calcula valor neto: falta valor bruto o al menos uno de los costos de proceso, empaque, logística, certificación y otros.":"Estimación aritmética basada exclusivamente en los importes capturados; no es una oferta ni una venta garantizada."
  };
}

export const isRouteSafetyGateSatisfied=routeSafetyGate;
export const validateHttpsEvidence=httpsUrl;
