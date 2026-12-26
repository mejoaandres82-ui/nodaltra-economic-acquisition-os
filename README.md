# NODALTRA Agro & Livestock OS

Infraestructura operativa multiempresa para productores agrícolas y pecuarios, inventario, mermas, comercialización B2B, logística, trazabilidad e inteligencia económica.

El producto activo no incluye la vertical de restaurantes. La rama conserva algunos archivos históricos de adquisición/comercio, pero el servidor y las migraciones de esta rama no los cargan.

## Alcance del producto

1. Productores y predios: empresas productoras, sitios, temporadas y evidencia de verificación.
2. Producción agrícola: cultivos, ciclos, riego, observaciones de campo, insumos, cosechas, calidad y rendimiento.
3. Producción pecuaria: hatos/lotes, animales, identificación oficial como referencia, alimentación, salud, mortalidad, peso, reproducción y movimientos.
4. Mermas: riesgo operativo, pérdida física confirmada, rechazo/calidad, disposición y acción correctiva.
5. Pronóstico: línea base histórica descriptiva con backtesting; no emite pronósticos calibrados cuando no hay suficientes ciclos comparables.
6. Inventario y almacenamiento: lotes, disponibilidad, reservas, ubicaciones, activos de almacenamiento y movimientos.
7. Marketplace B2B: compradores verificados, requerimientos, ofertas, matching, pedidos, liquidaciones y pagos parciales.
8. Logística: transportistas, cotizaciones, embarques, puntos de control, incidentes de temperatura y prueba de entrega.
9. Inteligencia económica: SIAP (histórico de producción), SNIIM (referencias mayoristas), INEGI (contexto de inflación), cotizaciones reales de productores/compradores.
10. SaaS multiempresa: usuarios, workspaces, roles, transacciones tenant-scoped, PostgreSQL Row Level Security (RLS) y auditoría.
11. Inteligencia predictiva Querétaro: perfil agroclimático municipal NASA POWER/FAO-56, seis recomendaciones explicables y modelo municipal de rendimiento con compuertas de validación temporal.
12. Recuperación de valor: streams materiales ligados a mermas físicas, evaluaciones por ruta, transformaciones con balance de materia y lotes recuperados en cuarentena hasta revisión de salida.
13. Compradores globales: señales de importación UN Comtrade, leads con evidencia, verificación de identidad y calificación comercial separadas.

## Estado funcional de esta rama

Implementado en código:
- Esquema de producción agrícola y pecuaria.
- Esquema de operación de campo, animales, mermas, inventario, calidad, almacenamiento, logística y liquidaciones.
- Control de acceso por tenant con tokens firmados, contraseñas scrypt, cookie HttpOnly, validación Origin en mutaciones, logout y RLS.
- APIs versionadas para productores, sitios, lotes, temporadas, buyers, requerimientos, ofertas, órdenes, embarques y fuentes.
- Motor determinístico de riesgo operativo rules-v1.
- Forecast histórico descriptivo, bloqueado en insufficient_data si no hay al menos cinco temporadas comparables cerradas.
- Escenarios económicos de cosecha guardados por workspace, vinculables a temporadas propias y recalculados en servidor; no alteran inventario ni se confunden con cosechas reales.
- Conciliación de cosecha y reconciliación de inventario al entregar pedidos.
- Marketplace B2B bilateral implementado: publicación explícita, matching por comprador/vendedor, solicitud, aceptación/rechazo, reservas, confirmación, embarque, recepción, conciliación y liquidación/pagos.
- Catálogo de fuentes oficiales y mecanismo de importación de CSV SIAP con hash, metadatos y validación explícita de encabezados.
- Pruebas unitarias de reglas, matching, autenticación, seguridad HTTP, parseo CSV y ciclo B2B.
- CI con PostgreSQL 16: audita dependencias, aplica ambas migraciones dos veces y prueba RLS de tres tenants junto al ciclo B2B completo hasta liquidación y pago.

