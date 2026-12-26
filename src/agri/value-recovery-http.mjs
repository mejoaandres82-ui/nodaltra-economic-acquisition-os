import {
  validateMaterialStream,suggestRecoveryRoutes,validateRecoveryAssessment,
  validateRecoveryTransformation,validateRecoveredProductReview,
  isRouteSafetyGateSatisfied,intendedUseForRoute,validateHttpsEvidence,validateLossRecoveryAllocation
} from "./value-recovery.mjs";
import {searchDenueEstablishments,fetchDenueEstablishment,validateDenueSearchQuery} from "./denue.mjs";

const writers=new Set(["owner","admin","operator"]);
const admins=new Set(["owner","admin"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(send,res,status,message)=>send(res,status,{error:message});
function requireRole(identity,roles,send,res){if(!roles.has(identity.role)){fail(send,res,403,"Insufficient tenant role.");return false;}return true;}
function checkedCountryCode(value){const code=String(value||"").trim().toUpperCase();if(!/^[A-Z]{2}$/.test(code))throw new Error("countryCode must be a two-letter ISO 3166-1 alpha-2 code.");return code;}
function checkedHsCodes(value){const list=Array.isArray(value)?value:[];if(list.length>30)throw new Error("At most 30 HS codes are allowed.");return [...new Set(list.map(x=>String(x).replace(/\s/g,""))) ].map(x=>{if(!/^\d{6}$/.test(x))throw new Error("Each HS code must contain six digits.");return x;});}
function leadSegment(value){const allowed=new Set(["importer","processor","manufacturer","wholesaler","distributor","retailer","feed_mill","ingredient_buyer","trader","cooperative","institutional","other"]);const v=String(value||"other");if(!allowed.has(v))throw new Error("Unsupported buyerSegment.");return v;}
function buyerTypeForSegment(segment) {
  return ({
    importer:"importer",processor:"processor",manufacturer:"manufacturer",wholesaler:"wholesaler",
    distributor:"distributor",retailer:"retailer",feed_mill:"feed_mill",ingredient_buyer:"ingredient_buyer",
    trader:"wholesaler",cooperative:"other",institutional:"institution",other:"other"
  })[segment]||"other";
}
function requiredUuid(value,name){const id=String(value||"").trim();if(!uuid.test(id))throw new Error(name+" must be a valid UUID.");return id;}

async function searchDenueWithCache(client,input,token) {
  const q=validateDenueSearchQuery(input);
  const cacheKey=["DENUE","v1",q.stateCode,q.condition.toLocaleLowerCase("es-MX"),q.from,q.to].join(":");
  const {rows:cached}=await client.query(
    "SELECT payload,expires_at,stale_until FROM agri_directory_search_cache WHERE cache_key=$1 AND tenant_id IS NULL",
    [cacheKey]
  );
  const current=cached[0];
  const now=new Date();
  if(current&&new Date(current.expires_at).getTime()>now.getTime()) {
    return {...current.payload,cacheStatus:"fresh_cache",cacheExpiresAt:new Date(current.expires_at).toISOString()};
  }
  try {
    const payload=await searchDenueEstablishments(q,{token});
    const saved=await client.query(
      "INSERT INTO agri_directory_search_cache(cache_key,tenant_id,payload,fetched_at,expires_at,stale_until,source_url,last_error) "+
      "VALUES($1,NULL,$2::jsonb,$3,$3+interval '24 hours',$3+interval '7 days',$4,NULL) "+
      "ON CONFLICT(cache_key) DO UPDATE SET tenant_id=NULL,payload=EXCLUDED.payload,fetched_at=EXCLUDED.fetched_at,"+
      "expires_at=EXCLUDED.expires_at,stale_until=EXCLUDED.stale_until,source_url=EXCLUDED.source_url,last_error=NULL "+
      "RETURNING expires_at",
      [cacheKey,JSON.stringify(payload),now.toISOString(),payload.sourceUrl]
    );
    return {...payload,cacheStatus:"refreshed",cacheExpiresAt:new Date(saved.rows[0].expires_at).toISOString()};
  } catch(error) {
    if(current&&new Date(current.stale_until).getTime()>now.getTime()) {
      await client.query("UPDATE agri_directory_search_cache SET last_error=$2 WHERE cache_key=$1",[cacheKey,String(error?.message||error).slice(0,500)]).catch(()=>{});
      return {
        ...current.payload,cacheStatus:"stale_fallback",
        cacheExpiresAt:new Date(current.expires_at).toISOString(),
        upstreamError:"DENUE no respondió; se muestran los últimos establecimientos guardados y su fecha de consulta original."
      };
    }
    throw error;
  }
}

async function audit(client,identity,action,type,id,details={}) {
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
    [identity.tenantId,identity.userId,action,type,id,JSON.stringify(details)]
  );
}
async function getStream(client,id,{lock=false}={}) {
  const {rows}=await client.query(
    "SELECT * FROM agri_material_streams WHERE id=$1"+(lock?" FOR UPDATE":""),
    [id]
  );
  return rows[0]||null;
}
async function createStream(client,input,identity) {
  const v=validateMaterialStream(input);
  let sourceLotId=v.productionLotId;
  let producer=await client.query("SELECT id FROM producers WHERE id=$1",[v.producerId]);
  if(!producer.rows[0])throw new Error("Producer not found in this workspace.");
  if(v.sourceLossIncidentId) {
    const loss=await client.query(
      "SELECT li.id,li.production_lot_id,li.quantity_lost,li.unit,li.inventory_impact,li.disposition,l.producer_id "+
      "FROM loss_incidents li JOIN production_lots l ON l.id=li.production_lot_id AND l.tenant_id=li.tenant_id "+
      "WHERE li.id=$1 FOR UPDATE OF li",
      [v.sourceLossIncidentId]
    );
    if(!loss.rows[0])throw new Error("Source loss incident not found in this workspace.");
    if(loss.rows[0].producer_id!==v.producerId)throw new Error("The loss incident does not belong to the selected producer.");
    const existingStreams=await client.query(
      "SELECT COALESCE(SUM(quantity),0)::numeric AS allocated_quantity FROM agri_material_streams "+
      "WHERE source_loss_incident_id=$1 AND tenant_id=$2",
      [v.sourceLossIncidentId,identity.tenantId]
    );
    validateLossRecoveryAllocation({
      streamQuantity:v.quantity,lossQuantity:loss.rows[0].quantity_lost,
      allocatedQuantity:existingStreams.rows[0].allocated_quantity,streamUnit:v.unit,lossUnit:loss.rows[0].unit,
      inventoryImpact:loss.rows[0].inventory_impact,disposition:loss.rows[0].disposition
    });
    if(sourceLotId&&sourceLotId!==loss.rows[0].production_lot_id)throw new Error("The selected production lot does not match the source loss incident.");
    sourceLotId=loss.rows[0].production_lot_id;
  }
  if(sourceLotId) {
    const lot=await client.query("SELECT id,producer_id FROM production_lots WHERE id=$1",[sourceLotId]);
    if(!lot.rows[0]||lot.rows[0].producer_id!==v.producerId)throw new Error("The source lot must belong to the selected producer in this workspace.");
  }
  if(v.sourceClass!=="producer_report"&&!admins.has(identity.role)) {
    throw new Error("Only an owner or administrator may attest operator, instrument or laboratory provenance.");
  }
  if(["laboratory","calibrated_instrument"].includes(v.sourceClass)&&!v.evidenceUrl) {
    throw new Error("Laboratory or calibrated-instrument measurements require an HTTPS evidence reference.");
  }
  const {rows}=await client.query(
    "INSERT INTO agri_material_streams(tenant_id,producer_id,production_lot_id,source_loss_incident_id,material_name,material_category,source_stage,quantity,available_quantity,unit,quality_class,safety_status,measurement_method,source_class,confidence_score,observed_at,moisture_pct,temperature_c,expires_at,generated_at,available_from,location_text,storage_requirements,evidence_url,notes,created_by,updated_by) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$26) RETURNING *",
    [identity.tenantId,v.producerId,sourceLotId,v.sourceLossIncidentId,v.materialName,v.materialCategory,v.sourceStage,
      v.quantity,v.availableQuantity,v.unit,v.qualityClass,v.safetyStatus,v.measurementMethod,v.sourceClass,v.confidenceScore,
      v.observedAt,v.moisturePct,v.temperatureC,v.expiresAt,v.generatedAt,v.availableFrom,v.locationText,
      v.storageRequirements,v.evidenceUrl,v.notes,identity.userId]
  );
  await audit(client,identity,"created","agri_material_stream",rows[0].id,{
    category:v.materialCategory,quantity:v.quantity,unit:v.unit,sourceLotId,sourceLossIncidentId:v.sourceLossIncidentId,
    measurementMethod:v.measurementMethod,sourceClass:v.sourceClass,observedAt:v.observedAt
  });
  return rows[0];
}
async function listStreams(client,query) {
  const status=query.get("status");
  const {rows}=await client.query(
    "SELECT s.*,p.display_name AS producer_name,l.commodity AS source_lot_commodity,"+
    "(SELECT count(*)::int FROM agri_recovery_assessments a WHERE a.tenant_id=s.tenant_id AND a.material_stream_id=s.id) AS assessment_count "+
    "FROM agri_material_streams s JOIN producers p ON p.id=s.producer_id AND p.tenant_id=s.tenant_id "+
    "LEFT JOIN production_lots l ON l.id=s.production_lot_id AND l.tenant_id=s.tenant_id "+
    "WHERE ($1::text IS NULL OR s.status=$1) ORDER BY s.observed_at DESC LIMIT 250",[status||null]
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
    [identity.tenantId,streamId,v.routeCode,v.suitabilityStatus,v.rationale,v.expectedOutputQuantity,v.outputUnit,
      v.grossValueMxn,v.processingCostMxn,v.packagingCostMxn,v.logisticsCostMxn,v.certificationCostMxn,v.otherCostMxn,
      v.costBasis,JSON.stringify(v.assumptions),v.evidenceUrl,identity.userId]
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
  const reviewedQualityClass=String(input.reviewedQualityClass||"");
  const allowedQuality=new Set(["unknown","food_grade_candidate","feed_grade_candidate","industrial_candidate","non_food","contaminated"]);
  if(!allowedQuality.has(reviewedQualityClass))throw new Error("A reviewer-assigned reviewedQualityClass is required.");
  const expectedQuality={approved_food:"food_grade_candidate",approved_feed:"feed_grade_candidate",approved_industrial:["industrial_candidate","non_food"]};
  if(status!=="rejected"&&!(Array.isArray(expectedQuality[status])?expectedQuality[status].includes(reviewedQualityClass):expectedQuality[status]===reviewedQualityClass)) {
    throw new Error("Reviewed quality class does not match the selected safety approval.");
  }
  const evidenceUrl=validateHttpsEvidence(input.evidenceUrl,"evidenceUrl");
  const existing=await client.query("SELECT id FROM agri_recovery_transformations WHERE material_stream_id=$1 LIMIT 1",[id]);
  if(existing.rows[0])throw new Error("Input safety cannot be changed after a recovery transformation has been recorded; create a new stream from the new material instead.");
  const {rows}=await client.query(
    "UPDATE agri_material_streams SET safety_status=$1,reviewed_quality_class=$2,safety_reviewed_by=$3,safety_reviewed_at=now(),safety_review_note=$4,evidence_url=$5,updated_by=$3,updated_at=now() WHERE id=$6 RETURNING *",
    [status,reviewedQualityClass,identity.userId,String(input.reviewNote||"").slice(0,1500),evidenceUrl,id]
  );
  if(!rows[0])return null;
  await audit(client,identity,"safety_review","agri_material_stream",id,{status,evidenceUrl,reviewNote:String(input.reviewNote||"").slice(0,1500)});
  return rows[0];
}
async function reviewAssessment(client,id,input,identity) {
  const status=String(input.status||"");
  if(!["approved","rejected"].includes(status))throw new Error("Review status must be approved or rejected.");
  if(input.evidenceConfirmed!==true)throw new Error("Reviewer must confirm the original evidence before approving or rejecting a route.");
  const {rows:found}=await client.query(
    "SELECT a.*,s.* FROM agri_recovery_assessments a "+
    "JOIN agri_material_streams s ON s.id=a.material_stream_id AND s.tenant_id=a.tenant_id "+
    "WHERE a.id=$1 FOR UPDATE OF a,s",[id]
  );
  const row=found[0];
  if(!row)return null;
  const transformation=await client.query("SELECT id FROM agri_recovery_transformations WHERE assessment_id=$1 LIMIT 1",[id]);
  if(transformation.rows[0])throw new Error("A recovery assessment cannot be changed after a transformation has been recorded.");
  if(status==="approved"&&!isRouteSafetyGateSatisfied(row.route_code,row)) {
    throw new Error("The stream does not have the required reviewed safety status for this recovery route.");
  }
  const evidenceUrl=validateHttpsEvidence(input.evidenceUrl,"evidenceUrl");
  const {rows}=await client.query(
    "UPDATE agri_recovery_assessments SET suitability_status=$1,reviewed_by=$2,reviewed_at=now(),review_note=$3,evidence_url=COALESCE($4,evidence_url) WHERE id=$5 RETURNING *",
    [status,identity.userId,String(input.reviewNote||"").slice(0,1500),evidenceUrl,id]
  );
  await audit(client,identity,"route_review","agri_recovery_assessment",id,{status,reviewNote:String(input.reviewNote||"").slice(0,1500)});
  return rows[0];
}
async function createTransformation(client,streamId,input,identity) {
  const stream=await getStream(client,streamId,{lock:true});
  if(!stream)throw new Error("Material stream not found.");
  const assessmentResult=await client.query(
    "SELECT * FROM agri_recovery_assessments WHERE id=$1 AND material_stream_id=$2 AND tenant_id=$3 FOR UPDATE",
    [input.assessmentId,streamId,identity.tenantId]
  );
  const assessment=assessmentResult.rows[0];
  const value=validateRecoveryTransformation(input,stream,assessment);
  const existing=await client.query("SELECT id FROM agri_recovery_transformations WHERE assessment_id=$1 LIMIT 1",[assessment.id]);
  if(existing.rows[0])throw new Error("This approved assessment has already been used for a transformation.");
  const sourceLot=stream.production_lot_id
    ? (await client.query("SELECT site_id FROM production_lots WHERE id=$1",[stream.production_lot_id])).rows[0]
    : null;
  const lot=await client.query(
    "INSERT INTO production_lots(tenant_id,producer_id,site_id,lot_code,production_kind,commodity,unit,actual_quantity,available_quantity,reserved_quantity,status,recovered_from_material_stream_id,notes) "+
    "VALUES($1,$2,$3,$4,'recovered_material',$5,$6,$7,0,0,'in_production',$8,$9) RETURNING *",
    [identity.tenantId,stream.producer_id,sourceLot?.site_id||null,value.lotCode,value.productName,value.unit,
      value.outputQuantity,stream.id,"Recovered from material stream "+stream.id+"; output safety review pending."]
  );
  const {rows}=await client.query(
    "INSERT INTO agri_recovery_transformations(tenant_id,material_stream_id,assessment_id,output_lot_id,input_quantity,added_inputs_quantity,output_quantity,residual_quantity,unit,process_code,process_description,processor_name,processed_at,evidence_url,created_by) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *",
    [identity.tenantId,streamId,assessment.id,lot.rows[0].id,value.inputQuantity,value.addedInputsQuantity,value.outputQuantity,
      value.residualQuantity,value.unit,value.processCode,value.processDescription,value.processorName,value.processedAt,value.evidenceUrl,identity.userId]
  );
  // PostgreSQL AFTER INSERT trigger atomically debits the source stream, creates the
  // pending output-quality control, writes traceability and audit events.
  // Never duplicate those effects in the API handler.
  await client.query(
    "UPDATE agri_recovery_assessments SET suitability_status='executed' WHERE id=$1 AND tenant_id=$2",
    [assessment.id,identity.tenantId]
  );
  return {transformation:rows[0],outputLot:lot.rows[0],productControlStatus:"pending_review",nextAction:"Independent product testing/review is required before inventory can be offered."};
}
async function reviewRecoveredProduct(client,lotId,input,identity) {
  const {rows:found}=await client.query(
    "SELECT c.*,t.assessment_id,a.route_code FROM agri_recovered_product_controls c "+
    "JOIN agri_recovery_transformations t ON t.id=c.transformation_id AND t.tenant_id=c.tenant_id "+
    "JOIN agri_recovery_assessments a ON a.id=t.assessment_id AND a.tenant_id=t.tenant_id "+
    "WHERE c.output_lot_id=$1 FOR UPDATE OF c,t",
    [lotId]
  );
  const control=found[0];
  if(!control)return null;
  if(control.review_status!=="pending_review") {
    throw new Error("The recovered-product review is immutable after its first decision; use a separate nonconformance/recall workflow for later issues.");
  }
  const value=validateRecoveredProductReview(input,control);
  const expectedUse=intendedUseForRoute(control.route_code);
  if(value.status==="approved"&&expectedUse!==control.intended_use)throw new Error("Output review intended use does not match the approved recovery route.");
  const {rows}=await client.query(
    "UPDATE agri_recovered_product_controls SET review_status=$1,quality_class=$2,evidence_url=$3,test_or_certificate_reference=$4,reviewed_by=$5,reviewed_at=now(),review_note=$6 "+
    "WHERE output_lot_id=$7 RETURNING *",
    [value.status,value.qualityClass,value.evidenceUrl,value.testOrCertificateReference,identity.userId,value.reviewNote,lotId]
  );
  if(value.status==="approved") {
    await client.query(
      "UPDATE production_lots SET status='ready',available_quantity=actual_quantity,updated_at=now() WHERE id=$1 AND production_kind='recovered_material'",
      [lotId]
    );
  } else {
    await client.query(
      "UPDATE production_lots SET status='closed',available_quantity=0,updated_at=now() WHERE id=$1 AND production_kind='recovered_material'",
      [lotId]
    );
  }
  await audit(client,identity,"recovered_product_review","production_lot",lotId,{
    reviewStatus:value.status,intendedUse:control.intended_use,evidenceUrl:value.evidenceUrl,
    testOrCertificateReference:value.testOrCertificateReference
  });
  return rows[0];
}
async function listAssessments(client) {
  const {rows}=await client.query(
    "SELECT a.*,s.material_name,s.material_category,s.quantity,s.available_quantity,s.unit,s.safety_status "+
    "FROM agri_recovery_assessments a JOIN agri_material_streams s ON s.id=a.material_stream_id AND s.tenant_id=a.tenant_id "+
    "ORDER BY a.created_at DESC LIMIT 300"
  );
  return rows;
}
async function listRecoveredProducts(client) {
  const {rows}=await client.query(
    "SELECT l.*,c.intended_use,c.review_status,c.evidence_url,c.test_or_certificate_reference,t.process_code,t.processed_at,s.material_name AS source_material "+
    "FROM production_lots l JOIN agri_recovered_product_controls c ON c.output_lot_id=l.id AND c.tenant_id=l.tenant_id "+
    "JOIN agri_recovery_transformations t ON t.id=c.transformation_id AND t.tenant_id=c.tenant_id "+
    "JOIN agri_material_streams s ON s.id=t.material_stream_id AND s.tenant_id=t.tenant_id "+
    "ORDER BY l.created_at DESC LIMIT 300"
  );
  return rows;
}
async function createBuyerLead(client,input,identity) {
  const companyName=String(input.companyName||"").trim();
  const countryCode=checkedCountryCode(input.countryCode);
  const countryName=String(input.countryName||"").trim();
  const sourceName=String(input.sourceName||"").trim();
  if(companyName.length<2||companyName.length>220)throw new Error("companyName must contain 2–220 characters.");
  if(countryName.length<2||countryName.length>100)throw new Error("countryName is required.");
  if(sourceName.length<2||sourceName.length>120)throw new Error("sourceName is required.");
  const sourceUrl=validateHttpsEvidence(input.sourceUrl,"sourceUrl");
  const websiteUrl=input.websiteUrl?validateHttpsEvidence(input.websiteUrl,"websiteUrl"):null;
  const hsCodes=checkedHsCodes(input.hsCodes);
  const commodities=Array.isArray(input.commodities)?input.commodities.map(x=>String(x).trim()).filter(Boolean).slice(0,30):[];
  const sourceType=String(input.sourceType||"company_website");
  if(!["public_registry","trade_association","company_website","trade_statistics_signal","licensed_directory","referral","other"].includes(sourceType))throw new Error("Unsupported sourceType.");
  const segment=leadSegment(input.buyerSegment);
  const sourceExternalId=String(input.sourceExternalId||"").trim().slice(0,180)||null;
  const sourceDataPeriod=String(input.sourceDataPeriod||"").trim().slice(0,80)||null;
  const sourcePublishedOn=String(input.sourcePublishedOn||"").trim()||null;
  if(sourcePublishedOn&&!/^\\d{4}-\\d{2}-\\d{2}$/.test(sourcePublishedOn))throw new Error("sourcePublishedOn must use YYYY-MM-DD.");
  if(sourcePublishedOn&&new Date(sourcePublishedOn+"T00:00:00Z").toISOString().slice(0,10)!==sourcePublishedOn)throw new Error("sourcePublishedOn is not a valid calendar date.");
  const sourceLicense=String(input.sourceLicense||"").trim().slice(0,180)||null;
  const denueClee=String(input.denueClee||"").trim().slice(0,80)||null;
  const publicPhone=String(input.publicPhone||"").trim().slice(0,80)||null;
  const publicEmail=String(input.publicEmail||"").trim().toLowerCase().slice(0,180)||null;
  const addressText=String(input.addressText||"").trim().slice(0,600)||null;
  const {rows}=await client.query(
    "INSERT INTO agri_buyer_sourcing_leads(tenant_id,company_name,country_code,country_name,region_name,city_name,buyer_segment,industry,commodities,hs_codes,website_url,source_type,source_name,source_url,source_external_id,source_data_period,source_published_on,source_license,denue_clee,public_phone,public_email,address_text,source_checked_at,next_review_at,verification_status,commercial_readiness,status,notes,created_by) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::text[],$10::text[],$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,now(),now()+interval '90 days','unverified','identity_only','identified',$23,$24) "+
    "ON CONFLICT (tenant_id,source_type,source_external_id) WHERE source_external_id IS NOT NULL DO NOTHING RETURNING *",
    [identity.tenantId,companyName,countryCode,countryName,String(input.regionName||"").trim()||null,
      String(input.cityName||"").trim()||null,segment,String(input.industry||"").trim().slice(0,160)||null,
      commodities,hsCodes,websiteUrl,sourceType,sourceName,sourceUrl,sourceExternalId,
      sourceDataPeriod,sourcePublishedOn,sourceLicense,denueClee,publicPhone,publicEmail,addressText,
      String(input.notes||"").trim().slice(0,2000)||null,identity.userId]
  );
  if(!rows[0]&&sourceExternalId) {
    const existing=await client.query(
      "SELECT * FROM agri_buyer_sourcing_leads WHERE tenant_id=$1 AND source_type=$2 AND source_external_id=$3",
      [identity.tenantId,sourceType,sourceExternalId]
    );
    if(existing.rows[0])return {...existing.rows[0],alreadyImported:true};
  }
  if(!rows[0])throw new Error("Buyer lead could not be saved.");
  await audit(client,identity,"created","agri_buyer_sourcing_lead",rows[0].id,{countryCode,segment,commodities,hsCodes,sourceName,sourceType,sourceExternalId});
  return rows[0];
}
async function listBuyerLeads(client,query) {
  const country=query.get("country");
  const status=query.get("status");
  const result=await client.query(
    "SELECT *,CASE WHEN next_review_at<now() AND status IN ('identified','researching','qualified') AND verification_status<>'rejected' "+
    "THEN 'stale' ELSE status END AS effective_status "+
    "FROM agri_buyer_sourcing_leads WHERE ($1::char(2) IS NULL OR country_code=$1) "+
    "AND ($2::text IS NULL OR CASE WHEN next_review_at<now() AND status IN ('identified','researching','qualified') AND verification_status<>'rejected' "+
    "THEN 'stale' ELSE status END=$2) ORDER BY updated_at DESC LIMIT 300",
    [country?checkedCountryCode(country):null,status||null]
  );
  return result.rows;
}
async function verifyBuyerLead(client,id,input,identity) {
  if(input.evidenceConfirmed!==true)throw new Error("Verify the company's legal identity against an independent source before approval.");
  const url=validateHttpsEvidence(input.evidenceUrl,"evidenceUrl");
  const {rows}=await client.query(
    "UPDATE agri_buyer_sourcing_leads SET verification_status='verified',status='researching',verification_evidence_url=$1,verified_by=$2,verified_at=now(),updated_at=now() "+
    "WHERE id=$3 RETURNING *",
    [url,identity.userId,id]
  );
  if(!rows[0])return null;
  await audit(client,identity,"buyer_lead_identity_verified","agri_buyer_sourcing_lead",id,{evidenceUrl:url});
  return rows[0];
}
async function updateBuyerLeadStatus(client,id,input,identity) {
  const next=String(input.status||"");
  const allowed=new Set(["researching","qualified","contacted","negotiating","onboarded","rejected","stale"]);
  if(!allowed.has(next))throw new Error("Unsupported buyer lead status.");
  const existing=await client.query("SELECT verification_status,commercial_readiness FROM agri_buyer_sourcing_leads WHERE id=$1 FOR UPDATE",[id]);
  if(!existing.rows[0])return null;
  if(["qualified","contacted","negotiating","onboarded"].includes(next)&&existing.rows[0].verification_status!=="verified") {
    throw new Error("Verify the buyer company's identity before progressing this lead.");
  }
  let commercialEvidenceUrl=null;
  if(next==="qualified") {
    if(input.evidenceConfirmed!==true)throw new Error("Commercial qualification requires reviewed evidence of procurement capability or a documented buyer requirement.");
    commercialEvidenceUrl=validateHttpsEvidence(input.commercialEvidenceUrl,"commercialEvidenceUrl");
  }
  if(["contacted","negotiating","onboarded"].includes(next)&&existing.rows[0].commercial_readiness!=="commercially_qualified") {
    throw new Error("Qualify the buyer's commercial procurement capacity before contacting or negotiating.");
  }
  const {rows}=await client.query(
    "UPDATE agri_buyer_sourcing_leads SET status=$1,commercial_readiness=CASE WHEN $1='qualified' THEN 'commercially_qualified' ELSE commercial_readiness END,"+
    "commercial_evidence_url=COALESCE($2,commercial_evidence_url),updated_at=now() WHERE id=$3 RETURNING *",
    [next,commercialEvidenceUrl,id]
  );
  await audit(client,identity,"buyer_lead_status","agri_buyer_sourcing_lead",id,{status:next,commercialEvidenceUrl});
  return rows[0];
}
async function convertBuyerLead(client,id,identity) {
  const {rows:found}=await client.query("SELECT * FROM agri_buyer_sourcing_leads WHERE id=$1 FOR UPDATE",[id]);
  const lead=found[0];
  if(!lead) return null;
  if(lead.converted_buyer_id)return {alreadyConverted:true,buyerId:lead.converted_buyer_id,lead};
  if(lead.verification_status!=="verified"||!lead.verification_evidence_url||
     lead.commercial_readiness!=="commercially_qualified"||!lead.commercial_evidence_url) {
    throw new Error("A lead must have separate, reviewed legal-identity and commercial-procurement evidence before it can become a buyer.");
  }
  const locality=lead.city_name||lead.region_name||lead.country_name;
  const buyerResult=await client.query(
    "INSERT INTO buyers(tenant_id,legal_name,display_name,buyer_type,email,phone,state,municipality,destination_notes,country_code,country_name,verification_status,verification_evidence_url,verified_by,verified_at,commercial_readiness,commercial_evidence_url) "+
    "VALUES($1,$2,$2,$3,$4,$5,$6,$7,$8,$9,$10,'verified',$11,$12,now(),'commercially_qualified',$13) RETURNING *",
    [identity.tenantId,lead.company_name,buyerTypeForSegment(lead.buyer_segment),lead.public_email||null,lead.public_phone||null,
      lead.region_name||lead.country_name,locality,[lead.address_text,lead.website_url,lead.source_url].filter(Boolean).join(" · "),
      lead.country_code,lead.country_name,lead.verification_evidence_url,identity.userId,lead.commercial_evidence_url]
  );
  const buyer=buyerResult.rows[0];
  const updated=await client.query(
    "UPDATE agri_buyer_sourcing_leads SET converted_buyer_id=$1,status='onboarded',updated_at=now() WHERE id=$2 RETURNING *",
    [buyer.id,id]
  );
  await audit(client,identity,"buyer_lead_converted","agri_buyer_sourcing_lead",id,{buyerId:buyer.id,countryCode:buyer.country_code});
  return {buyer,lead:updated.rows[0]};
}

export async function handleValueRecoveryApi({method,path,url,client,identity,readBody,req,send,res}) {
  if(path==="/api/v1/buyer-sourcing/denue/search"&&method==="GET") {
    if(!requireRole(identity,writers,send,res))return true;
    if(!process.env.DENUE_API_TOKEN)return fail(send,res,503,"DENUE_API_TOKEN is not configured. Add the INEGI-issued token as a secret; it is never stored in Git."),true;
    const result=await searchDenueWithCache(client,{
      condition:url.searchParams.get("condition"),
      stateCode:url.searchParams.get("stateCode")||"22",
      from:url.searchParams.get("from")||"1",
      to:url.searchParams.get("to")||"50"
    },process.env.DENUE_API_TOKEN);
    return send(res,200,result);
  }
  if(path==="/api/v1/buyer-sourcing/denue/import"&&method==="POST") {
    if(!requireRole(identity,writers,send,res))return true;
    if(!process.env.DENUE_API_TOKEN)return fail(send,res,503,"DENUE_API_TOKEN is not configured."),true;
    const input=await readBody(req);
    const record=await fetchDenueEstablishment(input.establishmentId,{token:process.env.DENUE_API_TOKEN});
    const lead=await createBuyerLead(client,{
      companyName:record.companyName,
      countryCode:"MX",countryName:"México",
      regionName:record.regionName,cityName:record.cityName,
      buyerSegment:"other",industry:record.industry,
      commodities:[],hsCodes:[],websiteUrl:record.websiteUrl,
      sourceType:"public_registry",sourceName:"INEGI DENUE",
      sourceUrl:record.sourceUrl,sourceExternalId:record.sourceExternalId,
      denueClee:record.denueClee,publicPhone:record.publicPhone,publicEmail:record.publicEmail,
      addressText:record.addressText,
      notes:[record.caveat,"Nombre del establecimiento: "+record.establishmentName,
        "Giro DENUE: "+(record.industry||"No disponible"),
        "Estrato de personal: "+(record.employeeBand||"No disponible"),
        "Ubicación DENUE: "+(record.locationText||"No disponible"),
        record.listedWebsite?"Sitio listado: "+record.listedWebsite:null].filter(Boolean).join("\n")
    },identity);
    return send(res,lead.alreadyImported?200:201,{lead,alreadyImported:Boolean(lead.alreadyImported),commercialStatus:"identity_only",nextStep:"Verificar la identidad legal y comprobar capacidad de compra por separado."});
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
    return send(res,200,{assessments:await listAssessments(client)});
  }
  const assessmentReview=path.match(/^\/api\/v1\/value-recovery\/assessments\/([0-9a-f-]+)\/review$/);
  if(assessmentReview&&method==="PATCH") {
    if(!requireRole(identity,admins,send,res))return true;
    if(!uuid.test(assessmentReview[1]))return fail(send,res,400,"Invalid assessment ID."),true;
    const result=await reviewAssessment(client,assessmentReview[1],await readBody(req),identity);
    if(!result)return fail(send,res,404,"Recovery assessment not found."),true;
    return send(res,200,{assessment:result});
  }
  const transformation=path.match(/^\/api\/v1\/value-recovery\/material-streams\/([0-9a-f-]+)\/transformations$/);
  if(transformation&&method==="POST") {
    if(!requireRole(identity,writers,send,res))return true;
    if(!uuid.test(transformation[1]))return fail(send,res,400,"Invalid material stream ID."),true;
    const result=await createTransformation(client,transformation[1],await readBody(req),identity);
    return send(res,201,result);
  }
  if(path==="/api/v1/value-recovery/recovered-products"&&method==="GET") {
    return send(res,200,{products:await listRecoveredProducts(client)});
  }
  const productReview=path.match(/^\/api\/v1\/value-recovery\/recovered-products\/([0-9a-f-]+)\/safety-review$/);
  if(productReview&&method==="PATCH") {
    if(!requireRole(identity,admins,send,res))return true;
    if(!uuid.test(productReview[1]))return fail(send,res,400,"Invalid recovered product lot ID."),true;
    const result=await reviewRecoveredProduct(client,productReview[1],await readBody(req),identity);
    if(!result)return fail(send,res,404,"Recovered product not found."),true;
    return send(res,200,{productControl:result,availableForOffer:result.review_status==="approved"});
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
    if(!uuid.test(leadStatus[1]))return fail(send,res,400,"Invalid buyer lead ID."),true;
    const input=await readBody(req);
    if(input.status==="qualified") {
      if(!requireRole(identity,admins,send,res))return true;
    } else if(!requireRole(identity,writers,send,res))return true;
    const lead=await updateBuyerLeadStatus(client,leadStatus[1],input,identity);
    if(!lead)return fail(send,res,404,"Buyer lead not found."),true;
    return send(res,200,{lead});
  }
  const leadConvert=path.match(/^\/api\/v1\/buyer-sourcing\/leads\/([0-9a-f-]+)\/convert$/);
  if(leadConvert&&method==="POST") {
    if(!requireRole(identity,admins,send,res))return true;
    if(!uuid.test(leadConvert[1]))return fail(send,res,400,"Invalid buyer lead ID."),true;
    const result=await convertBuyerLead(client,leadConvert[1],identity);
    if(!result)return fail(send,res,404,"Buyer lead not found."),true;
    return send(res,result.alreadyConverted?200:201,result);
  }
  return false;
}
