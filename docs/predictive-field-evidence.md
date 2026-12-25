# Evidencia predictiva de parcela y hato

## Estado y propósito

La captura y el almacenamiento de evidencia están implementados; los modelos de rendimiento parcelario y desempeño de hato siguen **bloqueados/no calibrados**. Crear un polígono o registrar índices satelitales no equivale a tener un modelo de rendimiento validado.

La base de datos conserva la procedencia y el tenant de cada medición. Las mediciones de suelo, satélite, peso, alimento y censo son append-only: una corrección debe crear un nuevo registro, no reescribir el hecho anterior.

## Flujo agrícola

### 1. Registrar el productor y la temporada

El alta desde el orquestador crea productor, predio, temporada y lote mediante la API existente. Para una temporada de cultivo se solicita:

- productor legal y responsable autorizado;
- municipio/localidad y coordenadas GPS reales (el punto GPS del sitio no sustituye al polígono);
- cultivo, variedad, ciclo, sistema de producción y método de riego;
- hectáreas reales sembradas, fecha real de siembra y ventana de cosecha cuando exista;
- lote con cantidades iniciales en cero, sin inferir cosecha ni disponibilidad comercial.

### 2. Límite real de la parcela

`POST /api/v1/predictive/field-boundaries`

Body:
- `fieldSeasonId`: UUID de una temporada del mismo tenant.
- `areaHectares`: área declarada por GPS/levantamiento; se guarda separada del área geométrica.
- `geometryGeojson`: GeoJSON `Polygon` o `MultiPolygon`, EPSG:4326 (longitud, latitud).
- `sourceClass`: `producer_gps_walk`, `producer_geojson`, `surveyed_boundary`, `digitized_from_official_map` u `other`.
- `sourceReference`: folio/URL/referencia opcional.

El handler verifica rangos WGS84, anillos cerrados, mínimo de vértices, tipo de geometría, máximo 5 000 posiciones y SHA-256 canónico. El nuevo polígono queda `pending`, nunca verificado automáticamente.

`PATCH /api/v1/predictive/field-boundaries/{id}/review`

Sólo owner/admin. Para marcar `verified` exige `evidenceConfirmed: true`, status y nota de revisión. El propietario/administrador debe comparar el archivo original con el predio y confirmar que no se ha desplazado, simplificado de forma errónea ni asociado a otro lote. No se acepta una geometría aproximada dibujada para rellenar el campo.

`GET /api/v1/predictive/field-evidence?seasonId={uuid}` lista límites, perfiles de suelo e índices satelitales visibles en el tenant.

### 3. Perfil de suelo

`POST /api/v1/predictive/soil-profiles` exige un límite verificado y registra cada muestra/profundidad. Campos útiles:

- código y fecha de la muestra, profundidad superior/inferior en cm;
- textura, arena/limo/arcilla (%), densidad aparente;
- capacidad de campo y punto de marchitez volumétricos;
- conductividad hidráulica, materia orgánica y salinidad;
- método `laboratory`, `field_kit`, `producer_report`, `soilgrids_proxy` u `other`;
- procedencia diferenciada entre `official_lab`, `measured`, `producer_report` y `public_gridded_estimate`.

Las fracciones de arena+limo+arcilla deben sumar 100 ±2%; capacidad de campo debe superar el punto de marchitez. No se convierten valores públicos de SoilGrids en resultados de laboratorio.

### 4. Sentinel-2 L2A

Procesador: `scripts/ingest-sentinel2-field-evidence.mjs`

- Consulta la colección STAC `sentinel-2-l2a` de Microsoft Planetary Computer.
- Usa un token SAS de colección y URLs temporales; no guarda el SAS en archivos ni en Git.
- Está limitado a polígonos de Querétaro en EPSG:32614/UTM 14N. Los assets deben declarar proyección, transformación y dimensiones válidas.
- Lee por ventanas COG sólo los píxeles dentro de la extensión del polígono. No descarga ni almacena mosaicos completos.
- Lee B02/B03/B04/B08 (10 m), B05/B8A (20 m) y SCL (20 m); remuestrea por vecino más cercano a la grilla B04 de 10 m.
- Escenas con cobertura de nubes mayor a 30% se descartan por defecto. Dentro del predio sólo SCL 4 (vegetación) y 5 (suelo no vegetado) cuentan como píxel válido. Se exige 50% de cobertura válida por parcela por defecto.
- Convierte DN a reflectancia de superficie como `(DN + BOA_ADD_OFFSET) / QUANTIFICATION_VALUE`; para baseline de procesamiento ≥04.00 aplica offset −1000 DN y cuantificación 10 000; para baseline anterior el offset es 0. Escenas sin baseline conocido se rechazan.
- Deriva NDVI, EVI, NDRE y NDWI (Green–NIR, proxy de agua superficial). NDWI no se interpreta como humedad radicular ni estrés hídrico del cultivo.
- Guarda fecha, ID de producto, baseline, resolución, fracción válida de píxeles, definición de índices, versión de procesamiento y hash de metadatos; no copia las imágenes originales a R2 ni PostgreSQL.

La ejecución normal se realiza desde el orquestador PowerShell con una sesión autenticada del propietario:

