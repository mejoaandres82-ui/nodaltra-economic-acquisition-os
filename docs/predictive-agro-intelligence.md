# Predictive Agro Intelligence — Querétaro

## Purpose

This subsystem adds an evidence-traceable regional climate and production intelligence layer to the existing NODALTRA Agro & Livestock OS. It does not duplicate the Network OS directory, producer/buyer CRM, marketplace, inventory or logistics modules.

The first scope is **agroclimatic screening for all 18 municipalities of Querétaro**, with point-specific history when a production site has recorded coordinates, a global nine-day forecast adapter, and a guarded municipal crop-yield model when verified SIAP observations are present. The operational network zones are used for navigation only; they are not treated as homogeneous agroclimatic zones.

## Implemented pipeline

1. A user selects one of Querétaro's 18 municipalities.
2. NODALTRA uses an INEGI municipal-headquarters coordinate and documented altitude as a first regional reference. These coordinates are not plot centroids and are not substitutes for farmer GPS coordinates.
3. NASA POWER Daily retrieves a rolling 30-year daily history in three contiguous requests of up to ten years each, containing precipitation, air temperature, relative humidity, wind and solar radiation. The adapter reads each returned parameter unit from NASA metadata and normalizes supported shortwave-radiation units to MJ/m²/day. Unknown radiation units become null; no fixed conversion is assumed. The API response is cached in PostgreSQL per tenant and monthly window. The requested end date is the latest completed month to avoid repeatedly fetching incomplete recent observations.
4. The climate engine derives daily FAO-56 Penman–Monteith reference evapotranspiration (ET0), base-10 growing degree days, and counts of days with maximum temperature at/above 35 °C and minimum temperature at/below 0 °C.
5. The regional profile computes monthly climatology, May–October rainfall/ET0 context, recent 30/90/365-day summaries and six evidence-linked operational recommendations.
6. If a crop is supplied, the SIAP/ SIACON municipal historical-yield observations for that crop are read from the already existing official statistics table. A Ridge regression is evaluated against the training median using an out-of-time holdout separated by calendar years.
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

### B. Municipal climate–yield model

- Version: `ridge_regression_climate_yield_v1`
- Candidate features: growing-season precipitation, FAO-56 reference ET0, base-10 growing-degree-days and hot-day count.
- Yield source: imported municipal SIAP/ SIACON observations, with units explicitly normalised from kg/ha or t/ha.
- SIAP rows must belong to one homogeneous cohort: exactly one crop cycle (including official PV/OI aliases) and one water modality. The repository deduplicates preferred SIAP/SIACON source rows within year + cycle + modality without hiding different cohorts. Mixed or missing cycle/modality values block model training; the UI lets the operator select a crop cycle and temporal/irrigated modality, and a selected field season is checked for consistency.
- Minimum sample gate: 20 valid rows and at least 12 distinct reference years.
- Validation: oldest 80% of calendar years for training; latest 20% for holdout. Rows from one year are never split across train and test.
- Promotion gate: MAE must improve at least 10% over a training-set median baseline, holdout R² must be positive, and absolute mean bias must not exceed 20%.
- If any gate fails, the API returns `insufficient_data` or `not_promoted` and publishes no yield projection.
- If promoted, the yield output is a municipal climatology scenario using the mean climate features from the last five complete years. It is not a weather forecast for the next season and is not a plot-specific yield guarantee. The empirical absolute-error P80 is a descriptive error envelope, not a formal probability interval.
- The existing tenant-specific baseline still requires at least five closed comparable field seasons.

## Six evidence-based recommendations

The core agroclimatic engine emits six recommendations for every municipality (the priority and evidence status can vary with local observations). The API then appends live platform signals: an active B2B buyer-demand recommendation and a short-range weather recommendation. When the MET Norway connector is configured, up to eight recommendations are returned; without it, the forecast recommendation states that configuration is missing rather than fabricating a forecast.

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

- `GET /api/v1/predictive/runs?municipality=San%20Juan%20del%20Río&limit=20`: list tenant-private model runs.\n\nThe browser workspace loads crop/cycle/water selectors from the SIAP cohort endpoint. It does not suggest crop names from an unverified free-text list.

## Migration and operational limits

Apply the new schema with the existing migration command:

```bash
npm run db:migrate
npm test
npm run check
npm run test:postgres
```

No API credentials are required for NASA POWER. MET Norway requires a monitored company contact email in `METNO_CONTACT_EMAIL`. The service needs outbound HTTPS access to NASA POWER and MET Norway, plus PostgreSQL write permission for the three new tenant-scoped cache/run tables.

No Sentinel-2 time-series ingestion, SoilGrids raster extraction, SMN station assimilation, AquaCrop/DSSAT execution, crop-specific irrigation prescription or parcel-level yield predictor is claimed as implemented. Sentinel-2, SoilGrids and crop-water model execution remain next-stage adapters. MET Norway is the implemented short-range forecast provider; ECMWF ingestion is not currently implemented. The production model must not make agronomic prescriptions until local agronomists validate cultivar, planting-window, soil and water assumptions.

## Operational acceptance criteria

- Every municipality resolves to one documented INEGI municipal-headquarters coordinate.
- Provider errors never create synthetic climate observations.
- NASA missing-value sentinels are stored as null.
- Cached climate observations carry provider URL, retrieval date and requested period.
- Model runs, NASA climate cache and MET Norway forecast cache are tenant-isolated by PostgreSQL RLS.\n- Predictive model-run records are append-only; forecast/climate caches may refresh on their provider-specific TTL.
- Six core agroclimatic recommendations are returned with evidence codes and actions. The HTTP assessment adds the live B2B demand signal and, when configured, the MET Norway forecast signal.
- Model validation fails closed and omits projection when the sample or holdout gate fails.
- Municipal, tenant farm-history and parcel-level observations remain separate data scopes.
