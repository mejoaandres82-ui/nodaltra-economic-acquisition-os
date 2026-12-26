import { hashPassword, normalizeEmail } from "../saas/auth.mjs";
import { validateProductionLot, validateMarketObservation, assessLossRisk, matchSupplyToDemand } from "./domain.mjs";

export async function bootstrapTenant({ tenantName, tenantSlug, displayName, email, password }, pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(72419031)");
    const existing = await client.query("SELECT 1 FROM saas_tenants LIMIT 1");
    if (existing.rowCount) throw new Error("Initial tenant bootstrap has already been completed.");
    const userEmail = normalizeEmail(email);
    const passwordHash = await hashPassword(password);
    const tenant = await client.query(
      "INSERT INTO saas_tenants(slug,name) VALUES($1,$2) RETURNING id,slug,name",
      [String(tenantSlug).toLowerCase(),String(tenantName).trim()]
    );
    const user = await client.query(
      "INSERT INTO saas_users(email,password_hash,display_name) VALUES($1,$2,$3) RETURNING id,email,display_name",
      [userEmail,passwordHash,String(displayName || "").trim()]
    );
    await client.query(
      "INSERT INTO saas_memberships(tenant_id,user_id,role) VALUES($1,$2,'owner')",
      [tenant.rows[0].id,user.rows[0].id]
    );
    await client.query("COMMIT");
    return { tenant:tenant.rows[0], user:user.rows[0], role:"owner", userId:user.rows[0].id, tenantId:tenant.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function registerTenant({ tenantName, tenantSlug, displayName, email, password }, pool, verifyPassword) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[String(tenantSlug||"").toLowerCase()]);
    const slug=String(tenantSlug||"").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{2,47}$/.test(slug)) throw new Error("tenantSlug must be 3 to 48 lowercase letters, numbers or hyphens.");
    const userEmail=normalizeEmail(email);
    const tenant=await client.query(
      "INSERT INTO saas_tenants(slug,name) VALUES($1,$2) RETURNING id,slug,name",
      [slug,requiredTenantName(tenantName)]
    );
    const existing=await client.query("SELECT id,email,display_name,password_hash FROM saas_users WHERE lower(email)=lower($1)",[userEmail]);
    let user;
    if (existing.rows[0]) {
      if (!(await verifyPassword(password,existing.rows[0].password_hash))) {
        throw new Error("This email already has an account. Enter its existing password to add another workspace.");
      }
      user={id:existing.rows[0].id,email:existing.rows[0].email,display_name:existing.rows[0].display_name};
    } else {
      const passwordHash=await hashPassword(password);
      const inserted=await client.query(
        "INSERT INTO saas_users(email,password_hash,display_name) VALUES($1,$2,$3) RETURNING id,email,display_name",
        [userEmail,passwordHash,String(displayName||"").trim()]
      );
      user=inserted.rows[0];
    }
    await client.query("INSERT INTO saas_memberships(tenant_id,user_id,role) VALUES($1,$2,'owner')",[tenant.rows[0].id,user.id]);
    await client.query("COMMIT");
    return {tenant:tenant.rows[0],user,role:"owner",userId:user.id,tenantId:tenant.rows[0].id};
  } catch (error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  } finally {
    client.release();
  }
}
function requiredTenantName(value) {
  const name=String(value||"").trim();
  if (!name||name.length>160) throw new Error("tenantName is required and must be 160 characters or less.");
  return name;
}

