import { getPool } from "../db.mjs";
import { requestIdentity, issueAccessToken, verifyBootstrapSecret, verifyPassword } from "../saas/auth.mjs";
import { withTenant } from "../saas/context.mjs";
import {
  bootstrapTenant, registerTenant, loginUser, createTenantMember, dashboard,
  listProducers, createProducer, createProductionSite, listLots, createLot, assessLot,
  listBuyers, createBuyer, createRequirement, getMatches,
  createOffer, listOffers, createShipment, listShipments,
  recordShipmentEvent, createMarketObservation, listMarketObservations, listTraceability
} from "./repository.mjs";
import { createOrder, transitionOrder } from "./orders.mjs";
import { assessShipmentEvent } from "./domain.mjs";
import { fetchConfiguredInegi } from "./inegi.mjs";
import { handleMarketplaceApi } from "./marketplace-http.mjs";
import { handleAccountingConnectorApi } from "./accounting-http.mjs";
import { handleNetworkApi } from "./network-http.mjs";
import { handleAgriOperationsApi } from "./operations-http.mjs";
import { handlePredictiveApi } from "./predictive/http.mjs";
import { listOfficialProductionStatistics } from "./operations-repository.mjs";
import { handleValueRecoveryApi } from "./value-recovery-http.mjs";
import { getCachedImportDemandSignal, validateTradeSignalQuery } from "./trade-intelligence.mjs";

