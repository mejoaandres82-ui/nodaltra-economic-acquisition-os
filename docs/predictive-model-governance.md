# Gobierno y calibración del motor predictivo Agro

**Estado actual de publicación: BETA. No es un modelo calibrado para recomendar siembra ni rendimiento parcelario.**

## 1. Qué pregunta responde cada nivel

No mezclar tres tareas distintas:

1. **Cribado agroclimático regional:** describe lluvia, ET0 FAO-56, grados-día y exposición térmica con referencia municipal. Puede orientar preguntas y revisión de campo; no mide humedad de suelo ni prescribe riego.
2. **Escenario municipal de rendimiento:** compara el rendimiento histórico SIAP de una cohorte con su clima histórico. Es un escenario de referencia regional, no un pronóstico de la próxima cosecha.
3. **Pronóstico antes de cosecha en un predio:** estima la producción final usando información que realmente estaría disponible en la fecha de emisión. Para esto hacen falta resultados de cosecha medidos, geometría de predios, fenología, manejo, suelo y observaciones temporales. Este tercer problema aún no está habilitado.

## 2. Métodos evaluados y decisión de ingeniería

| Familia | Qué puede aportar | Decisión para NODALTRA |
|---|---|---|
| Mediana móvil / último año | Referencia difícil de superar en series pequeñas y cambiantes | **Baseline obligatorio:** mediana de las últimas tres observaciones previas |
| Tendencia lineal / ETS / ARIMA | Captura tendencia y autocorrelación temporal | Comparación de investigación; 20–23 años por cohorte pueden ser insuficientes para seleccionar varios hiperparámetros |
| Ridge / Elastic Net | Estabilidad con pocos datos y predictores correlacionados | **Ridge climático activo**; Elastic Net queda para cuando existan más cohortes o señales adicionales |
| Ridge con rendimiento antecedente | Aprovecha la persistencia interanual | **Candidato beta activo**; usa únicamente el año previo y nunca el rendimiento del año que se pretende estimar |
| PLS | Reduce predictores colineales mediante componentes latentes | Candidato futuro; no se activa sin una evaluación independiente que supere el baseline |
| Random Forest | Relaciones no lineales e interacciones | **Candidato beta activo, poco profundo**. Se limita la profundidad para reducir sobreajuste con observaciones anuales escasas |
| Gradient Boosting / XGBoost / LightGBM | Modelos potentes para relaciones no lineales y datos tabulares grandes | No activo con 20–23 resultados municipales anuales por cohorte. Se reabrirá cuando existan observaciones independientes suficientes a nivel predio-temporada y un split por tiempo y espacio |
| KNN | Referencia por similitud de condiciones | **Candidato beta activo**, k=3 y distancia normalizada |
| SVR / Gaussian Process | Relaciones no lineales y, en GP, incertidumbre modelada | No activo: selección de kernel/hiperparámetros y estimación de incertidumbre serían inestables con el tamaño de muestra municipal actual |
| Redes LSTM / GRU / CNN / Transformers | Series densas de clima, satélite y manejo | No activo. Tener miles de días meteorológicos no equivale a tener miles de resultados de cosecha independientes. El target municipal anual sigue teniendo aproximadamente un resultado por año |
| Modelos jerárquicos bayesianos / panel espaciotemporal | Compartir información entre municipios y años conservando heterogeneidad | Fase posterior, cuando haya suficientes municipio × cultivo × ciclo × modalidad × año y una estructura de efectos espaciales defendible |
| Sentinel-2 NDVI/EVI/LAI + ML | Medir evolución del cultivo dentro del ciclo y captar estrés/biomasa | **Prioridad de la siguiente fase de campo**, requiere polígono del predio, series sin nubes, fecha de siembra y cosecha medida |
| AquaCrop / DSSAT y modelos de proceso | Simular respuesta del cultivo a clima, agua, suelo y manejo | Adaptador futuro; no calibrar con valores de suelo o cultivar inventados |

La implementación activa se eligió por el volumen de outcomes disponibles, no por popularidad del algoritmo. No añadimos XGBoost, LSTM o Transformers sólo para aumentar la lista de nombres.

## 3. Arquitectura implementada

Módulos:

- `src/agri/predictive/models.mjs`: crea cohortes homogéneas, normaliza unidades, reconcilia duplicados SIAP/SIACON y deriva cuatro variables climáticas por temporada.
- `src/agri/predictive/yield-benchmark.mjs`: entrena candidatos y los compara con validación temporal expansiva.
- `src/agri/predictive/repository.mjs` y `forecast-repository.mjs`: acceden a estadísticas oficiales, caché climática y persistencia de ejecuciones.
- `src/agri/predictive/http.mjs`: expone el assessment a la aplicación.
- `public/agro-app.js`: muestra explícitamente el estado beta, familia seleccionada, MAE, R², sesgo y mejora contra baseline.