export async function loginUser({ tenantSlug,email }, password, pool, verifyPassword) {
  const { rows } = await pool.query(
    "SELECT u.id AS user_id,u.email,u.password_hash,u.display_name,t.id AS tenant_id,t.slug,t.name AS tenant_name,m.role " +
    "FROM saas_users u JOIN saas_memberships m ON m.user_id=u.id " +
    "JOIN saas_tenants t ON t.id=m.tenant_id " +
    "WHERE lower(u.email)=lower($1) AND t.slug=$2 AND t.status='active' LIMIT 1",
    [normalizeEmail(email),String(tenantSlug ?? "").trim().toLowerCase()]
  );
  if (!rows[0] || !(await verifyPassword(password,rows[0].password_hash))) return null;
  return {
    userId:rows[0].user_id,tenantId:rows[0].tenant_id,role:rows[0].role,
    user:{ id:rows[0].user_id,email:rows[0].email,displayName:rows[0].display_name },
    tenant:{ id:rows[0].tenant_id,slug:rows[0].slug,name:rows[0].tenant_name }
  };
}

export async function createTenantMember(client, input) {
  const email = normalizeEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  const role = input.role || "operator";
  if (!["admin","operator","viewer"].includes(role)) throw new Error("Invalid member role.");
  const inserted = await client.query(
    "INSERT INTO saas_users(email,password_hash,display_name) VALUES($1,$2,$3) " +
    "ON CONFLICT (email) DO NOTHING RETURNING id,email,display_name",
    [email,passwordHash,String(input.displayName || "").trim()]
  );
  let member = inserted.rows[0];
  if (!member) {
    const existing = await client.query("SELECT id,email,display_name FROM saas_users WHERE lower(email)=lower($1)",[email]);
    member = existing.rows[0];
  }
  if (!member) throw new Error("Unable to resolve the invited account.");
  await client.query(
    "INSERT INTO saas_memberships(tenant_id,user_id,role) VALUES($1,$2,$3) " +
    "ON CONFLICT (tenant_id,user_id) DO UPDATE SET role=EXCLUDED.role",
    [input.tenantId,member.id,role]
  );
  return { user:member,role,accountExisted:inserted.rowCount===0 };
}

export async function dashboard(client) {
  const [producers,lots,buyers,offers,orders,shipments,risk] = await Promise.all([
    client.query("SELECT count(*)::int AS count FROM producers"),
    client.query("SELECT count(*)::int AS count,COALESCE(sum(available_quantity-reserved_quantity),0)::numeric AS available FROM production_lots WHERE status NOT IN ('sold','lost','closed')"),
    client.query("SELECT count(*)::int AS count FROM buyers"),
    client.query("SELECT count(*)::int AS count FROM offers WHERE status='published'"),
    client.query("SELECT count(*)::int AS count FROM orders WHERE status IN ('requested','accepted','confirmed')"),
    client.query("SELECT count(*)::int AS count FROM shipments WHERE status IN ('ready','dispatched','in_transit','delayed','incident')"),
    client.query("SELECT count(*)::int AS count FROM loss_assessments WHERE risk_level IN ('high','critical') AND assessed_at > now()-interval '30 days'")
  ]);
  return {
    producers:producers.rows[0].count,activeLots:lots.rows[0].count,
    availableQuantity:lots.rows[0].available,buyers:buyers.rows[0].count,
    publishedOffers:offers.rows[0].count,openOrders:orders.rows[0].count,
    activeShipments:shipments.rows[0].count,highRiskLotsRecent:risk.rows[0].count
  };
}

export async function createProductionSite(client,input,tenantId,userId) {
  if(input.elevationM!==undefined&&input.elevationM!==null&&input.elevationM!==""){
    const elevation=Number(input.elevationM);
    if(!Number.isInteger(elevation)||elevation < -500||elevation > 9000)throw new Error("elevationM must be an integer between -500 and 9000 metres.");
  }
  const { rows } = await client.query(
    "INSERT INTO production_sites(tenant_id,producer_id,name,site_type,state,municipality,locality,latitude,longitude,elevation_m,storage_capacity,storage_capacity_unit) " +
    "SELECT $1,p.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM producers p WHERE p.id=$2 RETURNING *",
    [tenantId,input.producerId,String(input.name || "").trim(),input.siteType,String(input.state || "").trim(),
      String(input.municipality || "").trim(),input.locality || null,input.latitude ?? null,input.longitude ?? null,
      input.elevationM ?? null,input.storageCapacity ?? null,input.storageCapacityUnit || null]
  );
  if (!rows[0]) throw new Error("Producer not found in this tenant or required site fields are invalid.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'created','production_site',$3)",[tenantId,userId,rows[0].id]);
  return rows[0];
}

