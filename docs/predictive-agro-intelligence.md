# Predictive Agro Intelligence — Querétaro

## Purpose

This subsystem adds an evidence-traceable regional climate and production intelligence layer to the existing NODALTRA Agro & Livestock OS. It does not duplicate the Network OS directory, producer/buyer CRM, marketplace, inventory or logistics modules.

The first implemented scope is **municipal agroclimatic screening for all 18 municipalities of Querétaro**, followed by a guarded municipal crop-yield model when verified SIAP observations are present. The operational network zones are used for navigation only; they are not treated as homogeneous agroclimatic zones.

## Implemented pipeline

1. A user selects one of Querétaro's 18 municipalities.
2. NODALTRA uses an INEGI municipal-headquarters coordinate and documented altitude as a first regional reference. These coordinates are not plot centroids and are not substitutes for farmer GPS coordinates.
3. NASA POWER Daily retrieves a rolling 30-year daily history in three contiguous requests of up to ten years each, containing precipitation, air temperature, relative humidity, wind and solar radiation. The adapter converts `ALLSKY_SFC_SW_DWN` from kWh/m²/day to MJ/m²/day (×3.6) before FAO-56 calculations. The API response is cached in PostgreSQL per tenant and monthly window. The requested end date is the latest completed month to avoid repeatedly fetching incomplete recent observations.
4. The climate engine derives daily FAO-56 Penman–Monteith reference evapotranspiration (ET0), base-10 growing degree days, and counts of days with maximum temperature at/above 35 °C and minimum temperature at/below 0 °C.
5. The regional profile computes monthly climatology, May–October rainfall/ET0 context, recent 30/90/365-day summaries and six evidence-linked operational recommendations.
6. If a crop is supplied, the SIAP/SIACON municipal historical-yield observations are reconciled into one exact crop/cycle/water/variety cohort. Four candidates (Ridge climate, Ridge with antecedent yield, shallow Random Forest and KNN) are selected using expanding temporal windows and evaluated on a separate final chronological holdout. The forecast state remains BETA.
7. If a field season ID is supplied, the system additionally computes the existing farm-history descriptive yield baseline from that tenant's closed, comparable seasons. SIAP municipal observations and private producer harvest records are never mixed into one training set.
8. Every run is recorded with model version, source references, tenant, crop, municipality, status and JSON output. Climate observations are cached separately.

## Models and release gates

### A. Regional agroclimatic screening

- Version: `qro-climate-screen-v1`
- Inputs: NASA POWER daily observations, municipal-headquarters coordinates and approximate altitude.
- Outputs: monthly rainfall and ET0 climatology; recent rainfall and atmospheric-demand summaries; base-10 growing-degree-days; general hot/frost-day counts; six evidence-linked recommendations.
- The 35 °C and 0 °C thresholds are generic exposure counters, **not crop-specific damage thresholds**.
- FAO-56 ET0 uses daily mean relative humidity (RH2M) as an approximation where maximum/minimum relative humidity are unavailable. Do not use it as a farm irrigation prescription without local station and soil-water validation.
- This model is a regional historical/reanalysis screening layer using a rolling 30-year reference window, not an official WMO 30-year climate normal, not a short-range weather forecast or parcel-level soil-moisture measurement.

### Official dataset reconciliation

- Only municipal crop records from SIAP_AGRICULTURA/SIACON enter this candidate. Livestock, national/state rows and non-crop observations are excluded.
- Each execution records the imported dataset version, source URL, SHA-256 file hash and reference-year range for the official CSV files used.
- Rows from the same reference year are consolidated to one annual observation only when their normalized yields agree within 0.5% (with a 1 kg/ha minimum tolerance). The model uses the median of equivalent duplicate values.
- If the same year contains materially discordant yields, or multiple commodity codes/varieties are mixed, the model returns `insufficient_data` and lists the conflict/cohort metadata. It does not average source disagreements into a plausible-looking prediction.

### B. Municipal climate–yield benchmark — BETA

