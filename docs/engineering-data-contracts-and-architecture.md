# NODALTRA Agro — engineering decisions, canonical data contracts and acceptance gates

**Status:** design baseline for the Value Recovery & Global Buyer Intelligence extension.  
**Repository branch:** `feat/agro-value-recovery-international-buyers`.  
**Scope:** agricultural and livestock production, physical loss, material recovery, domestic and international buyer discovery, traceability and market access. The restaurant vertical is explicitly out of scope.

This document is an engineering contract, not a claim that every connector, government approval or field process is already operational. A capability is production-ready only after the acceptance gates in this document pass against a real PostgreSQL deployment and a real producer/buyer workflow.

---

## 1. Product objective and boundary

NODALTRA must follow a producer's material from the first intake to a confirmed economic outcome:

1. Identify the producer, site, crop/herd, production cycle and available resources.
2. Capture planned, observed, physically measured and officially sourced data as different evidence classes.
3. Detect exposure to production, biological, climate, inventory, quality, labour, storage, logistics and market loss.
4. Record confirmed physical loss without confusing it with a forecast or risk score.
5. Recover only material that physically exists, has not already been disposed/sold/consumed, and can be allocated without double counting.
6. Evaluate legal, sanitary, technical, processing, storage, logistics and commercial recovery routes.
7. Transform material only against an approved route, reconcile material balance and create a new traceable output lot.
8. Independently assess the output for its intended use before it becomes sellable inventory.
9. Discover domestic and foreign buyers, verify legal identity and procurement capacity separately, and convert qualified prospects into buyer workspaces.
10. Evaluate destination-market access and collect official evidence before treating an export order as shippable.
11. Match, negotiate, reserve, deliver, reconcile and settle an order; compare expected versus realised price, cost and recovered value.
12. Learn from outcomes without upgrading an exploratory model to production status without backtesting and monitoring.

**The primary product metric is recovered net value, not app activity.**

`Net recovered value = realised proceeds + verified disposal cost avoided - incremental recovery, testing, certification, processing, packaging, storage, logistics and selling costs.`

An estimate is always labelled as an estimate. Realised value requires a completed transaction, buyer receipt and payment/settlement evidence.

## 2. Existing architecture to preserve

Do not create parallel replacements for these existing domain records:

| Existing canonical record | Responsibility | Do not duplicate it as |
|---|---|---|
| `producers` | Legal/operational producer account and verification | A second farm/customer table |
| `production_sites` | Field, ranch, barn, greenhouse, packing or storage site | A generic address blob |
| `field_seasons` | Crop cycle, area, system, dates and irrigation | A forecast |
| `field_observations` | Timestamped field/climate/soil/pest observations | A confirmed diagnosis |
| `livestock_animals` / `livestock_batch_metrics` | Animal or production-batch identity and metrics | One untraceable herd total |
| `production_lots` | Physical or planned homogeneous lot, stock, unit and state | A buyer offer |
| `harvest_events` | Reconciled gross/saleable/rejected/lost output | A current stock balance |
| `loss_incidents` | Confirmed loss event, stage, cause, quantity, unit, disposition and inventory impact | A model risk score |
| `inventory_movements` | Physical movement in/out/transfer/adjustment | A traceability note alone |
| `quality_inspections` | Inspection observations at a production stage | Regulatory certification |
| `regulatory_documents` | Evidence document and verification status | An automatically granted permit |
| `buyers` / `buyer_requirements` | Verified buyer profile and actual procurement demand | A market statistic |
| `offers` / `orders` | Seller's commercial offer and transactional order | A forecast |
| `marketplace_* ` | Cross-workspace offer, demand, order, shipment and settlement lifecycle | A public unverified lead list |
| `traceability_events` | Append-only history of lot events | A mutable current state |
| `audit_log` | Who changed what, when and why | Business-event history alone |