export async function listProducers(client) {
  const { rows } = await client.query("SELECT * FROM producers ORDER BY updated_at DESC LIMIT 300");
  return rows;
}
export async function createProducer(client, input) {
  const type = String(input.producerType || "");
  if (!["agricultural","livestock","mixed"].includes(type)) throw new Error("Invalid producerType.");
  const { rows } = await client.query(
    "INSERT INTO producers(tenant_id,legal_name,display_name,producer_type,tax_id,phone,email,state,municipality,locality,latitude,longitude,notes) " +
    "VALUES(nodaltra_current_tenant_id(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
    [String(input.legalName || "").trim(),String(input.displayName || input.legalName || "").trim(),type,
     input.taxId || null,input.phone || null,input.email || null,String(input.state || "").trim(),
     String(input.municipality || "").trim(),input.locality || null,input.latitude ?? null,input.longitude ?? null,input.notes || null]
  );
  if (!rows[0].legal_name || !rows[0].state || !rows[0].municipality) throw new Error("Producer legalName, state and municipality are required.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES(nodaltra_current_tenant_id(),nodaltra_current_user_id(),'created','producer',$1)",[rows[0].id]);
  return rows[0];
}

export async function listLots(client) {
  const { rows } = await client.query(
    "SELECT l.*,p.display_name AS producer_name, s.name AS site_name " +
    "FROM production_lots l JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id " +
    "LEFT JOIN production_sites s ON s.id=l.site_id AND s.tenant_id=l.tenant_id " +
    "ORDER BY l.updated_at DESC LIMIT 500"
  );
  return rows;
}

export async function createLot(client, rawInput, tenantId, userId) {
  const input = validateProductionLot(rawInput);
  const producerId = rawInput.producerId;
  const producer = await client.query("SELECT id FROM producers WHERE id=$1",[producerId]);
  if (!producer.rows[0]) throw new Error("Producer not found in this tenant.");
  if (rawInput.siteId) {
    const site = await client.query("SELECT id FROM production_sites WHERE id=$1 AND producer_id=$2",[rawInput.siteId,producerId]);
    if (!site.rows[0]) throw new Error("Production site does not belong to this producer.");
  }
  const { rows } = await client.query(
    "INSERT INTO production_lots(tenant_id,producer_id,site_id,lot_code,production_kind,commodity,variety_or_breed,unit,planned_quantity,actual_quantity,available_quantity,reserved_quantity,expected_harvest_at,harvested_at,expires_at,shelf_life_days,quality_grade,notes) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *",
    [tenantId,producerId,rawInput.siteId || null,input.lotCode,input.productionKind,input.commodity,input.varietyOrBreed,
     input.unit,input.plannedQuantity,input.actualQuantity,input.availableQuantity,input.reservedQuantity,
     input.expectedHarvestAt,input.harvestedAt,input.expiresAt,input.shelfLifeDays,input.qualityGrade,input.notes]
  );
  if (input.productionKind === "livestock") {
    const species = rawInput.species;
    const outputType = rawInput.outputType;
    if (species && outputType) {
      await client.query(
        "INSERT INTO livestock_batch_metrics(tenant_id,production_lot_id,species,output_type,animal_count,average_live_weight_kg,feed_cover_days,mortality_30d_pct,next_sale_at) " +
        "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [tenantId,rows[0].id,species,outputType,rawInput.animalCount ?? null,rawInput.averageLiveWeightKg ?? null,
         rawInput.feedCoverDays ?? null,rawInput.mortality30dPct ?? null,rawInput.nextSaleAt || null]
      );
    }
  }
  await client.query(
    "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'lot_created',$3::jsonb,$4)",
    [tenantId,rows[0].id,JSON.stringify({lotCode:input.lotCode,commodity:input.commodity,quantity:input.availableQuantity,unit:input.unit}),userId]
  );
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'created','production_lot',$3)",[tenantId,userId,rows[0].id]);
  return rows[0];
}