- Version: `nested_expanding_window_model_benchmark_v2`; every output includes `releaseState: beta`.
- Features: growing-season precipitation, FAO-56 reference ET0, base-10 growing-degree-days and hot-day count. Ridge with antecedent yield adds the previous contiguous year's comparable outcome.
- Active candidate families: Ridge climate, Ridge + antecedent yield, shallow Random Forest (64 trees, depth 2) and KNN (k=3). The rolling median of the previous three observations is the baseline that a candidate must beat; it is not counted as a learned model.
- Yield source: imported municipal SIAP/SIACON observations, with units explicitly normalised from kg/ha or t/ha.
- SIAP rows must belong to one homogeneous cohort: exactly one crop code, variety/species, crop cycle and water modality. Mixed or missing dimensions block model training.
- Minimum sample gate: 20 valid annual observations and at least 12 distinct reference years after filtering to one cohort. A large number of daily climate observations does not increase the number of independent annual harvest outcomes.
- Model selection: expanding temporal windows before the final evaluation block. The last 4–5 years are held aside as a separate rolling-origin holdout; candidate ranking cannot see those final outcomes.
- Promotion gate: final-block MAE must improve at least 10% over the rolling three-observation median, R² must be positive, and absolute mean bias must not exceed 20%. At least four independent final years are required.
- If any gate fails, the API returns `insufficient_data` or `not_promoted` and publishes no yield estimate.
- If the gate passes, the API returns `validated_experimental` plus `releaseState: beta`. The output is a municipal historical-climatology scenario using recent climate features, not a weather forecast, a parcel-level estimate or a guarantee of production. The empirical residual band is descriptive and has no coverage guarantee under temporal/spatial distribution shift.
- The model supports spring–summer and autumn–winter cohorts. Perennial and protected cycles remain blocked until a crop-specific phenology window and validation are available.
- The tenant-specific farm-history baseline still requires at least five closed comparable field seasons; it is kept separate from municipal SIAP training rows.

See [`predictive-model-governance.md`](predictive-model-governance.md) for the candidate-family comparison, calibration protocol, promotion gates, data requirements and research references.

## Six evidence-based recommendations

The regional engine emits six recommendations for every municipality (the priority and evidence status can vary with local observations):

1. **Align planting decisions to the observed rainy-season onset and climatology.** Use local rainfall patterns, but confirm effective soil moisture before planting. Do not convert a state-wide average date into a fixed instruction.
2. **Screen water stress using rainfall versus atmospheric demand.** Compare recent rainfall with reference ET0, then verify root-zone soil moisture and irrigation availability. Do not translate rainfall minus ET0 directly into litres or irrigation hours.
3. **Compare maize and dry-bean scenarios rather than prescribing one crop to all producers.** Include local soil, water availability, cultivar, costs and confirmed buyers. Querétaro's 2021–2050 climate-action programme evaluates changing potential suitability for maize and beans across multiple climate scenarios.
4. **Review cultivar and crop-cycle fit using thermal accumulation.** Track sowing date, variety and observed degree-days; interpret heat/frost counts only with crop-specific phenology and local agronomic advice.
5. **Watch local water-balance anomalies.** Compare a three-month precipitation-minus-reference-ET0 anomaly with the same calendar window in at least eight historical years, then cross-check with SMN/CONAGUA's official drought monitor and root-zone field observations. The indicator is an internal z-score, not SPEI, scPDSI or an official drought classification.
6. **Build harvest prediction from satellite time-series plus measured harvest outcomes.** Collect parcel area, actual gross/saleable/rejected/lost harvest, crop variety and dates. Associate those records with Sentinel-2 NDVI/EVI, weather and management only after field-level plot geometry is available. A vegetation index by itself is not sufficient to promise yield.

## Marketplace demand signal

The assessment also reads the existing `public_marketplace_demands` table under the existing RLS policy, limited to published, unexpired requirements whose destination is in the selected municipality of Querétaro. It aggregates quantity by commodity, production kind, unit and destination, and reports the number of published requirements, buyer workspaces, target-price range and requested delivery window. It does not expose buyer names, contacts or private requirements.

This is a current platform snapshot, not total regional demand, a historical trend, a purchase commitment or a completed transaction. Different units are never summed together. Buyer target prices remain separate from producer quotes and transaction prices. The signal is included to help compare agronomic scenarios with currently published demand; planting decisions still require agronomic suitability, verified buyers, quality specifications, water, costs and season windows.

## Research basis

