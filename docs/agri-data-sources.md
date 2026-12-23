# NODALTRA Agro & Livestock OS — data sources and operating caveats

This module separates statistical production data, wholesale market references and transactions captured directly from producers or buyers. A price series is never treated as a binding quote.

## Source registry

| Code | Publisher | Coverage / use | Cadence and limitation |
|---|---|---|---|
| \`SIAP_AGRICULTURE_CLOSE\` | Secretaría de Agricultura / SIAP | Annual crop production, area planted/harvested/damaged, yield, volume, value and precio medio rural. The municipal open-data page lists the 2003–2025 series; the 2025 municipal CSV was published as the latest annual close on 12 Aug 2026. | Annual close; historical context, not real-time availability. |
| \`SIAP_LIVESTOCK_CLOSE\` | Secretaría de Agricultura / SIAP | Livestock/animal-product close: volume, value, price, live/carcass weight and animal slaughter for bovine, porcine, ovine, caprine, poultry, turkey, milk, eggs, honey, wax and wool. Municipal detail is available from 2006 for the relevant series. | Annual close, with monthly advance series on separate SIAP pages. Do not infer farm-level stock from municipal totals. |
| \`SNIIM_WHOLESALE_REFERENCE\` | Secretaría de Economía / SNIIM | Surveyed wholesale reference prices for agricultural, livestock and fishery products in domestic wholesale markets; includes min/max/frequent price observations for specified products/markets. | Daily for many products; other product groups vary. SNIIM itself states prices are referential, are not official prices, can vary by collection time/informant and are not forecasts. Never present as a producer's guaranteed sale price. |
| \`INEGI_INPC\` | INEGI | Consumer-price inflation context, including agropecuarios, fruits and vegetables, livestock, food/beverages/tobacco. | Monthly/quincenal publications. API requires a registered token and a verified indicator ID. |
| \`PRODUCER_QUOTE\` | Producer / operator verified | Actual farmgate offer, lot-specific price, quality, quantity and validity window. | Must include author, evidence, observation time and expiry. |
| \`BUYER_QUOTE\` | Buyer / operator verified | Actual demand/target price and requested delivery window. | Must include buyer verification, quantity, unit and destination. |

## Official source links

- SIAP open-data agriculture (municipal CSV; latest 2025 close listed): https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php
- SIAP annual livestock close: https://nube.agricultura.gob.mx/cierre_pecuario/
- SIAP livestock open-data catalogue: https://nube.agricultura.gob.mx/datosAbiertos/Pecuario.php
- SIAP agricultural close dashboard: https://nube.agricultura.gob.mx/cierre_agricola/
- SNIIM prices and methodology: https://www.economia-sniim.gob.mx/analisis/Precios.asp
- SNIIM available series and cadence: https://www.economia-sniim.gob.mx/nuevo/e_inf_disp.asp
- SNIIM price caveats (FAQ): https://www.economia-sniim.gob.mx/Nuevo/Preguntas%20Frecuentes.htm
- INEGI INPC series: https://www.inegi.org.mx/temas/inpc/
- INEGI indicator API documentation: https://inegi.org.mx/servicios/api-indicadores/

## Current dated macro context captured for initial deployment

As of 22 Dec 2026, the latest INPC monthly bulletin retrieved for this implementation is November 2026, published 9 Dec 2026. It reported:
- General annual inflation: 3.88%.
- Annual change in the agropecuarios component: 5.99%.
- Annual change in fruits and vegetables: 17.88%.
- Annual change in livestock: -1.97%.

These are national consumer-price indices, not farmgate prices, not a forecast and not a statement about the margin of a specific producer. Refresh them from INEGI before making a current commercial decision. The next monthly release shown by INEGI was scheduled for 7 Jan 2027.

## Data integration policy

1. Store publisher, source URL, source code, observed/published period, geographic scope, unit, import timestamp and source class with every external observation.
2. Preserve original units and geography. Convert only supported units (kg ↔ ton) with explicit conversion logic; never infer crates, boxes, head, liters or quality grades.
3. Use SIAP annual closes to understand seasonal supply and municipal historical context. A crop's historical municipal output is not current inventory.
4. Use SNIIM wholesale values as market references only. Do not label them official prices or use them as producer quotes.
5. Use INEGI INPC to contextualize inflation and cost pressure. Do not translate a consumer CPI movement directly into a producer price.
6. Keep producer and buyer quotes separate from public datasets. Require named evidence and a validity window.
7. No external records are imported until the dataset, fields, units, usage terms and source timestamp are checked. No sample leads, fake prices or synthetic market observations are seeded.

## INEGI API integration

INEGI's Banco de Indicadores API requires a registered token and an identified indicator code. Configure these secrets outside Git:

- \`INEGI_API_TOKEN\`
- Optional indicator IDs after checking the INEGI query builder: \`INEGI_INPC_SERIES_ID\`, \`INEGI_AGRO_SERIES_ID\`, \`INEGI_FRUITS_VEGETABLES_SERIES_ID\`, \`INEGI_LIVESTOCK_SERIES_ID\`

Do not guess indicator IDs. A missing token or ID is a visible \`not_configured\` state, not a reason to fabricate a value.

## What the risk engine does and does not claim

The initial loss-risk calculation is a deterministic rules-based operational screening model (\`rules-v1\`). It combines supplied shelf-life, storage, demand coverage, transport delay, feed coverage, recorded mortality and optional weather/market risk inputs. Its 0–100 score is **not** a probability of loss, yield prediction, animal-health diagnosis or guaranteed waste volume. The exposed quantity is the unreserved available quantity exposed to operational conditions. A statistically calibrated forecast requires consented, timestamped producer histories and verified outcomes (expected vs actual harvest, loss reason, quantity and disposition) before model training and back-testing.
