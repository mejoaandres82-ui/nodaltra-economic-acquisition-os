import assert from "node:assert/strict";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for PostgreSQL RLS integration tests.");
}

const client = new pg.Client({
  connectionString:process.env.DATABASE_URL,
  ssl:process.env.PGSSL==="true"?{rejectUnauthorized:true}:undefined
});
const roleName="nodaltra_ci_rls";

async function tenantTransaction(tenantId, callback) {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE "+roleName);
    await client.query(
      "SELECT set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)",
      [tenantId,"dddddddd-dddd-4ddd-8ddd-dddddddddddd"]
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
    "actual_quantity,available_quantity,status) VALUES($1,$2,$3,'crop','Maíz','kg',100,100,100,'ready') RETURNING id",
    [seller.id,producer.rows[0].id,"CI-"+suffix]
  );
  const offer=await client.query(
    "INSERT INTO offers(tenant_id,production_lot_id,quantity,unit_price_mxn,status) " +
    "VALUES($1,$2,100,8.50,'published') RETURNING id",
    [seller.id,lot.rows[0].id]
  );
  await client.query(
    "INSERT INTO public_marketplace_offers(tenant_id,offer_id,production_lot_id,producer_display_name,commodity," +
    "production_kind,quantity,available_quantity,unit,unit_price_mxn,state,municipality,publication_status,published_at) " +
    "VALUES($1,$2,$3,'Productor CI','Maíz','crop',100,100,'kg',8.50,'Querétaro','Colón','published',now())",
    [seller.id,offer.rows[0].id,lot.rows[0].id]
  );
  const buyerRecord=await client.query(
    "INSERT INTO buyers(tenant_id,legal_name,display_name,buyer_type,state,municipality,verification_status) " +
    "VALUES($1,'Comprador CI SA','Comprador CI','wholesaler','Querétaro','Querétaro','verified') RETURNING id",
    [buyer.id]
  );

  let orderId;
  await tenantTransaction(buyer.id,async()=>{
    const privateSellerRows=await client.query("SELECT id FROM producers WHERE tenant_id=$1",[seller.id]);
    assert.equal(privateSellerRows.rowCount,0,"Buyer tenant must not read another tenant's private producer records.");

    const publicListing=await client.query(
      "SELECT id,tenant_id,commodity,available_quantity FROM public_marketplace_offers WHERE tenant_id=$1",
      [seller.id]
    );
    assert.equal(publicListing.rowCount,1,"Published seller listing must be visible cross-tenant.");

    const order=await client.query(
      "INSERT INTO marketplace_orders(seller_tenant_id,buyer_tenant_id,seller_offer_id,seller_lot_id,buyer_id," +
      "seller_display_name,buyer_display_name,commodity,production_kind,quantity,unit,unit_price_mxn) " +
      "VALUES($1,$2,$3,$4,$5,'Productor CI','Comprador CI','Maíz','crop',10,'kg',8.50) RETURNING id",
      [seller.id,buyer.id,offer.rows[0].id,lot.rows[0].id,buyerRecord.rows[0].id]
    );
    orderId=order.rows[0].id;
    const visible=await client.query("SELECT id FROM marketplace_orders WHERE id=$1",[orderId]);
    assert.equal(visible.rowCount,1,"Buyer tenant must see its own order.");
    await client.query(
      "INSERT INTO marketplace_order_events(marketplace_order_id,seller_tenant_id,buyer_tenant_id,event_type,payload) " +
      "VALUES($1,$2,$3,'requested','{}'::jsonb)",
      [orderId,seller.id,buyer.id]
    );
  });

  await tenantTransaction(seller.id,async()=>{
    const ownProducer=await client.query("SELECT id FROM producers WHERE tenant_id=$1",[seller.id]);
    assert.equal(ownProducer.rowCount,1,"Seller tenant must read its own producer record.");
    const visibleOrder=await client.query("SELECT id FROM marketplace_orders WHERE id=$1",[orderId]);
    assert.equal(visibleOrder.rowCount,1,"Seller tenant must see its counterparty order.");
    const visibleEvent=await client.query("SELECT id FROM marketplace_order_events WHERE marketplace_order_id=$1",[orderId]);
    assert.equal(visibleEvent.rowCount,1,"Seller tenant must see the shared order event.");
  });

  await tenantTransaction(outsider.id,async()=>{
    const privateRows=await client.query("SELECT id FROM producers WHERE tenant_id=$1",[seller.id]);
    assert.equal(privateRows.rowCount,0,"Unrelated tenant must not read seller's private data.");
    const orderRows=await client.query("SELECT id FROM marketplace_orders WHERE id=$1",[orderId]);
    assert.equal(orderRows.rowCount,0,"Unrelated tenant must not see a bilateral order.");
    const eventRows=await client.query("SELECT id FROM marketplace_order_events WHERE marketplace_order_id=$1",[orderId]);
    assert.equal(eventRows.rowCount,0,"Unrelated tenant must not see bilateral order events.");
  });

  let denied=false;
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE "+roleName);
    await client.query(
      "SELECT set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)",
      [buyer.id,"dddddddd-dddd-4ddd-8ddd-dddddddddddd"]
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

  process.stdout.write("PostgreSQL RLS integration passed: private isolation, public listing visibility, bilateral order access, event access and cross-tenant write denial.\n");
} finally {
  await client.end().catch(()=>{});
}