const sourceRegistry = [
  { code:"SIAP_AGRICULTURE_CLOSE", label:"SIAP — Cierre agrícola anual", publisher:"Secretaría de Agricultura / SIAP", class:"official_statistical", url:"https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php", cadence:"annual", caveat:"Historical production, area, yield, PMR and value. Not live farm inventory." },
  { code:"SIAP_LIVESTOCK_CLOSE", label:"SIAP — Cierre pecuario anual", publisher:"Secretaría de Agricultura / SIAP", class:"official_statistical", url:"https://nube.agricultura.gob.mx/cierre_pecuario/", cadence:"annual", caveat:"Annual output and price/weight statistics. Not an individual farm inventory." },
  { code:"SNIIM_WHOLESALE_REFERENCE", label:"SNIIM — Wholesale market references", publisher:"Secretaría de Economía / SNIIM", class:"public_reference", url:"https://www.economia-sniim.gob.mx/analisis/Precios.asp", cadence:"daily_or_periodic", caveat:"Wholesale reference prices, not official producer prices or forecasts." },
  { code:"INEGI_INPC", label:"INEGI — INPC and components", publisher:"INEGI", class:"official_statistical", url:"https://www.inegi.org.mx/temas/inpc/", cadence:"monthly_and_biweekly", caveat:"Consumer-price context, not a farmgate quote." },
  { code:"NASA_POWER_DAILY", label:"NASA POWER — Daily agroclimate", publisher:"NASA / POWER", class:"open_scientific_data", url:"https://power.larc.nasa.gov/docs/services/api/temporal/daily/", cadence:"daily_with_processing_lag", caveat:"Regional gridded/reanalysis variables; not parcel-level sensor observations." },
  { code:"PRODUCER_QUOTE", label:"Producer commercial quote", publisher:"Producer / verified operator", class:"producer_quote", url:null, cadence:"per_quote", caveat:"Requires evidence, observation date, unit, quantity and validity window." },
  { code:"BUYER_QUOTE", label:"Buyer demand / target quote", publisher:"Buyer / verified operator", class:"buyer_quote", url:null, cadence:"per_quote", caveat:"Requires verified buyer, quantity, unit, destination and delivery window." },
  { code:"INEGI_DENUE_DIRECTORY", label:"INEGI — DENUE establishment directory", publisher:"INEGI", class:"public_business_directory", url:"https://www.inegi.org.mx/servicios/api_denue.html", cadence:"live_api_with_registered_token", caveat:"Identifies establishments and economic activity, not verified buyers or procurement demand. Save as a prospect; independently verify identity and purchasing capacity." },
  { code:"ISED_CANADIAN_IMPORTERS_2024", label:"ISED — Canadian Importers Database (2024)", publisher:"Innovation, Science and Economic Development Canada / CBSA", class:"public_business_directory", url:"https://open.canada.ca/data/en/dataset/e5eae1d4-687c-4db2-9273-a8d2d711144c", cadence:"annual_historical_dataset", caveat:"2024 customs-derived major importer lists by HS6/HS10/country/city. Includes customs brokers and clients; not a buyer commitment or proof of direct procurement. Preserve HS leading zeros and source vintage." }
];
const writeRoles = new Set(["owner","admin","operator"]);
const adminRoles = new Set(["owner","admin"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const invalid = message => ({ error:message });

function sendAuthError(send,res) { return send(res,401,invalid("Valid tenant access token required.")); }
function requireRole(identity,roles,send,res) {
  if (!roles.has(identity.role)) { send(res,403,invalid("Insufficient tenant role.")); return false; }
  return true;
}
function setSessionCookie(res,token) {
  const parts=["nodaltra_access="+token,"HttpOnly","SameSite=Strict","Path=/api/v1","Max-Age=43200"];
  if(process.env.NODE_ENV==="production")parts.push("Secure");
  res.setHeader("Set-Cookie",parts.join("; "));
}
function clearSessionCookie(res) {
  const parts=["nodaltra_access=","HttpOnly","SameSite=Strict","Path=/api/v1","Max-Age=0","Expires=Thu, 01 Jan 1970 00:00:00 GMT"];
  if(process.env.NODE_ENV==="production")parts.push("Secure");
  res.setHeader("Set-Cookie",parts.join("; "));
}
function requestOriginAllowed(req) {
  const origin=req.headers.origin;
  if(origin) {
    try { return new URL(origin).host===String(req.headers.host||""); }
    catch { return false; }
  }
  const hasCookie=String(req.headers.cookie||"").split(";").some(x=>x.trim().startsWith("nodaltra_access="));
  return !hasCookie;
}

function getSource(code) {
  return sourceRegistry.find(source=>source.code===code) || null;
}
function acceptedSourceUrl(source,url) {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (source.code.startsWith("SIAP_")) return host==="nube.agricultura.gob.mx" || host==="www.gob.mx";
    if (source.code.startsWith("SNIIM_")) return host==="www.economia-sniim.gob.mx" || host==="economia-sniim.gob.mx";
    if (source.code.startsWith("INEGI_")) return host==="www.inegi.org.mx" || host==="inegi.org.mx";
    return /^https?:$/.test(new URL(url).protocol);
  } catch { return false; }
}

export async function handleAgriApi({req,res,url,readBody,send}) {
  if (!url.pathname.startsWith("/api/v1/")) return false;
  const method = req.method || "GET";
  const path = url.pathname;

  if (method==="POST" && path==="/api/v1/auth/logout") {
    if (!requestOriginAllowed(req)) return send(res,403,invalid("Cross-origin logout rejected."));
    clearSessionCookie(res);
    return send(res,200,{loggedOut:true});
  }

  if (method==="GET" && path==="/api/v1/platform/setup") {
    const {rows}=await getPool().query("SELECT EXISTS(SELECT 1 FROM saas_tenants) AS has_tenants");
    return send(res,200,{initialBootstrapAvailable:!rows[0].has_tenants,tenantRegistrationEnabled:Boolean(process.env.SAAS_TENANT_REGISTRATION_SECRET)});
  }

  if (method==="POST" && path==="/api/v1/tenants/register") {
    if (!requestOriginAllowed(req)) return send(res,403,invalid("Cross-origin authentication request rejected."));
    const input=await readBody(req);
    const secret=input.registrationSecret || req.headers["x-tenant-registration-secret"];
    if (!verifyBootstrapSecret(secret,process.env.SAAS_TENANT_REGISTRATION_SECRET)) return send(res,403,invalid("Tenant registration is disabled or credentials are invalid."));
    const created=await registerTenant(input,getPool(),verifyPassword);
    const accessToken=issueAccessToken(created,process.env.SAAS_JWT_SECRET);
    setSessionCookie(res,accessToken);
    return send(res,201,{authenticated:true,tokenType:"HttpOnlyCookie",expiresIn:43200,user:created.user,tenant:created.tenant,role:created.role});
  }

  if (method==="GET" && path==="/api/v1/data-sources") {
    return send(res,200,{sources:sourceRegistry.map(source=>source.code==="INEGI_DENUE_DIRECTORY"?{...source,status:process.env.DENUE_API_TOKEN?"configured":"not_configured"}:source)});
  }

  if (method==="POST" && path==="/api/v1/auth/bootstrap") {
    if (!requestOriginAllowed(req)) return send(res,403,invalid("Cross-origin authentication request rejected."));
    const input=await readBody(req);
    const secret=input.bootstrapSecret || req.headers["x-bootstrap-secret"];
    if (!verifyBootstrapSecret(secret,process.env.SAAS_BOOTSTRAP_SECRET)) return send(res,403,invalid("Invalid bootstrap credentials."));
    const created=await bootstrapTenant(input,getPool());
    const accessToken=issueAccessToken(created,process.env.SAAS_JWT_SECRET);
    setSessionCookie(res,accessToken);
    return send(res,201,{authenticated:true,tokenType:"HttpOnlyCookie",expiresIn:43200,user:created.user,tenant:created.tenant,role:created.role});
  }

  if (method==="POST" && path==="/api/v1/auth/login") {
    if (!requestOriginAllowed(req)) return send(res,403,invalid("Cross-origin authentication request rejected."));
    const input=await readBody(req);
    const login=await loginUser(input,input.password,getPool(),verifyPassword);
    if (!login) return send(res,401,invalid("Email, password or tenant slug is invalid."));
    const accessToken=issueAccessToken(login,process.env.SAAS_JWT_SECRET);
    setSessionCookie(res,accessToken);
    return send(res,200,{authenticated:true,tokenType:"HttpOnlyCookie",expiresIn:43200,user:login.user,tenant:login.tenant,role:login.role});
  }

  const identity=requestIdentity(req,process.env.SAAS_JWT_SECRET);
  if (!identity) return sendAuthError(send,res);
  if (!["GET","HEAD","OPTIONS"].includes(method) && !requestOriginAllowed(req)) {
    return send(res,403,invalid("Cross-origin mutation rejected."));
  }

  // Public country-level trade data is not tenant data. Validate membership, then query/cache
  // outside the tenant transaction so a slow external provider never holds a tenant DB transaction.
  if (method==="GET" && path==="/api/v1/trade-intelligence/import-demand") {
    const client=getPool();
    const membership=await client.query(
      "SELECT m.role,t.status FROM saas_memberships m JOIN saas_tenants t ON t.id=m.tenant_id WHERE m.tenant_id=$1 AND m.user_id=$2",
      [identity.tenantId,identity.userId]
    );
    if (!membership.rows[0] || membership.rows[0].status!=="active") return sendAuthError(send,res);
    identity.role=membership.rows[0].role;
    const query={
      country:url.searchParams.get("country"),
      hsCode:url.searchParams.get("hsCode"),
      year:url.searchParams.get("year")
    };
    try {
      validateTradeSignalQuery(query);
    } catch(error) {
      return send(res,400,invalid(error.message));
    }
    try {
      return send(res,200,{signal:await getCachedImportDemandSignal(client,query)});
    } catch(error) {
      return send(res,503,invalid("UN Comtrade is temporarily unavailable and no valid cached observation exists. Retry later."));
    }
  }

  return withTenant(identity,async client=>{
    const membership=await client.query(
      "SELECT m.role,t.status FROM saas_memberships m JOIN saas_tenants t ON t.id=m.tenant_id WHERE m.tenant_id=$1 AND m.user_id=$2",
      [identity.tenantId,identity.userId]
    );
    if (!membership.rows[0] || membership.rows[0].status!=="active") return sendAuthError(send,res);
    identity.role=membership.rows[0].role;

    const marketplaceHandled=await handleMarketplaceApi({method,path,url,client,identity,readBody,req,send,res});
    if (marketplaceHandled || res.writableEnded) return;
    const accountingHandled=await handleAccountingConnectorApi({method,path,client,identity,readBody,req,res});
    if (accountingHandled || res.writableEnded) return;
    const networkHandled=await handleNetworkApi({method,path,url,client,identity,readBody,send,res,req});
    if (networkHandled || res.writableEnded) return;
    const predictiveHandled=await handlePredictiveApi({method,path,url,client,identity,readBody,send,res,req});
    if (predictiveHandled || res.writableEnded) return;
    const valueRecoveryHandled=await handleValueRecoveryApi({method,path,url,client,identity,readBody,req,send,res});
    if (valueRecoveryHandled || res.writableEnded) return;
    const operationsHandled=await handleAgriOperationsApi({method,path,client,identity,readBody,req,send,res});
    if (operationsHandled || res.writableEnded) return;

    if (method==="GET" && path==="/api/v1/auth/me") {
      const { rows }=await client.query(
        "SELECT u.id,u.email,u.display_name,t.id AS tenant_id,t.slug,t.name AS tenant_name,m.role " +
        "FROM saas_users u JOIN saas_memberships m ON m.user_id=u.id JOIN saas_tenants t ON t.id=m.tenant_id " +
        "WHERE u.id=$1 AND t.id=$2",[identity.userId,identity.tenantId]
      );
      return send(res,200,{user:{id:rows[0].id,email:rows[0].email,displayName:rows[0].display_name},tenant:{id:rows[0].tenant_id,slug:rows[0].slug,name:rows[0].tenant_name},role:rows[0].role});
    }

    if (method==="POST" && path==="/api/v1/auth/members") {
      if (!requireRole(identity,adminRoles,send,res)) return;
      const input=await readBody(req);
      const created=await createTenantMember(client,{...input,tenantId:identity.tenantId});
      return send(res,201,created);
    }

    if (method==="GET" && path==="/api/v1/dashboard") {
      return send(res,200,{dashboard:await dashboard(client)});
    }


    if (method==="GET" && path==="/api/v1/sites") {
      const {rows}=await client.query(
        "SELECT s.*,p.display_name AS producer_name FROM production_sites s JOIN producers p ON p.id=s.producer_id AND p.tenant_id=s.tenant_id ORDER BY s.created_at DESC LIMIT 300"
      );
      return send(res,200,{sites:rows});
    }
    if (method==="GET" && path==="/api/v1/field-seasons") {
      const {rows}=await client.query(
        "SELECT fs.*,p.display_name AS producer_name,ps.name AS site_name FROM field_seasons fs "+
        "JOIN producers p ON p.id=fs.producer_id AND p.tenant_id=fs.tenant_id "+
        "JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id ORDER BY fs.created_at DESC LIMIT 300"
      );
      return send(res,200,{seasons:rows});
    }
    if (method==="GET" && path==="/api/v1/buyer-requirements") {
      const {rows}=await client.query(
        "SELECT r.*,b.display_name AS buyer_name FROM buyer_requirements r "+
        "JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id ORDER BY r.created_at DESC LIMIT 300"
      );
      return send(res,200,{requirements:rows});
    }
    if (method==="GET" && path==="/api/v1/orders") {
      const {rows}=await client.query(
        "SELECT o.*,b.display_name AS buyer_name,l.commodity,l.unit,p.display_name AS producer_name "+
        "FROM orders o JOIN buyers b ON b.id=o.buyer_id AND b.tenant_id=o.tenant_id "+
        "JOIN offers f ON f.id=o.offer_id AND f.tenant_id=o.tenant_id "+
        "JOIN production_lots l ON l.id=f.production_lot_id AND l.tenant_id=f.tenant_id "+
        "JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id "+
        "ORDER BY o.created_at DESC LIMIT 300"
      );
      return send(res,200,{orders:rows});
    }
    if (method==="GET" && path==="/api/v1/animals") {
      const {rows}=await client.query(
        "SELECT a.*,p.display_name AS producer_name,l.commodity AS lot_commodity FROM livestock_animals a "+
        "JOIN producers p ON p.id=a.producer_id AND p.tenant_id=a.tenant_id "+
        "LEFT JOIN production_lots l ON l.id=a.production_lot_id AND l.tenant_id=a.tenant_id "+
        "ORDER BY a.created_at DESC LIMIT 500"
      );
      return send(res,200,{animals:rows});
    }
    if (method==="GET" && path==="/api/v1/settlements") {
      const {rows}=await client.query(
        "SELECT s.*,o.status AS order_status,b.display_name AS buyer_name,"+
        "COALESCE((SELECT SUM(p.amount_mxn) FROM settlement_payments p WHERE p.settlement_id=s.id AND p.status='confirmed'),0)::numeric AS paid_amount_mxn "+
        "FROM commercial_settlements s JOIN orders o ON o.id=s.order_id AND o.tenant_id=s.tenant_id "+
        "JOIN buyers b ON b.id=o.buyer_id AND b.tenant_id=o.tenant_id "+
        "ORDER BY s.created_at DESC LIMIT 300"
      );
      return send(res,200,{settlements:rows});
    }
    if (method==="GET" && path==="/api/v1/carriers") {
      const {rows}=await client.query("SELECT * FROM carrier_profiles ORDER BY created_at DESC LIMIT 300");
      return send(res,200,{carriers:rows});
    }
    if (method==="GET" && path==="/api/v1/freight-quotes") {
      const {rows}=await client.query("SELECT * FROM freight_quotes ORDER BY created_at DESC LIMIT 300");
      return send(res,200,{quotes:rows});
    }
    if (method==="GET" && path==="/api/v1/regulatory-documents") {
      const {rows}=await client.query("SELECT * FROM regulatory_documents ORDER BY created_at DESC LIMIT 300");
      return send(res,200,{documents:rows});
    }

    if (method==="GET" && path==="/api/v1/producers") {
      return send(res,200,{producers:await listProducers(client)});
    }
    if (method==="POST" && path==="/api/v1/producers") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      const producer=await createProducer(client,await readBody(req));
      return send(res,201,{producer});
    }
    const producerVerify=path.match(/^\/api\/v1\/producers\/([0-9a-f-]+)\/verify$/);
    if (method==="POST" && producerVerify) {
      if (!requireRole(identity,adminRoles,send,res)) return;
      if (!uuid.test(producerVerify[1])) return send(res,400,invalid("Invalid producer ID."));
      const input=await readBody(req);
      if (!input.evidenceConfirmed || !input.evidenceUrl || !/^https:\/\//i.test(input.evidenceUrl)) return send(res,400,invalid("Admin must confirm original producer evidence and provide its URL."));
      const updated=await client.query(
        "UPDATE producers SET verification_status='verified',verification_evidence_url=$2,verified_by=$3,verified_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
        [producerVerify[1],String(input.evidenceUrl).slice(0,1000),identity.userId]
      );
      if (!updated.rows[0]) return send(res,404,invalid("Producer not found."));
      return send(res,200,{producer:updated.rows[0]});
    }

    if (method==="POST" && path==="/api/v1/production-sites") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      const site=await createProductionSite(client,await readBody(req),identity.tenantId,identity.userId);
      return send(res,201,{site});
    }

    if (method==="GET" && path==="/api/v1/lots") {
      return send(res,200,{lots:await listLots(client)});
    }
    if (method==="POST" && path==="/api/v1/lots") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      const lot=await createLot(client,await readBody(req),identity.tenantId,identity.userId);
      return send(res,201,{lot});
    }
    const riskMatch=path.match(/^\/api\/v1\/lots\/([0-9a-f-]+)\/risk$/);
    if (method==="POST" && riskMatch) {
      if (!requireRole(identity,writeRoles,send,res)) return;
      if (!uuid.test(riskMatch[1])) return send(res,400,invalid("Invalid lot ID."));
      const result=await assessLot(client,riskMatch[1],await readBody(req),identity.tenantId,identity.userId);
      if (!result) return send(res,404,invalid("Production lot not found."));
      return send(res,200,result);
    }
    const traceMatch=path.match(/^\/api\/v1\/lots\/([0-9a-f-]+)\/trace$/);
    if (method==="GET" && traceMatch) {
      if (!uuid.test(traceMatch[1])) return send(res,400,invalid("Invalid lot ID."));
      return send(res,200,{events:await listTraceability(client,traceMatch[1])});
    }
    const updateLot=path.match(/^\/api\/v1\/lots\/([0-9a-f-]+)\/production-update$/);
    if (method==="POST" && updateLot) {
      if (!requireRole(identity,writeRoles,send,res)) return;
      if (!uuid.test(updateLot[1])) return send(res,400,invalid("Invalid lot ID."));
      const input=await readBody(req);
      const actual=Number(input.actualQuantity);
      const available=Number(input.availableQuantity);
      if (!Number.isFinite(actual)||actual<0||!Number.isFinite(available)||available<0) return send(res,400,invalid("actualQuantity and availableQuantity must be non-negative numbers."));
      const allowedStatuses=["planned","in_production","ready","harvested","stored","partially_reserved","sold","lost","closed"];
      if (input.status && !allowedStatuses.includes(input.status)) return send(res,400,invalid("Unsupported production lot status."));
      const result=await client.query(
        "UPDATE production_lots SET actual_quantity=$1,available_quantity=$2,status=COALESCE($3,status),updated_at=now() WHERE id=$4 AND reserved_quantity<=$2 RETURNING *",
        [actual,available,input.status || null,updateLot[1]]
      );
      if (!result.rows[0]) return send(res,409,invalid("Lot not found or available quantity is below reserved quantity."));
      await client.query(
        "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'production_update',$3::jsonb,$4)",
        [identity.tenantId,updateLot[1],JSON.stringify({actualQuantity:actual,availableQuantity:available,status:input.status || null}),identity.userId]
      );
      return send(res,200,{lot:result.rows[0]});
    }

    if (method==="GET" && path==="/api/v1/buyers") {
      return send(res,200,{buyers:await listBuyers(client)});
    }
    if (method==="POST" && path==="/api/v1/buyers") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      return send(res,201,{buyer:await createBuyer(client,await readBody(req))});
    }
    const buyerVerify=path.match(/^\/api\/v1\/buyers\/([0-9a-f-]+)\/verify$/);
    if (method==="POST" && buyerVerify) {
      if (!requireRole(identity,adminRoles,send,res)) return;
      if (!uuid.test(buyerVerify[1])) return send(res,400,invalid("Invalid buyer ID."));
      const input=await readBody(req);
      if (!input.evidenceConfirmed || !input.evidenceUrl || !/^https:\/\//i.test(input.evidenceUrl)) return send(res,400,invalid("Admin must confirm original buyer evidence and provide its URL."));
      const updated=await client.query(
        "UPDATE buyers SET verification_status='verified',verification_evidence_url=$2,verified_by=$3,verified_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
        [buyerVerify[1],String(input.evidenceUrl).slice(0,1000),identity.userId]
      );
      if (!updated.rows[0]) return send(res,404,invalid("Buyer not found."));
      return send(res,200,{buyer:updated.rows[0]});
    }
    if (method==="POST" && path==="/api/v1/demand") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      const input=await readBody(req);
      const result=await createRequirement(client,input,identity.tenantId);
      return send(res,201,{requirement:result});
    }
    if (method==="GET" && path==="/api/v1/matches") {
      return send(res,200,{matches:await getMatches(client)});
    }

    if (method==="GET" && path==="/api/v1/offers") {
      return send(res,200,{offers:await listOffers(client)});
    }
    if (method==="POST" && path==="/api/v1/offers") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      const result=await createOffer(client,await readBody(req),identity.tenantId);
      return send(res,201,{offer:result});
    }
    if (method==="POST" && path==="/api/v1/orders") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      return send(res,201,{order:await createOrder(client,await readBody(req),identity.tenantId)});
    }
    const orderTransition=path.match(/^\/api\/v1\/orders\/([0-9a-f-]+)$/);
    if (method==="PATCH" && orderTransition) {
      if (!requireRole(identity,writeRoles,send,res)) return;
      if (!uuid.test(orderTransition[1])) return send(res,400,invalid("Invalid order ID."));
      const input=await readBody(req);
      const order=await transitionOrder(client,orderTransition[1],input.status,identity.tenantId,identity.userId);
      if (!order) return send(res,404,invalid("Order not found."));
      return send(res,200,{order});
    }

    if (method==="GET" && path==="/api/v1/shipments") {
      return send(res,200,{shipments:await listShipments(client)});
    }
    if (method==="POST" && path==="/api/v1/shipments") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      return send(res,201,{shipment:await createShipment(client,await readBody(req),identity.tenantId)});
    }
    const shipmentEvent=path.match(/^\/api\/v1\/shipments\/([0-9a-f-]+)\/events$/);
    if (method==="POST" && shipmentEvent) {
      if (!requireRole(identity,writeRoles,send,res)) return;
      if (!uuid.test(shipmentEvent[1])) return send(res,400,invalid("Invalid shipment ID."));
      const input=await readBody(req);
      const shipment=await client.query("SELECT * FROM shipments WHERE id=$1",[shipmentEvent[1]]);
      if (!shipment.rows[0]) return send(res,404,invalid("Shipment not found."));
      const evaluation=assessShipmentEvent({
        eventType:input.eventType,temperatureC:input.temperatureC,
        minTemperatureC:shipment.rows[0].min_temperature_c,
        maxTemperatureC:shipment.rows[0].max_temperature_c,
        coldChainRequired:shipment.rows[0].cold_chain_required
      });
      const result=await recordShipmentEvent(client,shipmentEvent[1],input,identity.tenantId,identity.userId,evaluation);
      return send(res,201,result);
    }

    if (method==="GET" && path==="/api/v1/market-observations") {
      return send(res,200,{observations:await listMarketObservations(client,{commodity:url.searchParams.get("commodity") || undefined,limit:url.searchParams.get("limit") || 100})});
    }
    if (method==="POST" && path==="/api/v1/market-observations") {
      if (!requireRole(identity,writeRoles,send,res)) return;
      const input=await readBody(req);
      const source=getSource(input.sourceCode);
      if (!source) return send(res,400,invalid("Unknown sourceCode. Use the published source registry."));
      if (input.sourceClass && input.sourceClass!==source.class) return send(res,400,invalid("sourceClass does not match the source registry."));
      if (source.url && !acceptedSourceUrl(source,input.sourceUrl)) return send(res,400,invalid("Evidence URL host does not match the selected source."));
      if (!source.url && !input.sourceUrl) return send(res,400,invalid("Evidence URL or document reference is required."));
      const result=await createMarketObservation(client,{...input,sourceClass:source.class},identity.tenantId);
      return send(res,201,{observation:result,sourceCaveat:source.caveat});
    }

    if (method==="GET" && path==="/api/v1/market-intelligence/official-production") {
      const statistics=await listOfficialProductionStatistics(client,{
        sourceCode:url.searchParams.get("sourceCode")||undefined,
        commodity:url.searchParams.get("commodity")||undefined,
        year:url.searchParams.get("year")||undefined,
        municipality:url.searchParams.get("municipality")||undefined,
        limit:url.searchParams.get("limit")||100
      });
      return send(res,200,{statistics,scope:"shared_official_reference_data",sources:["SIAP_AGRICULTURA","SIAP_PECUARIO","SIACON"]});
    }

    if (method==="GET" && path==="/api/v1/market-intelligence") {
      const [indicators,observations,officialProduction]=await Promise.all([
        client.query("SELECT * FROM economic_indicators ORDER BY period DESC LIMIT 100"),
        client.query("SELECT * FROM market_observations ORDER BY observed_on DESC LIMIT 100"),
        client.query("SELECT * FROM official_production_statistics ORDER BY reference_year DESC,commodity_name LIMIT 100")
      ]);
      return send(res,200,{indicators:indicators.rows,observations:observations.rows,officialProduction:officialProduction.rows,sources:sourceRegistry});
    }
    if (method==="GET" && path==="/api/v1/market-intelligence/inegi") {
      if (!requireRole(identity,adminRoles,send,res)) return;
      return send(res,200,{indicators:await fetchConfiguredInegi()});
    }
    if (method==="POST" && path==="/api/v1/market-intelligence/inegi/import") {
      if (!requireRole(identity,adminRoles,send,res)) return;
      const indicators=await fetchConfiguredInegi();
      const imported=[];
      for (const item of indicators) {
        if (item.status!=="connected") continue;
        const {series}=item;
        const result=await client.query(
          "INSERT INTO economic_indicators(tenant_id,source_code,source_url,indicator_code,indicator_name,period,geography,value,unit,published_at) " +
          "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL) " +
          "ON CONFLICT(source_code,indicator_code,period,geography) DO UPDATE SET value=EXCLUDED.value,unit=EXCLUDED.unit,imported_at=now() RETURNING *",
          [null,item.code,item.sourceUrl,item.indicatorId,item.label,series.period,series.geography,series.value,series.unit]
        );
        imported.push(result.rows[0]);
      }
      return send(res,200,{importedCount:imported.length,indicators:imported,connectorStatus:indicators.map(({code,label,status,reason})=>({code,label,status,reason}))});
    }

    return send(res,404,invalid("NODALTRA Agro API route not found."));
  });
}
