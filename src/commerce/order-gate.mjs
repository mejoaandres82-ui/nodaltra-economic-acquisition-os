const allowedPaymentStates = new Set(["settled"]);
const blockedPaymentStates = new Set(["pending", "authorized", "failed", "refunded", "chargeback", "disputed"]);

export function evaluateSupplierRelease(order) {
  const blockers = [];
  if (!allowedPaymentStates.has(order.customerPaymentStatus)) {
    blockers.push(blockedPaymentStates.has(order.customerPaymentStatus)
      ? "customer_payment_" + order.customerPaymentStatus
      : "customer_payment_not_settled");
  }
  if (order.availableFunds !== true) blockers.push("funds_not_available");
  if (order.supplierStatus !== "approved") blockers.push("supplier_not_approved");
  if (order.stockConfirmed !== true) blockers.push("supplier_stock_not_confirmed");
  if (order.priceConfirmed !== true) blockers.push("supplier_price_not_confirmed");
  if (order.directShipConfirmed !== true) blockers.push("direct_shipping_not_confirmed");
  if (order.customerAddressConfirmed !== true) blockers.push("customer_address_not_confirmed");
  if (order.customerTermsAccepted !== true) blockers.push("customer_terms_not_accepted");
  if (order.orderCancelled === true) blockers.push("order_cancelled");
  if (order.contributionAfterVariableCosts === null || !Number.isFinite(Number(order.contributionAfterVariableCosts))) {
    blockers.push("contribution_not_calculated");
  } else if (Number(order.contributionAfterVariableCosts) <= 0) {
    blockers.push("non_positive_contribution");
  }

  return {
    releasable: blockers.length === 0,
    blockers,
    nextStatus: blockers.length === 0 ? "ready_to_pay_supplier" : "hold",
    rule: "Only settled customer funds that are actually available may fund supplier payment. Authorization or pending payout is insufficient."
  };
}