New tables extend these records only where a distinct lifecycle is required: `agri_material_streams`, `agri_recovery_assessments`, `agri_recovery_transformations`, `agri_recovered_product_controls`, `agri_buyer_sourcing_leads` and `agri_trade_signal_cache`.

## 3. Canonical entities and lifecycle

```mermaid
flowchart TD
  P[Producer + Site] --> L[Production Lot]
  L --> H[Harvest / Production Event]
  H --> I[Inventory + Quality + Traceability]
  I --> O[Offer / Buyer Requirement]
  O --> M[Order + Shipment + Receipt + Settlement]

  L --> X[Confirmed Loss Incident]
  X --> S[Recoverable Material Stream]
  S --> A[Recovery Assessment]
  A --> T[Approved Transformation]
  T --> R[Recovered Output Lot]
  R --> Q[Independent Output Quality Review]
  Q --> O

  B[Buyer Sourcing Lead] --> V[Identity Verification]
  V --> C[Commercial Qualification]
  C --> D[Buyer Account]
  D --> O
  G[UN Comtrade Import Signal] --> B
  G -. market-level evidence only .-> C
  E[Country / HS6 Market Access Rule] --> F[Export Readiness Assessment]
  O --> F
```

### 3.1 Material stream

A material stream is a separately identified, measured or explicitly estimated physical quantity that is available for a possible recovery route. It is not automatically a waste product, safe food, feed, or an industrial ingredient.

Required fields and rules:

| Field | Type / unit | Source and validation | Why it exists |
|---|---|---|---|
| `tenant_id` | UUID | Set from authenticated request context; never accepted from request body | Hard multi-tenant boundary |
| `producer_id` | UUID | Must reference a producer in the same tenant | Accountability and ownership |
| `production_lot_id` | UUID, nullable | If supplied, same tenant and same producer | Upstream lot traceability |
| `source_loss_incident_id` | UUID, nullable | If supplied, source incident must be physically on-hand, same unit/producer, and not already disposed/sold/recovered | Stops fictional or duplicated recovery |
| `material_name` | Text | Required; 2–180 chars | Human-readable identity |
| `material_category` | Controlled code | Primary, surplus, off-spec, byproduct, residue, manure, side-stream, rejected, other | Supports route policies |
| `source_stage` | Controlled code | Farm, harvest, collection, packing, storage, processing, livestock, other | Where the stream was generated |
| `quantity` | Decimal + `unit` | Positive; original measured quantity | Physical mass/volume basis |
| `available_quantity` | Decimal + `unit` | 0 <= available <= quantity | Available balance after reservations/recovery |
| `unit` | Controlled | kg, ton, piece, head, liter, box, crate, dozen, hive | Never compare unlike units |
| `measurement_method` | Controlled code | Producer report, operator weighing, calibrated scale, laboratory, sensor, imported record | How the value was obtained |
| `source_class` | Controlled code | Producer report vs operator/instrument/lab/public/external | Provenance and trust |
| `confidence_score` | Integer 0–100, nullable | Evidence-quality score; not probability | Human-readable data quality |
| `observed_at` | Timestamp with offset | Time the physical event or measurement happened | Freshness and chronology |
| `generated_at` | Timestamp | When the system created the record | Audit and ingestion latency |
| `moisture_pct` | % w/w, nullable | 0–100; method/evidence should accompany high-value use | Important for grain, biomass and feed |
| `temperature_c` | °C, nullable | Numeric sensor/operator measurement | Storage/cold-chain decisions |
| `expires_at` | Timestamp, nullable | Product-specific shelf life; never infer a universal expiry | Perishability |
| `quality_class` | Controlled code | Producer/operator assertion only; not final acceptance | Initial screening |
| `reviewed_quality_class` | Controlled code | Admin/reviewer from test/certificate evidence | Safety gate for route use |
| `safety_status` | Controlled code | Cannot be self-approved by producer | Food/feed/industrial safety gate |
| `evidence_url` | HTTPS reference | Source document/photo/report; permissions controlled | Audit and review |
| `status` | State machine | Identified → assessed → available → reserved/partially processed/sold/processed/recovered/disposed/closed | Operational lifecycle |

