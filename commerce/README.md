# NODALTRA Commerce OS — Zero-capital launch module

This module extends the existing NODALTRA Economic Acquisition OS with a separate commerce domain. It does not change the restaurant/producers/allies acquisition workflow.

## Launch configuration
- Market: Mexico
- Initial cash budget: MXN 0
- Commercial model: own brand + supplier-direct fulfillment
- Customer payment: collected by NODALTRA before supplier purchase
- Supplier payment: released only after customer funds are settled and the supplier's stock/price are reconfirmed
- Acquisition: organic content and direct outreach first; no paid ads until unit economics are proven
- Initial catalog: maximum 5 validated SKUs
- Target: MXN 100,000 monthly net profit (long-term target, not a forecast)

## Cash-flow invariant
A customer order is NOT eligible for supplier release unless all of these are true:
1. Customer payment is settled and funds are actually available in the business balance. Authorization or pending payout is insufficient.
2. Supplier is approved and current price, stock, dispatch SLA and delivery coverage have been reconfirmed.
3. Supplier accepts direct-to-customer fulfillment for this order.
4. Contribution is positive after product cost, shipping, payment fees, expected returns and other variable costs.
5. Customer address, order contents, price and delivery terms have been confirmed.
6. Order is not cancelled, refunded, disputed or flagged for fraud.

This is not supplier credit. It is a pay-after-customer-funds-settle workflow. If a gateway holds funds, NODALTRA must wait; do not use money belonging to another customer or assume future payouts.

## Operating stages

### 0. Discovery — no supplier or product is approved yet
- Capture supplier leads only from public business channels or direct introductions.
- Store source URL, date checked, category, business contact channel and evidence notes.
- Do not scrape private profiles, bypass platform access controls or collect personal data without a lawful basis.
- Product candidates require observable demand evidence, a supplier quote and a complete cost estimate.

### 1. Supplier qualification
Request and verify:
- Legal business name, RFC and invoice/CFDI process.
- Commercial contact and official website/domain.
- Product catalog, SKU, current price and tax treatment.
- Stock confirmation method and update frequency.
- Dropshipping/direct-to-customer permission.
- Neutral or agreed packaging; no supplier marketing inserts unless approved.
- Handling time, carrier, tracking and delivery coverage.
- Shipping price by destination/weight and who pays for failed delivery.
- Written return, warranty, damage, loss and cancellation rules.
- Payment method and exact moment payment is due.
- Permission to use product photos, descriptions and trademarks.
- Sample/order test policy and any API/feed documentation.

A public claim is not verification. Mark evidence as supplier_claim, document_received, operator_tested or contracted.

### 2. Product validation
Do not publish a product as available until:
- Supplier is approved.
- Cost and shipping are current and evidenced.
- Contribution is at least 25% before income tax, with a target of 35%+.
- Dispatch is preferably within 48 business hours and customer delivery promise is evidence-based.
- Returns/warranty process is documented.
- Product can be demonstrated honestly in short-form content.
- No regulated/restricted category, counterfeit, unsafe claim or IP infringement is involved.

Scoring is implemented in src/commerce/scoring.mjs. Hard stops override the numerical score.

### 3. Organic demand test
For each shortlisted SKU:
- Publish 3 distinct demonstrations (problem/solution, comparison, real use).
- Use a clear price, shipping estimate, availability qualifier and returns summary.
- Capture qualified intent (DMs, WhatsApp enquiries, waitlist or pre-orders only if terms and refunds are clear).
- Do not claim stock, delivery dates, testimonials or performance that have not been verified.
- Track views, clicks, qualified enquiries, checkout starts, paid orders, cancellations, returns and contribution.
- Do not buy ads before organic evidence and cash-flow controls are working.

### 4. Order fulfillment
Use the release gate in src/commerce/order-gate.mjs. Keep payment authorization separate from settled funds. Keep order status separate from shipment status. Do not mark an order shipped until a carrier scan or supplier dispatch evidence exists.

### 5. Brand progression
Start with a coherent brand identity and curated assortment. Do not relabel third-party goods as manufactured by NODALTRA. Private label begins only after repeatable demand, written supplier authorization, product compliance, sample inspection and an agreed quality process.

## Supplier prospect register
The initial prospect list is in commerce/data/supplier-prospects.csv. Every record is explicitly marked research_only; none is an approved supplier or a confirmed commercial agreement.

## Product register
Use commerce/data/product-candidates.csv. Empty values mean unknown, not zero. Never fill missing supplier costs, stock, shipping, delivery or return terms with estimates presented as facts.

## Local operation
This repository currently uses Node.js native ESM and Node's built-in test runner. Apply the database schema and import the sourced prospect register:

    npm run db:migrate
    npm run commerce:import-prospects

Run the test suite from the repository root:

    npm test

The authenticated API routes are:
- GET/POST /api/commerce/suppliers
- PATCH /api/commerce/suppliers/:id
- POST /api/commerce/suppliers/:id/qualification
- POST /api/commerce/suppliers/:id/test-order
- GET/POST /api/commerce/products
- POST /api/commerce/products/:id/score

All commerce API routes use the existing ADMIN_TOKEN Bearer authentication. No new dependencies, paid SaaS, API credentials or external integrations are required for this first module.

## Required secrets and integrations later
Do not commit secrets. Future integrations may require:
- Payment processor credentials and verified payout schedule.
- Supplier API credentials (only after a written agreement).
- Shipping/label provider credentials.
- Email/WhatsApp provider credentials and customer consent records.
- Tax/accounting configuration reviewed by a Mexican accountant.

## Metrics that matter
- Supplier response rate and qualified supplier rate.
- SKU contribution margin and contribution after returns.
- Paid conversion rate and customer acquisition cost (CAC).
- On-time dispatch and delivery rate.
- Cancellation, failed delivery, return and refund rates.
- Cash conversion cycle and available balance.
- Repeat purchase and customer support burden.

MXN 100,000 monthly net profit is a target. The business must calculate net profit after all operating expenses, taxes and refunds; revenue or gross contribution is not net profit.
