export async function createOrder(client,input,tenantId) {
  const quantity = Number(input.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Order quantity must be positive.");
  const { rows } = await client.query(
    "SELECT o.*,l.unit,l.available_quantity,l.reserved_quantity AS lot_reserved " +
    "FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id " +
    "WHERE o.id=$1 AND o.status='published' FOR UPDATE OF o,l",
    [input.offerId]
  );
  const offer = rows[0];
  if (!offer) throw new Error("Published offer not found.");
  const remainingOffer = Number(offer.quantity)-Number(offer.reserved_quantity);
  const remainingLot = Number(offer.available_quantity)-Number(offer.lot_reserved);
  if (quantity > remainingOffer || quantity > remainingLot) throw new Error("Requested quantity exceeds verified available quantity.");
  const buyer = await client.query("SELECT id FROM buyers WHERE id=$1 AND verification_status='verified'",[input.buyerId]);
  if (!buyer.rows[0]) throw new Error("Buyer must be verified before placing an order.");
  const { rows:created } = await client.query(
    "INSERT INTO orders(tenant_id,offer_id,buyer_id,quantity,unit_price_mxn,delivery_due_at,commercial_terms) " +
    "VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING *",
    [tenantId,input.offerId,input.buyerId,quantity,offer.unit_price_mxn,input.deliveryDueAt || null,
     JSON.stringify(input.commercialTerms || {})]
  );
  return created[0];
}

export async function transitionOrder(client,orderId,nextStatus,tenantId,userId) {
  if (!["accepted","confirmed","cancelled"].includes(nextStatus)) throw new Error("Unsupported order transition.");
  const { rows } = await client.query(
    "SELECT o.*,f.production_lot_id,f.quantity AS offer_quantity,f.reserved_quantity AS offer_reserved,"+
    "l.available_quantity,l.reserved_quantity AS lot_reserved " +
    "FROM orders o JOIN offers f ON f.id=o.offer_id AND f.tenant_id=o.tenant_id " +
    "JOIN production_lots l ON l.id=f.production_lot_id AND l.tenant_id=f.tenant_id " +
    "WHERE o.id=$1 FOR UPDATE OF o,f,l",
    [orderId]
  );
  const row = rows[0];
  if (!row) return null;
  if (nextStatus === "accepted" || nextStatus === "confirmed") {
    if (!["requested","accepted"].includes(row.status)) throw new Error("Order cannot be accepted from its current status.");
    if (row.status === "requested") {
      const remainingOffer = Number(row.offer_quantity)-Number(row.offer_reserved);
      const remainingLot = Number(row.available_quantity)-Number(row.lot_reserved);
      if (Number(row.quantity) > remainingOffer || Number(row.quantity) > remainingLot) throw new Error("Inventory changed; there is no longer enough available quantity.");
      await client.query("UPDATE offers SET reserved_quantity=reserved_quantity+$1,status=CASE WHEN reserved_quantity+$1>=quantity THEN 'reserved' ELSE status END,updated_at=now() WHERE id=$2",[row.quantity,row.offer_id]);
      await client.query("UPDATE production_lots SET reserved_quantity=reserved_quantity+$1,status='partially_reserved',updated_at=now() WHERE id=$2",[row.quantity,row.production_lot_id]);
    }
  } else if (nextStatus === "cancelled" && ["accepted","confirmed"].includes(row.status)) {
    await client.query("UPDATE offers SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status='published',updated_at=now() WHERE id=$2",[row.quantity,row.offer_id]);
    await client.query("UPDATE production_lots SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status=CASE WHEN reserved_quantity-$1=0 THEN 'ready' ELSE 'partially_reserved' END,updated_at=now() WHERE id=$2",[row.quantity,row.production_lot_id]);
  } else if (nextStatus === "cancelled" && row.status === "requested") {
    // A request does not reserve inventory and can be cancelled without a stock mutation.
  } else {
    throw new Error("Order cannot transition from its current status.");
  }
  const updated = await client.query("UPDATE orders SET status=$1,updated_at=now() WHERE id=$2 RETURNING *",[nextStatus,orderId]);
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'order_status_changed','order',$3,$4::jsonb)",
    [tenantId,userId,orderId,JSON.stringify({from:row.status,to:nextStatus})]
  );
  return updated.rows[0];
}
