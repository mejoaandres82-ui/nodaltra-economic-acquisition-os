import {
  createFieldSeason, createFieldObservation, createInputTransaction,
  createHarvestEvent, recordLossIncident, generateYieldForecast,
  createAnimal, createAnimalHealthEvent, createAnimalMovement,
  createQualityInspection, createRegulatoryDocument, createCarrier,
  createFreightQuote, createCommercialSettlement, listOperationalRisks, listLossIncidents
} from "./operations-repository.mjs";

const writeRoles=new Set(["owner","admin","operator"]);
const adminRoles=new Set(["owner","admin"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(send,res,status,message)=>send(res,status,{error:message});
function allow(identity,roles,send,res) {
  if (!roles.has(identity.role)) { fail(send,res,403,"Insufficient tenant role."); return false; }
  return true;
}
export async function handleAgriOperationsApi({method,path,client,identity,readBody,send,res}) {
  if (method==="POST" && path==="/api/v1/field-seasons") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{season:await createFieldSeason(client,await readBody(res.req||res),identity.tenantId,identity.userId)});
  }
  return false;
}