\`\`\`powershell
.\scripts\continue-nodaltra-agro.ps1 -BootstrapOwner -CreatePilotFieldSeason -ProcessSentinel2
\`\`\`

El orquestador llama \`GET /api/v1/predictive/field-evidence?seasonId=...\` con la cookie de la sesión; el Worker sólo devuelve los límites pertenecientes a ese tenant y la temporada. El operador elige un límite \`verified\`. El CLI recibe un export local \`--boundary-file\` y escribe un paquete \`--output\` dentro de \`data/pilot-intake/\`, ignorada por Git.

El procesador Sentinel-2 **no usa PAT, no llama a Supabase Management API y no escribe en la base**. Sólo consulta STAC/COG públicos y devuelve escenas procesadas con sus métricas/procedencia en el archivo local. Tras revisar escenas y cobertura, PowerShell solicita \`IMPORTAR-INDICES-SATELITALES\` y envía las observaciones a \`POST /api/v1/predictive/satellite-observations\` usando la sesión del tenant. El Worker verifica propietario, temporada, límite verificado, dominio STAC, versión del procesador, baseline radiométrico y gates de calidad antes de insertar de manera idempotente.

La API exige ≤30% de nube a nivel de escena y ≥50% de píxeles válidos dentro del polígono. Una escena sin metadatos de nubes se descarta en el CLI. Las imágenes originales permanecen en COG públicos y no se copian a R2 ni PostgreSQL; sólo se conservan estadísticas agregadas y metadatos auditables.

## Flujo pecuario

Los cierres municipales SIAP describen producción sectorial; no sustituyen registros de un hato. La siguiente captura opera por lote y, cuando hay identificador individual, por animal.

### 1. Peso vivo

`POST /api/v1/livestock/weight-observations`

Registra lote, tipo `individual` o `batch_average`, animal (sólo para individual), fecha/hora, kg, método de medición, procedencia y evidencia. Un peso de cinta estimado o reportado se etiqueta como tal; no se presenta como báscula certificada.

### 2. Consumo de alimento

`POST /api/v1/livestock/feed-events`

Registra eventos `offered`, `consumed` o `returned`; nombre/lote de alimento, kg, materia seca %, proteína cruda %, energía metabolizable, costo y fuente. El kg de materia seca se deriva sólo cuando se informó su porcentaje.

### 3. Conteo y movimientos de población

`POST /api/v1/livestock/census-observations`

Registra cabezas, muertes, nacimientos, entradas y salidas desde el conteo anterior, fecha y procedencia. `physical_count` significa conteo físico real; `verified_register` significa registro comprobado; reportes y estimaciones no se mezclan con mediciones físicas.

`GET /api/v1/livestock/evidence?productionLotId={uuid}` devuelve las series de peso, alimento y censo dentro del tenant.

### 4. Qué no debe calcularse todavía

No se publica pronóstico de crecimiento, FCR, mortalidad futura, fertilidad, diagnóstico ni tratamiento veterinario. Para evaluar FCR es indispensable sumar alimento consumido (no ofrecido) en materia seca y dividirlo por ganancia de peso vivo correspondiente al mismo lote/cohorte y exactamente la misma ventana temporal; entradas, salidas, muertes y cambios de población deben conciliarse. Un promedio de peso inicial sin mediciones repetidas no es una curva de crecimiento.

## Promoción futura del modelo de parcela

Antes de habilitar rendimiento de predio se necesita:

1. varias temporadas completas por polígono, cultivo, variedad, ciclo y modalidad hídrica;
2. fechas observadas de siembra, emergencia/fenología y cosecha;
3. suelo medido o perfil de fuente pública etiquetado como estimado;
4. series satelitales con baseline radiométrico, nubes, porcentaje de píxeles válidos y versión de procesamiento;
5. cosecha bruta, comercializable, rechazada y perdida por lote, en unidad y fecha con evidencia;
6. validación leave-one-field-season-out (y prueba espacial por productor/predio) sin que píxeles posteriores a la fecha de pronóstico entren en los predictores;
7. mejora contra baselines del productor y municipales, métricas MAE/RMSE/bias y evaluación de intervalos fuera de muestra.

Los modelos tabulares (Ridge, Random Forest, gradient boosting) se compararán antes de considerar redes profundas. El tamaño efectivo de muestra es el número de cosechas independientes, no el número de píxeles ni días meteorológicos. Una red neuronal no crea outcomes adicionales.

## Promoción futura del modelo pecuario

Se exige un panel longitudinal por lote/especie/raza, pesos repetidos comparables, ración y materia seca analizadas, consumo realmente medido, censo/movimientos conciliados, manejo y eventos de salud documentados; además se requiere validación por lote/periodo y revisión de un profesional pecuario. El estado de captura `recorded_not_model_calibrated` no autoriza decisiones automáticas.

## Seguridad y límites

- Todas las tablas de evidencia son tenant-scoped con RLS forzado.
- Suelo, satélite, peso, alimento y censo son append-only.
- El polígono sólo puede pasar a verificado por owner/admin con confirmación explícita.
- El operador no debe poner datos reales de clientes en el repositorio ni en CSV compartidos por Git.
- El sistema registra evidencia, no certifica su veracidad. La revisión y aceptación por el cliente siguen siendo humanas.
