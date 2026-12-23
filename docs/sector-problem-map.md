# NODALTRA — sector problem map and full operating pathway

Research cut-off: 22 December 2026. Primary evidence: INEGI ENA 2025 (published 7 October 2026), SIAP 2025 annual close (updated 12 August 2026), official 2025–2030 sector programme, SNIIM, SENASICA and SAT. National evidence is not a substitute for a Querétaro-specific baseline.

## 1. Latest structural evidence

INEGI's ENA 2025 reports that 4,544,771 production units reported one or more problems. Reported general problems included:

| Problem | ENA 2025 |
|---|---:|
| High input and service costs | 76.1% |
| Soil fertility loss | 32.1% |
| Marketing difficulty due to intermediaries | 28.7% |
| Producer advanced age or illness | 23.2% |
| Labour shortage | 20.7% |
| Insecurity | 20.2% |
| Transport difficulty | 17.4% |

Percentages overlap; they are not mutually exclusive.

Climate and biological exposure:
- 58.2% of production units reported losses due to at least one climatic factor. Leading reported causes: drought 36.8%, winds 19.1%, flooding 14.0%, frost 7.7%, hail 7.3%.
- 36.8% reported losses due to at least one biological factor; pests 33.1%, diseases 11.2%.
- In 2025, 72.1% of agricultural area was rainfed and 27.9% irrigated.

Input economics differ by production branch:
- Agricultural expense composition: fertilizers/soil amendments 42.9%, seed/plant material 31.1%, chemical products 21.2%.
- Livestock expense composition: feed and feed supplements 88.3%; veterinary services, medicines, vaccines and procedures 10.1%.
These are survey expense shares, not national unit costs or a universal farm budget.

The ENA 2025 bovine module recorded 24,027,332 animals as of 30 September 2025. It reported 32.9 million litres of cow milk per day, 31.9 million litres destined for sale and 994 thousand litres for self-consumption.

## 2. Price, water and market context

Latest monthly INPC release retrieved for this design: November 2026, published 9 December 2026.
- General consumer inflation: 3.88% annual.
- Agropecuarios component: 5.99% annual.
- Fruits and vegetables: 17.88% annual.
- Livestock component: -1.97% annual.

These are consumer-price indices, not farmgate prices, producer margins or forecasts. They must never be copied into a producer quote.

SNIIM prices are wholesale-market reference observations. SNIIM itself says they are not official prices, can differ with collection time and informant, and do not constitute price forecasts. Store them with market, product, unit, timestamp, source and reference-only label.

The 2025–2030 Sector Programme for Agriculture and Rural Development describes outdated irrigation and pumping, high use of gravity irrigation and earthen channels, low adoption of technified irrigation and pressure on aquifers. It cites 53% of production units using gravity irrigation, 44% using earthen channels in the cited gravity-irrigation context and 20% with technified systems. Treat this as programme-reported national context, not a farm-specific water measurement.

The 2026–2030 Special Concurrent Programme states that nine out of ten production units are small or medium scale. Onboarding cost, mobile/offline capture, shared logistics and producer organization are therefore core design constraints.

## 3. Full pathway and where value is lost