export async function assessLot(client, lotId, input, tenantId, userId) {
  const { rows } = await client.query(
    "SELECT l.*,m.feed_cover_days,m.mortality_30d_pct FROM production_lots l " +
    "LEFT JOIN livestock_batch_metrics m ON m.tenant_id=l.tenant_id AND m.production_lot_id=l.id WHERE l.id=$1",
    [lotId]
  );
  const lot = rows[0];
  if (!lot) return null;
  const assessment = assessLossRisk({
    ...input,productionKind:lot.production_kind,availableQuantity:Number(lot.available_quantity),
    reservedQuantity:Number(lot.reserved_quantity),feedCoverDays:input.feedCoverDays ?? lot.feed_cover_days,
    mortality30dPct:input.mortality30dPct ?? lot.mortality_30d_pct
  });
  const saved = await client.query(
    "INSERT INTO loss_assessments(tenant_id,production_lot_id,model_version,risk_score,risk_level,exposed_quantity,factors,recommended_actions) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb) RETURNING *",
    [tenantId,lotId,assessment.modelVersion,assessment.riskScore,assessment.riskLevel,
     assessment.exposedQuantity,JSON.stringify(assessment.factors),JSON.stringify(assessment.recommendedActions)]
  );
  await client.query(
    "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'loss_recorded',$3::jsonb,$4)",
    [tenantId,lotId,JSON.stringify({assessmentId:saved.rows[0].id,riskScore:assessment.riskScore,riskLevel:assessment.riskLevel}),userId]
  );
  return { assessment:saved.rows[0], interpretation:assessment.disclaimer, calibration:assessment.calibration };
}

export async function listBuyers(client) {
  const { rows } = await client.query("SELECT * FROM buyers ORDER BY updated_at DESC LIMIT 300");
  return rows;
}
export async function createBuyer(client,input) {
  const { rows } = await client.query(
    "INSERT INTO buyers(tenant_id,legal_name,display_name,buyer_type,tax_id,contact_name,email,phone,state,municipality,destination_notes) " +
    "VALUES(nodaltra_current_tenant_id(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
    [String(input.legalName || "").trim(),String(input.displayName || input.legalName || "").trim(),
     input.buyerType || "business",input.taxId || null,input.contactName || null,input.email || null,
     input.phone || null,String(input.state || "").trim(),String(input.municipality || "").trim(),input.destinationNotes || null]
  );
  if (!rows[0].legal_name || !rows[0].state || !rows[0].municipality) throw new Error("Buyer legalName, state and municipality are required.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES(nodaltra_current_tenant_id(),nodaltra_current_user_id(),'created','buyer',$1)",[rows[0].id]);
  return rows[0];
}

export async function createRequirement(client,input,tenantId) {
  const { rows } = await client.query(
    "INSERT INTO buyer_requirements(tenant_id,buyer_id,commodity,production_kind,quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until,destination_state,destination_municipality) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
    [tenantId,input.buyerId,String(input.commodity || "").trim(),input.productionKind,input.quantity,input.unit,
     input.minimumQuality ?? null,input.targetPriceMxn ?? null,input.neededFrom || null,input.neededUntil || null,
     String(input.destinationState || "").trim(),String(input.destinationMunicipality || "").trim()]
  );
  return rows[0];
}

