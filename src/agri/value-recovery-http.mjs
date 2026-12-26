import {
  validateMaterialStream,suggestRecoveryRoutes,validateRecoveryAssessment,
  isRouteSafetyGateSatisfied,validateHttpsEvidence
} from "./value-recovery.mjs";
import { fetchImportDemandSignal } from "./trade-intelligence.mjs";

const writers=new Set(["owner","admin","operator"]);
const admins=new Set(["owner","admin"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(send,res,status,message)=>send(res,status,{error:message});
function requireRole(identity,roles,send,res){if(!roles.has(identity.role)){fail(send,res,403,"Insufficient tenant role.");return false;}return true;}
function checkedCountryCode(value){const code=String(value||"").trim().toUpperCase();if(!/^[A-Z]{2}$/.test(code))throw new Error("countryCode must be a two-letter ISO 3166-1 alpha-2 code.");return code;}
function checkedHsCodes(value){const list=Array.isArray(value)?value:[];if(list.length>30)throw new Error("At most 30 HS codes are allowed.");return [...new Set(list.map(x=>String(x).replace(/\s/g,""))) ].map(x=>{if(!/^\d{6}$/.test(x))throw new Error("Each HS code must contain six digits.");return x;});}
function checkedHttps(value,name){return validateHttpsEvidence(value,name);}
function leadSegment(value){const allowed=new Set(["importer","processor","manufacturer","wholesaler","distributor","retailer","feed_mill","ingredient_buyer","trader","cooperative","institutional","other"]);const v=String(value||"other");if(!allowed.has(v))throw new Error("Unsupported buyerSegment.");return v;}

async function audit(client,identity,action,type,id,details={}) {
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
    [identity.tenantId,identity.userId,action,type,id,JSON.stringify(details)]);
}
async function getStream(client,id) {
  const {rows}=await client.query("SELECT * FROM agri_material_streams WHERE id=$1",[id]);
  return rows[0]||null;
}
async function createStream(client,input,identity) {
  const v=validateMaterialStream(input);
  const producer=await client.query("SELECT id FROM producers WHERE id=$1",[v.producerId]);
  if(!producer.rows[0])throw new Error("Producer not found in this workspace.");
  if(v.productionLotId) {
    const lot=await client.query("SELECT id,producer_id FROM production_lots WHERE id=$1",[v.productionLotId]);
    if(!lot.rows[0]||lot.rows[0].producer_id!==v.producerId)throw new Error("The source lot must belong to the selected producer in this workspace.");
  }
  const {rows}=await client.query(
    "INSERT INTO agri_material_streams(tenant_id,producer_id,production_lot_id,material_name,material_category,source_stage,quantity,available_quantity,unit,quality_class,safety_status,moisture_pct,temperature_c,expires_at,generated_at,available_from,location_text,storage_requirements,evidence_url,notes,created_by,updated_by) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,COALESCE($15::timestamptz,now()),$16,$17,$18,$19,$20,$21,$21) RETURNING *",
    [identity.tenantId,v.producerId,v.productionLotId,v.materialName,v.materialCategory,v.sourceStage,v.quantity,v.availableQuantity,v.unit,v.qualityClass,v.safetyStatus,v.moisturePct,v.temperatureC,v.expiresAt,v.generatedAt,v.availableFrom,v.locationText,v.storageRequirements,v.evidenceUrl,v.notes,identity.userId]
  );
  await audit(client,identity,"created","agri_material_stream",rows[0].id,{category:v.materialCategory,quantity:v.quantity,unit:v.unit,sourceLotId:v.productionLotId});
  return rows[0];
}
async function listStreams(client,query) {
  const status=query.get("status");
  const {rows}=await client.query(
    "SELECT s.*,p.display_name AS producer_name,l.commodity AS source_lot_commodity,"+
    "(SELECT count(*)::int FROM agri_recovery_assessments a WHERE a.tenant_id=s.tenant_id AND a.material_stream_id=s.id) AS assessment_count "+
    "FROM agri_material_streams s JOIN producers p ON p.id=s.producer_id AND p.tenant_id=s.tenant_id "+
    "LEFT JOIN production_lots l ON l.id=s.production_lot_id AND l.tenant_id=s.tenant_id "+
    "WHERE ($1::text IS NULL OR s.status=$1) ORDER BY s.generated_at DESC LIMIT 250",[status||null]
  );
  return rows.map(stream=>({...stream,suggestedRoutes:suggestRecoveryRoutes(stream)}));
}
async function createAssessment(client,streamId,input,identity) {
  const stream=await getStream(client,streamId);
  if(!stream)throw new Error("Material stream not found.");
  const v=validateRecoveryAssessment(input,stream);
  const {rows}=await client.query(
    "INSERT INTO agri_recovery_assessments(tenant_id,material_stream_id,route_code,suitability_status,rationale,expected_output_quantity,output_unit,gross_value_mxn,processing_cost_mxn,packaging_cost_mxn,logistics_cost_mxn,certification_cost_mxn,other_cost_mxn,cost_basis,assumptions,evidence_url,created_by) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17) RETURNING *",
    [identity.tenantId,streamId,v.routeCode,v.suitabilityStatus,v.rationale,v.expectedOutputQuantity,v.outputUnit,v.grossValueMxn,v.processingCostMxn,v.packagingCostMxn,v.logisticsCostMxn,v.certificationCostMxn,v.otherCostMxn,v.costBasis,JSON.stringify(v.assumptions),v.evidenceUrl,identity.userId]
  );
  await client.query("UPDATE agri_material_streams SET status='assessed',updated_by=$2,updated_at=now() WHERE id=$1",[streamId,identity.userId]);
  await audit(client,identity,"assessed","agri_material_stream",streamId,{assessmentId:rows[0].id,routeCode:v.routeCode,status:v.suitabilityStatus,netValueMxn:v.netValueMxn});
  return {assessment:rows[0],safetyGateSatisfied:v.safetyGateSatisfied,recommendation:v.recommendation,netValueCaveat:v.netValueCaveat};
}
async function verifySafety(client,id,input,identity) {
  const status=String(input.status||"");
  const allowed=new Set(["approved_food","approved_feed","approved_industrial","rejected"]);
  if(!allowed.has(status))throw new Error("Safety review status must be approved_food, approved_feed, approved_industrial or rejected.");
  if(input.evidenceConfirmed!==true)throw new Error("An authorized reviewer must confirm the original test, certificate or technical evidence.");
  const evidenceUrl=checkedHttps(input.evidenceUrl,"evidenceUrl");
  const {rows}=await client.query("UPDATE agri_material_streams SET safety_status=$1,evidence_url=$2,updated_by=$3,updated_at=now() WHERE id=$4 RETURNING *",
    [status,evidenceUrl,identity.userId,id]);
  if(!rows[0])return null;
  await audit(client,identity,"safety_review","agri_material_stream",id,{status,evidenceUrl,reviewNote:String(input.reviewNote||"").slice(0,1500)});
  return rows[0];
}
async function reviewAssessment(client,id,input,identity) {
  const status=String(input.status||"");
  if(!["approved","rejected"].includes(status))throw new Error("Review status must be approved or rejected.");
  if(input.evidenceConfirmed!==true)throw new Error("Reviewer must confirm the original evidence before approving or rejecting a route.");
  const {rows:found}=await client.query(
    "SELECT a.*,s.safety_status FROM agri_recovery_assessments a JOIN agri_material_streams s ON s.id=a.material_stream_id AND s.tenant_id=a.tenant_id WHERE a.id=$1 FOR UPDATE OF a,s",[id]);
  const row=found[0];
  if(!row)return null;
  if(status==="approved"&&!isRouteSafetyGateSatisfied(row.route_code,row.safety_status))throw new Error("The stream does not have the required reviewed safety status for this recovery route.");
  const evidenceUrl=input.evidenceUrl?checkedHttps(input.evidenceUrl,"evidenceUrl"):null;
  const {rows}=await client.query("UPDATE agri_recovery_assessments SET suitability_status=$1,reviewed_by=$2,reviewed_at=now(),review_note=$3,evidence_url=COALESCE($4,evidence_url) WHERE id=$5 RETURNING *",
    [status,identity.userId,String(input.reviewNote||"").slice(0,1500),evidenceUrl,id]);
  await audit(client,identity,"route_review","agri_recovery_assessment",id,{status,reviewNote:String(input.reviewNote||"").slice(0,1500)});
  return rows[0];
}
async function createBuyerLead(client,input,identity) {
  const companyName=String(input.companyName||"").trim();
  const countryCode=checkedCountryCode(input.countryCode);
  const countryName=String(input.countryName||"").trim();
  const sourceName=String(input.sourceName||"").trim();
  if(companyName.length<2||companyName.length>220)throw new Error("companyName must contain 2–220 characters.");
  if(countryName.length<2||countryName.length>100)throw new Error("countryName is required.");
  if(sourceName.length<2||sourceName.length>120)throw new Error("sourceName is required.");
  const sourceUrl=checkedHttps(input.sourceUrl,"sourceUrl");
  const websiteUrl=input.websiteUrl?checkedHttps(input.websiteUrl,"websiteUrl"):null;
  const hsCodes=checkedHsCodes(input.hsCodes);
  const commodities=Array.isArray(input.commodities)?input.commodities.map(x=>String(x).trim()).filter(Boolean).slice(0,30):[];
  const segment=leadSegment(input.buyerSegment);
  const {rows}=await client.query(
    "INSERT INTO agri_buyer_sourcing_leads(tenant_id,company_name,country_code,country_name,region_name,city_name,buyer_segment,industry,commodities,hs_codes,website_url,source_name,source_url,source_checked_at,verification_status,status,notes,created_by) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::text[],$10::text[],$11,$12,$13,now(),'unverified','identified',$14,$15) RETURNING *",
    [identity.tenantId,companyName,countryCode,countryName,String(input.regionName||"").trim()||null,String(input.cityName||"").trim()||null,segment,String(input.industry||"").trim().slice(0,160)||null,commodities,hsCodes,websiteUrl,sourceName,sourceUrl,String(input.notes||"").trim().slice(0,2000)||null,identity.userId]
  );
  await audit(client,identity,"created","agri_buyer_sourcing_lead",rows[0].id,{countryCode,segment,commodities,hsCodes,sourceName});
  return rows[0];
}
async function listBuyerLeads(client,query) {
  const country=query.get("country");
  const status=query.get("status");
  const {rows}=await client.query(
    "SELECT * FROM agri_buyer_sourcing_leads WHERE ($1::char(2) IS NULL OR country_code=$1) AND ($2::text IS NULL OR status=$2) ORDER BY updated_at DESC LIMIT 300",
    [country?checkedCountryCode(country):null,status||null]);
  return rows;
}
async function verifyBuyerLead(client,id,input,identity) {
  if(input.evidenceConfirmed!==true)throw new Error("Verify the company's legal identity and source evidence before approval.");
  const url=checkedHttps(input.evidenceUrl||input.sourceUrl,"evidenceUrl");
  const {rows}=await client.query(
    "UPDATE agri_buyer_sourcing_leads SET verification_status='verified',status='qualified',verification_evidence_url=$1,verified_by=$2,verified_at=now(),updated_at=now() WHERE id=$3 RETURNING *",
    [url,identity.userId,id]);
  if(!rows[0])return null;
  await audit(client,identity,"buyer_lead_verified","agri_buyer_sourcing_lead",id,{evidenceUrl:url});
  return rows[0];
}
async function updateBuyerLeadStatus(client,id,input,identity) {
  const next=String(input.status||"");
  const allowed=new Set(["researching","contacted","negotiating","onboarded","rejected","stale"]);
  if(!allowed.has(next))throw new Error("Unsupported buyer lead status.");
  const existing=await client.query("SELECT verification_status FROM agri_buyer_sourcing_leads WHERE id=$1",[id]);
  if(!existing.rows[0])return null;
  if(["contacted","negotiating","onboarded"].includes(next)&&existing.rows[0].verification_status!=="verified")throw new Error("Verify the buyer prospect before marking it contacted, negotiating or onboarded.");
  const {rows}=await client.query("UPDATE agri_buyer_sourcing_leads SET status=$1,updated_at=now() WHERE id=$2 RETURNING *",[next,id]);
  await audit(client,identity,"buyer_lead_status","agri_buyer_sourcing_lead",id,{status:next});
  return rows[0];
}

export async function handleValueRecoveryApi({method,path,url,client,identity,readBody,req,send,res}) {
  if(path==="/api/v1/trade-intelligence/import-demand"&&method==="GET") {
    const signal=await fetchImportDemandSignal({
      country:url.searchParams.get("country"),
      hsCode:url.searchParams.get("hsCode"),
      year:url.searchParams.get("year")
    });
    return send(res,200,{signal});
  }
  if(path==="/api/v1/value-recovery/material-streams"&&method==="GET") {
    return send(res,200,{streams:await listStreams(client,url.searchParams)});
  }
  if(path==="/api/v1/value-recovery/material-streams"&&method==="POST") {
    if(!requireRole(identity,writers,send,res))return true;
    const stream=await createStream(client,await readBody(req),identity);
    return send(res,201,{stream,suggestedRoutes:suggestRecoveryRoutes(stream)});
  }
  const safetyReview=path.match(/^\/api\/v1\/value-recovery\/material-streams\/([0-9a-f-]+)\/safety-review$/);
  if(safetyReview&&method==="PATCH") {
    if(!requireRole(identity,admins,send,res))return true;
    if(!uuid.test(safetyReview[1]))return fail(send,res,400,"Invalid material stream ID."),true;
    const stream=await verifySafety(client,safetyReview[1],await readBody(req),identity);
    if(!stream)return fail(send,res,404,"Material stream not found."),true;
    return send(res,200,{stream,suggestedRoutes:suggestRecoveryRoutes(stream)});
  }
  const assessmentCreate=path.match(/^\/api\/v1\/value-recovery\/material-streams\/([0-9a-f-]+)\/assessments$/);
  if(assessmentCreate&&method==="POST") {
    if(!requireRole(identity,writers,send,res))return true;
    if(!uuid.test(assessmentCreate[1]))return fail(send,res,400,"Invalid material stream ID."),true;
    return send(res,201,await createAssessment(client,assessmentCreate[1],await readBody(req),identity));
  }
  if(path==="/api/v1/value-recovery/assessments"&&method==="GET") {
    const {rows}=await client.query(
      "SELECT a.*,s.material_name,s.material_category,s.quantity,s.available_quantity,s.unit,s.safety_status FROM agri_recovery_assessments a JOIN agri_material_streams s ON s.id=a.material_stream_id AND s.tenant_id=a.tenant_id ORDER BY a.created_at DESC LIMIT 300");
    return send(res,200,{assessments:rows});
  }
  const assessmentReview=path.match(/^\/api\/v1\/value-recovery\/assessments\/([0-9a-f-]+)\/review$/);
  if(assessmentReview&&method==="PATCH") {
    if(!requireRole(identity,admins,send,res))return true;
    if(!uuid.test(assessmentReview[1]))return fail(send,res,400,"Invalid assessment ID."),true;
    const result=await reviewAssessment(client,assessmentReview[1],await readBody(req),identity);
    if(!result)return fail(send,res,404,"Recovery assessment not found."),true;
    return send(res,200,{assessment:result});
  }
  if(path==="/api/v1/buyer-sourcing/leads"&&method==="GET") {
    return send(res,200,{leads:await listBuyerLeads(client,url.searchParams)});
  }
  if(path==="/api/v1/buyer-sourcing/leads"&&method==="POST") {
    if(!requireRole(identity,writers,send,res))return true;
    return send(res,201,{lead:await createBuyerLead(client,await readBody(req),identity)});
  }
  const leadVerify=path.match(/^\/api\/v1\/buyer-sourcing\/leads\/([0-9a-f-]+)\/verify$/);
  if(leadVerify&&method==="PATCH") {
    if(!requireRole(identity,admins,send,res))return true;
    if(!uuid.test(leadVerify[1]))return fail(send,res,400,"Invalid buyer lead ID."),true;
    const lead=await verifyBuyerLead(client,leadVerify[1],await readBody(req),identity);
    if(!lead)return fail(send,res,404,"Buyer lead not found."),true;
    return send(res,200,{lead});
  }
  const leadStatus=path.match(/^\/api\/v1\/buyer-sourcing\/leads\/([0-9a-f-]+)\/status$/);
  if(leadStatus&&method==="PATCH") {
    if(!requireRole(identity,writers,send,res))return true;
    if(!uuid.test(leadStatus[1]))return fail(send,res,400,"Invalid buyer lead ID."),true;
    const lead=await updateBuyerLeadStatus(client,leadStatus[1],await readBody(req),identity);
    if(!lead)return fail(send,res,404,"Buyer lead not found."),true;
    return send(res,200,{lead});
  }
  return false;
}