- Soria Ruiz et al. (2004), *Methodology for prediction of corn yield using remote sensing satellite data in Central Mexico*. Demonstrates multi-temporal NDVI, degree-days and LAI with crop, climate and terrain data and field interviews; also discusses the need for real crop-status data and calibrated models. https://www.scielo.org.mx/scielo.php?pid=S0188-46112004000300005&script=sci_arttext
- García-Martínez et al. (2025), *Estimación de rendimiento del maíz mediante tratamientos de imágenes obtenidas por Sentinel 2: caso de Las Arenas, Acambay*. NDVI had R² 0.797 and RMSE 0.672 t/ha in that field study, but high NDVI could overestimate yield by up to 1 t/ha; local calibration is essential. https://doi.org/10.29312/remexca.v16i3.3636
- Folberth et al. (2019), *Spatio-temporal downscaling of gridded crop model yield estimates based on machine learning*. Evaluates random forests and XGBoost on maize crop-model outputs and an application to Mexico. These high R² values emulate crop-model outputs; they are not equivalent to independent farm-harvest validation. https://doi.org/10.1016/j.agrformet.2018.09.021
- Solsona Igual (2024), UAQ, *Cambio climático y sequías en Querétaro*. Analyses scPDSI 1961–2021 and identifies regional differences in agricultural drought patterns across the state's three physiographic regions. https://ri-ng.uaq.mx/handle/123456789/11168
- Gobierno del Estado de Querétaro / SEDESU, *Programa Estatal de Acción ante el Cambio Climático 2021–2050*. Includes potential suitability scenarios for maize and dry beans and adaptation practices such as organic matter and soil cover. https://queretaro.gob.mx/documents/291166/819957/ProgEAccionCambioClimatico-2021_2050.pdf
- FAO, AquaCrop input requirements and model scope. Documents the need for weather, crop, soil and management data; AquaCrop is a crop-water model intended for field-scale point simulation, not heterogeneous intra-field prediction. https://www.fao.org/aquacrop/overview/input-requirements/en and https://www.fao.org/aquacrop/overview/en
- NASA POWER Daily API. Provides daily meteorological and solar time series from 1981 to near real time; each parameter retains its native source spatial resolution. https://power.larc.nasa.gov/docs/services/api/temporal/daily/
- SoilGrids, ISRIC. Provides fourteen soil properties at 250 m with pixel uncertainty; the REST API is currently paused, so the implementation roadmap uses WCS/downloaded rasters rather than a production dependency on the REST endpoint. https://isric.org/explore/soilgrids and https://docs.isric.org/globaldata/soilgrids/
- ECMWF Open Data. A subset of IFS/AIFS near-time forecast data is available under CC BY 4.0 for commercial use with required attribution. Its GRIB ingestion is not yet implemented in this subsystem. https://www.ecmwf.int/en/forecasts/datasets/open-data

## API

All endpoints below require the existing authenticated NODALTRA tenant session.

- `GET /api/v1/predictive/municipalities`: list the 18 supported municipalities and their coordinate disclaimer.
- `POST /api/v1/predictive/assess`: generate and persist a regional assessment. Body example:

  ```json
  {
    "municipality": "San Juan del Río",
    "crop": "Maíz",
    "cropCycle": "spring_summer",
    "waterModality": "rainfed"
  }
  ```

  Optional `fieldSeasonId` adds a private historical harvest baseline for that season's existing tenant. It does not change the municipal climate grid.

- `GET /api/v1/predictive/runs?municipality=San%20Juan%20del%20Río&limit=20`: list tenant-private model runs.

## Migration and operational limits

Apply the new schema with the existing migration command:

```bash
npm run db:migrate
npm test
npm run check
npm run test:postgres
```

No API credentials are required for NASA POWER. The service needs outbound HTTPS access to NASA POWER and PostgreSQL write permission for the two new tenant-scoped tables.

No Sentinel-2 time-series ingestion, SoilGrids raster extraction, SMN station assimilation, ECMWF numerical weather forecast, AquaCrop/DSSAT execution or automatic irrigation schedule is claimed as implemented. These are next-stage adapters. The production model must not make agronomic prescriptions until local agronomists validate cultivar, planting-window, soil and water assumptions.

## Operational acceptance criteria

- Every municipality resolves to one documented INEGI municipal-headquarters coordinate.
- Provider errors never create synthetic climate observations.
- NASA missing-value sentinels are stored as null.
- Cached climate observations carry provider URL, retrieval date and requested period.
- All model runs and climate cache rows are tenant-isolated by PostgreSQL RLS.
- Six recommendations are returned with evidence codes and actions.
- Model validation fails closed and omits projection when the sample or holdout gate fails.
- Municipal, tenant farm-history and parcel-level observations remain separate data scopes.

## Short-range global forecast — MET Norway

The system integrates MET Norway Locationforecast 2.0 as a separate short-range forecast provider. It returns a global forecast up to nine days. NODALTRA parses 1-, 6- and 12-hour periods independently for precipitation, probability, and minimum/maximum temperature, then aggregates them into local calendar days in `America/Mexico_City`. When a rainfall interval crosses midnight, its total is apportioned by elapsed duration between the local days; this is a scheduling approximation, not an hourly measurement.

- Configure `METNO_CONTACT_EMAIL` with a real, monitored company contact. The adapter identifies itself through the HTTP `User-Agent`; do not use an unowned or fictitious address. Without it, the provider is not called and the UI shows the configuration requirement.
- The public provider payload is cached globally across tenants by latitude/longitude rounded to four decimals plus the recorded surface elevation (or an explicit `surface-default` key when altitude is unknown). Altitude is part of the key because MET Norway uses it to adjust forecast temperature. A PostgreSQL transaction-scoped advisory lock serializes cache misses for the same key across workspaces. The cache has a four-hour minimum TTL and extends it when the provider's `Expires` header requires a longer wait. Only the public forecast is shared; model outputs and NASA climate history remain tenant-private.
- Every result carries the provider update timestamp, local forecast dates and CC BY 4.0 attribution. General rain/heat/cold screening flags are not official warnings or crop-specific damage thresholds.
- If a selected field season has registered GPS coordinates, the forecast uses the registered point. MET Norway receives altitude only if the production site has a recorded elevation.