export async function getMatches(client) {
  const [offers,requirements]=await Promise.all([
    client.query(
      "SELECT o.id AS offer_id,l.id,l.commodity,l.production_kind,l.unit,"+
      "LEAST(o.quantity-o.reserved_quantity,l.available_quantity-l.reserved_quantity) AS available_quantity,"+
      "0::numeric AS reserved_quantity,o.unit_price_mxn,l.quality_grade,o.available_from,o.available_until,"+
      "ps.state,ps.municipality,p.display_name AS producer_name "+
      "FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id "+
      "JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id "+
      "LEFT JOIN production_sites ps ON ps.id=l.site_id AND ps.tenant_id=l.tenant_id "+
      "WHERE o.status='published' AND p.verification_status='verified' "+
      "AND o.quantity-o.reserved_quantity>0 AND l.available_quantity-l.reserved_quantity>0"
    ),
    client.query(
      "SELECT r.*,b.display_name AS buyer_name FROM buyer_requirements r "+
      "JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id "+
      "WHERE r.status='open' AND b.verification_status='verified'"
    )
  ]);
  return matchSupplyToDemand(offers.rows,requirements.rows);
}

export async function createOffer(client,input,tenantId) {
  const { rows } = await client.query(
    "INSERT INTO offers(tenant_id,production_lot_id,quantity,unit_price_mxn,minimum_quality,available_from,available_until,delivery_terms,status) " +
    "SELECT $1,l.id,$3,$4,$5,$6,$7,$8,'published' FROM production_lots l " +
    "JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id " +
    "LEFT JOIN agri_recovered_product_controls rpc ON rpc.tenant_id=l.tenant_id AND rpc.output_lot_id=l.id " +
    "WHERE l.id=$2 AND p.verification_status='verified' AND l.available_quantity-l.reserved_quantity >= $3 " +
    "AND l.status IN ('ready','harvested','stored') " +
    "AND (l.production_kind<>'recovered_material' OR rpc.review_status='approved') RETURNING *",
    [tenantId,input.productionLotId,input.quantity,input.unitPriceMxn,input.minimumQuality ?? null,
     input.availableFrom || null,input.availableUntil || null,input.deliveryTerms || null]
  );
  if (!rows[0]) throw new Error("Lot is not in a publishable state or available quantity is insufficient.");
  return rows[0];
}
export async function listOffers(client) {
  const { rows } = await client.query(
    "SELECT o.*,l.commodity,l.unit,l.producer_id FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id " +
    "WHERE o.status IN ('published','reserved') ORDER BY o.created_at DESC LIMIT 300"
  );
  return rows;
}

export async function createShipment(client,input,tenantId) {
  const { rows } = await client.query(
    "INSERT INTO shipments(tenant_id,order_id,carrier_name,vehicle_reference,origin,destination,planned_dispatch_at,estimated_arrival_at,cold_chain_required,min_temperature_c,max_temperature_c) " +
    "SELECT $1,o.id,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9,$10,$11 FROM orders o WHERE o.id=$2 AND o.status IN ('accepted','confirmed') RETURNING *",
    [tenantId,input.orderId,input.carrierName || null,input.vehicleReference || null,
     JSON.stringify(input.origin || {}),JSON.stringify(input.destination || {}),
     input.plannedDispatchAt || null,input.estimatedArrivalAt || null,input.coldChainRequired === true,
     input.minTemperatureC ?? null,input.maxTemperatureC ?? null]
  );
  if (!rows[0]) throw new Error("An accepted or confirmed order is required before creating a shipment.");
  return rows[0];
}
export async function listShipments(client) {
  const { rows } = await client.query("SELECT * FROM shipments ORDER BY created_at DESC LIMIT 300");
  return rows;
}