| Stage | Work happening | Structural failure / exposure | NODALTRA response |
|---|---|---|---|
| 0. Producer onboarding | Identity, sites, land/tenure evidence, organization, roles and payment terms | Fragmented records, unverifiable claims, weak digital capacity | Tenant-scoped producer/site registry, roles, evidence status, mobile-first intake, audit |
| 1. Planning and financing | Crop/production choice, calendar, area/herd, water, inputs, labour, costs and working capital | High inputs, weak credit/risk access, cash-flow uncertainty, fragmented scale | Season plans, input budget, purchases, cost-per-kg/head/litre and finance-readiness records |
| 2A. Crop establishment and growth | Seed, soil, irrigation, fertilizer, crop protection and field checks | Drought, precipitation variability, soil fertility, pests/disease, poor input timing | Field observations, weather/source registry, water/soil events, treatment/input log, threshold alerts and human agronomy escalation |
| 2B. Livestock breeding and raising | Herd/batch, births, feed, water, health, vaccination, movement, weights and reproduction | Feed cost, disease, mortality, heat/water/feed shortage, opaque herd history | Batch and individual animal references, feed-cover metrics, health events, weight/reproduction timeline and mortality alerts |
| 3. Forecast and availability | Estimate yield, harvest window, milk/egg/meat output and saleable volume | Annual statistics mistaken for today's stock; little farm history; optimistic yield estimates | Separate planned, forecast, reported and physically verified quantities; historical baseline only with enough comparable seasons |
| 4. Harvest / collection / milking / slaughter | Harvest, weighing, collection, grading, cooling and first sale | Labour peaks, inconsistent scales/units, delayed pickup, mixed lots, quality downgrade | Lot/weight tickets, harvest balance, quality inspection, loss incident, product-specific handling |
| 5. On-farm post-harvest and processing | Sorting, washing, packing, chilling, processing and storage prep | Bruising, contamination, time/temperature abuse, inconsistent shelf life | Quality specs, rejection reasons, pack/processing events, shelf-life clock and cold storage record |
| 6. Inventory and aggregation | Available quantity, location, grade, reserved stock and expiry | Availability not synchronized, double-selling, small lots below buyer minimum | Lot-level stock ledger, expiry/aging, reservations, pooled supply with source-lot traceability |
| 7. Buyer discovery and specification | Processor, wholesaler, retailer, distributor, exporter or institution issues demand | Requirements hidden in calls/WhatsApp; quality/date/destination mismatch; price opacity | Verified buyer and structured demand requirement: commodity, grade, unit, volume, date, destination and target price |
| 8. Matching and contracting | Compare lot and demand; negotiate price, quality, volume, payment and delivery | Intermediation, weak bargaining, inconsistent quantity/quality, payment risk | Evidence-based matching, price/date gates, negotiation log, order acceptance, contract terms and dispute trail |
| 9. Transport and dispatch | Carrier quote, vehicle, route, pickup, load, permits, dispatch and tracking | High transport cost, empty return legs, unsafe access, unverified carrier, delay, cold-chain failure | Shared-load opportunities, carrier qualification, freight quotes, dispatch checkpoints, temperature incidents |
| 10. Receiving and settlement | Weigh-in, quality acceptance, invoice, deductions, payment and dispute | Weighing differences, rejection deductions, missing proof of delivery, late settlement | Receiver confirmation, accepted/rejected quantity, evidence, settlement, payment reference and realized price |
| 11. Learning and risk transfer | Compare plan vs actual, losses, margin, price, water/feed productivity and repeat buyers | No closed feedback; uncalibrated forecasts; risk/credit decisions from anecdotes | Actual-vs-forecast, loss causes, producer scorecards, historical prices and consented lender/insurer exports |

## 4. Agricultural-specific failure modes

1. Rainfall/irrigation: rainfed vs irrigated modality, water availability, frequency/method, cost, soil moisture and crop stage.
2. Input economics: seed, fertilizer, soil amendments, crop protection, fuel, labour, water and packaging. Purchase is different from application; record both.
3. Field condition and biological pressure: pest/symptom, incidence, severity, affected area, treatment and evidence. NODALTRA flags patterns but does not diagnose a crop disease or prescribe a chemical.
4. Yield uncertainty: area, crop/variety, cycle, planting date, actual harvest, grade and unit. Never turn SIAP annual municipal production into a farm's current inventory.
5. Post-harvest deterioration: harvest temperature/time, quality, packaging, storage, shelf life, rejection and disposition. Record actual loss separately from risk exposure.
6. Aggregation economics: buyer minimum volume, grade mix, shared collection point, packaging unit and transport economics.

## 5. Livestock-specific failure modes