Todavía requiere configuración y validación de campo:
- Crear la base PostgreSQL y aplicar migraciones.
- Configurar los secretos SaaS.
- Inspeccionar los encabezados reales de los CSV descargados de SIAP y terminar sus archivos de mapeo.
- Configurar token INEGI e IDs de series confirmados en el constructor oficial.
- Alta real de productores, compradores y transportistas.
- Validar los documentos oficiales con el emisor correspondiente.
- Pantalla operativa `public/value-recovery.html` conectada a la sesión Agro existente para registrar streams, evaluar rutas, documentar seguridad, ejecutar transformaciones, revisar productos y administrar buyer leads.
- Reglas de acceso a mercado/exportación por país/producto y expediente de cumplimiento SENASICA. La señal comercial no constituye autorización exportadora.
- Órdenes y liquidaciones multi-moneda/FX, Incoterms, despacho aduanal, seguro y gestión de rechazo internacional. El marketplace transaccional actual liquida en MXN; no activar órdenes transfronterizas hasta completar este gate.
- Integraciones de carriers, clima, ruteo, mensajería, CFDI/Carta Porte y pagos. No se presentan como conectadas en esta versión.

## Requisitos

- Node.js 22 o superior.
- PostgreSQL 13 o superior con extensión pgcrypto.
- Una base de datos de aplicación. El usuario de runtime no debe ser superusuario, propietario de tablas ni tener BYPASSRLS. Usa una identidad de migración distinta para DDL.
- Conexión HTTPS en producción.

## Configuración local

1. Crea una base PostgreSQL para NODALTRA.
2. Copia .env.agri.example a .env.
3. Completa DATABASE_URL con el login runtime de privilegios mínimos y MIGRATION_DATABASE_URL con un usuario separado que pueda aplicar el DDL. Completa SAAS_JWT_SECRET y SAAS_BOOTSTRAP_SECRET con secretos aleatorios independientes de al menos 32 caracteres. No uses el usuario de migración en el proceso web.
4. Instala dependencias:

       npm install

5. Aplica ambas migraciones dentro de una transacción con la identidad privilegiada de migración:

       npm run db:migrate

6. Inicia el servidor:

       npm run dev

7. Abre http://localhost:3030.

La ruta GET /api/health comprueba una conexión real a PostgreSQL con SELECT 1 y la configuración de secretos SaaS. Devuelve 200 sólo cuando la aplicación está lista y 503 cuando está degradada. Que esté lista no significa que los proveedores de datos oficiales estén conectados.

## Primer workspace y empresas adicionales

El primer tenant sólo puede crearse una vez:
- POST /api/v1/auth/bootstrap
- El cuerpo incluye tenantName, tenantSlug, displayName, email, password y bootstrapSecret.
- La API establece una cookie HttpOnly; el token no se expone al JavaScript del navegador.

Para permitir workspaces adicionales:
- Configura SAAS_TENANT_REGISTRATION_SECRET fuera de Git.
- Usa POST /api/v1/tenants/register con registrationSecret.
- Si el email ya tiene usuario en NODALTRA, el registro requiere la contraseña existente y añade un nuevo membership sin reemplazar su contraseña.

Login y sesión:
- POST /api/v1/auth/login con tenantSlug, email y password.
- El navegador conserva la sesión mediante cookie HttpOnly, SameSite=Strict y Secure en producción; al recargar, GET /api/v1/auth/me restaura el workspace.
- POST /api/v1/auth/logout expira la cookie. Las mutaciones autenticadas con cookie requieren Origin del mismo host.
- Los clientes de integración pueden usar Authorization: Bearer con un token válido.
- Los roles son owner, admin, operator y viewer.

## Migraciones y aislamiento

npm run db:migrate aplica:
- sql/agri-saas-schema.sql
- sql/agri-operations-schema.sql
- sql/agri-accounting-connector.sql (cola financiera opcional, aislada por tenant)

Las tablas operativas habilitan y fuerzan RLS. La API abre una transacción por request y usa set_config(..., true) para fijar tenant/usuario a nivel de transacción. No confíes sólo en filtros tenant_id desde la aplicación.

Los conjuntos estadísticos oficiales se comparten como referencias entre tenants; las observaciones privadas, ofertas, registros de productor, inventario y transacciones permanecen aisladas. No asignes acceso BYPASSRLS ni uses un usuario superusuario para el runtime.

## API principal

Todas las rutas /api/v1 privadas exigen autenticación por cookie HttpOnly o Bearer token, excepto endpoints de configuración/fuentes y los flujos de onboarding.