export async function recordShipmentEvent(client,shipmentId,input,tenantId,userId,eventResult) {
  const shipment = await client.query(
    "SELECT s.*,o.id AS order_id,o.status AS order_status,o.quantity AS order_quantity,o.offer_id,"+
    "f.production_lot_id,f.reserved_quantity AS offer_reserved,l.available_quantity,l.reserved_quantity AS lot_reserved "+
    "FROM shipments s JOIN orders o ON o.id=s.order_id AND o.tenant_id=s.tenant_id "+
    "JOIN offers f ON f.id=o.offer_id AND f.tenant_id=o.tenant_id "+
    "JOIN production_lots l ON l.id=f.production_lot_id AND l.tenant_id=f.tenant_id "+
    "WHERE s.id=$1 FOR UPDATE OF s,o,f,l",[shipmentId]
  );
  const row=shipment.rows[0];
  if (!row) return null;
  if (row.status==="delivered" && input.eventType!=="temperature_reading") {
    throw new Error("Shipment is already delivered; a second commercial delivery event is not allowed.");
  }
  if (input.eventType==="delivered" && !row.dispatched_at) {
    throw new Error("Shipment must have a dispatch event before delivery can be confirmed.");
  }
  if (input.eventType==="delivered" && row.status==="incident" &&
      !["accepted","rejected","quarantined"].includes(input.qualityDisposition)) {
    throw new Error("A human quality disposition (accepted, rejected or quarantined) is required after a shipment incident.");
  }
  if (input.eventType==="cancelled" && row.dispatched_at) {
    throw new Error("A dispatched shipment cannot be cancelled; create an incident/return workflow.");
  }
  const eventNotes=[
    input.notes||"",
    input.qualityDisposition ? "Quality disposition: "+input.qualityDisposition : ""
  ].filter(Boolean).join("\n");
  const {rows:events}=await client.query(
    "INSERT INTO shipment_events(tenant_id,shipment_id,event_type,latitude,longitude,temperature_c,notes,evidence_url,actor_user_id) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",
    [tenantId,shipmentId,input.eventType,input.latitude??null,input.longitude??null,
      eventResult.temperatureC,eventNotes||null,input.evidenceUrl||null,userId]
  );

  let status=row.status;
  if (input.eventType==="ready") status="ready";
  if (input.eventType==="dispatched") status="dispatched";
  if (input.eventType==="checkpoint") status="in_transit";
  if (input.eventType==="delay" || input.eventType==="incident" || eventResult.coldChainExcursion) status="incident";
  if (input.eventType==="delivered") status="delivered";
  if (input.eventType==="cancelled") status="cancelled";

  await client.query(
    "UPDATE shipments SET status=$1,dispatched_at=CASE WHEN $2='dispatched' AND dispatched_at IS NULL THEN now() ELSE dispatched_at END,"+
    "delivered_at=CASE WHEN $2='delivered' THEN now() ELSE delivered_at END,updated_at=now() WHERE id=$3",
    [status,input.eventType,shipmentId]
  );

  let orderStatus=row.order_status;
  let inventoryReconciled=false;
  if (["dispatched","checkpoint"].includes(input.eventType) && ["accepted","confirmed"].includes(row.order_status)) {
    orderStatus="in_transit";
    await client.query("UPDATE orders SET status='in_transit',updated_at=now() WHERE id=$1",[row.order_id]);
  }
  if (input.eventType==="cancelled") {
    if (["accepted","confirmed"].includes(row.order_status)) {
      await client.query("UPDATE offers SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status='published',updated_at=now() WHERE id=$2",
        [row.order_quantity,row.offer_id]);
      await client.query("UPDATE production_lots SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status=CASE WHEN reserved_quantity-$1=0 THEN 'ready' ELSE 'partially_reserved' END,updated_at=now() WHERE id=$2",
        [row.order_quantity,row.production_lot_id]);
    }
    orderStatus="cancelled";
    await client.query("UPDATE orders SET status='cancelled',updated_at=now() WHERE id=$1",[row.order_id]);
  }
  if (input.eventType==="delivered") {
    orderStatus=row.status==="incident" && input.qualityDisposition!=="accepted" ? "disputed" : "delivered";
    if (!["delivered","cancelled"].includes(row.order_status)) {
      const quantity=Number(row.order_quantity);
      if (Number(row.available_quantity)<quantity || Number(row.lot_reserved)<quantity || Number(row.offer_reserved)<quantity) {
        throw new Error("Inventory reservation does not reconcile with the delivered order; delivery is recorded but inventory reconciliation must be reviewed.");
      }
      await client.query(
        "UPDATE production_lots SET available_quantity=available_quantity-$1,reserved_quantity=reserved_quantity-$1,"+
        "status=CASE WHEN available_quantity-$1<=0 THEN 'sold' WHEN reserved_quantity-$1>0 THEN 'partially_reserved' ELSE 'ready' END,updated_at=now() WHERE id=$2",
        [quantity,row.production_lot_id]
      );
      await client.query(
        "UPDATE offers SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status=CASE WHEN reserved_quantity-$1=0 THEN 'published' ELSE 'reserved' END,updated_at=now() WHERE id=$2",
        [quantity,row.offer_id]
      );
      inventoryReconciled=true;
    }
    await client.query("UPDATE orders SET status=$1,updated_at=now() WHERE id=$2",[orderStatus,row.order_id]);
  }

  const traceType=eventResult.coldChainExcursion ? "temperature_excursion" :
    input.eventType==="dispatched" ? "dispatched" :
    input.eventType==="delivered" ? "received" : null;
  if (traceType) {
    await client.query(
      "INSERT INTO traceability_events(tenant_id,production_lot_id,shipment_id,event_type,payload,actor_user_id) "+
      "VALUES($1,$2,$3,$4,$5::jsonb,$6)",
      [tenantId,row.production_lot_id,shipmentId,traceType,
        JSON.stringify({eventType:input.eventType,temperatureC:eventResult.temperatureC,
          coldChainExcursion:eventResult.coldChainExcursion,qualityDisposition:input.qualityDisposition||null}),userId]
    );
  }
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) "+
    "VALUES($1,$2,'shipment_event','shipment',$3,$4::jsonb)",
    [tenantId,userId,shipmentId,JSON.stringify({eventType:input.eventType,coldChainExcursion:eventResult.coldChainExcursion,
      qualityDisposition:input.qualityDisposition||null,orderStatus,inventoryReconciled})]
  );
  return {event:events[0],shipmentStatus:status,orderStatus,coldChainExcursion:eventResult.coldChainExcursion,inventoryReconciled};
}