**No silent unit conversion.** Version 1 only allows exact same-unit comparisons and kg↔ton conversion where already explicitly implemented. A crate, box, head, hive or liter may not be converted to kg without a product-specific measured conversion.

### 3.2 Recovery assessment

One assessment represents one proposed route for a material stream.

| Field | Rule |
|---|---|
| `route_code` | Controlled: direct food sale, food processing, animal feed, industrial ingredient, compost/soil amendment, anaerobic digestion, bioenergy, recycling, controlled disposal |
| `suitability_status` | Candidate → requires review → approved/rejected → executed |
| `rationale` | Human-readable reason, required |
| `expected_output_quantity` / `output_unit` | Expected process yield; not a physical output until transformation is recorded |
| `gross_value_mxn` | Estimate or evidenced quote; not revenue |
| Cost buckets | Processing, packaging, logistics, certification/testing, other; nullable until quoted/known |
| `net_value_mxn` | Calculated only if gross value and every cost bucket are present |
| `cost_basis` | Incomplete, operator quote, supplier quote, historical actual, verified offer |
| `assumptions` | Structured JSON with named assumptions, version and evidence |
| `reviewed_by` / `reviewed_at` | Admin review audit |

An approved recovery route means an internal workflow approval supported by evidence. It is not a government permit or a substitute for a qualified veterinarian, agronomist, food-safety specialist, environmental authority or certifier.

### 3.3 Transformation

A transformation consumes an approved input stream and creates a new `production_lots` record with `production_kind='recovered_material'`. It must:

- Lock the source stream and assessment row in one tenant transaction.
- Confirm the route assessment is approved and its input-use safety gate is still valid.
- Prevent the same assessment from creating multiple output lots.
- Reject a quantity greater than the stream's current available quantity.
- Reconcile `input_quantity + added_inputs_quantity = output_quantity + residual_quantity` in the same recorded unit and precision.
- Reduce the source stream balance exactly once.
- Create a new output lot with zero sellable availability and `in_production` state.
- Create an output control record with `pending_review`.
- Write a traceability event and audit event linking input stream, source loss, assessment, process, output lot, quantities and actor.

The balance equation is a v1 mass-balance control. Processes where mass/volume units change require a defined conversion basis (e.g. dry-matter basis, moisture basis, density or laboratory yield); they must not bypass the balance with a hand-entered quantity. Residuals include evaporated, separated, rejected or otherwise unretained material, as appropriate to the process definition.

### 3.4 Recovered output product

Input approval does not approve the output. The output lot is quarantined with zero available quantity until a separate output review records:

- Intended use (food, feed or industrial).
- Quality class compatible with that intended use.
- Test/certificate reference.
- HTTPS evidence reference.
- Reviewer identity and timestamp.
- Approval or rejection.

Only an approved output review changes the recovered lot to `ready` and exposes its measured output quantity as available inventory. A rejected output is closed with zero saleable availability. The output may then enter the existing lot, offer and marketplace lifecycle; no new marketplace should be built.

## 4. Buyer discovery and international market intelligence

Keep three evidence objects separate:

1. **Trade signal:** country-level official customs statistics by destination reporter, HS code and completed period.
2. **Buyer sourcing lead:** a named business with a source URL, source type, country, buyer segment and commodities.
3. **Verified buyer + requirement:** an identity-checked business and a documented procurement requirement with quantity, unit, quality, destination, time window and price terms.