| Área | Rutas principales |
|---|---|
| Setup y sesión | GET /api/v1/platform/setup, POST /api/v1/auth/bootstrap, POST /api/v1/auth/login, GET /api/v1/auth/me |
| Dashboard | GET /api/v1/dashboard |
| Productores y predios | GET/POST /api/v1/producers, POST /api/v1/producers/:id/verify, POST /api/v1/production-sites |
| Producción | GET/POST /api/v1/lots, POST /api/v1/field-seasons, POST /api/v1/field-observations, POST /api/v1/harvest-events, GET/POST /api/v1/harvest-scenarios |
| Mermas y riesgo | POST /api/v1/lots/:id/risk, GET /api/v1/loss-alerts, GET/POST /api/v1/loss-incidents |
| Inventario y calidad | POST /api/v1/storage-assets, GET/POST /api/v1/inventory-movements, POST /api/v1/quality-inspections |
| Pecuario | POST /api/v1/animals, POST /api/v1/animals/:id/health-events, POST /api/v1/animals/:id/movements |
| Buyers y marketplace interno | GET/POST /api/v1/buyers, POST /api/v1/demand, GET /api/v1/matches, GET/POST /api/v1/offers, POST /api/v1/orders, PATCH /api/v1/orders/:id |
| Marketplace interempresa | GET/POST /api/v1/marketplace/offers, GET/POST /api/v1/marketplace/demands, GET /api/v1/marketplace/matches, GET/POST /api/v1/marketplace/orders, PATCH /api/v1/marketplace/orders/:id, POST /api/v1/marketplace/shipments, POST /api/v1/marketplace/shipments/:id/events, POST /api/v1/marketplace/shipments/:id/reconcile-delivery, GET/POST /api/v1/marketplace/settlements, POST /api/v1/marketplace/settlement-payments |
| Logística y pagos | POST /api/v1/carriers, POST /api/v1/freight-quotes, POST /api/v1/shipments, POST /api/v1/shipments/:id/events, POST /api/v1/settlements, POST /api/v1/settlement-payments |
| Inteligencia | GET /api/v1/data-sources, GET /api/v1/market-intelligence, GET /api/v1/market-intelligence/official-production, GET /api/v1/market-intelligence/inegi |
| Recuperación material | GET/POST /api/v1/value-recovery/material-streams, POST /api/v1/value-recovery/material-streams/:id/assessments, PATCH /api/v1/value-recovery/material-streams/:id/safety-review, PATCH /api/v1/value-recovery/assessments/:id/review, POST /api/v1/value-recovery/material-streams/:id/transformations, GET /api/v1/value-recovery/recovered-products, PATCH /api/v1/value-recovery/recovered-products/:id/safety-review |
| Prospección nacional DENUE | GET /api/v1/buyer-sourcing/denue/search?condition=molinos&stateCode=22&from=1&to=50, POST /api/v1/buyer-sourcing/denue/import (vuelve a consultar la ficha oficial antes de guardar) |
| Prospección exterior ISED Canadá | Captura de prospectos desde Canadian Importers Database 2024 con HS6, país, periodo de datos, fecha de publicación, licencia y fuente. La lista incluye brokers y clientes; requiere verificar quién compra directamente. |
| Compradores nacionales e internacionales | GET/POST /api/v1/buyer-sourcing/leads, PATCH /api/v1/buyer-sourcing/leads/:id/verify, PATCH /api/v1/buyer-sourcing/leads/:id/status, POST /api/v1/buyer-sourcing/leads/:id/convert |
| Comercio internacional | GET /api/v1/trade-intelligence/import-demand?country=US&hsCode=080440&year=2025 (señal agregada, no buyer ni orden) |

El adaptador DENUE requiere `DENUE_API_TOKEN` (token emitido por INEGI), configurado como Cloudflare/Worker Secret o variable segura del servidor. El token nunca se guarda en Git ni se expone al navegador. DENUE genera prospectos de establecimientos; éstos permanecen en `identity_only` hasta comprobar identidad y capacidad de compra por separado.

Las rutas de verificación exigen evidenceConfirmed y URL de evidencia; una URL capturada no sustituye la comprobación humana del documento original. Para ver las decisiones de ingeniería, contratos, estados y aceptación, consulta [`docs/engineering-data-contracts-and-architecture.md`](docs/engineering-data-contracts-and-architecture.md).

## SIAP: inspección e importación de datos públicos

Descarga el CSV desde el portal oficial de SIAP y conserva la fuente/periodo. Antes de construir un mapping, inspecciona encabezados reales:

    npm run data:inspect -- ./data/siap-agricola-2025.csv

Copia uno de estos templates y reemplaza los encabezados marcados:
- config/siap-agricola-2025.mapping.example.json
- config/siap-pecuario-productos-2025.mapping.example.json

Después ejecuta:

    node scripts/import-siap-csv.mjs --file ./data/siap-agricola-2025.csv --mapping ./config/siap-agricola-2025.mapping.json

