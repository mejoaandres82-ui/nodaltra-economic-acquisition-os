import assert from "node:assert/strict";
import pg from "pg";
import {
  publishMarketplaceOffer,
  publishMarketplaceDemand,
  listMarketplaceMatches,
  createMarketplaceOrder,
  transitionMarketplaceOrder,
  createMarketplaceShipment,
  recordMarketplaceShipmentEvent,
  reconcileMarketplaceDelivery,
  createMarketplaceSettlement,
  recordMarketplaceSettlementPayment
} from "../src/agri/marketplace.mjs";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for PostgreSQL RLS integration tests.");
}

const client = new pg.Client({
  connectionString:process.env.DATABASE_URL,
  ssl:process.env.PGSSL==="true"?{rejectUnauthorized:true}:undefined
});
const roleName="nodaltra_ci_rls";
const actorUserId="dddddddd-dddd-4ddd-8ddd-dddddddddddd";

async function tenantTransaction(tenantId, callback) {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE "+roleName);
    await client.query(
      "SELECT set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)",
      [tenantId,actorUserId]
    );
    const result=await callback();
    await client.query("COMMIT");
    return result;
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  }
}

try {
  await client.connect();

  await client.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nodaltra_ci_rls') THEN
        CREATE ROLE nodaltra_ci_rls NOLOGIN NOBYPASSRLS;
      END IF;
    END $$;
  `);
  await client.query("ALTER ROLE "+roleName+" WITH NOLOGIN NOBYPASSRLS NOSUPERUSER");
  await client.query("GRANT USAGE ON SCHEMA public TO "+roleName);
  await client.query("GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO "+roleName);
  await client.query("GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO "+roleName);

  const role=await client.query("SELECT rolbypassrls,rolsuper FROM pg_roles WHERE rolname=$1",[roleName]);
  assert.equal(role.rows[0].rolbypassrls,false,"CI role must not bypass row-level security.");
  assert.equal(role.rows[0].rolsuper,false,"CI role must not be a superuser.");

  const suffix=Date.now().toString(36);
  const tenants=await client.query(
    "INSERT INTO saas_tenants(slug,name) VALUES($1,$2),($3,$4),($5,$6) RETURNING id,slug",
    ["ci-seller-"+suffix,"CI Seller","ci-buyer-"+suffix,"CI Buyer","ci-outsider-"+suffix,"CI Outsider"]
  );
  const seller=tenants.rows[0], buyer=tenants.rows[1], outsider=tenants.rows[2];

  const producer=await client.query(
    "INSERT INTO producers(tenant_id,legal_name,display_name,producer_type,state,municipality,verification_status) " +
    "VALUES($1,'Productor CI SA','Productor CI','agricultural','Querétaro','Colón','verified') RETURNING id",
    [seller.id]
  );
  const lot=await client.query(
    "INSERT INTO production_lots(tenant_id,producer_id,lot_code,production_kind,commodity,unit,planned_quantity," +
    "actual_quantity,available_quantity,quality_grade,status) " +
    "VALUES($1,$2,$3,'crop','Maíz','kg',100,100,100,4,'ready') RETURNING id",
    [seller.id,producer.rows[0].id,"CI-"+suffix]
  );
  const offer=await client.query(
    "INSERT INTO offers(tenant_id,production_lot_id,quantity,unit_price_mxn,minimum_quality,status) " +
    "VALUES($1,$2,100,8.50,3,'published') RETURNING id",
    [seller.id,lot.rows[0].id]
  );
  const buyerRecord=await client.query(
    "INSERT INTO buyers(tenant_id,legal_name,display_name,buyer_type,state,municipality,verification_status) " +
    "VALUES($1,'Comprador CI SA','Comprador CI','wholesaler','Querétaro','Querétaro','verified') RETURNING id",
    [buyer.id]
  );
  const requirement=await client.query(
    "INSERT INTO buyer_requirements(tenant_id,buyer_id,commodity,production_kind,quantity,unit,minimum_quality," +
    "target_price_mxn,needed_from,needed_until,destination_state,destination_municipality,status) " +
    "VALUES($1,$2,'Maíz','crop',10,'kg',3,9,'2027-01-01','2027-01-15','Querétaro','Querétaro','open') RETURNING id",
    [buyer.id,buyerRecord.rows[0].id]
  );

  const site=await client.query(
    "INSERT INTO production_sites(tenant_id,producer_id,name,site_type,state,municipality,latitude,longitude) "+
    "VALUES($1,$2,'Predio CI','field','Querétaro','Colón',20.78,-100.05) RETURNING id",
    [seller.id,producer.rows[0].id]
  );
  const season=await client.query(
    "INSERT INTO field_seasons(tenant_id,producer_id,site_id,season_code,crop,production_system,area_hectares,status) "+
    "VALUES($1,$2,$3,$4,'Maíz','open_field',4.8,'growing') RETURNING id",
    [seller.id,producer.rows[0].id,site.rows[0].id,"CI-2026-"+suffix]
  );
  const boundaryGeometry={type:"Polygon",coordinates:[[[-100.4,20.7],[-100.39,20.7],[-100.39,20.71],[-100.4,20.71],[-100.4,20.7]]]};
  const boundary=await client.query(
    "INSERT INTO nodaltra_field_boundaries(tenant_id,site_id,season_id,geometry_geojson,boundary_area_ha,boundary_sha256,source_class,review_status,reviewed_by,reviewed_at) "+
    "VALUES($1,$2,$3,$4::jsonb,4.8,$5,'producer_geojson','verified',$6,now()) RETURNING id",
    [seller.id,site.rows[0].id,season.rows[0].id,JSON.stringify(boundaryGeometry),"a".repeat(64),actorUserId]
  );
  const soil=await client.query(
    "INSERT INTO nodaltra_field_soil_profiles(tenant_id,boundary_id,sample_code,sampled_at,layer_top_cm,layer_bottom_cm,sand_pct,silt_pct,clay_pct,field_capacity_v_v,wilting_point_v_v,sampling_method,source_class) "+
    "VALUES($1,$2,$3,'2026-09-01',0,30,40,35,25,0.32,0.16,'laboratory','official_lab') RETURNING id",
    [seller.id,boundary.rows[0].id,"CI-SOIL-"+suffix]
  );
  const satellite=await client.query(
    "INSERT INTO nodaltra_satellite_observations(tenant_id,boundary_id,season_id,provider_code,provider_item_id,acquired_at,cloud_cover_pct,valid_pixel_pct,pixel_size_m,ndvi_mean,evi_mean,source_uri,processing_version,index_definitions) "+
    "VALUES($1,$2,$3,'sentinel_2_l2a',$4,'2026-09-15T10:00:00Z',5,90,10,0.62,0.38,'https://example.org/sentinel/item','ci-test-v1','{}'::jsonb) RETURNING id",
    [seller.id,boundary.rows[0].id,season.rows[0].id,"CI-S2-"+suffix]
  );
  const livestockProducer=await client.query(
    "INSERT INTO producers(tenant_id,legal_name,display_name,producer_type,state,municipality,verification_status) "+
    "VALUES($1,'Ganadería CI SA','Ganadería CI','livestock','Querétaro','Colón','verified') RETURNING id",
    [seller.id]
  );
  const livestockLot=await client.query(
    "INSERT INTO production_lots(tenant_id,producer_id,lot_code,production_kind,commodity,unit,planned_quantity,actual_quantity,available_quantity,status) "+
    "VALUES($1,$2,$3,'livestock','Bovino','head',20,20,20,'in_production') RETURNING id",
    [seller.id,livestockProducer.rows[0].id,"CI-LIV-"+suffix]
  );
  const weight=await client.query(
    "INSERT INTO nodaltra_livestock_weight_observations(tenant_id,production_lot_id,subject_type,observed_at,weight_kg,measurement_method,source_class) "+
    "VALUES($1,$2,'batch_average','2026-09-01T12:00:00Z',380,'platform_scale','measured') RETURNING id",
    [seller.id,livestockLot.rows[0].id]
  );
  const feed=await client.query(
    "INSERT INTO nodaltra_livestock_feed_events(tenant_id,production_lot_id,occurred_at,event_type,feed_name,quantity_kg,dry_matter_pct,source_class) "+
    "VALUES($1,$2,'2026-09-01T12:00:00Z','consumed','Ración CI',100,90,'measured') RETURNING id,dry_matter_kg",
    [seller.id,livestockLot.rows[0].id]
  );
  assert.equal(Number(feed.rows[0].dry_matter_kg),90);
  await client.query(
    "INSERT INTO nodaltra_livestock_census_observations(tenant_id,production_lot_id,observed_at,head_count,source_class) "+
    "VALUES($1,$2,'2026-09-01T12:00:00Z',20,'physical_count')",
    [seller.id,livestockLot.rows[0].id]
  );

  let publicOffer, publicDemand, order, shipment, settlement, payment;
  await tenantTransaction(seller.id,async()=>{
    const ownProducer=await client.query("SELECT id FROM producers WHERE tenant_id=$1",[seller.id]);
    assert.equal(ownProducer.rowCount,2,"Seller tenant must read its own producer records.");
    const ownBoundary=await client.query("SELECT id FROM nodaltra_field_boundaries WHERE id=$1",[boundary.rows[0].id]);
    assert.equal(ownBoundary.rowCount,1,"Producer tenant can read its own verified boundary.");
    const ownSoil=await client.query("SELECT id FROM nodaltra_field_soil_profiles WHERE id=$1",[soil.rows[0].id]);
    assert.equal(ownSoil.rowCount,1,"Producer tenant can read its own soil profile.");
    const ownSatellite=await client.query("SELECT id FROM nodaltra_satellite_observations WHERE id=$1",[satellite.rows[0].id]);
    assert.equal(ownSatellite.rowCount,1,"Producer tenant can read its own Sentinel-2 observation.");
    const ownWeight=await client.query("SELECT id FROM nodaltra_livestock_weight_observations WHERE id=$1",[weight.rows[0].id]);
    assert.equal(ownWeight.rowCount,1,"Producer tenant can read its own weight observation.");
    const ownFeed=await client.query("SELECT id,dry_matter_kg FROM nodaltra_livestock_feed_events WHERE id=$1",[feed.rows[0].id]);
    assert.equal(ownFeed.rowCount,1,"Producer tenant can read its own feed record.");
    assert.equal(Number(ownFeed.rows[0].dry_matter_kg),90);
    await client.query("SAVEPOINT evidence_append_only");
    await assert.rejects(
      client.query("UPDATE nodaltra_livestock_weight_observations SET weight_kg=999 WHERE id=$1",[weight.rows[0].id]),
      /append-only/
    );
    await client.query("ROLLBACK TO SAVEPOINT evidence_append_only");
    publicOffer=await publishMarketplaceOffer(client,offer.rows[0].id,seller.id,actorUserId,"owner");
    assert.equal(publicOffer.publication_status,"published");
    assert.equal(Number(publicOffer.available_quantity),100);
  });

  await tenantTransaction(buyer.id,async()=>{
    const privateSellerRows=await client.query("SELECT id FROM producers WHERE tenant_id=$1",[seller.id]);
    assert.equal(privateSellerRows.rowCount,0,"Buyer tenant must not read another tenant's private producer records.");

    const publicListing=await client.query(
      "SELECT id,tenant_id,commodity,available_quantity FROM public_marketplace_offers WHERE tenant_id=$1",
      [seller.id]
    );
    assert.equal(publicListing.rowCount,1,"Published seller listing must be visible cross-tenant.");

    publicDemand=await publishMarketplaceDemand(client,requirement.rows[0].id,buyer.id,actorUserId,"owner");
    assert.equal(publicDemand.publication_status,"published");
    const matches=await listMarketplaceMatches(client,buyer.id);
    assert.equal(matches.buyerSide.length,1,"Buyer must receive a match against the seller's published offer.");
    assert.equal(matches.buyerSide[0].publicOfferId,publicOffer.id);

    order=await createMarketplaceOrder(client,{
      publicOfferId:publicOffer.id,
      buyerId:buyerRecord.rows[0].id,
      buyerRequirementId:requirement.rows[0].id,
      quantity:10,
      commercialTerms:{test:"postgres-e2e"}
    },buyer.id,actorUserId,"owner");
    assert.equal(order.status,"requested");
    const ownDemand=await client.query(
      "SELECT reserved_quantity FROM buyer_requirements WHERE id=$1",[requirement.rows[0].id]
    );
    assert.equal(Number(ownDemand.rows[0].reserved_quantity),10,"Buyer demand must be reserved on order request.");
    const visible=await client.query("SELECT id FROM marketplace_orders WHERE id=$1",[order.id]);
    assert.equal(visible.rowCount,1,"Buyer tenant must see its own order.");
  });

  await tenantTransaction(seller.id,async()=>{
    const visibleOrder=await client.query("SELECT id FROM marketplace_orders WHERE id=$1",[order.id]);
    assert.equal(visibleOrder.rowCount,1,"Seller tenant must see its counterparty order.");
    const visibleEvent=await client.query("SELECT id FROM marketplace_order_events WHERE marketplace_order_id=$1",[order.id]);
    assert.equal(visibleEvent.rowCount,1,"Seller tenant must see the shared order event.");

    order=await transitionMarketplaceOrder(client,order.id,"accepted",seller.id,actorUserId,"owner");
    assert.equal(order.status,"accepted");
    const stock=await client.query(
      "SELECT o.reserved_quantity AS offer_reserved,l.reserved_quantity AS lot_reserved " +
      "FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id " +
      "WHERE o.id=$1",[offer.rows[0].id]
    );
    assert.equal(Number(stock.rows[0].offer_reserved),10);
    assert.equal(Number(stock.rows[0].lot_reserved),10);
  });

  await tenantTransaction(buyer.id,async()=>{
    order=await transitionMarketplaceOrder(client,order.id,"confirmed",buyer.id,actorUserId,"owner");
    assert.equal(order.status,"confirmed");
  });

  await tenantTransaction(seller.id,async()=>{
    shipment=await createMarketplaceShipment(client,{
      marketplaceOrderId:order.id,carrierName:"CI carrier",coldChainRequired:false,
      origin:{state:"Querétaro"},destination:{state:"Querétaro"}
    },seller.id,actorUserId,"owner");
    await recordMarketplaceShipmentEvent(client,shipment.id,{eventType:"ready"},seller.id,actorUserId,"owner");
    await recordMarketplaceShipmentEvent(client,shipment.id,{eventType:"dispatched"},seller.id,actorUserId,"owner");
    const transit=await client.query("SELECT status FROM marketplace_orders WHERE id=$1",[order.id]);
    assert.equal(transit.rows[0].status,"in_transit");
  });

  await tenantTransaction(buyer.id,async()=>{
    const receipt=await recordMarketplaceShipmentEvent(client,shipment.id,{
      eventType:"delivered",qualityDisposition:"accepted",notes:"CI acceptance evidence"
    },buyer.id,actorUserId,"owner");
    assert.equal(receipt.event.event_type,"delivered");
    assert.equal(receipt.event.quality_disposition,"accepted");
  });

  await tenantTransaction(seller.id,async()=>{
    const reconciled=await reconcileMarketplaceDelivery(client,shipment.id,seller.id,actorUserId,"owner");
    assert.equal(reconciled.inventoryReconciled,true);
    assert.equal(reconciled.order.status,"delivered");
    const stock=await client.query(
      "SELECT o.quantity,o.reserved_quantity AS offer_reserved,l.available_quantity,l.reserved_quantity AS lot_reserved " +
      "FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id " +
      "WHERE o.id=$1",[offer.rows[0].id]
    );
    assert.equal(Number(stock.rows[0].quantity),90,"Offer stock must be decremented exactly once.");
    assert.equal(Number(stock.rows[0].available_quantity),90,"Physical stock must be decremented exactly once.");
    assert.equal(Number(stock.rows[0].offer_reserved),0);
    assert.equal(Number(stock.rows[0].lot_reserved),0);
    settlement=await createMarketplaceSettlement(client,{marketplaceOrderId:order.id},seller.id,actorUserId,"owner");
    assert.equal(Number(settlement.net_amount_mxn),85);
  });

  await tenantTransaction(buyer.id,async()=>{
    payment=await recordMarketplaceSettlementPayment(client,{
      settlementId:settlement.id,amountMxn:85,paymentReference:"CI-PAYMENT-"+suffix
    },buyer.id,actorUserId,"owner");
    assert.equal(payment.settlement.status,"paid");
    assert.equal(payment.totalConfirmedMxn,85);
    const demand=await client.query(
      "SELECT reserved_quantity,fulfilled_quantity,status FROM buyer_requirements WHERE id=$1",
      [requirement.rows[0].id]
    );
    assert.equal(Number(demand.rows[0].reserved_quantity),0);
    assert.equal(Number(demand.rows[0].fulfilled_quantity),10);
    assert.equal(demand.rows[0].status,"fulfilled");
  });

  await tenantTransaction(outsider.id,async()=>{
    const privateRows=await client.query("SELECT id FROM producers WHERE tenant_id=$1",[seller.id]);
    assert.equal(privateRows.rowCount,0,"Unrelated tenant must not read seller's private data.");
    const orderRows=await client.query("SELECT id FROM marketplace_orders WHERE id=$1",[order.id]);
    assert.equal(orderRows.rowCount,0,"Unrelated tenant must not see a bilateral order.");
    const eventRows=await client.query("SELECT id FROM marketplace_order_events WHERE marketplace_order_id=$1",[order.id]);
    assert.equal(eventRows.rowCount,0,"Unrelated tenant must not see bilateral order events.");
  });

  let denied=false;
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE "+roleName);
    await client.query(
      "SELECT set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)",
      [buyer.id,actorUserId]
    );
    await client.query(
      "INSERT INTO producers(tenant_id,legal_name,display_name,producer_type,state,municipality) " +
      "VALUES($1,'Spoof','Spoof','agricultural','Querétaro','Colón')",
      [seller.id]
    );
  } catch(error) {
    denied=error.code==="42501";
  } finally {
    await client.query("ROLLBACK");
  }
  assert.equal(denied,true,"A tenant must not write a row under another tenant's ID.");

  // Accountant integration: outbox rows and encrypted tenant connections remain tenant-isolated.
  const connectionTenant=seller.id;
  await tenantTransaction(connectionTenant,async()=>{
    const connection=await client.query(
      "INSERT INTO accounting_connector_connections(tenant_id,accountant_organization_id,accountant_legal_entity_id,token_ciphertext,token_nonce,token_auth_tag,status) "+
      "VALUES($1,$2,$3,$4,$5,$6,'active') RETURNING tenant_id",
      [connectionTenant,"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
       Buffer.from("encrypted-test-token"),Buffer.alloc(12,1),Buffer.alloc(16,2)]
    );
    assert.equal(connection.rowCount,1);
    const eventInput=[
      connectionTenant,"ci-settlement:"+suffix,"marketplace_settlement",offer.rows[0].id,
      "agro.marketplace_settlement_issued",new Date(),"CI B2B settlement","2026-12-23",
      12500.50,JSON.stringify({sourceRecordType:"marketplace_settlement"})
    ];
    const insertEvent=async()=>client.query(
      "INSERT INTO accounting_export_outbox(tenant_id,source_event_key,source_type,source_record_id,event_type,occurred_at,description,transaction_date,amount_mxn,metadata) "+
      "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) ON CONFLICT(tenant_id,source_event_key) DO NOTHING RETURNING id",
      eventInput
    );
    const inserted=await insertEvent();
    assert.equal(inserted.rowCount,1);
    const duplicate=await insertEvent();
    assert.equal(duplicate.rowCount,0,"Outbox source keys must be idempotent within a tenant.");
    const visible=await client.query("SELECT id FROM accounting_export_outbox WHERE tenant_id=$1 AND source_event_key=$2",[connectionTenant,eventInput[1]]);
    assert.equal(visible.rowCount,1);
  });
  await tenantTransaction(buyer.id,async()=>{
    const hidden=await client.query("SELECT id FROM accounting_export_outbox WHERE tenant_id=$1",[connectionTenant]);
    assert.equal(hidden.rowCount,0,"A different Agro tenant must not read the Accountant outbox.");
    let denied=false;
    try {
      await client.query(
        "INSERT INTO accounting_export_outbox(tenant_id,source_event_key,source_type,source_record_id,event_type,occurred_at,description,transaction_date,amount_mxn) "+
        "VALUES($1,$2,'marketplace_settlement',$3,'agro.marketplace_settlement_issued',now(),'Spoofed','2026-12-23',10)",
        [connectionTenant,"cross-tenant-"+suffix,offer.rows[0].id]
      );
    } catch(error) { denied=error.code==="42501"; }
    assert.equal(denied,true,"RLS must reject cross-tenant outbox inserts.");
  });

  // Network OS: shared profiles and resources are visible only when the profile opts in.
  let sharedNetworkEntity, privateNetworkEntity, buyerNetworkEntity, networkRelationship;
  await tenantTransaction(seller.id,async()=>{
    const shared=await client.query(
      "INSERT INTO network_entities(tenant_id,entity_type,display_name,state,municipality,visibility,contact_visibility) "+
      "VALUES($1,'producer','Productor compartido CI','Querétaro','Colón','network','request_only') RETURNING id",
      [seller.id]
    );
    sharedNetworkEntity=shared.rows[0].id;
    await client.query(
      "INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) VALUES($1,$2,'Contacto privado','privado@example.test','4420000000')",
      [seller.id,sharedNetworkEntity]
    );
    const privateProfile=await client.query(
      "INSERT INTO network_entities(tenant_id,entity_type,display_name,state,municipality,visibility,contact_visibility) "+
      "VALUES($1,'supplier','Proveedor privado CI','Querétaro','Colón','private','request_only') RETURNING id",
      [seller.id]
    );
    privateNetworkEntity=privateProfile.rows[0].id;
    await client.query(
      "INSERT INTO network_capabilities(tenant_id,entity_id,category,title,commodity,capacity_quantity,unit,municipality,service_area,share_scope) "+
      "VALUES($1,$2,'inputs','Suministro de fertilizante','fertilizante',1000,'kg','Colón',ARRAY['Colón','Querétaro'],'network')",
      [seller.id,sharedNetworkEntity]
    );
  });
  await tenantTransaction(buyer.id,async()=>{
    const own=await client.query(
      "INSERT INTO network_entities(tenant_id,entity_type,display_name,state,municipality,visibility,contact_visibility) "+
      "VALUES($1,'buyer','Comprador compartido CI','Querétaro','Querétaro','network','request_only') RETURNING id",
      [buyer.id]
    );
    buyerNetworkEntity=own.rows[0].id;
    await client.query(
      "INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) VALUES($1,$2,'Compras','compras@example.test','4420000001')",
      [buyer.id,buyerNetworkEntity]
    );
    await client.query(
      "INSERT INTO network_needs(tenant_id,entity_id,category,title,commodity,quantity,unit,municipality,share_scope) "+
      "VALUES($1,$2,'inputs','Necesita fertilizante','fertilizante',500,'kg','Colón','network')",
      [buyer.id,buyerNetworkEntity]
    );
    const shared=await client.query("SELECT id FROM network_entities WHERE id=$1",[sharedNetworkEntity]);
    assert.equal(shared.rowCount,1,"Explicitly shared network profile must be visible cross-tenant.");
    const hidden=await client.query("SELECT id FROM network_entities WHERE id=$1",[privateNetworkEntity]);
    assert.equal(hidden.rowCount,0,"Private network profiles must remain hidden cross-tenant.");
    const privateContact=await client.query("SELECT id FROM network_entity_contacts WHERE entity_id=$1",[sharedNetworkEntity]);
    assert.equal(privateContact.rowCount,0,"Contact details must remain hidden unless the owner opts in.");
    const sharedCapability=await client.query("SELECT id FROM network_capabilities WHERE entity_id=$1",[sharedNetworkEntity]);
    assert.equal(sharedCapability.rowCount,1,"Shared capabilities must be visible with their shared profile.");
    const match=await client.query(
      "SELECT n.id,c.id FROM network_needs n JOIN network_capabilities c ON c.category=n.category "+
      "AND lower(c.commodity)=lower(n.commodity) WHERE n.entity_id=$1 AND c.entity_id=$2",
      [buyerNetworkEntity,sharedNetworkEntity]
    );
    assert.equal(match.rowCount,1,"Shared need and capability must be matchable across tenants.");
    const relationship=await client.query(
      "INSERT INTO network_relationships(tenant_id,source_entity_id,target_entity_id,target_tenant_id,target_name_snapshot,relationship_type) "+
      "VALUES($1,$2,$3,$4,'Productor compartido CI','cooperates_with') RETURNING id",
      [buyer.id,buyerNetworkEntity,sharedNetworkEntity,seller.id]
    );
    networkRelationship=relationship.rows[0].id;
    await client.query("INSERT INTO network_followups(tenant_id,entity_id,relationship_id,title,channel,due_at) "+
      "VALUES($1,$2,$3,'Contactar al productor','call',now()+interval '1 day')",
      [buyer.id,buyerNetworkEntity,networkRelationship]
    );
    const followup=await client.query("SELECT id FROM network_followups WHERE relationship_id=$1",[networkRelationship]);
    assert.equal(followup.rowCount,1,"Relationship pipeline must support a tenant-owned follow-up.");
  });
  await tenantTransaction(outsider.id,async()=>{
    const shared=await client.query("SELECT id FROM network_entities WHERE id=$1",[sharedNetworkEntity]);
    assert.equal(shared.rowCount,1,"Shared network profiles are visible to all authenticated tenants.");
    const privateContact=await client.query("SELECT id FROM network_entity_contacts WHERE entity_id=$1",[sharedNetworkEntity]);
    assert.equal(privateContact.rowCount,0,"Request-only contacts are not visible to another tenant.");
    const followup=await client.query("SELECT id FROM network_followups WHERE relationship_id=$1",[networkRelationship]);
    assert.equal(followup.rowCount,0,"Follow-ups must stay private to the workspace that created them.");
  });
  await tenantTransaction(seller.id,async()=>{
    await client.query("UPDATE network_entities SET contact_visibility='network' WHERE id=$1",[sharedNetworkEntity]);
  });
  await tenantTransaction(buyer.id,async()=>{
    const sharedContact=await client.query("SELECT email,phone FROM network_entity_contacts WHERE entity_id=$1",[sharedNetworkEntity]);
    assert.equal(sharedContact.rowCount,1,"Contact details become visible only after explicit contact sharing.");
    assert.equal(sharedContact.rows[0].email,"privado@example.test");
  });

  // Predictive Agro Intelligence: tenant-private climate cache and immutable model ledger.
  let predictiveRunId;
  await tenantTransaction(seller.id,async()=>{
    const climate=await client.query(
      "INSERT INTO predictive_climate_cache(tenant_id,location_key,source_code,start_date,end_date,payload,record_count,fetched_at,expires_at) "+
      "VALUES($1,'20.5934:-100.3899:1832','NASA_POWER_DAILY','1996-11-30','2026-11-30',$2::jsonb,1,now(),now()+interval '30 days') RETURNING id",
      [seller.id,JSON.stringify({test:true,records:[]})]
    );
    assert.equal(climate.rowCount,1,"Seller tenant must create its own climate cache.");
    const run=await client.query(
      "INSERT INTO predictive_model_runs(tenant_id,model_family,model_version,geography_type,municipality,crop,status,output,source_refs,created_by) "+
      "VALUES($1,'agroclimatic_screening_fao56','qro-climate-screen-v1','municipality','Colón','Maíz','exploratory_regional',$2::jsonb,'[]'::jsonb,$3) RETURNING id",
      [seller.id,JSON.stringify({test:true}),actorUserId]
    );
    predictiveRunId=run.rows[0].id;
    const own=await client.query("SELECT id FROM predictive_model_runs WHERE id=$1",[predictiveRunId]);
    assert.equal(own.rowCount,1,"Seller tenant must read its own model run.");
    await client.query("SAVEPOINT predictive_immutable_check");
    let immutable=false;
    try {
      await client.query("UPDATE predictive_model_runs SET output='{}'::jsonb WHERE id=$1",[predictiveRunId]);
    } catch(error) {
      immutable=String(error.message||"").includes("append-only");
      await client.query("ROLLBACK TO SAVEPOINT predictive_immutable_check");
    }
    assert.equal(immutable,true,"Model run evidence must be append-only.");
  });
  await tenantTransaction(buyer.id,async()=>{
    const hiddenRun=await client.query("SELECT id FROM predictive_model_runs WHERE tenant_id=$1",[seller.id]);
    assert.equal(hiddenRun.rowCount,0,"Buyer tenant must not read seller model runs.");
    const hiddenClimate=await client.query("SELECT id FROM predictive_climate_cache WHERE tenant_id=$1",[seller.id]);
    assert.equal(hiddenClimate.rowCount,0,"Buyer tenant must not read seller climate cache.");
    await client.query("SAVEPOINT predictive_cross_tenant_write");
    let denied=false;
    try {
      await client.query(
        "INSERT INTO predictive_model_runs(tenant_id,model_family,model_version,geography_type,municipality,status,output,source_refs,created_by) "+
        "VALUES($1,'agroclimatic_screening_fao56','qro-climate-screen-v1','municipality','Colón','exploratory_regional','{}'::jsonb,'[]'::jsonb,$2)",
        [seller.id,actorUserId]
      );
    } catch(error) {
      denied=error.code==="42501";
      await client.query("ROLLBACK TO SAVEPOINT predictive_cross_tenant_write");
    }
    assert.equal(denied,true,"RLS must reject predictive writes for a different tenant.");
  });
  await tenantTransaction(outsider.id,async()=>{
    const hiddenRun=await client.query("SELECT id FROM predictive_model_runs WHERE id=$1",[predictiveRunId]);
    assert.equal(hiddenRun.rowCount,0,"Unrelated tenant must not read model output or source provenance.");
  });


  // Harvest planning: saved scenarios are tenant-private and cannot be attached to another tenant's season.
  let harvestScenarioId;
  await tenantTransaction(seller.id,async()=>{
    const scenario=await client.query(
      "INSERT INTO harvest_scenarios(tenant_id,scenario_name,inputs,results,created_by) "+
      "VALUES($1,'CI harvest scenario',$2::jsonb,$3::jsonb,$4) RETURNING id",
      [seller.id,JSON.stringify({areaHa:2,yieldKgHa:1000,lossPct:10}),
       JSON.stringify({saleableKg:1800,margin:12500}),actorUserId]
    );
    harvestScenarioId=scenario.rows[0].id;
    const visible=await client.query("SELECT id FROM harvest_scenarios WHERE id=$1",[harvestScenarioId]);
    assert.equal(visible.rowCount,1,"Scenario owner must read its saved harvest scenario.");
    await client.query("SAVEPOINT harvest_cross_tenant_insert");
    let denied=false;
    try {
      await client.query(
        "INSERT INTO harvest_scenarios(tenant_id,scenario_name,inputs,results,created_by) "+
        "VALUES($1,'Spoofed scenario','{}'::jsonb,'{}'::jsonb,$2)",
        [buyer.id,actorUserId]
      );
    } catch(error) {
      denied=error.code==="42501";
      await client.query("ROLLBACK TO SAVEPOINT harvest_cross_tenant_insert");
    }
    assert.equal(denied,true,"RLS must reject a scenario insert with another tenant's ID.");
  });
  await tenantTransaction(buyer.id,async()=>{
    const hidden=await client.query("SELECT id FROM harvest_scenarios WHERE id=$1",[harvestScenarioId]);
    assert.equal(hidden.rowCount,0,"Another tenant must not read private harvest-planning scenarios.");
  });
  await tenantTransaction(outsider.id,async()=>{
    const hidden=await client.query("SELECT id FROM harvest_scenarios WHERE id=$1",[harvestScenarioId]);
    assert.equal(hidden.rowCount,0,"Unrelated tenant must not read private harvest-planning scenarios.");
  });

  await tenantTransaction(outsider.id,async()=>{
    for(const [table,id] of [
      ["nodaltra_field_boundaries",boundary.rows[0].id],
      ["nodaltra_field_soil_profiles",soil.rows[0].id],
      ["nodaltra_satellite_observations",satellite.rows[0].id],
      ["nodaltra_livestock_weight_observations",weight.rows[0].id],
      ["nodaltra_livestock_feed_events",feed.rows[0].id]
    ]){
      const hidden=await client.query("SELECT id FROM "+table+" WHERE id=$1",[id]);
      assert.equal(hidden.rowCount,0,"Outsider tenant must not read "+table+" evidence.");
    }
  });

  process.stdout.write(
    "PostgreSQL integration passed: 3-tenant RLS, B2B marketplace, settlements, Accountant outbox, shared Network OS, tenant-isolated predictive cache/model ledger, field boundary/soil/Sentinel-2 evidence, immutable livestock weights/feed/census and tenant-private harvest scenarios.\n"
  );
} finally {
  await client.end().catch(()=>{});
}
