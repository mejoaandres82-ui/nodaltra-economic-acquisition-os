import { query } from "../db.mjs";
import { calculateContribution, qualifySupplier, scoreProductCandidate } from "./scoring.mjs";

export async function listCommerceSuppliers({ status, limit = 100 } = {}) {
  const values = [];
  let where = "";
  if (status) {
    values.push(status);
    where = "WHERE qualification_status = $1";
  }
  values.push(Math.min(500, Math.max(1, Number(limit) || 100)));
  const { rows } = await query(
    "SELECT * FROM commerce_suppliers " + where + " ORDER BY updated_at DESC LIMIT $" + values.length,
    values
  );
  return rows;
}

export async function createCommerceSupplier(data) {
  const sql = "INSERT INTO commerce_suppliers " +
    "(business_name,website,category,public_email,public_phone,address,source,source_url,source_checked_at,public_claims,next_action,notes) " +
    "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::timestamptz,now()),$10,$11,$12) RETURNING *";
  const values = [data.businessName,data.website,data.category,data.publicEmail,data.publicPhone,data.address,
    data.source || "operator",data.sourceUrl,data.sourceCheckedAt,data.publicClaims,data.nextAction,data.notes];
  const { rows } = await query(sql, values);
  return rows[0];
}

export async function updateCommerceSupplier(id, data) {
  const allowed = {
    qualificationStatus: "qualification_status",
    nextAction: "next_action",
    notes: "notes",
    publicEmail: "public_email",
    publicPhone: "public_phone",
    website: "website",
    address: "address"
  };
  const values = [];
  const sets = [];
  for (const [key, column] of Object.entries(allowed)) {
    if (data[key] === undefined) continue;
    if (key === "qualificationStatus" && !["research_only","contacted","responding","due_diligence","rejected"].includes(data[key])) {
      throw new Error("This status can only be set by qualification or test-order verification.");
    }
    values.push(data[key]);
    sets.push(column + "=$" + values.length);
  }
  if (!sets.length) throw new Error("No editable supplier fields supplied.");
  values.push(id);
  const { rows } = await query(
    "UPDATE commerce_suppliers SET " + sets.join(",") + ", updated_at=now() WHERE id=$" + values.length + " RETURNING *",
    values
  );
  return rows[0] ?? null;
}

export async function saveSupplierQualification(id, qualification) {
  const result = qualifySupplier(qualification);
  const { rows } = await query(
    "UPDATE commerce_suppliers SET qualification=$1::jsonb, qualification_status=$2, updated_at=now() WHERE id=$3 RETURNING *",
    [JSON.stringify(qualification), result.status, id]
  );
  return rows[0] ? { supplier: rows[0], evaluation: result } : null;
}

export async function recordSupplierTestOrder(id, passed, notes = "") {
  const { rows } = await query(
    "UPDATE commerce_suppliers SET test_order_passed=$1, " +
    "qualification_status=CASE WHEN $1=true THEN 'approved' ELSE 'due_diligence' END, " +
    "notes=CASE WHEN $2='' THEN notes ELSE COALESCE(notes,'') || CASE WHEN COALESCE(notes,'')='' THEN '' ELSE chr(10) END || $2 END, " +
    "updated_at=now() WHERE id=$3 AND qualification_status='approved_pending_test_order' RETURNING *",
    [passed,notes,id]
  );
  return rows[0] ?? null;
}

export async function listCommerceProducts({ status, limit = 100 } = {}) {
  const values = [];
  let where = "";
  if (status) {
    values.push(status);
    where = "WHERE p.status = $1";
  }
  values.push(Math.min(500, Math.max(1, Number(limit) || 100)));
  const sql = "SELECT p.*, s.business_name AS supplier_name, s.qualification_status AS supplier_status " +
    "FROM commerce_products p JOIN commerce_suppliers s ON s.id=p.supplier_id " +
    where + " ORDER BY p.updated_at DESC LIMIT $" + values.length;
  const { rows } = await query(sql, values);
  return rows;
}

export async function createCommerceProduct(data) {
  const sql = "INSERT INTO commerce_products " +
    "(supplier_id,sku,product_name,category,sale_price_mxn,supplier_cost_mxn,shipping_cost_mxn,payment_fee_mxn," +
    "expected_returns_cost_mxn,other_variable_cost_mxn,demand_evidence,supplier_reliability,content_demonstrability," +
    "differentiation,delivery_reliability,return_risk,competitive_position,repeat_purchase_potential," +
    "direct_ship_confirmed,stock_check_verified,returns_policy_verified,delivery_days_evidence,evidence_links,notes) " +
    "VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23::jsonb,$24) RETURNING *";
  const values = [data.supplierId,data.sku,data.productName,data.category,data.salePrice,data.supplierCost,data.shippingCost,
    data.paymentFee,data.expectedReturnsCost,data.otherVariableCost,data.demandEvidence,data.supplierReliability,
    data.contentDemonstrability,data.differentiation,data.deliveryReliability,data.returnRisk,data.competitivePosition,
    data.repeatPurchasePotential,data.directShipConfirmed === true,data.stockCheckVerified === true,
    data.returnsPolicyVerified === true,data.deliveryDaysEvidence,JSON.stringify(data.evidenceLinks || []),data.notes];
  const { rows } = await query(sql, values);
  return rows[0];
}

export async function scoreCommerceProduct(id) {
  const { rows } = await query(
    "SELECT p.*, s.qualification_status AS supplier_status " +
    "FROM commerce_products p JOIN commerce_suppliers s ON s.id=p.supplier_id WHERE p.id=$1",
    [id]
  );
  if (!rows[0]) return null;
  const p = rows[0];
  const contribution = calculateContribution({
    salePrice: p.sale_price_mxn,
    supplierCost: p.supplier_cost_mxn,
    shippingCost: p.shipping_cost_mxn,
    paymentFee: p.payment_fee_mxn,
    expectedReturnsCost: p.expected_returns_cost_mxn,
    variableFulfillmentCost: p.other_variable_cost_mxn
  });
  const evaluation = scoreProductCandidate({
    supplierStatus: p.supplier_status,
    directShip: p.direct_ship_confirmed,
    returnsPolicyVerified: p.returns_policy_verified,
    stockCheckMethodVerified: p.stock_check_verified,
    deliveryDaysEvidence: p.delivery_days_evidence,
    evidenceLinks: p.evidence_links,
    contribution,
    demandEvidence: p.demand_evidence,
    supplierReliability: p.supplier_reliability,
    contentDemonstrability: p.content_demonstrability,
    differentiation: p.differentiation,
    deliveryReliability: p.delivery_reliability,
    returnRisk: p.return_risk,
    competitivePosition: p.competitive_position,
    repeatPurchasePotential: p.repeat_purchase_potential
  });
  const updateSql = "UPDATE commerce_products SET score=$1, hard_stops=$2::jsonb, recommendation=$3, " +
    "status=CASE WHEN $4=true THEN 'pilot_candidate' ELSE 'screened' END, updated_at=now() WHERE id=$5 RETURNING *";
  const { rows: updated } = await query(updateSql, [
    evaluation.score,
    JSON.stringify(evaluation.hardStops || []),
    evaluation.recommendation,
    evaluation.eligible,
    id
  ]);
  return { product: updated[0], evaluation, contribution };
}
