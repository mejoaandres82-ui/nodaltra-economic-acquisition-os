import test from "node:test";
import assert from "node:assert/strict";
import { calculateContribution, qualifySupplier, scoreProductCandidate } from "../src/commerce/scoring.mjs";
import { evaluateSupplierRelease } from "../src/commerce/order-gate.mjs";

test("calculates contribution from known MXN variable costs", () => {
  const result = calculateContribution({
    salePrice: 1000,
    supplierCost: 500,
    shippingCost: 100,
    paymentFee: 40,
    expectedReturnsCost: 30,
    variableFulfillmentCost: 10
  });
  assert.equal(result.valid, true);
  assert.equal(result.contribution, 320);
  assert.equal(result.contributionRate, 32);
});

test("rejects incomplete or negative cost inputs", () => {
  assert.equal(calculateContribution({ salePrice: 500, supplierCost: null }).valid, false);
  assert.equal(calculateContribution({ salePrice: 500, supplierCost: -10 }).valid, false);
});

test("supplier is not approved until every evidence gate is met", () => {
  const result = qualifySupplier({
    legalIdentityVerified: true,
    officialContactVerified: true,
    directShipConfirmed: true,
    priceAndShippingDocumented: true,
    stockProcessDocumented: true,
    dispatchSlaDocumented: true,
    returnsAndWarrantyDocumented: false,
    invoiceProcessDocumented: true,
    paymentTimingDocumented: true,
    contentRightsDocumented: true
  });
  assert.equal(result.approved, false);
  assert.deepEqual(result.blockers, ["returns_or_warranty_missing"]);
});

test("product candidate is rejected if supplier is not approved even with a good score", () => {
  const result = scoreProductCandidate({
    supplierStatus: "research_only",
    directShip: true,
    returnsPolicyVerified: true,
    stockCheckMethodVerified: true,
    deliveryDaysEvidence: 3,
    evidenceLinks: ["https://example.com/evidence"],
    contribution: { valid: true, contribution: 400, contributionRate: 40 },
    demandEvidence: 5,
    supplierReliability: 5,
    contentDemonstrability: 5,
    differentiation: 4,
    deliveryReliability: 5,
    returnRisk: 1,
    competitivePosition: 4,
    repeatPurchasePotential: 4
  });
  assert.equal(result.eligible, false);
  assert.ok(result.hardStops.includes("supplier_not_approved"));
});

test("supplier release is blocked while payment is merely authorized", () => {
  const result = evaluateSupplierRelease({
    customerPaymentStatus: "authorized",
    availableFunds: false,
    availableFundsAmount: 0,
    supplierAmountDue: 600,
    supplierStatus: "approved",
    stockConfirmed: true,
    priceConfirmed: true,
    directShipConfirmed: true,
    customerAddressConfirmed: true,
    customerTermsAccepted: true,
    orderCancelled: false,
    contributionAfterVariableCosts: 300
  });
  assert.equal(result.releasable, false);
  assert.ok(result.blockers.includes("customer_payment_authorized"));
  assert.ok(result.blockers.includes("funds_not_available"));
});

test("supplier release passes only when settled funds and all operational checks pass", () => {
  const result = evaluateSupplierRelease({
    customerPaymentStatus: "settled",
    availableFunds: true,
    availableFundsAmount: 700,
    supplierAmountDue: 600,
    supplierStatus: "approved",
    stockConfirmed: true,
    priceConfirmed: true,
    directShipConfirmed: true,
    customerAddressConfirmed: true,
    customerTermsAccepted: true,
    orderCancelled: false,
    contributionAfterVariableCosts: 300
  });
  assert.equal(result.releasable, true);
  assert.equal(result.nextStatus, "ready_to_pay_supplier");
});

test("supplier release is blocked for refunds and negative contribution", () => {
  const result = evaluateSupplierRelease({
    customerPaymentStatus: "refunded",
    availableFunds: true,
    supplierStatus: "approved",
    stockConfirmed: true,
    priceConfirmed: true,
    directShipConfirmed: true,
    customerAddressConfirmed: true,
    customerTermsAccepted: true,
    orderCancelled: false,
    contributionAfterVariableCosts: -10
  });
  assert.equal(result.releasable, false);
  assert.ok(result.blockers.includes("customer_payment_refunded"));
  assert.ok(result.blockers.includes("non_positive_contribution"));
});


test("supplier release is blocked if settled funds are less than the supplier amount", () => {
  const result = evaluateSupplierRelease({
    customerPaymentStatus: "settled",
    availableFunds: true,
    availableFundsAmount: 500,
    supplierAmountDue: 600,
    supplierStatus: "approved",
    stockConfirmed: true,
    priceConfirmed: true,
    directShipConfirmed: true,
    customerAddressConfirmed: true,
    customerTermsAccepted: true,
    orderCancelled: false,
    contributionAfterVariableCosts: 300
  });
  assert.equal(result.releasable, false);
  assert.ok(result.blockers.includes("insufficient_available_funds"));
});

test("unknown shipping or payment costs cannot be silently treated as zero", () => {
  const result = calculateContribution({ salePrice: 500, supplierCost: 200 });
  assert.equal(result.valid, false);
});