Candidatos activos:

1. Ridge con precipitación estacional, ET0 FAO-56, GDD base 10 °C y días con Tmax ≥35 °C.
2. Ridge con las mismas variables y el rendimiento del año anterior, solamente cuando ese año es contiguo y comparable.
3. Random Forest pequeño (64 árboles, profundidad máxima 2, mínimo 3 registros por hoja).
4. KNN (k=3, distancia euclidiana con variables normalizadas).

El resultado se selecciona exclusivamente con predicciones de ventanas expansivas anteriores al bloque final. Cada año de prueba sólo usa información anterior a ese año. Los últimos 4–5 años forman un bloque cronológico independiente para evaluar la familia seleccionada.

## 4. Gates de promoción beta

- Como mínimo 20 observaciones anuales municipales válidas y 12 años distintos.
- Una sola clave de cultivo, variedad/especie, ciclo y modalidad hídrica por cohorte.
- Unidades de rendimiento convertibles a kg/ha y fecha de referencia confiable.
- Las observaciones de SIAP/SIACON del mismo año deben concordar dentro de 0.5% (con tolerancia mínima 1 kg/ha); de lo contrario, se bloquea la cohorte para reconciliación.
- Debe haber suficientes folds interiores y al menos cuatro años independientes en el bloque final.
- El candidato seleccionado debe reducir MAE al menos 10% frente a la mediana móvil de las tres observaciones previas, obtener R² > 0 y sesgo medio absoluto ≤20% en el bloque final.
- Si no se cumplen todos los gates: `not_promoted` o `insufficient_data`, sin cifra de rendimiento.
- Si se cumplen: `validated_experimental` con `releaseState: beta`. El dato continúa siendo una **estimación municipal beta**, no una predicción de parcela.

La banda de error usa residuales temporales interiores y se describe como rango empírico. No se presenta como intervalo probabilístico con cobertura garantizada. El cambio de clima, variedad, manejo, unidad geográfica o sistema de producción puede invalidar esa banda.

## 5. Por qué se exige validación cronológica

Una partición aleatoria o un k-fold que coloca parcelas del mismo ciclo agrícola en entrenamiento y prueba puede medir interpolación dentro del mismo periodo, no capacidad de anticipar una cosecha futura. La revisión de Filippi, Han y Bishop (publicada el 7 de diciembre de 2024; volumen 26, artículo 8, 2025) explica la diferencia entre modelar, hindcasting, interpolar, extrapolar y hacer forecasting; compara estrategias como leave-one-season-out y leave-one-field-season-out.

El benchmark actual separa la selección de candidatos del bloque final y simula un uso temporal. Todavía no realiza validación espacial por predio porque el histórico SIAP municipal no contiene mapas de rendimiento por parcela.

## 6. Calibración que falta y por qué

### Datos municipales

La DGSIAP publica cierre agrícola municipal 2003–2025 y diccionario oficial, actualizado el 12 de agosto de 2026. La cohorte útil de cada municipio, cultivo, variedad, ciclo y modalidad puede tener menos de 20 años aunque el CSV tenga muchos renglones.

La información diaria NASA POWER sirve como predictor climático, pero sus miles de días no multiplican el número de resultados anuales de cosecha. Los predictores que describen la misma temporada siguen teniendo un único resultado anual municipal.

### Datos de cada predio

Para pasar de escenario regional a pronóstico real de una explotación, se necesita registrar:

- identificador y polígono/GPS del predio, área efectivamente sembrada y unidad de superficie;
- cultivo, variedad, ciclo, fecha real de siembra y emergencia, densidad y fenología;
- textura y profundidad de suelo; cuando existan, capacidad de campo, punto de marchitez, conductividad hidráulica y salinidad;
- sistema de temporal/riego, método, volumen y fechas de aplicación;
- fertilización, controles, labores, plagas/enfermedades y siniestros;
- cosecha bruta, comercializable, rechazada y perdida, fechas, humedad, calidad, unidad y evidencia;
- varias temporadas comparables por predio, no sólo un promedio que mezcle cultivos.

La FAO documenta que AquaCrop requiere clima (Tmax/Tmin, lluvia y ET0), características calibradas del cultivo, perfil de suelo y manejo/irrigación. Sin esa evidencia no se declarará un AquaCrop local calibrado.

