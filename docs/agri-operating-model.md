# NODALTRA Agro & Livestock OS — operating model

## Active product perimeter

- Agricultural producers and production sites.
- Livestock producers, batches and animal-product lots.
- Loss detection and operational risk screening.
- Production forecasts and inventory/availability.
- B2B buyers, demand requirements, matching, offers and orders.
- Logistics, shipment milestones, cold-chain events and traceability.
- Economic and market-price intelligence with source classification.
- Tenant-isolated SaaS.

Restaurant operations, Restaurant OS screens, restaurant workflows and integrations are excluded from this product perimeter. A buyer can be a processor, wholesaler, retailer, distributor, exporter or institution; no restaurant-specific workflow is included.

## Operating lifecycle

1. **Register the producer and site.** Verify identity, locality, production type and evidence; a registered producer is not automatically verified.
2. **Register a production lot.** Store crop/species/product, unit, cycle, estimated quantity, harvest/ready window, quality, shelf life and available/reserved quantities.
3. **Assess risk.** Rules v1 highlights shelf-life, storage, uncovered demand, transport delay, feed coverage and recorded mortality signals. It never makes a medical diagnosis.
4. **Publish availability.** Publish only quantity physically verified or a clearly labeled forecast; keep forecast and confirmed inventory separate.
5. **Register buyer demand.** Require commodity, quantity, unit, quality, date window, destination and a verified buyer contact.
6. **Match and contract.** Match only equal commodity/type, supported unit conversion, available quantity, quality threshold and price ceiling when known. Human confirmation is required before order acceptance.
7. **Dispatch and track.** Record carrier, planned dispatch, ETA and shipment events. Cold-chain readings outside declared limits trigger an incident; delivery requires receiver confirmation.
8. **Close the trace.** Preserve lot, producer, buyer, offer/order, shipment and event evidence under one tenant audit trail.
9. **Improve predictions.** Collect actual production and loss outcomes. Promote the rules engine to a statistical model only after enough labeled records, temporal validation and back-testing.

## Multi-company security boundary

- Each tenant owns its producers, lots, buyers, demand, offers, orders, shipments, prices, indicators and audit events.
- Every tenant-scoped table has PostgreSQL Row Level Security enabled and forced.
- API queries run inside a transaction that sets tenant and user context with transaction-local PostgreSQL settings. RLS is the enforcement boundary; route filters are not the isolation control.
- Users access a tenant through an explicit membership role: owner, admin, operator or viewer.
- Passwords are stored as scrypt hashes; bearer tokens are HMAC-signed and short-lived.
- First-tenant bootstrap requires a server-side \`SAAS_BOOTSTRAP_SECRET\`. Set a random \`SAAS_JWT_SECRET\` of at least 32 characters before production. Never commit either secret.
- The old global \`ADMIN_TOKEN\` acquisition endpoints are legacy-only and disabled by default in this product branch.

## Current implementation boundaries

Implemented in this branch: data schema, tenant RLS policies, deterministic risk screening, supported kg/ton conversion, matching, source classification, shipment cold-chain excursion detection, API and tests.

Still requiring external configuration or field validation before live use: PostgreSQL provisioning, SaaS secrets, actual INEGI token and verified series IDs, SIAP data import, SNIIM extraction/import process, producer/buyer onboarding, carrier integrations, weather provider and route provider. Do not represent any of those as connected until a successful live health check exists.