UN Comtrade's no-key public preview is limited to 500 rows; it is appropriate for an MVP demand signal and not a bulk data or company-discovery feed. A trade signal cannot prove a company buys a product, has funds, will import from Mexico, or wants the producer's grade/volume. See the [UN Comtrade API reference](https://comtrade.un.org/en/api-docs).

### Buyer lead state machine

`identified → researching → identity verified → commercially qualified → contacted → negotiating → onboarded`

- **Identity verification** checks the company/legal identity against independent evidence.
- **Commercial qualification** checks documented procurement capability, a buyer requirement, a procurement contact or a verified tender.
- A company must pass both steps before it can be converted into a transaction-ready buyer.
- A stale lead is read as stale when its source-review date expires; GET requests must not silently mutate its persisted state.
- A company source URL is recorded; aggregate trade statistics are never treated as the company's procurement proof.
- The buyer record and buyer requirement remain tenant-scoped.

### Country-specific named importer sources

A country-level trade signal and a named importer directory are different evidence classes. NODALTRA must use country-specific adapters and keep the source vintage on every lead.

**Mexico — INEGI DENUE live API**
- Query by establishment name, economic activity and Mexican state. The official API returns establishment ID/CLEE, legal/business name, activity, workforce-size band, location, public phone/email and website.
- The token is a server-side secret. Search results are cached for 24 hours with a visible 7-day stale fallback; importing a selected establishment re-reads its official Ficha by ID.
- DENUE establishes that an establishment exists and what activity it reports. It does not prove that it purchases agricultural inputs or raw materials.
- Lead starts `identity_only`, segment `other`, and remains unverified until legal identity and purchasing authority are checked.

Official reference: [INEGI DENUE API](https://www.inegi.org.mx/servicios/api-denue.html).

**Canada — ISED Canadian Importers Database (CID), 2024 vintage**
- Official open dataset: [Canadian Importers Database (2024)](https://open.canada.ca/data/en/dataset/e5eae1d4-687c-4db2-9273-a8d2d711144c).
- Separate resources list major importers by HS6, HS10, HS6/country, city and country. The dataset has 2024 CBSA customs reference data and was published in September 2026.
- Preserve the HS6/HS10 values as strings because leading zeros may be significant.
- The Canadian source states the listed organizations include both customs brokers and their clients, plus non-resident importers; the “major importer” list covers businesses collectively accounting for up to 80% of imports for a product or city. This makes it a high-value prospect source, not proof that every listed company is a direct buyer.
- The current product flow supports operator-reviewed capture from the official ISED resource into the buyer-lead form, retaining `source_data_period`, `source_published_on`, `source_license`, source URL and an optional source external ID. It is **not** represented as an automated ISED API integration or bulk spreadsheet parser.
- Lead country is CA; buyer segment remains unqualified until the actual importing entity, customs-broker/client relationship, procurement contact, requirements and payment capacity are checked.

Official references: [ISED Canadian Importers Database](https://ised-isde.canada.ca/site/ised/en/research-and-business-intelligence/canadian-importers-database) and [Open Government Portal 2024 dataset](https://open.canada.ca/data/en/dataset/e5eae1d4-687c-4db2-9273-a8d2d711144c).

### Buyer-lead source lineage

Every external lead should retain:
- `source_type`, `source_name`, `source_url`, `source_external_id`
- `source_checked_at`, `source_data_period`, `source_published_on`, `source_license`
- `country_code`, `country_name`, `buyer_segment`, `industry`, `commodities`, `hs_codes`
- Public contact fields only when the publisher makes them available and the applicable use terms permit retaining them.
- `verification_status` and `commercial_readiness` separately; never infer the second from the first.

Do not scrape websites in bulk or guess private contacts. Use official open sources, source-specific access rules, limited requests, caching and visible freshness. If a country has only aggregate trade statistics and no named-importer dataset, use the trade signal to prioritize research and do not manufacture company leads.

### Market signal contract

| Field | Meaning |
|---|---|
| `destinationCountryCode` | ISO alpha-2 country whose customs declaration is queried |
| `hsCode` | Verified HS6 code supplied by an operator/analyst; never guessed from a free-text commodity |
| `year` | Completed annual observation period |
| `worldImportsUsd` | Destination's reported imports from world |
| `importsFromMexicoUsd` | Destination's reported imports with Mexico as partner |
| `mexicoSharePct` | Imports from Mexico divided by reported world imports; null if denominator unavailable/zero |
| `worldImportsNetWeightKg` / `importsFromMexicoNetWeightKg` | Reported net weight; null where unavailable |
| `retrievedAt`, `sourceUrl`, `provider` | Provenance |
| `cacheStatus`, `cacheExpiresAt` | Freshness and fallback visibility |

A missing Comtrade result is not zero demand. The endpoint is limited to completed years. Cached values are labelled fresh or stale and must retain the last retrieval timestamp.

## 5. Export-market access is a distinct compliance gate

Do not infer export eligibility from a trade signal or buyer interest. Requirements vary by country, commodity, form, origin, sanitary status and trading agreement.

For Mexican plant products, SENASICA describes the destination-country phytosanitary requirements and issuance of the International Phytosanitary Certificate when the requirements are met. For animal products/animals, the Zoosanitary Export Certificate and destination-specific requirements apply. See [SENASICA phytosanitary certificate](https://www.gob.mx/senasica/acciones-y-programas/certificado-fitosanitario-internacional-164333), [agricultural export process](https://www.gob.mx/senasica/acciones-y-programas/exportacion-de-productos-agricolas-149565) and [zoosanitary export certificate](https://www.gob.mx/tramites/ficha/certificado-zoosanitario-para-exportacion/SENASICA650).

**Required next bounded context before cross-border shipment:**

- Destination country and importer establishment.
- Product and processing form.
- HS code and Mexican tariff fraction (classification reviewed, not inferred).
- Country-specific phytosanitary/zoosanitary, food-safety, residue, labelling, packaging and establishment rules.
- Valid official-source evidence, date checked, effective window and responsible reviewer.
- Required certificates/permits/documents, each linked to the correct producer, site, lot, shipment or buyer.
- Origin/rules-of-origin evidence and applicable tariff treatment.
- Incoterm and named place, currency, payment terms, insurance, freight, temperature, customs broker, border entry and returns/rejection procedure.

No lot can be shown as `export ready` merely because the buyer lead is verified. The platform may produce a **documentary readiness assessment**; only the competent authority and responsible exporters/certifiers can issue official approvals.

## 6. Standards-based traceability

Use the existing `traceability_events` ledger as NODALTRA's internal source of truth. Add a versioned adapter to export/import GS1 EPCIS 2.0 events rather than replacing the internal schema with a custom copy.

EPCIS 2.0 provides event patterns for object observations, aggregation, transformation input/output relationships, location, business step/disposition and sensor observations. Its TransformationEvent is especially relevant to recovered material because it links consumed input objects to produced outputs. ISO 22005:2007 remains current (confirmed 2022) and sets the general design principles for food/feed traceability systems.

Standards references:
- [GS1 EPCIS 2.0](https://ref.gs1.org/standards/epcis/2.0.0/)
- [GS1 EPCIS/CBV implementation guideline](https://ref.gs1.org/guidelines/epcis-cbv/2.0.0/)
- [ISO 22005:2007](https://www.iso.org/standard/36297.html)

The EPCIS adapter must preserve internal IDs, event time/time zone, record time, read point, business location, business step, disposition, input/output identifiers, quantity/unit, sensor readings, source evidence and data provenance. It must not invent GTIN, SSCC or GLN identifiers; these are populated only when legitimately assigned to the participant/object/location.

## 7. Architecture decisions (ADRs)

### ADR-001 — Extend canonical modules, do not fork a second Agro OS
**Decision:** value recovery uses existing producer, production-lot, loss, buyer, offer, marketplace, shipment, settlement and traceability services.  
**Reason:** one source of truth prevents inventory divergence, duplicate buyer identities and inconsistent audit trails.  
**Rejected:** separate circular-economy database or a second marketplace.

### ADR-002 — Tenant isolation is enforced at the database boundary
**Decision:** every client-owned row has `tenant_id`, compound foreign keys include tenant identity, PostgreSQL RLS is forced, and each request uses `withTenant` with transaction-local context.  
**Reason:** application-only filters can be missed by a new handler or query.  
**Gate:** runtime DB role is not owner/superuser/BYPASSRLS; automated tests prove tenant A cannot read/write tenant B rows.

### ADR-003 — Store facts, observations, estimates and model outputs separately
**Decision:** confirmed loss is in `loss_incidents`; risk assessment is a heuristic; actual available quantity is an inventory ledger balance; forecast is versioned and calibrated separately.  
**Reason:** prevents a prediction or operator estimate from silently becoming stock, a confirmed loss or revenue.  
**Gate:** UI/API labels each provenance and status.

### ADR-004 — Evidence and provenance are first-class data
**Decision:** capture source class, measurement method, observed timestamp, evidence, reviewer and freshness.  
**Reason:** downstream decisions (safety, credit, quality, export, price) need to know why a value should be trusted.  
**Gate:** instrument/lab assertions require documentary evidence and elevated review; source records are not editable without audit.

### ADR-005 — Material is conserved across loss and recovery
**Decision:** if loss is `on_hand`, existing loss workflow subtracts it from the parent production-lot availability. A material stream then allocates part of that loss quantity. Aggregate stream quantity must not exceed the loss event, and the loss incident is row-locked during allocation.  
**Reason:** avoid double inventory and duplicate recovery claims.  
**Gate:** concurrent attempts cannot allocate more than one confirmed loss quantity; unit must match exactly.

### ADR-006 — Safety approval applies to a particular intended use
**Decision:** route approvals require both an internal safety status and a reviewer-assigned quality class; output quality is assessed independently after transformation.  
**Reason:** "usable as industrial input" does not mean "safe for animal feed" or "fit for human consumption."  
**Gate:** producer cannot self-approve; contaminated/rejected material has no saleable route; recovered output remains quarantined until approved.

### ADR-007 — Transformation is a material-balance transaction
**Decision:** lock source stream and assessment, validate remaining quantity, reconcile input + added inputs = outputs + residuals, write a new production lot and append provenance events in one transaction.  
**Reason:** makes recovery auditable and prevents phantom output.  
**Gate:** rollback leaves no partial lot, no source decrement and no duplicate assessment transform.

### ADR-008 — Global demand data is a signal, not a lead or order
**Decision:** Comtrade import flows create a trade signal only; named company leads need company-specific evidence; buyer identity and commercial qualification are different approvals.  
**Reason:** a country imports a commodity does not prove a given company wants this producer's material.  
**Gate:** no automated conversion of market-level signal into verified buyer or demand.

### ADR-009 — Export access is destination-specific and evidence-backed
**Decision:** classify product first; record official source, country, commodity/form, HS code, rule status, validity, required documents and reviewer.  
**Reason:** destination requirements are product- and country-specific and can change.  
**Gate:** no "export ready" claim without documented review of current official requirements and evidence; the system is not the competent authority.

### ADR-010 — Do not make cross-border settlement pretend to be domestic MXN
**Decision:** current marketplace settlement amounts are MXN and are labelled as such. International buyer discovery may proceed, but foreign-currency contracting/settlement must be introduced with explicit ISO 4217 currency, immutable FX snapshot, settlement currency, bank fees, tax/customs and Incoterm fields before enabling foreign orders.  
**Reason:** silently treating USD/EUR offers as MXN creates incorrect margin, accounting, payment and dispute records.  
**Gate:** foreign order creation remains disabled until multi-currency order/settlement, FX source/expiry, invoicing and cross-border delivery terms are tested end-to-end.

### ADR-011 — Modular monolith first; external adapters behind contracts
**Decision:** keep bounded-context modules in the existing Node.js API and PostgreSQL transaction boundary. Add external adapters for UN Comtrade, SIAP, SNIIM, INEGI, SENASICA references, GS1 EPCIS, routes, ERP/accounting and messaging.  
**Reason:** one developer and one initial pilot do not justify distributed services, message brokers or paid infrastructure; a modular monolith provides transaction correctness without premature operational overhead.  
**Gate:** modules do not import each other's repositories directly; cross-context work uses explicit service functions/contracts.

### ADR-012 — Deterministic controls before machine learning
**Decision:** rules and reconciliations govern eligibility, inventory, unit conversion and transaction state. ML may rank or forecast only where historical data is sufficient, versioned and backtested.  
**Reason:** a high model score must never bypass a safety, compliance or stock constraint.  
**Gate:** no model can create/approve inventory, certify safety, change official data or send a purchase order autonomously.

## 8. Data-quality and decision contract

Every data field used in a decision must have:

- **Meaning:** field definition and business owner.
- **Type:** schema type, range, nullability and controlled vocabulary.
- **Unit:** UCUM-style unit convention where practical; original unit retained.
- **Time:** observed time, ingestion time, expiry/review time and timezone.
- **Provenance:** source, source class, evidence URI or external record identifier.
- **Validation:** syntactic, referential, semantic and cross-record checks.
- **Trust state:** reported, operator-verified, instrument/lab-backed, official, stale, disputed or rejected.
- **Privacy scope:** tenant, participant, shared public projection or restricted contact.
- **Decision impact:** what automated rule may read/write and what still needs a human.
- **Version:** schema/model/rule version used to make a decision.

### Evidence hierarchy

1. Original authority/issuer document or API record with verification metadata.
2. Accredited/qualified lab or calibrated instrument record.
3. Documented operator measurement with accountable actor.
4. Producer-reported value.
5. Model estimate or statistical prior.
6. Unverified external listing or marketing statement.

A lower tier may be useful for screening but must never overwrite a higher-tier verified record. A model estimate is not a measurement. Public SIAP/Comtrade totals are not a producer's stock. A buyer's target price is not a completed quote. A company directory listing is not procurement capability.

### Required quality checks

- Valid UUID and tenant-scoped foreign-key ownership.
- Positive quantities for material and orders; non-negative costs.
- Valid date intervals and freshness windows.
- Unit compatibility before any arithmetic.
- No stock publication above physically available unreserved quantity.
- No reservations that exceed available stock or open buyer demand.
- No harvest balance mismatch.
- No unexplained material balance mismatch.
- No duplicate source-loss allocation.
- No settlement greater than immutable order proceeds.
- No missing source evidence for claimed official/lab/instrument data.
- No foreign destination shipment without reviewed market-access evidence.

## 9. Security, privacy and reliability constraints

- Public marketplace rows expose only the explicit commercial projection. Never expose tax IDs, private contact details, source documents or personal producer data by default.
- Contact details remain private/request-only in the existing network model.
- Buyer lead evidence and official certificates are tenant-scoped and access-controlled.
- External source responses are size-limited, timed out, schema-checked and cached with source, retrieval time, expiry and stale fallback state.
- No secret, API token, customer password or private database URL is committed to Git.
- Audit records must be written in the same transaction as the business action.
- Mutations use idempotency keys when a retry could create duplicate external orders, payments, conversions or shipments. This is a production gate for payment/integration adapters.
- External API failure must not corrupt producer data; stale market data is clearly labelled and never treated as a current offer.
- Backups and point-in-time recovery are configured and restore-tested before production contracts with meaningful customer data.

## 10. Acceptance gates

A feature is not complete just because a route returns HTTP 200 or CI passes syntax.

| Gate | Minimum acceptance evidence |
|---|---|
| Schema | PostgreSQL migration applies twice; constraints/FKs/indexes are checked; RLS enabled and forced |
| Isolation | At least 3 tenants; explicit negative read/write tests across tenant boundaries |
| Intake | Producer, site, lot, source, measured date, unit, evidence and consent saved and audited |
| Loss | Confirmed loss reconciles with original lot inventory; forecast and loss are separate |
| Recovery allocation | Two concurrent allocations cannot exceed source incident quantity |
| Safety | Self-approval rejected; evidence/reviewer required; incompatible intended-use gate rejected |
| Transformation | Failed material balance rolls back; duplicate assessment transformation rejected; output lot quarantined |
| Product QA | Output only becomes saleable after its own documented review |
| Buyer discovery | Named company has source evidence; identity and commercial qualification separately recorded |
| Trade intelligence | Known test query returns source/year/HS6/country/retrieved time; missing result remains null; cache and stale behavior tested |
| Market access | Rule is current, destination/product-specific and source-backed; unknown/prohibited is blocked |
| Marketplace | Only verified buyer and verified producer; stock and demand reservations atomic; delivery requires buyer receipt |
| Settlement | Gross is derived from immutable order; partial payments reconcile; evidence and accounting outbox are idempotent |
| Traceability | Query input → output lot → shipment → recipient; event export validates against EPCIS mapping |
| Prediction | Temporal backtest, calibration, error by cohort, drift monitoring and explicit abstention below minimum data |
| Operations | Alerts, logs, backup restore, incident response and support owner documented |

## 11. Development sequence

### P0 — Safe material recovery and verified lead funnel
- Finish idempotent migration and CI tests.
- Validate loss allocation, material stream intake, route safety gates, transformation and output quarantine.
- Finish buyer identity/commercial qualification and conversion.
- Add APIs/UI for these workflows with tenant-scoped forms and a guided producer intake.
- Operate with one producer and one buyer using real weighed lots.

### P1 — Destination market access and export readiness
- Multi-country HS classification catalog and classification evidence.
- Country/product/form-specific official market-access rule registry.
- SENASICA CFI/CZE, importer permit, testing, origin and establishment evidence mapping.
- Human-reviewed documentary readiness assessment per lot and buyer destination.
- Export-specialist workflow; no automated claim of legal eligibility.

### P2 — International transaction and settlement
- ISO 4217 currency and quote currency fields.
- FX rate snapshot, publisher/source, observation time, expiry and immutable MXN accounting value.
- Incoterms 2020 code + named place, insurance, customs broker, freight, border handoffs and claim/rejection workflow.
- Multi-currency invoice/settlement/payment records and accounting connector tests.
- Do not route live foreign orders through the existing MXN-only settlement model before this gate passes.

### P3 — Recovery technology network
- Process library per material category with measured yield ranges and lab evidence.
- Matching to processors, feed mills (only after feed approval), bioenergy/biogas operators, composters and industrial buyers.
- Lab and pilot-process outcomes feed actual yield/cost data.
- Technology candidates are ranked by net recovered value, maturity, capex/opex, regulatory path, throughput and local logistics.
- No "AI recommendation" can override safety or regulatory requirements.

### P4 — Predictive optimization
- Yield, disease/pest, feed conversion, heat stress, spoilage, shelf-life, price and logistics models are independent model contracts.
- Train only on permissioned, documented and quality-screened outcomes.
- Temporal and geographic holdout; compare against a clear baseline.
- Store model version, features, input snapshot, assumptions, uncertainty, outcome and calibration.
- Promote only after performance thresholds and drift monitoring pass.

## 12. First-pilot success definition

The first pilot must produce:

1. One real producer profile and one production site.
2. A verified, measured production lot and complete unit/quality provenance.
3. At least one real loss/byproduct stream with physical allocation evidence.
4. A recovery assessment comparing direct sale, processing and other technically valid routes.
5. A documented cost sheet (gross output value and processing/testing/packaging/logistics/certification costs).
6. A buyer with independently checked identity and evidence of commercial procurement interest.
7. A delivered and paid transaction, or a documented reason it could not be completed.
8. A before/after report showing quantity recovered, value realised, costs incurred, disposal avoided and net recovered value.

A demo with seeded data, generated buyer names or unmeasured material does not satisfy this acceptance definition.