La importación valida encabezados, año, unidades numéricas y tipo de producción; calcula SHA-256 del archivo, guarda cada carga y hace upsert idempotente de filas. Los valores originales se conservan en raw_payload. Las filas con datos inválidos se cuentan como omitidas y no se presentan como datos válidos.

Fuentes:
- SIAP agrícola: https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php
- SIAP pecuario: https://nube.agricultura.gob.mx/cierre_pecuario/
- SNIIM: https://www.economia-sniim.gob.mx/analisis/Precios.asp
- INEGI INPC: https://www.inegi.org.mx/temas/inpc/
- INEGI API: https://inegi.org.mx/servicios/api-indicadores/

Los cierres SIAP son históricos. No equivalen a inventario disponible hoy. SNIIM es precio mayorista de referencia, no una cotización del productor. INPC mide precios al consumidor, no precio en parcela ni margen productor.

## Riesgo, predicción y mermas

El motor rules-v1 es un filtro operativo determinístico. Usa datos aportados por productor/operador como vida de anaquel, días a caducidad, cobertura de almacenamiento, demanda comprometida, retraso de transporte, días de alimento y mortalidad registrada.

- El puntaje 0–100 no es probabilidad de pérdida.
- El volumen expuesto es inventario disponible no reservado, no merma ya ocurrida.
- La pérdida real se captura por separado con etapa, causa, cantidad, unidad, disposición y evidencia.
- El sistema no diagnostica enfermedades de plantas o animales.
- Las estimaciones de rendimiento usan historial de cosecha; sin cinco ciclos comparables cerrados se devuelve insufficient_data.

## Cumplimiento y trazabilidad

NODALTRA no emite identificaciones SINIIGA/SINIDA, REEMO, SINAMOPE, certificados fitosanitarios/zoosanitarios, CFDI ni Complemento Carta Porte. Guarda referencias, evidencias y estados de revisión humana.

La marca validated_by_authority debe asignarse sólo después de revisar el registro oficial del emisor. Para movimientos pecuarios se exige evidencia y referencia oficial.

## Calidad y CI

Ejecuta:
- npm run check: syntax-check de módulos JavaScript.
- npm test: pruebas unitarias de dominio, operaciones, matching, auth, HTTP y CSV.
- npm run db:migrate: aplica los esquemas agrícolas/pecuarios y la cola opcional de integración contable.
- npm run test:postgres: prueba aislamiento RLS y marketplace contra PostgreSQL real.

El workflow de GitHub usa PostgreSQL 16, aplica las migraciones dos veces (idempotencia) y ejecuta las pruebas multi-tenant. Esto valida el esquema en CI; la base administrada de staging/producción, los secretos, backups y conectores externos siguen siendo configuración del entorno.

## Predictive Agro Intelligence — Querétaro

El módulo Predictive Agro Intelligence agrega una capa de inteligencia productiva sin duplicar Network OS. Consulta `docs/predictive-agro-intelligence.md` para investigación, fuentes, límites, validaciones y contratos.

- `GET /api/v1/predictive/municipalities`
- `POST /api/v1/predictive/assess` con `{ "municipality": "San Juan del Río", "crop": "Maíz", "cropCycle": "spring_summer", "waterModality": "rainfed" }`
- `GET /api/v1/predictive/runs`

El primer modelo usa datos diarios históricos NASA POWER (ventana móvil de 30 años, cierre mensual), ET0 de referencia FAO-56 y seis recomendaciones agroclimáticas más una señal comercial B2B publicada. La predicción municipal de rendimiento se bloquea hasta tener datos SIAP/ SIACON suficientes y superar el backtest cronológico. No se presenta como pronóstico meteorológico a futuro ni como predicción parcelaria.

## Agroclima predictivo — Querétaro

La capa predictiva agrega NASA POWER/FAO-56, recomendaciones agroclimáticas, un pronóstico global de nueve días MET Norway y cohortes oficiales SIAP/SIACON con controles estrictos. Se accede desde **Agroclima predictivo** dentro de Agro OS. Configura `METNO_CONTACT_EMAIL` para habilitar el pronóstico; sin él se mantienen el análisis histórico y las recomendaciones climáticas. La caché meteorológica pública se comparte entre workspaces por coordenadas y altitud, respetando el límite del proveedor, mientras que los resultados de modelos y la climatología NASA permanecen aislados por tenant.

El rendimiento municipal solo se publica cuando la cohorte SIAP está completa y supera validación temporal y controles de consistencia. El CSV agrícola municipal 2025 aún debe descargarse, verificarse con el diccionario oficial e importarse con un rol de importación separado. La documentación de investigación, fuentes, API y límites está en `docs/predictive-agro-intelligence.md`.

