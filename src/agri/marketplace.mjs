import { matchSupplyToDemand, assessShipmentEvent } from "./domain.mjs";
import { enqueueAccountingEvent } from "./accounting-connector.mjs";

const writableRoles = new Set(["owner", "admin", "operator"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireWriter(role) {
  if (!writableRoles.has(role)) throw new Error("Insufficient tenant role.");
}
function requiredId(value, name) {
  const id = String(value ?? "").trim();
  if (!uuidPattern.test(id)) throw new Error(name + " must be a valid UUID.");
  return id;
}
function positive(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(name + " must be a positive finite number.");
  return number;
}
function nonNegative(value, name, fallback = 0) {
  const number = value === undefined || value === null || value === "" ? fallback : Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(name + " must be a finite non-negative number.");
  return number;
}
function money(value, name, fallback = 0) {
  return Math.round(nonNegative(value, name, fallback) * 100) / 100;
}
function limit(value, fallback = 100, maximum = 250) {
  const parsed = Number.parseInt(value ?? fallback, 10);
  return Number.isInteger(parsed) ? Math.min(maximum, Math.max(1, parsed)) : fallback;
}
function convertQuantity(quantity, fromUnit, toUnit) {
  if (fromUnit === toUnit) return Number(quantity);
  if (fromUnit === "kg" && toUnit === "ton") return Number(quantity) / 1000;
  if (fromUnit === "ton" && toUnit === "kg") return Number(quantity) * 1000;
  return null;
}
function jsonValue(value, name) {
  if (value === undefined || value === null) return "{}";
  if (typeof value !== "object" || Array.isArray(value)) throw new Error(name + " must be an object.");
  const encoded = JSON.stringify(value);
  if (encoded.length > 12000) throw new Error(name + " exceeds the maximum size.");
  return encoded;
}
function ensureDifferentTenants(seller, buyer) {
  if (!seller || !buyer || seller === buyer) throw new Error("Marketplace orders require two different verified workspaces.");
}

async function refreshPublicOffer(client, tenantId, offerId) {
  await client.query(
    "UPDATE public_marketplace_offers p SET quantity=o.quantity, " +
    "available_quantity=GREATEST(0,LEAST(o.quantity-o.reserved_quantity,l.available_quantity-l.reserved_quantity)), " +
    "updated_at=now() FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id " +
    "WHERE p.tenant_id=$1 AND p.offer_id=$2 AND o.tenant_id=p.tenant_id AND o.id=p.offer_id AND l.id=p.production_lot_id",
    [tenantId, offerId]
  );
}

async function refreshPublicDemand(client, tenantId, requirementId) {
  await client.query(
    "UPDATE public_marketplace_demands d SET " +
    "quantity=CASE WHEN r.quantity-r.reserved_quantity-r.fulfilled_quantity>0 " +
    "THEN r.quantity-r.reserved_quantity-r.fulfilled_quantity ELSE d.quantity END, " +
    "publication_status=CASE WHEN r.quantity-r.reserved_quantity-r.fulfilled_quantity<=0 " +
    "THEN 'paused' ELSE d.publication_status END, updated_at=now() " +
    "FROM buyer_requirements r WHERE d.tenant_id=$1 AND d.requirement_id=$2 " +
    "AND r.tenant_id=d.tenant_id AND r.id=d.requirement_id",
    [tenantId, requirementId]
  );
}

async function appendOrderEvent(client, order, eventType, actorUserId, payload = {}) {
  const { rows } = await client.query(
    "INSERT INTO marketplace_order_events(marketplace_order_id,seller_tenant_id,buyer_tenant_id,event_type,payload,actor_user_id) " +
    "VALUES($1,$2,$3,$4,$5::jsonb,$6) RETURNING *",
    [order.id, order.seller_tenant_id, order.buyer_tenant_id, eventType, JSON.stringify(payload), actorUserId || null]
  );
  return rows[0];
}

async function reserveSellerInventory(client, order) {
  const offer = await client.query(
    "SELECT id,quantity,reserved_quantity FROM offers WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
    [order.seller_offer_id, order.seller_tenant_id]
  );
  const lot = await client.query(
    "SELECT id,available_quantity,reserved_quantity FROM production_lots WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
    [order.seller_lot_id, order.seller_tenant_id]
  );
  if (!offer.rows[0] || !lot.rows[0]) throw new Error("Seller offer or production lot is no longer available.");
  const offerReserve = await client.query(
    "UPDATE offers SET reserved_quantity=reserved_quantity+$3,updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 AND quantity-reserved_quantity >= $3 RETURNING id",
    [order.seller_offer_id, order.seller_tenant_id, order.quantity]
  );
  if (!offerReserve.rowCount) throw new Error("Seller offer no longer has enough unreserved quantity.");
  const lotReserve = await client.query(
    "UPDATE production_lots SET reserved_quantity=reserved_quantity+$3,updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 AND available_quantity-reserved_quantity >= $3 RETURNING id",
    [order.seller_lot_id, order.seller_tenant_id, order.quantity]
  );
  if (!lotReserve.rowCount) throw new Error("Physical inventory no longer covers this order.");
  await refreshPublicOffer(client, order.seller_tenant_id, order.seller_offer_id);
}

async function releaseSellerInventory(client, order) {
  const offer = await client.query(
    "UPDATE offers SET reserved_quantity=reserved_quantity-$3,updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 AND reserved_quantity >= $3 RETURNING id",
    [order.seller_offer_id, order.seller_tenant_id, order.quantity]
  );
  const lot = await client.query(
    "UPDATE production_lots SET reserved_quantity=reserved_quantity-$3,updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 AND reserved_quantity >= $3 RETURNING id",
    [order.seller_lot_id, order.seller_tenant_id, order.quantity]
  );
  if (!offer.rowCount || !lot.rowCount) throw new Error("The seller inventory reservation could not be reconciled safely.");
  await refreshPublicOffer(client, order.seller_tenant_id, order.seller_offer_id);
}

async function adjustBuyerRequirement(client, order, direction) {
  if (!order.buyer_requirement_id) return null;
  const req = await client.query(
    "SELECT id,unit,quantity,reserved_quantity,fulfilled_quantity FROM buyer_requirements " +
    "WHERE id=$1 AND tenant_id=$2 AND buyer_id=$3 FOR UPDATE",
    [order.buyer_requirement_id, order.buyer_tenant_id, order.buyer_id]
  );
  if (!req.rows[0]) throw new Error("Buyer requirement is no longer accessible.");
  const row = req.rows[0];
  const amount = convertQuantity(Number(order.quantity), order.unit, row.unit);
  if (amount === null) throw new Error("Buyer requirement unit cannot be reconciled to the order unit.");
  let updated;
  if (direction === "release") {
    updated = await client.query(
      "UPDATE buyer_requirements SET reserved_quantity=reserved_quantity-$2 " +
      "WHERE id=$1 AND tenant_id=$3 AND reserved_quantity >= $2 RETURNING id",
      [row.id, amount, order.buyer_tenant_id]
    );
  } else if (direction === "fulfill") {
    updated = await client.query(
      "UPDATE buyer_requirements SET reserved_quantity=reserved_quantity-$2,fulfilled_quantity=fulfilled_quantity+$2," +
      "status=CASE WHEN fulfilled_quantity+$2 >= quantity THEN 'fulfilled' ELSE status END " +
      "WHERE id=$1 AND tenant_id=$3 AND reserved_quantity >= $2 " +
      "AND fulfilled_quantity+$2 <= quantity RETURNING id",
      [row.id, amount, order.buyer_tenant_id]
    );
  } else {
    throw new Error("Unsupported buyer requirement adjustment.");
  }
  if (!updated.rowCount) throw new Error("Buyer demand reservation is inconsistent; no quantity was released or fulfilled.");
  await refreshPublicDemand(client, order.buyer_tenant_id, row.id);
  return row.id;
}

export async function publishMarketplaceOffer(client, offerId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(offerId, "offerId");
  const result = await client.query(
    "SELECT o.id AS offer_id,o.quantity,o.reserved_quantity,o.unit_price_mxn,o.minimum_quality,o.available_from,o.available_until,o.delivery_terms," +
    "l.id AS lot_id,l.commodity,l.production_kind,l.unit,l.available_quantity,l.reserved_quantity AS lot_reserved,l.quality_grade," +
    "p.display_name AS producer_display_name,COALESCE(ps.state,p.state) AS state,COALESCE(ps.municipality,p.municipality) AS municipality " +
    "FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id " +
    "JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id " +
    "LEFT JOIN production_sites ps ON ps.id=l.site_id AND ps.tenant_id=l.tenant_id " +
    "WHERE o.id=$1 AND o.tenant_id=$2 AND o.status IN ('published','reserved') " +
    "AND p.verification_status='verified' " +
    "AND (l.production_kind<>'recovered_material' OR EXISTS (SELECT 1 FROM agri_recovered_product_controls rpc " +
    "WHERE rpc.tenant_id=l.tenant_id AND rpc.output_lot_id=l.id AND rpc.review_status='approved')) " +
    "FOR UPDATE OF o,l",
    [id, tenantId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("Only a published offer belonging to a verified producer can enter the B2B marketplace.");
  const available = Math.max(0, Math.min(
    Number(row.quantity) - Number(row.reserved_quantity),
    Number(row.available_quantity) - Number(row.lot_reserved)
  ));
  if (available <= 0) throw new Error("The offer has no unreserved physical quantity to publish.");
  const { rows } = await client.query(
    "INSERT INTO public_marketplace_offers(tenant_id,offer_id,production_lot_id,producer_display_name,commodity,production_kind," +
    "quantity,available_quantity,unit,unit_price_mxn,minimum_quality,quality_grade,state,municipality,available_from,available_until," +
    "delivery_terms,publication_status,published_at) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'published',now()) " +
    "ON CONFLICT(tenant_id,offer_id) DO UPDATE SET production_lot_id=EXCLUDED.production_lot_id," +
    "producer_display_name=EXCLUDED.producer_display_name,commodity=EXCLUDED.commodity,production_kind=EXCLUDED.production_kind," +
    "quantity=EXCLUDED.quantity,available_quantity=EXCLUDED.available_quantity,unit=EXCLUDED.unit," +
    "unit_price_mxn=EXCLUDED.unit_price_mxn,minimum_quality=EXCLUDED.minimum_quality,quality_grade=EXCLUDED.quality_grade," +
    "state=EXCLUDED.state,municipality=EXCLUDED.municipality,available_from=EXCLUDED.available_from," +
    "available_until=EXCLUDED.available_until,delivery_terms=EXCLUDED.delivery_terms,publication_status='published'," +
    "published_at=now(),updated_at=now() RETURNING *",
    [tenantId,row.offer_id,row.lot_id,row.producer_display_name,row.commodity,row.production_kind,
      row.quantity,available,row.unit,row.unit_price_mxn,row.minimum_quality,row.quality_grade,
      row.state,row.municipality,row.available_from,row.available_until,row.delivery_terms]
  );
  return rows[0];
}

export async function withdrawMarketplaceOffer(client, publicOfferId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(publicOfferId, "publicOfferId");
  const { rows } = await client.query(
    "UPDATE public_marketplace_offers SET publication_status='withdrawn',updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 RETURNING *",
    [id, tenantId]
  );
  if (!rows[0]) throw new Error("Marketplace offer not found in this tenant.");
  return rows[0];
}

export async function publishMarketplaceDemand(client, requirementId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(requirementId, "requirementId");
  const result = await client.query(
    "SELECT r.*,b.display_name AS buyer_display_name,b.buyer_type FROM buyer_requirements r " +
    "JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id " +
    "WHERE r.id=$1 AND r.tenant_id=$2 AND r.status='open' AND b.verification_status='verified' FOR UPDATE OF r",
    [id, tenantId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("Only an open requirement belonging to a verified buyer can be published.");
  const freeQuantity = Number(row.quantity) - Number(row.reserved_quantity) - Number(row.fulfilled_quantity);
  if (freeQuantity <= 0) throw new Error("The buyer requirement has no unreserved quantity to publish.");
  const { rows } = await client.query(
    "INSERT INTO public_marketplace_demands(tenant_id,requirement_id,buyer_display_name,buyer_type,commodity,production_kind," +
    "quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until,destination_state,destination_municipality," +
    "publication_status,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'published',now()) " +
    "ON CONFLICT(tenant_id,requirement_id) DO UPDATE SET buyer_display_name=EXCLUDED.buyer_display_name,buyer_type=EXCLUDED.buyer_type," +
    "commodity=EXCLUDED.commodity,production_kind=EXCLUDED.production_kind,quantity=EXCLUDED.quantity,unit=EXCLUDED.unit," +
    "minimum_quality=EXCLUDED.minimum_quality,target_price_mxn=EXCLUDED.target_price_mxn,needed_from=EXCLUDED.needed_from," +
    "needed_until=EXCLUDED.needed_until,destination_state=EXCLUDED.destination_state,destination_municipality=EXCLUDED.destination_municipality," +
    "publication_status='published',published_at=now(),updated_at=now() RETURNING *",
    [tenantId,row.id,row.buyer_display_name,row.buyer_type,row.commodity,row.production_kind,freeQuantity,row.unit,
      row.minimum_quality,row.target_price_mxn,row.needed_from,row.needed_until,row.destination_state,row.destination_municipality]
  );
  return rows[0];
}

export async function withdrawMarketplaceDemand(client, publicDemandId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(publicDemandId, "publicDemandId");
  const { rows } = await client.query(
    "UPDATE public_marketplace_demands SET publication_status='withdrawn',updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 RETURNING *",
    [id, tenantId]
  );
  if (!rows[0]) throw new Error("Marketplace demand not found in this tenant.");
  return rows[0];
}

export async function listMarketplaceOffers(client, filters = {}) {
  const { rows } = await client.query(
    "SELECT id,(tenant_id=nodaltra_current_tenant_id()) AS is_own,producer_display_name,commodity,production_kind," +
    "quantity,available_quantity,unit,unit_price_mxn,minimum_quality,quality_grade,state,municipality," +
    "available_from,available_until,delivery_terms,published_at " +
    "FROM public_marketplace_offers WHERE publication_status='published' AND available_quantity>0 " +
    "AND ($1::text IS NULL OR commodity ILIKE '%'||$1||'%') " +
    "AND ($2::text IS NULL OR production_kind=$2) AND ($3::text IS NULL OR state ILIKE '%'||$3||'%') " +
    "ORDER BY published_at DESC LIMIT $4",
    [filters.commodity || null, filters.productionKind || null, filters.state || null, limit(filters.limit)]
  );
  return rows;
}

export async function listMarketplaceDemands(client, filters = {}) {
  const { rows } = await client.query(
    "SELECT id,(tenant_id=nodaltra_current_tenant_id()) AS is_own,buyer_display_name,buyer_type,commodity," +
    "production_kind,quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until," +
    "destination_state,destination_municipality,published_at " +
    "FROM public_marketplace_demands WHERE publication_status='published' " +
    "AND ($1::text IS NULL OR commodity ILIKE '%'||$1||'%') " +
    "AND ($2::text IS NULL OR production_kind=$2) AND ($3::text IS NULL OR destination_state ILIKE '%'||$3||'%') " +
    "ORDER BY published_at DESC LIMIT $4",
    [filters.commodity || null, filters.productionKind || null, filters.state || null, limit(filters.limit)]
  );
  return rows;
}

export async function listMarketplaceMatches(client, tenantId) {
  const [offerResult, ownDemandResult, externalDemandResult] = await Promise.all([
    client.query(
      "SELECT p.id,p.tenant_id,p.offer_id,p.production_lot_id,p.producer_display_name,p.commodity,p.production_kind,p.unit," +
      "p.available_quantity,p.quality_grade,p.unit_price_mxn,p.state,p.municipality,p.available_from,p.available_until " +
      "FROM public_marketplace_offers p WHERE p.publication_status='published' AND p.available_quantity>0"
    ),
    client.query(
      "SELECT d.id AS public_demand_id,d.tenant_id,d.requirement_id,r.id AS internal_requirement_id,r.buyer_id," +
      "b.display_name AS buyer_name,d.commodity,d.production_kind,d.unit," +
      "(r.quantity-r.reserved_quantity-r.fulfilled_quantity) AS quantity,d.minimum_quality,d.target_price_mxn," +
      "d.needed_from,d.needed_until,d.destination_state,d.destination_municipality " +
      "FROM public_marketplace_demands d JOIN buyer_requirements r ON r.id=d.requirement_id AND r.tenant_id=d.tenant_id " +
      "JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id " +
      "WHERE d.tenant_id=$1 AND d.publication_status='published' AND r.status='open' " +
      "AND b.verification_status='verified' AND r.quantity-r.reserved_quantity-r.fulfilled_quantity>0",
      [tenantId]
    ),
    client.query(
      "SELECT id AS public_demand_id,tenant_id,buyer_display_name AS buyer_name,commodity,production_kind," +
      "quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until,destination_state,destination_municipality " +
      "FROM public_marketplace_demands WHERE tenant_id<>$1 AND publication_status='published' AND quantity>0",
      [tenantId]
    )
  ]);

  const offerRows = offerResult.rows.map(row => ({
    ...row,id:row.offer_id,offerId:row.offer_id,publicOfferId:row.id,sellerTenantId:row.tenant_id,
    availableQuantity:Number(row.available_quantity),qualityGrade:row.quality_grade,
    unitPriceMxn:Number(row.unit_price_mxn),availableFrom:row.available_from,availableUntil:row.available_until
  }));
  const ownDemandRows = ownDemandResult.rows.map(row => ({
    ...row,id:row.internal_requirement_id,buyerId:row.buyer_id,buyerName:row.buyer_name,
    publicDemandId:row.public_demand_id,requirementId:row.requirement_id,
    destinationState:row.destination_state,neededFrom:row.needed_from,neededUntil:row.needed_until,
    quantity:Number(row.quantity),targetPriceMxn:row.target_price_mxn===null?null:Number(row.target_price_mxn),
    minimumQuality:row.minimum_quality
  }));
  const buyerMatches = matchSupplyToDemand(
    offerRows.filter(row=>row.sellerTenantId!==tenantId),
    ownDemandRows
  );
  const sellerDemandRows = externalDemandResult.rows.map(row=>({
    ...row,id:row.public_demand_id,buyerId:null,buyerName:row.buyer_name,
    publicDemandId:row.public_demand_id,requirementId:null,
    destinationState:row.destination_state,neededFrom:row.needed_from,neededUntil:row.needed_until,
    quantity:Number(row.quantity),targetPriceMxn:row.target_price_mxn===null?null:Number(row.target_price_mxn),
    minimumQuality:row.minimum_quality
  }));
  const ownOffers = offerRows.filter(row=>row.sellerTenantId===tenantId);
  const sellerMatches = matchSupplyToDemand(ownOffers,sellerDemandRows);
  const offerById = new Map(offerResult.rows.map(row=>[row.offer_id,row]));
  const demandById = new Map(externalDemandResult.rows.map(row=>[row.public_demand_id,row]));

  return {
    buyerSide:buyerMatches.map(match=>{
      const offer=offerById.get(match.offerId);
      return {
        publicOfferId:offer?.id,buyerId:match.buyerId,requirementId:match.requirementId,
        commodity:offer?.commodity,productionKind:offer?.production_kind,
        producerDisplayName:offer?.producer_display_name,municipality:offer?.municipality,state:offer?.state,
        requestedQuantity:match.requestedQuantity,unit:match.unit,unitPriceMxn:match.unitPriceMxn,
        unitPriceInRequirementUnitMxn:match.unitPriceInRequirementUnitMxn,
        priceCheckRequired:match.priceCheckRequired,locationMatch:match.locationMatch,matchScore:match.matchScore
      };
    }),
    sellerSide:sellerMatches.map(match=>{
      const demand=demandById.get(match.publicDemandId);
      const offer=offerById.get(match.offerId);
      return {
        publicOfferId:offer?.id,publicDemandId:demand?.public_demand_id,buyerName:demand?.buyer_name,
        commodity:offer?.commodity,productionKind:offer?.production_kind,
        producerDisplayName:offer?.producer_display_name,municipality:offer?.municipality,state:offer?.state,
        requestedQuantity:match.requestedQuantity,unit:match.unit,unitPriceMxn:match.unitPriceMxn,
        unitPriceInRequirementUnitMxn:match.unitPriceInRequirementUnitMxn,
        priceCheckRequired:match.priceCheckRequired,locationMatch:match.locationMatch,matchScore:match.matchScore
      };
    })
  };
}

export async function createMarketplaceOrder(client, input, buyerTenantId, userId, role) {
  requireWriter(role);
  const publicOfferId = requiredId(input.publicOfferId,"publicOfferId");
  const quantity = positive(input.quantity,"quantity");
  const listingResult = await client.query(
    "SELECT * FROM public_marketplace_offers WHERE id=$1 AND publication_status='published' AND available_quantity >= $2 LIMIT 1",
    [publicOfferId,quantity]
  );
  const listing = listingResult.rows[0];
  if (!listing) throw new Error("Published seller offer is unavailable or has insufficient visible quantity.");
  ensureDifferentTenants(listing.tenant_id,buyerTenantId);

  const requirementId = input.buyerRequirementId ? requiredId(input.buyerRequirementId,"buyerRequirementId") : null;
  let requirement = null;
  if (requirementId) {
    const result = await client.query(
      "SELECT * FROM buyer_requirements WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
      [requirementId,buyerTenantId]
    );
    requirement = result.rows[0];
    if (!requirement || requirement.status!=="open") throw new Error("An open buyer requirement in this workspace is required.");
    if (requirement.commodity.toLocaleLowerCase("es-MX") !== listing.commodity.toLocaleLowerCase("es-MX") ||
        requirement.production_kind !== listing.production_kind) throw new Error("Buyer requirement does not match the seller offer.");
    const requirementQuantity = convertQuantity(quantity,listing.unit,requirement.unit);
    if (requirementQuantity === null) throw new Error("Only identical units or kg/ton conversion are supported.");
    if (Number(requirement.quantity)-Number(requirement.reserved_quantity)-Number(requirement.fulfilled_quantity) < requirementQuantity) {
      throw new Error("Buyer requirement no longer has enough unreserved quantity.");
    }
    if (requirement.minimum_quality && (!listing.quality_grade || Number(listing.quality_grade)<Number(requirement.minimum_quality))) {
      throw new Error("Seller offer does not provide the buyer's required quality evidence.");
    }
    const reserve = await client.query(
      "UPDATE buyer_requirements SET reserved_quantity=reserved_quantity+$2 WHERE id=$1 AND tenant_id=$3 " +
      "AND status='open' AND quantity-reserved_quantity-fulfilled_quantity >= $2 RETURNING id",
      [requirement.id,requirementQuantity,buyerTenantId]
    );
    if (!reserve.rowCount) throw new Error("Buyer requirement was reserved by another order; refresh and retry.");
  }

  const buyerId = requirement?.buyer_id || requiredId(input.buyerId,"buyerId");
  const buyerResult = await client.query(
    "SELECT id,display_name,verification_status FROM buyers WHERE id=$1 AND tenant_id=$2",
    [buyerId,buyerTenantId]
  );
  const buyer = buyerResult.rows[0];
  if (!buyer || buyer.verification_status!=="verified") throw new Error("A verified buyer record in this workspace is required.");
  if (requirement && requirement.buyer_id !== buyer.id) throw new Error("Buyer requirement belongs to another buyer.");
  if (Number(listing.available_quantity) < quantity) throw new Error("Seller offer no longer has enough visible quantity.");

  const sellerTenantId = listing.tenant_id;
  const deliveryDueAt = input.deliveryDueAt || listing.available_until || null;
  const terms = jsonValue(input.commercialTerms,"commercialTerms");
  const { rows } = await client.query(
    "INSERT INTO marketplace_orders(seller_tenant_id,buyer_tenant_id,seller_offer_id,seller_lot_id,buyer_id,buyer_requirement_id," +
    "seller_display_name,buyer_display_name,commodity,production_kind,quantity,unit,unit_price_mxn,status,delivery_due_at,commercial_terms) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'requested',$14,$15::jsonb) RETURNING *",
    [sellerTenantId,buyerTenantId,listing.offer_id,listing.production_lot_id,buyer.id,requirement?.id||null,
      listing.producer_display_name,buyer.display_name,listing.commodity,listing.production_kind,quantity,listing.unit,
      listing.unit_price_mxn,deliveryDueAt,terms]
  );
  await appendOrderEvent(client,rows[0],"requested",userId,{
    quantity,unit:listing.unit,unitPriceMxn:Number(listing.unit_price_mxn),publicOfferId:listing.id
  });
  if (requirement) await refreshPublicDemand(client,buyerTenantId,requirement.id);
  return rows[0];
}

export async function listMarketplaceOrders(client, tenantId, filters = {}) {
  const { rows } = await client.query(
    "SELECT o.id,o.seller_display_name,o.buyer_display_name,o.commodity,o.production_kind,o.quantity,o.unit," +
    "o.unit_price_mxn,o.status,o.delivery_due_at,o.buyer_confirmed_at,o.inventory_reconciled_at," +
    "o.cancellation_initiated_by,o.cancellation_acknowledged_at,o.created_at," +
    "(o.seller_tenant_id=$1) AS is_seller,(o.buyer_tenant_id=$1) AS is_buyer," +
    "(SELECT jsonb_build_object('id',s.id,'status',s.status,'carrierName',s.carrier_name," +
    "'estimatedArrivalAt',s.estimated_arrival_at,'dispatchedAt',s.dispatched_at,'deliveredAt',s.delivered_at) " +
    "FROM marketplace_shipments s WHERE s.marketplace_order_id=o.id) AS shipment," +
    "(SELECT jsonb_build_object('id',z.id,'grossAmountMxn',z.gross_amount_mxn,'netAmountMxn',z.net_amount_mxn,'status',z.status) " +
    "FROM marketplace_settlements z WHERE z.marketplace_order_id=o.id) AS settlement," +
    "(SELECT COALESCE(jsonb_agg(jsonb_build_object('eventType',e.event_type,'payload',e.payload,'occurredAt',e.occurred_at) " +
    "ORDER BY e.occurred_at),'[]'::jsonb) FROM marketplace_order_events e WHERE e.marketplace_order_id=o.id) AS events " +
    "FROM marketplace_orders o WHERE (o.seller_tenant_id=$1 OR o.buyer_tenant_id=$1) " +
    "AND ($2::text IS NULL OR o.status=$2) ORDER BY o.created_at DESC LIMIT $3",
    [tenantId,filters.status||null,limit(filters.limit,200)]
  );
  return rows;
}

export async function transitionMarketplaceOrder(client, orderId, nextStatus, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(orderId,"marketplaceOrderId");
  const orderResult = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND (seller_tenant_id=$2 OR buyer_tenant_id=$2) FOR UPDATE",
    [id,tenantId]
  );
  const order = orderResult.rows[0];
  if (!order) throw new Error("Marketplace order not found in this workspace.");
  if (!["accepted","confirmed","cancelled","disputed"].includes(nextStatus)) throw new Error("Unsupported marketplace order transition.");

  let updated;
  if (tenantId===order.seller_tenant_id && nextStatus==="accepted" && order.status==="requested") {
    await reserveSellerInventory(client,order);
    updated = await client.query("UPDATE marketplace_orders SET status='accepted',updated_at=now() WHERE id=$1 RETURNING *",[id]);
  } else if (tenantId===order.buyer_tenant_id && nextStatus==="confirmed" && order.status==="accepted") {
    updated = await client.query(
      "UPDATE marketplace_orders SET status='confirmed',buyer_confirmed_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
      [id]
    );
  } else if (tenantId===order.buyer_tenant_id && nextStatus==="cancelled" && order.status==="requested") {
    updated = await client.query(
      "UPDATE marketplace_orders SET status='cancelled',cancellation_initiated_by='buyer',updated_at=now() WHERE id=$1 RETURNING *",
      [id]
    );
    await adjustBuyerRequirement(client,order,"release");
  } else if (tenantId===order.seller_tenant_id && nextStatus==="cancelled" && ["requested","accepted","confirmed"].includes(order.status)) {
    const shipment = await client.query(
      "SELECT id,dispatched_at FROM marketplace_shipments WHERE marketplace_order_id=$1 FOR UPDATE",
      [id]
    );
    if (shipment.rows[0]?.dispatched_at) throw new Error("A dispatched shipment cannot be cancelled; open a delivery dispute/return process.");
    if (shipment.rows[0]) {
      await client.query("UPDATE marketplace_shipments SET status='cancelled',updated_at=now() WHERE id=$1",[shipment.rows[0].id]);
    }
    if (order.status==="accepted" || order.status==="confirmed") await releaseSellerInventory(client,order);
    updated = await client.query(
      "UPDATE marketplace_orders SET status='cancelled',cancellation_initiated_by='seller',updated_at=now() WHERE id=$1 RETURNING *",
      [id]
    );
  } else if (tenantId===order.buyer_tenant_id && nextStatus==="disputed" && ["accepted","confirmed","in_transit"].includes(order.status)) {
    updated = await client.query("UPDATE marketplace_orders SET status='disputed',updated_at=now() WHERE id=$1 RETURNING *",[id]);
  } else {
    throw new Error("This tenant cannot perform that transition from the current order state.");
  }

  await appendOrderEvent(client,updated.rows[0],nextStatus,userId,{previousStatus:order.status});
  return updated.rows[0];
}

export async function acknowledgeMarketplaceCancellation(client, orderId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(orderId,"marketplaceOrderId");
  const result = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND buyer_tenant_id=$2 FOR UPDATE",
    [id,tenantId]
  );
  const order = result.rows[0];
  if (!order || order.status!=="cancelled" || order.cancellation_initiated_by!=="seller") {
    throw new Error("No seller-initiated cancellation is awaiting this buyer's acknowledgement.");
  }
  if (order.cancellation_acknowledged_at) throw new Error("Cancellation has already been acknowledged.");
  const { rows } = await client.query(
    "UPDATE marketplace_orders SET cancellation_acknowledged_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
    [id]
  );
  await adjustBuyerRequirement(client,order,"release");
  await appendOrderEvent(client,rows[0],"cancellation_acknowledged",userId,{});
  return rows[0];
}

export async function createMarketplaceShipment(client, input, tenantId, userId, role) {
  requireWriter(role);
  const orderId = requiredId(input.marketplaceOrderId || input.orderId,"marketplaceOrderId");
  const orderResult = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND seller_tenant_id=$2 FOR UPDATE",
    [orderId,tenantId]
  );
  const order = orderResult.rows[0];
  if (!order || order.status!=="confirmed") throw new Error("Only the seller can ship a buyer-confirmed marketplace order.");
  const minTemperature = input.minTemperatureC===undefined || input.minTemperatureC===null ? null : Number(input.minTemperatureC);
  const maxTemperature = input.maxTemperatureC===undefined || input.maxTemperatureC===null ? null : Number(input.maxTemperatureC);
  if (minTemperature!==null && !Number.isFinite(minTemperature) || maxTemperature!==null && !Number.isFinite(maxTemperature)) {
    throw new Error("Cold-chain limits must be numeric.");
  }
  if (minTemperature!==null && maxTemperature!==null && minTemperature>maxTemperature) throw new Error("Minimum temperature cannot exceed maximum temperature.");
  const { rows } = await client.query(
    "INSERT INTO marketplace_shipments(marketplace_order_id,seller_tenant_id,buyer_tenant_id,carrier_name,vehicle_reference," +
    "origin,destination,planned_dispatch_at,estimated_arrival_at,cold_chain_required,min_temperature_c,max_temperature_c) " +
    "VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12) RETURNING *",
    [orderId,tenantId,order.buyer_tenant_id,input.carrierName||null,input.vehicleReference||null,
      jsonValue(input.origin,"origin"),jsonValue(input.destination,"destination"),input.plannedDispatchAt||null,
      input.estimatedArrivalAt||null,input.coldChainRequired===true,minTemperature,maxTemperature]
  );
  await appendOrderEvent(client,order,"shipment_created",userId,{shipmentId:rows[0].id});
  return rows[0];
}

export async function listMarketplaceShipments(client, tenantId) {
  const { rows } = await client.query(
    "SELECT s.id,s.marketplace_order_id,s.carrier_name,s.vehicle_reference,s.origin,s.destination," +
    "s.planned_dispatch_at,s.estimated_arrival_at,s.dispatched_at,s.delivered_at,s.receipt_confirmed_at," +
    "s.status,s.cold_chain_required,s.min_temperature_c,s.max_temperature_c,s.created_at,s.updated_at," +
    "o.commodity,o.production_kind,o.quantity,o.unit,o.status AS order_status,o.seller_display_name,o.buyer_display_name," +
    "(s.seller_tenant_id=$1) AS is_seller,(s.buyer_tenant_id=$1) AS is_buyer," +
    "(SELECT e.quality_disposition FROM marketplace_shipment_events e WHERE e.shipment_id=s.id " +
    "AND e.event_type='delivered' ORDER BY e.occurred_at DESC LIMIT 1) AS receipt_disposition " +
    "FROM marketplace_shipments s JOIN marketplace_orders o ON o.id=s.marketplace_order_id " +
    "WHERE s.seller_tenant_id=$1 OR s.buyer_tenant_id=$1 ORDER BY s.created_at DESC LIMIT 250",
    [tenantId]
  );
  return rows;
}

export async function recordMarketplaceShipmentEvent(client, shipmentId, input, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(shipmentId,"marketplaceShipmentId");
  const eventType = String(input.eventType||"").trim();
  const allowed = new Set(["ready","dispatched","checkpoint","temperature_reading","delay","incident","delivered","cancelled"]);
  if (!allowed.has(eventType)) throw new Error("Unsupported marketplace shipment event type.");
  const result = await client.query(
    "SELECT s.*,o.id AS order_id,o.status AS order_status,o.seller_tenant_id AS order_seller_tenant_id," +
    "o.buyer_tenant_id AS order_buyer_tenant_id FROM marketplace_shipments s " +
    "JOIN marketplace_orders o ON o.id=s.marketplace_order_id WHERE s.id=$1 AND " +
    "(s.seller_tenant_id=$2 OR s.buyer_tenant_id=$2) FOR UPDATE OF o",
    [id,tenantId]
  );
  const shipment = result.rows[0];
  if (!shipment) throw new Error("Marketplace shipment not found in this workspace.");

  let assessment = null;
  if (tenantId===shipment.seller_tenant_id) {
    if (eventType==="delivered") throw new Error("Only the buyer can record delivery receipt and quality disposition.");
    if (shipment.dispatched_at && eventType==="cancelled") throw new Error("A dispatched shipment cannot be cancelled.");
    if (eventType==="dispatched" && shipment.order_status!=="confirmed") throw new Error("Only a confirmed order can be dispatched.");
    if (eventType==="checkpoint" && !shipment.dispatched_at) throw new Error("A checkpoint requires a prior dispatch event.");
    if (eventType==="temperature_reading") {
      assessment = assessShipmentEvent({
        eventType,temperatureC:input.temperatureC,minTemperatureC:shipment.min_temperature_c,
        maxTemperatureC:shipment.max_temperature_c,coldChainRequired:shipment.cold_chain_required
      });
    }
  } else {
    if (eventType!=="delivered") throw new Error("Only the seller can record operational shipment events.");
    if (shipment.order_status!=="in_transit" || !shipment.dispatched_at) throw new Error("Buyer receipt can only be recorded after dispatch.");
    if (!["accepted","rejected","quarantined"].includes(input.qualityDisposition)) {
      throw new Error("Buyer receipt requires accepted, rejected or quarantined quality disposition.");
    }
    const already = await client.query(
      "SELECT id FROM marketplace_shipment_events WHERE shipment_id=$1 AND event_type='delivered' LIMIT 1",
      [id]
    );
    if (already.rowCount) throw new Error("Buyer receipt has already been recorded.");
  }

  const latitude = input.latitude===undefined || input.latitude===null ? null : Number(input.latitude);
  const longitude = input.longitude===undefined || input.longitude===null ? null : Number(input.longitude);
  if (latitude!==null && (!Number.isFinite(latitude)||latitude < -90||latitude>90)) throw new Error("latitude must be between -90 and 90.");
  if (longitude!==null && (!Number.isFinite(longitude)||longitude < -180||longitude>180)) throw new Error("longitude must be between -180 and 180.");
  const temperature = input.temperatureC===undefined || input.temperatureC===null ? null : Number(input.temperatureC);
  if (temperature!==null && !Number.isFinite(temperature)) throw new Error("temperatureC must be numeric.");
  const occurredAt = input.occurredAt || new Date().toISOString();
  const { rows } = await client.query(
    "INSERT INTO marketplace_shipment_events(shipment_id,seller_tenant_id,buyer_tenant_id,event_type,occurred_at," +
    "latitude,longitude,temperature_c,quality_disposition,notes,evidence_url,actor_user_id) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
    [id,shipment.seller_tenant_id,shipment.buyer_tenant_id,eventType,occurredAt,latitude,longitude,temperature,
      input.qualityDisposition||null,String(input.notes||"").slice(0,2000)||null,input.evidenceUrl||null,userId]
  );

  if (tenantId===shipment.buyer_tenant_id && eventType==="delivered" && input.qualityDisposition==="accepted") {
    const buyerOrderResult = await client.query(
      "SELECT * FROM marketplace_orders WHERE id=$1 AND buyer_tenant_id=$2 FOR UPDATE",
      [shipment.order_id,tenantId]
    );
    const buyerOrder = buyerOrderResult.rows[0];
    if (!buyerOrder) throw new Error("Buyer workspace cannot reconcile its own requirement for this order.");
    if (buyerOrder.buyer_requirement_id) await adjustBuyerRequirement(client,buyerOrder,"fulfill");
  }

  if (tenantId===shipment.seller_tenant_id) {
    if (eventType==="ready") {
      await client.query("UPDATE marketplace_shipments SET status='ready',updated_at=now() WHERE id=$1",[id]);
    } else if (eventType==="dispatched") {
      await client.query(
        "UPDATE marketplace_shipments SET status='dispatched',dispatched_at=COALESCE(dispatched_at,$2),updated_at=now() WHERE id=$1",
        [id,occurredAt]
      );
      await client.query(
        "UPDATE marketplace_orders SET status='in_transit',updated_at=now() WHERE id=$1 AND status='confirmed'",
        [shipment.order_id]
      );
      await appendOrderEvent(client,{...shipment,id:shipment.order_id},"in_transit",userId,{shipmentId:id,dispatchedAt:occurredAt});
    } else if (eventType==="delay") {
      await client.query("UPDATE marketplace_shipments SET status='delayed',updated_at=now() WHERE id=$1",[id]);
    } else if (eventType==="incident" || assessment?.coldChainExcursion) {
      await client.query("UPDATE marketplace_shipments SET status='incident',updated_at=now() WHERE id=$1",[id]);
    } else if (eventType==="cancelled") {
      await client.query("UPDATE marketplace_shipments SET status='cancelled',updated_at=now() WHERE id=$1",[id]);
    } else if (eventType==="checkpoint" || eventType==="temperature_reading") {
      if (shipment.status==="delayed" && !assessment?.coldChainExcursion) {
        await client.query("UPDATE marketplace_shipments SET status='in_transit',updated_at=now() WHERE id=$1",[id]);
      }
    }
  } else if (input.qualityDisposition!=="accepted") {
    await client.query(
      "UPDATE marketplace_orders SET status='disputed',updated_at=now() WHERE id=$1 AND status='in_transit'",
      [shipment.order_id]
    );
    await appendOrderEvent(client,{...shipment,id:shipment.order_id},"disputed",userId,{
      shipmentId:id,qualityDisposition:input.qualityDisposition
    });
  }

  return {event:rows[0],assessment};
}

export async function reconcileMarketplaceDelivery(client, shipmentId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(shipmentId,"marketplaceShipmentId");
  const result = await client.query(
    "SELECT s.id AS shipment_id,s.status AS shipment_status,s.dispatched_at,s.receipt_confirmed_at," +
    "o.* FROM marketplace_shipments s JOIN marketplace_orders o ON o.id=s.marketplace_order_id " +
    "WHERE s.id=$1 AND s.seller_tenant_id=$2 FOR UPDATE OF s,o",
    [id,tenantId]
  );
  const record = result.rows[0];
  if (!record) throw new Error("Only the seller workspace can reconcile this shipment.");
  if (record.shipment_status==="delivered" || record.inventory_reconciled_at) throw new Error("Delivery inventory was already reconciled.");
  if (record.status!=="in_transit") throw new Error("The marketplace order must be in transit before delivery reconciliation.");
  if (record.shipment_status==="cancelled" || record.shipment_status==="incident") throw new Error("A cancelled or incident shipment cannot be reconciled as accepted delivery.");
  if (record.shipment_status!=="dispatched" && record.shipment_status!=="in_transit" && !record.dispatched_at) {
    throw new Error("A dispatched shipment is required before reconciliation.");
  }
  const receipt = await client.query(
    "SELECT id,quality_disposition,occurred_at FROM marketplace_shipment_events " +
    "WHERE shipment_id=$1 AND event_type='delivered' AND buyer_tenant_id=$2 ORDER BY occurred_at DESC LIMIT 1",
    [id,record.buyer_tenant_id]
  );
  if (!receipt.rows[0] || receipt.rows[0].quality_disposition!=="accepted") {
    throw new Error("Buyer-confirmed accepted receipt is required before seller inventory reconciliation.");
  }
  const offer = await client.query(
    "UPDATE offers SET quantity=quantity-$3,reserved_quantity=reserved_quantity-$3,updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 AND quantity >= $3 AND reserved_quantity >= $3 RETURNING id",
    [record.seller_offer_id,record.seller_tenant_id,record.quantity]
  );
  const lot = await client.query(
    "UPDATE production_lots SET available_quantity=available_quantity-$3,reserved_quantity=reserved_quantity-$3,updated_at=now() " +
    "WHERE id=$1 AND tenant_id=$2 AND available_quantity >= $3 AND reserved_quantity >= $3 RETURNING id",
    [record.seller_lot_id,record.seller_tenant_id,record.quantity]
  );
  if (!offer.rowCount || !lot.rowCount) throw new Error("Seller physical inventory or reservation does not reconcile to the delivered quantity.");

  await client.query(
    "UPDATE marketplace_shipments SET status='delivered',delivered_at=$2,receipt_confirmed_at=$2,updated_at=now() WHERE id=$1",
    [id,receipt.rows[0].occurred_at]
  );
  await refreshPublicOffer(client,record.seller_tenant_id,record.seller_offer_id);
  await client.query("SELECT set_config('app.marketplace_delivery_reconcile','true',true)");
  const { rows } = await client.query(
    "UPDATE marketplace_orders SET status='delivered',inventory_reconciled_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
    [record.id]
  );
  await appendOrderEvent(client,rows[0],"inventory_reconciled",userId,{
    shipmentId:id,quantity:Number(record.quantity),unit:record.unit,receiptEventId:receipt.rows[0].id
  });
  return {order:rows[0],shipmentId:id,inventoryReconciled:true};
}

export async function createMarketplaceSettlement(client, input, tenantId, userId, role) {
  requireWriter(role);
  const orderId = requiredId(input.marketplaceOrderId || input.orderId,"marketplaceOrderId");
  const result = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND seller_tenant_id=$2 FOR UPDATE",
    [orderId,tenantId]
  );
  const order = result.rows[0];
  if (!order || order.status!=="delivered" || !order.inventory_reconciled_at) {
    throw new Error("A delivered order with reconciled seller inventory is required before settlement.");
  }
  const gross = money(Number(order.quantity)*Number(order.unit_price_mxn),"grossAmountMxn");
  if (input.grossAmountMxn!==undefined && Math.abs(money(input.grossAmountMxn,"grossAmountMxn")-gross)>0.01) {
    throw new Error("Gross settlement amount must match the immutable order quantity and price.");
  }
  const deductions = money(input.deductionsMxn,"deductionsMxn");
  const logistics = money(input.logisticsAmountMxn,"logisticsAmountMxn");
  const net = Math.round((gross-deductions-logistics)*100)/100;
  if (net<0) throw new Error("Deductions and logistics cannot exceed gross order value.");
  const { rows } = await client.query(
    "INSERT INTO marketplace_settlements(marketplace_order_id,seller_tenant_id,buyer_tenant_id,gross_amount_mxn," +
    "deductions_mxn,logistics_amount_mxn,net_amount_mxn,status) VALUES($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *",
    [order.id,order.seller_tenant_id,order.buyer_tenant_id,gross,deductions,logistics,net]
  );
  await appendOrderEvent(client,order,"settlement_issued",userId,{settlementId:rows[0].id,netAmountMxn:net});
  await enqueueAccountingEvent(client,{
    sourceEventKey:"marketplace_settlement:"+rows[0].id,sourceType:"marketplace_settlement",
    sourceRecordId:rows[0].id,eventType:"agro.marketplace_settlement_issued",
    occurredAt:rows[0].created_at,transactionDate:rows[0].created_at,
    description:"Liquidación de venta B2B de producción agropecuaria",amountMxn:gross,
    metadata:{sourceRecordType:"marketplace_settlement",sourceRecordId:rows[0].id,
      marketplaceOrderId:order.id,grossAmountMxn:gross,deductionsMxn:deductions,
      logisticsAmountMxn:logistics,netAmountMxn:net,currencyCode:"MXN"}
  },tenantId);
  return rows[0];
}

export async function recordMarketplaceSettlementPayment(client, input, tenantId, userId, role) {
  requireWriter(role);
  const settlementId = requiredId(input.settlementId,"settlementId");
  const amount = money(positive(input.amountMxn,"amountMxn"),"amountMxn");
  if (amount<=0) throw new Error("amountMxn must be at least 0.01 MXN.");
  const reference = String(input.paymentReference||"").trim();
  const evidence = String(input.evidenceUrl||"").trim();
  if (!reference && !evidence) throw new Error("A payment reference or documentary evidence URL is required.");
  const settlementResult = await client.query(
    "SELECT * FROM marketplace_settlements WHERE id=$1 AND buyer_tenant_id=$2 FOR UPDATE",
    [settlementId,tenantId]
  );
  const settlement = settlementResult.rows[0];
  if (!settlement || !["pending","partially_paid"].includes(settlement.status)) {
    throw new Error("Settlement not found or no longer open for buyer payment.");
  }
  const paidResult = await client.query(
    "SELECT COALESCE(SUM(amount_mxn),0)::numeric(14,2) AS paid FROM marketplace_settlement_payments " +
    "WHERE settlement_id=$1 AND status='confirmed'",
    [settlementId]
  );
  const alreadyPaid = Number(paidResult.rows[0].paid);
  if (alreadyPaid+amount > Number(settlement.net_amount_mxn)+0.005) throw new Error("Payment exceeds the outstanding settlement balance.");
  const { rows } = await client.query(
    "INSERT INTO marketplace_settlement_payments(settlement_id,seller_tenant_id,buyer_tenant_id,amount_mxn," +
    "payment_reference,payment_method,evidence_url,status,actor_user_id) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,'confirmed',$8) RETURNING *",
    [settlementId,settlement.seller_tenant_id,settlement.buyer_tenant_id,amount,reference||null,
      input.paymentMethod||null,evidence||null,userId]
  );
  const paid = alreadyPaid+amount;
  const nextStatus = paid >= Number(settlement.net_amount_mxn)-0.005 ? "paid" : "partially_paid";
  await client.query(
    "UPDATE marketplace_settlements SET status=$2,settled_at=CASE WHEN $2='paid' THEN now() ELSE NULL END WHERE id=$1",
    [settlementId,nextStatus]
  );
  await enqueueAccountingEvent(client,{
    sourceEventKey:"marketplace_payment:"+rows[0].id,sourceType:"marketplace_settlement_payment",
    sourceRecordId:rows[0].id,eventType:"agro.marketplace_payment_confirmed",
    occurredAt:rows[0].paid_at||new Date().toISOString(),
    transactionDate:rows[0].paid_at||new Date(),
    description:"Pago confirmado de compra B2B agropecuaria",amountMxn:amount,
    metadata:{sourceRecordType:"marketplace_settlement_payment",sourceRecordId:rows[0].id,
      settlementId,marketplaceOrderId:settlement.marketplace_order_id,
      sellerTenantId:settlement.seller_tenant_id,buyerTenantId:settlement.buyer_tenant_id,
      settlementStatus:nextStatus}
  },tenantId);
  return {payment:rows[0],settlement:{...settlement,status:nextStatus,settled_at:nextStatus==="paid"?new Date().toISOString():null},
    totalConfirmedMxn:Math.round(paid*100)/100,outstandingMxn:Math.max(0,Math.round((Number(settlement.net_amount_mxn)-paid)*100)/100)};
}

export async function listMarketplaceSettlements(client, tenantId) {
  const { rows } = await client.query(
    "SELECT s.id,s.marketplace_order_id,s.gross_amount_mxn,s.deductions_mxn,s.logistics_amount_mxn," +
    "s.net_amount_mxn,s.status,s.settled_at,s.created_at," +
    "(s.seller_tenant_id=$1) AS is_seller,(s.buyer_tenant_id=$1) AS is_buyer," +
    "(SELECT COALESCE(SUM(p.amount_mxn),0)::numeric(14,2) FROM marketplace_settlement_payments p " +
    "WHERE p.settlement_id=s.id AND p.status='confirmed') AS total_confirmed_mxn," +
    "(SELECT COALESCE(SUM(p.amount_mxn),0)::numeric(14,2) FROM marketplace_settlement_payments p " +
    "WHERE p.settlement_id=s.id AND p.status='confirmed') AS paid_amount_mxn," +
    "(SELECT COALESCE(jsonb_agg(jsonb_build_object('amountMxn',p.amount_mxn,'paymentReference',p.payment_reference," +
    "'paymentMethod',p.payment_method,'evidenceUrl',p.evidence_url,'status',p.status,'paidAt',p.paid_at) " +
    "ORDER BY p.paid_at),'[]'::jsonb) FROM marketplace_settlement_payments p WHERE p.settlement_id=s.id) AS payments " +
    "FROM marketplace_settlements s WHERE s.seller_tenant_id=$1 OR s.buyer_tenant_id=$1 ORDER BY s.created_at DESC LIMIT 250",
    [tenantId]
  );
  return rows;
}