## Production-site coordinates and elevation

Production-site records accept GPS latitude/longitude and an optional integer elevation in metres above sea level. When a field-season assessment has GPS, NASA POWER and MET Norway use that location. If the site elevation is missing, NASA FAO-56 ET0 uses the municipality reference elevation as an explicitly disclosed proxy; MET Norway is not sent a fabricated altitude. The point is a recorded location, not a surveyed parcel polygon.

## SIAP cohort selection in the interface

The UI asks the SIAP crop catalogue endpoint for complete cohorts at the selected municipality. A model cohort is bound to crop name, official crop code, variety/species, crop cycle and water modality. This prevents the model from merging different varieties or irrigation modalities under the same display name. Only cohorts with supported yield units and non-null cohort dimensions are selectable; a catalogue entry is historical evidence, not proof of current product availability.


## SIAP 2025 import gate

Inspect the original CSV first, then build the exact header mapping from the official data dictionary. Run a non-writing dry-run without a database connection:

```bash
npm run data:inspect -- ./data/siap-agricola-2025.csv
node scripts/import-siap-csv.mjs --file ./data/siap-agricola-2025.csv --mapping ./config/siap-agricola-2025.mapping.json --dry-run
```

The dry-run reports exact headers, file SHA-256, numeric parse errors, year coverage, Querétaro municipal row coverage and the number of complete predictive cohorts. It never opens PostgreSQL or writes data. For a real `SIAP_AGRICULTURA` import, the mapping must explicitly set `dictionaryVerified: true` only after every mapped header and unit has been compared with the official XLSX dictionary. Missing code/variety/cycle/water dimensions do not fabricate cohorts: historical records may import, but the predictive catalogue continues to exclude incomplete cohorts.


## SIAP annual history: download, dry-run and import

The municipal portal lists separate annual agricultural closes from 2003 through 2025. The 2025 CSV alone is one annual observation period, not a 23-year training series; the yield model requires at least 12 distinct reference years after exact cohort filtering.

Download the raw annual CSVs and official XLSX dictionary into a local, Git-ignored data directory:

```bash
npm run data:download:siap -- --from 2003 --to 2025
```

The downloader uses official DGSIAP URLs, validates that each response is actually CSV/XLSX, stores SHA-256 hashes and final URLs in `manifest.json`, retries transient failures, reuses valid cached files, and records failed years rather than silently omitting them.

After inspecting the raw CSV headers and XLSX dictionary, complete a local copy of `config/siap-agricola-2025.mapping.example.json`. Keep `dictionaryVerified: false` until every mapped field and unit has been reconciled with the XLSX dictionary. Then dry-run the complete archive:

```bash
npm run data:import:siap:history -- --dir data/official/siap-agricola-2003-2025 --mapping config/siap-agricola-2025.mapping.json --from 2003 --to 2025 --dry-run
```

Review each year's SHA-256, header map, exact reference year, numeric parsing, units, complete cohorts and Querétaro municipality coverage. Municipalities missing from an annual file are flagged for review; missing rows do not prove zero production. A varietal cohort is not created unless the source or an explicitly verified mapping actually supplies the variety/species dimension.

Only after the official dictionary has been checked, set `dictionaryVerified: true` and rerun without `--dry-run`. The batch importer commits each annual file independently and stops on a failed or partial year. Re-imports are idempotent at the source/year/row identity level. The model remains fail-closed unless it receives at least 12 distinct annual observations in one homogeneous cohort and passes chronological backtesting.


## SIAP pecuario: referencia estadística separada

El portal oficial publica cierres pecuarios municipales 2006–2025 y un diccionario XLSX. El downloader `scripts/download-siap-livestock-history.mjs` guarda archivos originales, hashes y manifiesto en `data/official/siap-pecuario-2006-2025`. El importador de Management API conserva `source_code=SIAP_PECUARIO`, `production_kind=livestock` y las variables de producto que existan; no mezcla esta tabla con la cohorte agrícola de rendimiento.

Las cifras anuales municipales pueden describir volumen, precio, valor e inventario sectorial cuando los campos existan. **No** describen el peso, salud, FCR, reproducción o mortalidad de un hato concreto. Para predecir un lote pecuario se necesita historial medido por productor, lote/animal, fechas, especie/raza, peso inicial y final, dieta/cantidad, agua, eventos veterinarios, movimientos y mortalidad. El motor no emitirá esa predicción hasta tener suficientes lotes históricos y validación prospectiva.