1. Herd and animal identity: species, function, batch, animal/official identifier reference, origin and current location. NODALTRA IDs are not official SINIIGA IDs.
2. Feed and water: ration/source, consumption, cost, cover days, water availability and heat-stress indicators.
3. Health and biosecurity: vaccination/treatment/medicine, veterinarian, withdrawal period, tests, mortality and movement restrictions. NODALTRA stores a record; it does not diagnose or replace a veterinarian.
4. Reproduction and productivity: births, fertility events, weight gain, milk/egg output, age/function and sale readiness.
5. Movement compliance: capture official references for SINIIGA/SINIDA, REEMO and SINAMOPE plus any sanitary certificate. Do not mark an official movement approved unless the authority record was checked.
6. Product handling: milk cooling/collection, egg handling, slaughter/processing references, carcass weight/grade and cold chain.

## 6. Compliance boundary

NODALTRA is an operational record and coordination layer, not an issuing authority.
- SENASICA describes individual, permanent, unique identification for bovines and beehives to trace origin, holding locations, movements and terminal destination.
- The official pathway includes SINIIGA/SINIDA identification and REEMO movement registration; SENASICA also describes SINAMOPE as a movement-traceability system. Capture reference, status, source and verification timestamp.
- NOM-001-SAG/GAN-2015 establishes the individual identification framework for bovines and beehives.
- SAT's Complemento Carta Porte describes shipment, goods, origin, destination and transport-mode data for covered movements inside Mexico. Store CFDI/Carta Porte references and verification state; storing a reference does not issue the document.
- Food safety, sanitary certificates, plant/animal movement, water concessions, land rights and tax documents each need type, validity, evidence, reviewer and status.

## 7. Data-source hierarchy

| Source | Best use | Never present it as |
|---|---|---|
| INEGI ENA 2025 | National structural baseline, exposure and expense composition | Producer inventory or farm-level cause diagnosis |
| SIAP annual close 2025 | Historical production by crop/variety, cycle, modality and geography; area, yield, PMR, volume and value | Current producer availability |
| SIAP monthly advance | Seasonal progress where the current feed is available | Individual producer update |
| SIAP livestock series | Species/product volume, price, value, weight, inventory and slaughter history | Individual animal status or movement permit |
| SNIIM | Wholesale market reference by product/market/date | Official price, farmgate quote or price forecast |
| INEGI INPC | Consumer inflation context | Producer price or commercial margin |
| Producer quote | Actual lot, quality, terms and validity | Public statistical series |
| Buyer requirement/quote | Actual demand, destination, date and target terms | Confirmed purchase until order acceptance |
| Carrier quote | Route, capacity, service level and validity | Guaranteed SLA before dispatch evidence |

## 8. Product controls and acceptance criteria

- Producer/buyer stays unverified until a human reviewer checks independent evidence.
- Forecast stays exploratory until enough observed history and backtesting exist.
- Historical yield baseline requires at least five comparable, closed seasons; otherwise status is insufficient_data.
- Planned, forecast, reported, physically verified, saleable, available, reserved and sold quantities are different states.
- Every actual loss records stage, cause, quantity, unit, disposition, evidence and whether on-hand inventory is reduced.
- Harvest balance must reconcile: saleable + rejected + lost = gross.
- B2B matching requires a verified buyer and a published offer from a verified producer.
- Order acceptance reserves stock; delivery reconciles stock and releases reservations once.
- Cold-chain excursion creates an incident; delivery after an incident requires human quality disposition.
- Tenant RLS is the isolation boundary; a route filter alone is not.
- Each external observation stores source, period, observed time, geography, original unit and import run.
- No fake producer, buyer, quote, stock, shipment, price or loss data is seeded.

## 9. Implementation map

- Producer registry: producers, sites, tenant memberships, evidence and audit.
- Production planning: seasons, crop/livestock batches, field observations and input use.
- Forecast and risk: historical yield baseline, operational risk screening and actual loss incidents.
- Inventory and quality: production lots, harvests, grades, storage assets and movements.
- Livestock health and traceability: animal references, treatment/vaccination events, movements and official document references.
- B2B marketplace: buyers, requirements, offers, matching, orders and settlements.
- Logistics: carriers, freight quotes, shipments, checkpoints and cold-chain incidents.
- Economic intelligence: SIAP/SNIIM/INEGI source registry, market observations and inflation context.
- SaaS control plane: tenants, users, memberships, roles, signed access tokens, tenant-scoped transactions and RLS.
