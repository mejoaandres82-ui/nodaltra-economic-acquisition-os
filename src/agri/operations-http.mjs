import { createHarvestScenario, listHarvestScenarios } from "./harvest-scenarios.mjs";
import { handleLivestockEvidenceApi } from "./predictive/field-evidence-http.mjs";
import {
  createFieldSeason, createFieldObservation, createInputTransaction,
  createHarvestEvent, recordLossIncident, generateYieldForecast,
  createAnimal, createAnimalHealthEvent, createAnimalMovement,
  createQualityInspection, createRegulatoryDocument, createCarrier,
  createFreightQuote, createCommercialSettlement, listOperationalRisks, listLossIncidents,
  createInputCatalogItem, listInputCatalog, createStorageAsset, createInventoryMovement,
  listInventoryMovements, recordSettlementPayment
} from "./operations-repository.mjs";

const writeRoles=new Set(["owner","admin","operator"]);
const adminRoles=new Set(["owner","admin"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(send,res,status,message)=>send(res,status,{error:message});
function allow(identity,roles,send,res) {
  if (!roles.has(identity.role)) { fail(send,res,403,"Insufficient tenant role."); return false; }
  return true;
}
export async function handleAgriOperationsApi({method,path,client,identity,readBody,req,send,res}) {
  const livestockEvidenceHandled=await handleLivestockEvidenceApi({method,path,client,identity,readBody,req,send,res});
  if(livestockEvidenceHandled)return true;
  if (method==="GET" && path==="/api/v1/loss-alerts") {
    return send(res,200,{alerts:await listOperationalRisks(client)});
  }
  if (method==="GET" && path==="/api/v1/loss-incidents") {
    return send(res,200,{incidents:await listLossIncidents(client)});
  }
  if (method==="POST" && path==="/api/v1/field-seasons") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{season:await createFieldSeason(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  if (method==="POST" && path==="/api/v1/field-observations") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{observation:await createFieldObservation(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  if (method==="POST" && path==="/api/v1/input-transactions") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{transaction:await createInputTransaction(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  if (method==="GET" && path==="/api/v1/harvest-scenarios") {
    return send(res,200,{scenarios:await listHarvestScenarios(client)});
  }
  if (method==="POST" && path==="/api/v1/harvest-scenarios") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{scenario:await createHarvestScenario(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  if (method==="POST" && path==="/api/v1/harvest-events") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{harvest:await createHarvestEvent(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  if (method==="POST" && path==="/api/v1/loss-incidents") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{incident:await recordLossIncident(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  const forecast=path.match(/^\/api\/v1\/field-seasons\/([0-9a-f-]+)\/forecast$/);
  if (method==="POST" && forecast) {
    if (!allow(identity,writeRoles,send,res)) return true;
    if (!uuid.test(forecast[1])) return fail(send,res,400,"Invalid field season ID."),true;
    const result=await generateYieldForecast(client,forecast[1],identity.tenantId,identity.userId);
    if (!result) return fail(send,res,404,"Field season not found."),true;
    return send(res,200,{forecast:result});
  }
  if (method==="POST" && path==="/api/v1/animals") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{animal:await createAnimal(client,await readBody(req),identity.tenantId)});
  }
  const health=path.match(/^\/api\/v1\/animals\/([0-9a-f-]+)\/health-events$/);
  if (method==="POST" && health) {
    if (!allow(identity,writeRoles,send,res)) return true;
    if (!uuid.test(health[1])) return fail(send,res,400,"Invalid animal ID."),true;
    return send(res,201,{event:await createAnimalHealthEvent(client,health[1],await readBody(req),identity.tenantId,identity.userId)});
  }
  const movement=path.match(/^\/api\/v1\/animals\/([0-9a-f-]+)\/movements$/);
  if (method==="POST" && movement) {
    if (!allow(identity,writeRoles,send,res)) return true;
    if (!uuid.test(movement[1])) return fail(send,res,400,"Invalid animal ID."),true;
    const input=await readBody(req);
    if (input.officialStatus==="validated_by_authority") return fail(send,res,403,"Authority-validated status can only be assigned through the admin review endpoint."),true;
    return send(res,201,{movement:await createAnimalMovement(client,movement[1],input,identity.tenantId,identity.userId)});
  }

  const reviewMovement=path.match(/^\/api\/v1\/livestock-movements\/([0-9a-f-]+)\/authority-review$/);
  if (method==="PATCH" && reviewMovement) {
    if (!allow(identity,adminRoles,send,res)) return true;
    if (!uuid.test(reviewMovement[1])) return fail(send,res,400,"Invalid movement ID."),true;
    const input=await readBody(req);
    if (input.status!=="validated_by_authority" && input.status!=="rejected") return fail(send,res,400,"Review status must be validated_by_authority or rejected."),true;
    if (!input.evidenceConfirmed || !input.officialMovementReference) return fail(send,res,400,"Original authority record and official movement reference must be checked."),true;
    const {rows}=await client.query(
      "UPDATE livestock_movements SET official_status=$1,official_movement_reference=$2,sanitary_certificate_reference=COALESCE($3,sanitary_certificate_reference),evidence_url=COALESCE($4,evidence_url),notes=COALESCE(notes,'') || CASE WHEN $5='' THEN '' ELSE E'\\nAuthority review: '||$5 END WHERE id=$6 RETURNING *",
      [input.status,input.officialMovementReference,input.sanitaryCertificateReference||null,input.evidenceUrl||null,String(input.reviewNote||"").slice(0,1500),reviewMovement[1]]
    );
    if (!rows[0]) return fail(send,res,404,"Livestock movement not found."),true;
    await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'authority_review','livestock_movement',$3,$4::jsonb)",
      [identity.tenantId,identity.userId,reviewMovement[1],JSON.stringify({status:input.status,officialMovementReference:input.officialMovementReference})]);
    return send(res,200,{movement:rows[0]});
  }

  if (method==="POST" && path==="/api/v1/quality-inspections") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{inspection:await createQualityInspection(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  if (method==="POST" && path==="/api/v1/regulatory-documents") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{document:await createRegulatoryDocument(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  const reviewDocument=path.match(/^\/api\/v1\/regulatory-documents\/([0-9a-f-]+)\/review$/);
  if (method==="PATCH" && reviewDocument) {
    if (!allow(identity,adminRoles,send,res)) return true;
    if (!uuid.test(reviewDocument[1])) return fail(send,res,400,"Invalid document ID."),true;
    const input=await readBody(req);
    if (!["verified","rejected","pending"].includes(input.status)) return fail(send,res,400,"Status must be verified, rejected or pending."),true;
    if (input.status==="verified" && !input.evidenceConfirmed) return fail(send,res,400,"Set evidenceConfirmed=true only after checking the original document."),true;
    const {rows}=await client.query(
      "UPDATE regulatory_documents SET verification_status=$1,notes=COALESCE(notes,'') || CASE WHEN $2='' THEN '' ELSE E'\\nReview: '||$2 END,reviewed_by=$3,reviewed_at=now() WHERE id=$4 RETURNING *",
      [input.status,String(input.reviewNote||"").slice(0,1500),identity.userId,reviewDocument[1]]
    );
    if (!rows[0]) return fail(send,res,404,"Regulatory document not found."),true;
    return send(res,200,{document:rows[0]});
  }

  if (method==="GET" && path==="/api/v1/inputs") {
    return send(res,200,{inputs:await listInputCatalog(client)});
  }
  if (method==="POST" && path==="/api/v1/inputs") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{input:await createInputCatalogItem(client,await readBody(req),identity.tenantId)});
  }
  if (method==="POST" && path==="/api/v1/storage-assets") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{storageAsset:await createStorageAsset(client,await readBody(req),identity.tenantId)});
  }
  if (method==="GET" && path==="/api/v1/inventory-movements") {
    return send(res,200,{movements:await listInventoryMovements(client,new URLSearchParams(req.url?.split("?")[1]||"").get("lotId")||undefined)});
  }
  if (method==="POST" && path==="/api/v1/inventory-movements") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{movement:await createInventoryMovement(client,await readBody(req),identity.tenantId,identity.userId)});
  }
  if (method==="POST" && path==="/api/v1/settlement-payments") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,await recordSettlementPayment(client,await readBody(req),identity.tenantId,identity.userId));
  }

  if (method==="POST" && path==="/api/v1/carriers") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{carrier:await createCarrier(client,await readBody(req),identity.tenantId)});
  }
  const reviewCarrier=path.match(/^\/api\/v1\/carriers\/([0-9a-f-]+)\/verify$/);
  if (method==="PATCH" && reviewCarrier) {
    if (!allow(identity,adminRoles,send,res)) return true;
    if (!uuid.test(reviewCarrier[1])) return fail(send,res,400,"Invalid carrier ID."),true;
    const input=await readBody(req);
    if (!input.evidenceConfirmed || !input.evidenceUrl) return fail(send,res,400,"Original carrier evidence must be checked and referenced."),true;
    const {rows}=await client.query(
      "UPDATE carrier_profiles SET verification_status='verified',evidence_url=$1,updated_at=now() WHERE id=$2 RETURNING *",
      [String(input.evidenceUrl).slice(0,1000),reviewCarrier[1]]
    );
    if (!rows[0]) return fail(send,res,404,"Carrier not found."),true;
    return send(res,200,{carrier:rows[0]});
  }
  if (method==="POST" && path==="/api/v1/freight-quotes") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{quote:await createFreightQuote(client,await readBody(req),identity.tenantId)});
  }
  if (method==="POST" && path==="/api/v1/settlements") {
    if (!allow(identity,writeRoles,send,res)) return true;
    return send(res,201,{settlement:await createCommercialSettlement(client,await readBody(req),identity.tenantId)});
  }
  return false;
}