## Integración NODALTRA Accountant

La rama incluye un puente opcional hacia NODALTRA Accountant. No comparte la base de datos ni la sesión de los dos SaaS: cada workspace Agro conserva una conexión independiente y una cola transaccional de eventos financieros.

- Configura `ACCOUNTANT_API_BASE_URL` con el origen HTTPS del Worker Accountant.
- Genera `ACCOUNTING_CONNECTOR_ENCRYPTION_KEY` como clave aleatoria de 32 bytes codificada en Base64 y guárdala sólo como secreto del servidor Agro.
- En Accountant, crea una conexión para el UUID de este workspace Agro y la entidad legal destino. Copia una sola vez el token resultante.
- En Agro, abre **Accountant OS**, pega los UUID y el token. Agro verifica la correspondencia con Accountant antes de guardar y cifra el token con AES-256-GCM.
- Los eventos de compra con total explícito, merma valorizada, liquidación B2B y pago confirmado se guardan en `accounting_export_outbox` dentro de la transacción de origen.
- La sincronización se ejecuta manualmente desde la interfaz o `POST /api/v1/accounting/sync`; los reintentos usan el mismo UUID de evento y el receptor deduplica.
- Accountant crea una transacción en borrador. La clasificación, revisión, aprobación y contabilización permanecen en el flujo profesional de Accountant.

No se almacenan PDFs ni archivos binarios; los documentos de origen siguen fuera del conector. La conexión requiere desplegar ambos runtimes y provisionar la clave AES en el entorno Agro.

## NODALTRA Network OS — Red Agropecuaria de Querétaro

La capa Network OS conecta productores pequeños y medianos, organizaciones, compradores, proveedores, servicios técnicos, logística, acopio, transformación e instituciones. Reutiliza perfiles existentes de productores y compradores mediante una migración idempotente; esos perfiles permanecen privados por defecto.

### Funciones
- Registro unificado de actores con municipio, localidad, actividad, tipo de organización, productos, tamaño, procedencia y evidencia.
- Cobertura inicial de los 18 municipios, organizados en cuatro zonas operativas de trabajo.
- Perfiles privados por defecto; la publicación de perfil y de datos de contacto se controla por separado.
- Registro de capacidades, recursos y servicios; registro de necesidades de productores y organizaciones.
- Matching por categoría, producto, municipio y zona de servicio.
- Pipeline de relaciones y referidos: prospecto, contactado, conectado, declinado e inactivo.
- Creación automática de tareas de seguimiento al registrar participantes, capacidades, necesidades y relaciones.
- Importación de archivos CSV con hasta 200 registros por lote y deduplicación por nombre y municipio.
- Fuentes institucionales y estadísticas para investigación. Las estadísticas no se convierten en contactos ni en disponibilidad actual.
- Aislamiento RLS: relaciones y tareas son privadas al workspace; solo perfiles y recursos compartidos explícitamente pueden aparecer en la red.

### Acceso y API
La interfaz se abre desde Network OS - Querétaro o directamente en /network.html, utilizando la sesión autenticada existente.

- GET /api/v1/network/catalog: municipios y fuentes de referencia.
- GET /api/v1/network/overview: métricas de red y cobertura municipal.
- GET/POST /api/v1/network/entities: directorio y registro de participantes.
- POST /api/v1/network/import: importación CSV por lote.
- POST /api/v1/network/entities/:id/verify: verificación humana con evidencia.
- PATCH /api/v1/network/entities/:id/visibility: compartir o retirar perfil.
- GET/POST /api/v1/network/needs: necesidades de participantes.
- GET/POST /api/v1/network/capabilities: recursos y servicios disponibles.
- GET /api/v1/network/matches: coincidencias entre necesidades y capacidades.
- GET/POST /api/v1/network/relationships: pipeline de conexiones.
- GET/POST /api/v1/network/followups: tareas y seguimiento.

Las fuentes públicas sirven como puntos de partida. NODALTRA no declara alianzas sin confirmación, no realiza scraping indiscriminado, no envía mensajes no autorizados y no marca un participante como verificado sin revisión humana.

## Preparación de lanzamiento

Consulta [`docs/prelaunch-readiness.md`](docs/prelaunch-readiness.md) para los gates de seguridad, infraestructura, importación SIAP, aceptación de campo y despliegue que deben cerrarse antes de producción.
