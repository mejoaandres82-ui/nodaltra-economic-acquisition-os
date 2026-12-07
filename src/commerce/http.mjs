import {
  createCommerceSupplier,
  listCommerceSuppliers,
  updateCommerceSupplier,
  saveSupplierQualification,
  recordSupplierTestOrder,
  createCommerceProduct,
  listCommerceProducts,
  scoreCommerceProduct
} from "./repository.mjs";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleCommerceApi({ req, res, url, readBody, send }) {
  const path = url.pathname;

  if (req.method === "GET" && path === "/api/commerce/suppliers") {
    const suppliers = await listCommerceSuppliers({
      status: url.searchParams.get("status") || undefined,
      limit: url.searchParams.get("limit") || 100
    });
    send(res, 200, { suppliers });
    return true;
  }

  if (req.method === "POST" && path === "/api/commerce/suppliers") {
    const input = await readBody(req);
    if (!String(input.businessName || "").trim() || !String(input.category || "").trim()) {
      send(res, 400, { error: "businessName and category are required." });
      return true;
    }
    const supplier = await createCommerceSupplier({
      businessName: String(input.businessName).trim(),
      website: input.website || null,
      category: String(input.category).trim(),
      publicEmail: input.publicEmail || null,
      publicPhone: input.publicPhone || null,
      address: input.address || null,
      source: input.source || "operator",
      sourceUrl: input.sourceUrl || null,
      sourceCheckedAt: input.sourceCheckedAt || null,
      publicClaims: input.publicClaims || null,
      nextAction: input.nextAction || null,
      notes: input.notes || null
    });
    send(res, 201, { supplier });
    return true;
  }

  const supplierQualification = path.match(/^\/api\/commerce\/suppliers\/([^/]+)\/qualification$/);
  if (req.method === "POST" && supplierQualification) {
    if (!uuidPattern.test(supplierQualification[1])) {
      send(res, 400, { error: "Invalid supplier ID." });
      return true;
    }
    const input = await readBody(req);
    if (!input.qualification || typeof input.qualification !== "object" || Array.isArray(input.qualification)) {
      send(res, 400, { error: "qualification object is required." });
      return true;
    }
    const result = await saveSupplierQualification(supplierQualification[1], input.qualification);
    if (!result) send(res, 404, { error: "Supplier not found." });
    else send(res, 200, result);
    return true;
  }

  const supplierTest = path.match(/^\/api\/commerce\/suppliers\/([^/]+)\/test-order$/);
  if (req.method === "POST" && supplierTest) {
    if (!uuidPattern.test(supplierTest[1])) {
      send(res, 400, { error: "Invalid supplier ID." });
      return true;
    }
    const input = await readBody(req);
    if (typeof input.passed !== "boolean") {
      send(res, 400, { error: "passed must be a boolean." });
      return true;
    }
    const supplier = await recordSupplierTestOrder(supplierTest[1], input.passed, String(input.notes || ""));
    if (!supplier) {
      send(res, 409, { error: "Supplier must pass documentary qualification before recording a test order." });
    } else {
      send(res, 200, { supplier });
    }
    return true;
  }

  const supplierUpdate = path.match(/^\/api\/commerce\/suppliers\/([^/]+)$/);
  if (req.method === "PATCH" && supplierUpdate) {
    if (!uuidPattern.test(supplierUpdate[1])) {
      send(res, 400, { error: "Invalid supplier ID." });
      return true;
    }
    const input = await readBody(req);
    const supplier = await updateCommerceSupplier(supplierUpdate[1], input);
    if (!supplier) send(res, 404, { error: "Supplier not found." });
    else send(res, 200, { supplier });
    return true;
  }

  if (req.method === "GET" && path === "/api/commerce/products") {
    const products = await listCommerceProducts({
      status: url.searchParams.get("status") || undefined,
      limit: url.searchParams.get("limit") || 100
    });
    send(res, 200, { products });
    return true;
  }

  if (req.method === "POST" && path === "/api/commerce/products") {
    const input = await readBody(req);
    if (!uuidPattern.test(String(input.supplierId || "")) ||
        !String(input.productName || "").trim() ||
        !String(input.category || "").trim()) {
      send(res, 400, { error: "supplierId (UUID), productName and category are required." });
      return true;
    }
    const product = await createCommerceProduct({
      supplierId: input.supplierId,
      sku: input.sku || null,
      productName: String(input.productName).trim(),
      category: String(input.category).trim(),
      salePrice: input.salePrice ?? null,
      supplierCost: input.supplierCost ?? null,
      shippingCost: input.shippingCost ?? null,
      paymentFee: input.paymentFee ?? null,
      expectedReturnsCost: input.expectedReturnsCost ?? null,
      otherVariableCost: input.otherVariableCost ?? null,
      demandEvidence: input.demandEvidence ?? null,
      supplierReliability: input.supplierReliability ?? null,
      contentDemonstrability: input.contentDemonstrability ?? null,
      differentiation: input.differentiation ?? null,
      deliveryReliability: input.deliveryReliability ?? null,
      returnRisk: input.returnRisk ?? null,
      competitivePosition: input.competitivePosition ?? null,
      repeatPurchasePotential: input.repeatPurchasePotential ?? null,
      directShipConfirmed: input.directShipConfirmed === true,
      stockCheckVerified: input.stockCheckVerified === true,
      returnsPolicyVerified: input.returnsPolicyVerified === true,
      deliveryDaysEvidence: input.deliveryDaysEvidence ?? null,
      evidenceLinks: Array.isArray(input.evidenceLinks) ? input.evidenceLinks : [],
      notes: input.notes || null
    });
    send(res, 201, { product });
    return true;
  }

  const productScore = path.match(/^\/api\/commerce\/products\/([^/]+)\/score$/);
  if (req.method === "POST" && productScore) {
    if (!uuidPattern.test(productScore[1])) {
      send(res, 400, { error: "Invalid product ID." });
      return true;
    }
    const result = await scoreCommerceProduct(productScore[1]);
    if (!result) send(res, 404, { error: "Product not found." });
    else send(res, 200, result);
    return true;
  }

  return false;
}