### Satélite

La siguiente capa debería extraer Sentinel-2 NDVI/EVI (y, si hay datos suficientes, LAI/cobertura) por polígono y ventanas fenológicas, conservando máscara de nubes, fecha de adquisición, resolución y porcentaje de píxeles válidos. Las variables deben fecharse para evitar filtración de información posterior al momento de emisión del pronóstico. Un NDVI alto no se convierte automáticamente a toneladas por hectárea.

## 7. Ruta del modelo a piloto

1. Descargar SIAP agrícola 2003–2025, revisar diccionario XLSX y confirmar unidades/campos.
2. Dry-run por año; revisar cobertura de Querétaro, años, cohortes, filas rechazadas y hashes.
3. Importar idempotentemente sólo después de cotejo humano del diccionario.
4. Ejecutar el benchmark en staging por municipio/cohorte y guardar todas las métricas y años de prueba.
5. Mostrar beta sólo cuando el gate se cumpla; en caso contrario presentar datos insuficientes y recomendaciones de captura.
6. Incorporar un productor piloto y medir sus cosechas por lote/temporada. No mezclar la información privada de su tenant con otras empresas.
7. Una vez que haya historial por predio, construir validación leave-one-field-season-out y un benchmark espacial/temporal.
8. Desbloquear pronóstico de ciclo actual sólo cuando la fecha de emisión, horizonte y predictores disponibles se definan de antemano y el modelo supere baselines en temporadas futuras no usadas.

## 8. Predicción pecuaria: no mezclar escalas

El cierre municipal pecuario SIAP ofrece estadísticas anuales a nivel municipal a partir de 2006, con publicación municipal 2025 y diccionario. Ese dataset describe volumen/precio/valor/inventarios municipales; no equivale a curvas individuales de ganancia de peso, FCR, fertilidad, tasa de preñez, mortalidad, morbilidad ni rendimiento del hato de un cliente.

El módulo pecuario de primer piloto se limita a captura y trazabilidad de lote/hato, movimientos, eventos de salud, insumos/alimento, mortalidad, peso medido y venta. Para modelos de lote se necesitarán mediciones longitudinales por animal/lote, raza, edad, dieta, fechas, clima y manejo, más revisión veterinaria. No generar diagnósticos ni tratamientos automáticos.

## 9. Referencias principales

- Gómez, D., Salvador, P., Sanz, J. & Casanova, J. (2021). *Modelling wheat yield with antecedent information, satellite and climate data using machine learning methods in Mexico*. Agricultural and Forest Meteorology, 307, 108317. DOI: https://doi.org/10.1016/j.agrformet.2020.108317. Referencia mexicana de escala municipal: compara regresión, Ridge/Lasso/PLS, KNN, SVM, Random Forest y XGBoost, y combina rendimiento antecedente, satélite y clima. Es trigo y su métrica no se transfiere a Querétaro/maíz.
- Leukel, J., Zimpel, L., Stumpe, M. & coauthors (2023). *Machine learning technology for early prediction of grain yield at the field scale: A systematic review*. Computers and Electronics in Agriculture. DOI: https://doi.org/10.1016/j.compag.2023.107220. Revisión de métodos, horizontes y métricas de ML de rendimiento.
- Filippi, P., Han, S.Y. & Bishop, T.F.A. (2025). *On crop yield modelling, predicting, and forecasting and addressing the common issues in published studies*. Precision Agriculture, 26, article 8. DOI: https://doi.org/10.1007/s11119-024-10212-2. Fundamento de validación según el uso real y separación temporal/espacial.
- Farag, M., et al. (2025). *Enhancing decision support in crop production: Analyzing conformal prediction for uncertainty quantification*. Computers and Electronics in Agriculture. DOI: https://doi.org/10.1016/j.compag.2025.110559. Referencia para evaluar intervalos conformales; la deriva temporal y espacial requiere recalibración.
- FAO. *AquaCrop — Requisitos de los datos*. https://www.fao.org/aquacrop/overview/input-requirements/es
- FAO. *Crop yield response to water*. https://www.fao.org/4/i2800e/i2800e.pdf
- DGSIAP. Datos abiertos agrícolas municipales 2003–2025 y diccionario, metadatos actualizados el 12 de agosto de 2026. https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php
- DGSIAP. Datos abiertos pecuarios municipales 2006–2025 y diccionario, metadatos actualizados el 12 de agosto de 2026. https://nube.agricultura.gob.mx/datosAbiertos/Pecuario.php
