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

## Estado funcional de esta rama

Implementado en código:
- Esquema de producción agrícola y pecuaria.
- Esquema de operación de campo, animales, mermas, inventario, calidad, almacenamiento, logística y liquidaciones.
- Control de acceso por tenant con tokens firmados, contraseñas scrypt y RLS.
- APIs versionadas para productores, sitios, lotes, temporadas, buyers, requerimientos, ofertas, órdenes, embarques y fuentes.
- Motor determinístico de riesgo operativo rules-v1.
- Forecast histórico descriptivo, bloqueado en insufficient_data si no hay al menos cinco temporadas comparables cerradas.
- Conciliación de cosecha y reconciliación de inventario al entregar pedidos.
- Catálogo de fuentes oficiales y mecanismo de importación de CSV SIAP con hash, metadatos y validación explícita de encabezados.
- Pruebas unitarias de reglas, autenticación y parseo CSV.

Todavía requiere configuración y validación de campo:
- Crear la base PostgreSQL y aplicar migraciones.
- Configurar los secretos SaaS.
- Inspeccionar los encabezados reales de los CSV descargados de SIAP y terminar sus archivos de mapeo.
- Configurar token INEGI e IDs de series confirmados en el constructor oficial.
- Alta real de productores, compradores y transportistas.
- Validar los documentos oficiales con el emisor correspondiente.
- Integraciones de carriers, clima, ruteo, mensajería, CFDI/Carta Porte y pagos. No se presentan como conectadas en esta versión.

## Requisitos

- Node.js 22 o superior.
- PostgreSQL 13 o superior con extensión pgcrypto.
- Una base de datos de aplicación. El usuario de base de datos no debe ser superusuario ni tener BYPASSRLS.
- Conexión HTTPS en producción.

## Configuración local

1. Crea una base PostgreSQL para NODALTRA.
2. Copia .env.agri.example a .env.
3. Completa DATABASE_URL, SAAS_JWT_SECRET y SAAS_BOOTSTRAP_SECRET con secretos aleatorios independientes. En producción ambos secretos deben tener al menos 32 caracteres.
4. Instala dependencias:

       npm install

5. Aplica ambas migraciones dentro de una transacción:

       npm run db:migrate

6. Inicia el servidor:

       npm run dev

7. Abre http://localhost:3030.

La ruta GET /api/health informa estado de configuración; no representa que PostgreSQL, proveedores o datos externos estén conectados cuando falten sus credenciales.

## Primer workspace y empresas adicionales

El primer tenant sólo puede crearse una vez:
- POST /api/v1/auth/bootstrap
- El cuerpo incluye tenantName, tenantSlug, displayName, email, password y bootstrapSecret.
- La API devuelve el token de acceso del owner inicial.

Para permitir workspaces adicionales:
- Configura SAAS_TENANT_REGISTRATION_SECRET fuera de Git.
- Usa POST /api/v1/tenants/register con registrationSecret.
- Si el email ya tiene usuario en NODALTRA, el registro requiere la contraseña existente y añade un nuevo membership sin reemplazar su contraseña.

Login:
- POST /api/v1/auth/login con tenantSlug, email y password.
- Envía el token en Authorization: Bearer accessToken para las rutas privadas.
- Los roles son owner, admin, operator y viewer.

## Migraciones y aislamiento

npm run db:migrate aplica únicamente:
- sql/agri-saas-schema.sql
- sql/agri-operations-schema.sql

Las tablas operativas habilitan y fuerzan RLS. La API abre una transacción por request y usa set_config(..., true) para fijar tenant/usuario a nivel de transacción. No confíes sólo en filtros tenant_id desde la aplicación.

Los conjuntos estadísticos oficiales se comparten como referencias entre tenants; las observaciones privadas, ofertas, registros de productor, inventario y transacciones permanecen aisladas. No asignes acceso BYPASSRLS ni uses un usuario superusuario para el runtime.

## API principal

Todas las rutas /api/v1 privadas exigen Bearer token, excepto endpoints de configuración/fuentes y los flujos de onboarding.

| Área | Rutas principales |
|---|---|
| Setup y sesión | GET /api/v1/platform/setup, POST /api/v1/auth/bootstrap, POST /api/v1/auth/login, GET /api/v1/auth/me |
| Dashboard | GET /api/v1/dashboard |
| Productores y predios | GET/POST /api/v1/producers, POST /api/v1/producers/:id/verify, POST /api/v1/production-sites |
| Producción | GET/POST /api/v1/lots, POST /api/v1/field-seasons, POST /api/v1/field-observations, POST /api/v1/harvest-events |
| Mermas y riesgo | POST /api/v1/lots/:id/risk, GET /api/v1/loss-alerts, GET/POST /api/v1/loss-incidents |
| Inventario y calidad | POST /api/v1/storage-assets, GET/POST /api/v1/inventory-movements, POST /api/v1/quality-inspections |
| Pecuario | POST /api/v1/animals, POST /api/v1/animals/:id/health-events, POST /api/v1/animals/:id/movements |
| Buyers y marketplace | GET/POST /api/v1/buyers, POST /api/v1/demand, GET /api/v1/matches, GET/POST /api/v1/offers, POST /api/v1/orders, PATCH /api/v1/orders/:id |
| Logística y pagos | POST /api/v1/carriers, POST /api/v1/freight-quotes, POST /api/v1/shipments, POST /api/v1/shipments/:id/events, POST /api/v1/settlements, POST /api/v1/settlement-payments |
| Inteligencia | GET /api/v1/data-sources, GET /api/v1/market-intelligence, GET /api/v1/market-intelligence/official-production, GET /api/v1/market-intelligence/inegi |

Las rutas de verificación exigen evidenceConfirmed y URL de evidencia; una URL capturada no sustituye la comprobación humana del documento original.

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
- npm test: suite completa de pruebas.
- npm run test:agri: pruebas del dominio Agro/SaaS/datos.

El pipeline de GitHub ejecuta estas mismas comprobaciones en cada push de la rama y en PRs contra main.
