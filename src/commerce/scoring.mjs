const number = (value) => {
  if (value === null || value === undefined || value === "") return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
};

export function calculateContribution({
  salePrice,
  supplierCost,
  shippingCost,
  paymentFee,
  expectedReturnsCost,
  variableFulfillmentCost
}) {
  const price = number(salePrice);
  const costs = [supplierCost, shippingCost, paymentFee, expectedReturnsCost, variableFulfillmentCost].map(number);
  if (price === null || price <= 0 || costs.some((cost) => cost === null || cost < 0)) {
    return { valid: false, reason: "Provide a positive sale price and all non-negative variable costs. Enter zero only when verified to be zero." };
  }
  const totalVariableCost = costs.reduce((sum, cost) => sum + cost, 0);
  const contribution = Number((price - totalVariableCost).toFixed(2));
  return {
    valid: true,
    currency: "MXN",
    salePrice: price,
    totalVariableCost: Number(totalVariableCost.toFixed(2)),
    contribution,
    contributionRate: Number(((contribution / price) * 100).toFixed(2)),
    taxTreatment: "Pre-income-tax estimate. VAT/IVA treatment and tax obligations must be configured separately with a Mexican accountant."
  };
}

const rating = (value) => {
  if (value === null || value === undefined || value === "") return null;
  return Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 5
    ? Number(value)
    : null;
};

export function scoreProductCandidate(candidate) {
  const hardStops = [];
  const contribution = candidate.contribution ?? calculateContribution(candidate.costs ?? {});
  if (!contribution.valid) hardStops.push("unit_economics_incomplete");
  else if (!Number.isFinite(Number(contribution.contributionRate))) hardStops.push("contribution_rate_missing");
  else if (contribution.contribution <= 0) hardStops.push("non_positive_contribution");
  else if (contribution.contributionRate < 25) hardStops.push("contribution_below_25_percent");

  if (candidate.supplierStatus !== "approved") hardStops.push("supplier_not_approved");
  if (candidate.directShip !== true) hardStops.push("direct_shipping_not_confirmed");
  if (candidate.returnsPolicyVerified !== true) hardStops.push("returns_policy_not_verified");
  if (candidate.stockCheckMethodVerified !== true) hardStops.push("stock_verification_missing");
  if (!Number.isFinite(Number(candidate.deliveryDaysEvidence))) hardStops.push("delivery_days_not_documented");
  if (!Array.isArray(candidate.evidenceLinks) || candidate.evidenceLinks.length === 0) hardStops.push("evidence_links_missing");

  const fields = [
    ["demandEvidence", 20],
    ["supplierReliability", 20],
    ["contentDemonstrability", 10],
    ["differentiation", 10],
    ["deliveryReliability", 15],
    ["returnRisk", 10],
    ["competitivePosition", 5],
    ["repeatPurchasePotential", 10]
  ];
  const missing = fields.filter(([key]) => rating(candidate[key]) === null).map(([key]) => key);
  if (missing.length) hardStops.push("score_inputs_incomplete");

  const score = missing.length ? null : Math.round(fields.reduce((sum, [key, weight]) => {
    const value = rating(candidate[key]);
    const normalized = key === "returnRisk" ? 5 - value : value;
    return sum + (normalized / 5) * weight;
  }, 0));

  const eligible = hardStops.length === 0 && score >= 70;
  return {
    eligible,
    score,
    hardStops,
    missingInputs: missing,
    contribution,
    recommendation: eligible ? "pilot_candidate" : "do_not_publish"
  };
}

export function qualifySupplier(supplier) {
  const checks = [
    ["legalIdentityVerified", "legal_identity_unverified"],
    ["officialContactVerified", "official_contact_unverified"],
    ["directShipConfirmed", "direct_shipping_unconfirmed"],
    ["priceAndShippingDocumented", "costs_not_documented"],
    ["stockProcessDocumented", "stock_process_missing"],
    ["dispatchSlaDocumented", "dispatch_sla_missing"],
    ["returnsAndWarrantyDocumented", "returns_or_warranty_missing"],
    ["invoiceProcessDocumented", "invoice_process_missing"],
    ["paymentTimingDocumented", "payment_timing_missing"],
    ["contentRightsDocumented", "content_rights_missing"]
  ];
  const blockers = checks.filter(([key]) => supplier[key] !== true).map(([, reason]) => reason);
  return {
    approved: blockers.length === 0,
    blockers,
    status: blockers.length === 0 ? "approved_pending_test_order" : "research_only"
  };
}