export async function createMarketObservation(client,input,tenantId) {
  const validated = validateMarketObservation(input);
  const { rows } = await client.query(
    "INSERT INTO market_observations(tenant_id,source_code,source_url,source_class,commodity,production_kind,market_name,state,observed_on,price_min_mxn,price_typical_mxn,price_max_mxn,unit,notes) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
    [tenantId,String(input.sourceCode || "").trim(),String(input.sourceUrl || "").trim(),validated.sourceClass,
     String(input.commodity || "").trim(),input.productionKind,input.marketName || null,input.state || null,
     input.observedOn,validated.priceMinMxn,validated.priceTypicalMxn,validated.priceMaxMxn,input.unit,input.notes || null]
  );
  return rows[0];
}
export async function listMarketObservations(client,{commodity,limit=100}={}) {
  const values = [];
  let where = "";
  if (commodity) { values.push(commodity); where = "WHERE commodity=$1"; }
  values.push(Math.max(1,Math.min(500,Number(limit)||100)));
  const { rows } = await client.query(
    "SELECT * FROM market_observations "+where+" ORDER BY observed_on DESC LIMIT $"+values.length,values
  );
  return rows;
}
export async function listTraceability(client,lotId) {
  const { rows } = await client.query(
    "SELECT * FROM traceability_events WHERE production_lot_id=$1 ORDER BY occurred_at ASC",[lotId]
  );
  return rows;
}
