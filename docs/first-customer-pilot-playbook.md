# Primer cliente — NODALTRA Agro como servicio operado

## Decisión de salida al mercado

El primer contrato no debe vender "un algoritmo de predicción". Debe vender un trabajo terminado y verificable: organizar la información de producción, detectar desviaciones/mermas, convertir oferta disponible en compromisos comerciales y acompañar la operación hasta la recepción.

La predicción de rendimiento continúa BETA y no es condición para vender el primer piloto. El producto inicial debe crear valor incluso cuando los modelos devuelvan `insufficient_data`.

## Segmento inicial

Seleccionar **una sola** combinación de cultivo, zona y problema para un primer cliente:

- productor, grupo o cooperativa con cultivos/temporadas repetibles en uno o pocos municipios de Querétaro;
- o comprador/empacador/agregador que necesita visibilidad de volumen, calidad, ventana de entrega y cumplimiento de sus proveedores.

Priorizar clientes con una cosecha o entrega dentro de los próximos 90 días y un proceso que hoy se controle por hojas de cálculo, mensajes o llamadas. No empezar por directorio masivo ni por múltiples estados/cultivos.

## Oferta de piloto: gestión agrocomercial acompañada

Entregar una operación administrada durante 30 días (la duración se ajusta a la temporada):

1. **Diagnóstico de datos y proceso:** productores, predios, superficies, ciclos, lotes, inventario, cosecha, mermas y compradores. Identificar qué información existe, quién la valida y qué falta.
2. **Configuración:** alta del workspace, roles, predios, temporadas, lotes, unidades, productos, criterios de calidad y usuarios autorizados.
3. **Operación diaria/semanal:** capturar avance y cosecha, conciliar cantidades, registrar merma y sus causas, validar ofertas y requerimientos de compradores.
4. **Comercialización:** publicar oferta sólo con autorización del productor; validar comprador, cantidad, unidad, especificación, destino, precio objetivo y ventana; documentar aceptación, envío, recepción y liquidación.
5. **Cierre entregable:** registro consolidado, diferencias de volumen, merma documentada, requerimientos atendidos, órdenes y entregas, incidencias pendientes y oportunidades de mejora.

Esto es un servicio respaldado por software. El cliente compra coordinación, datos revisados y continuidad operativa, no una cuenta de usuario abandonada.

## Qué no prometer

- predicción parcelaria de toneladas/ha, garantía de rendimiento o rentabilidad;
- diagnóstico fitosanitario, prescripción automática de riego o decisión agronómica autónoma;
- inventario físico inferido desde estadísticas SIAP;
- compradores que no estén verificados ni compras comprometidas por simples requerimientos abiertos;
- pago bancario, CFDI/Carta Porte o validación SAT/SENASICA/SINIIGA automática;
- ETA/logística conectada cuando no haya integración real.

La capa climática regional es contexto; el modelo de rendimiento es BETA y sólo se muestra si supera sus puertas temporales.

## Datos mínimos que se solicitan en la incorporación

### Productor y predio
Nombre del productor/razón social, persona operadora, contacto autorizado, municipio/localidad, predio y ubicación GPS, hectáreas reales por lote, disponibilidad de agua y forma de riego/temporal.

### Temporada y lote
Cultivo, variedad/especie, ciclo, fechas de siembra, superficie sembrada, unidad, fuente del dato, cantidad cosechada histórica y evidencia (nota, báscula, bitácora, comprobante o registro de comprador). No completar campos con estimaciones sin marcar su procedencia.

### Mermas y calidad
Etapa, fecha, causa, cantidad, unidad, valor si se conoce, calidad/grado, disposición y evidencia. Registrar cero sólo cuando se haya verificado; no confundir falta de captura con ausencia de merma.

### Comprador
Identidad/razón social verificada, contacto autorizado, producto, especificación, cantidad/unidad, precio objetivo y su vigencia, destino, calendario, términos y persona que autoriza la recepción.

Plantillas locales: `data/pilot-intake/`. Los datos reales no se suben al repositorio Git.

## Criterios de aceptación del piloto

Acordar línea base antes de empezar. Para cerrar el piloto se necesita evidencia de:

| Dimensión | Indicador de salida |
|---|---|
| Integridad | ≥90% de campos obligatorios completados en los lotes acordados o faltantes explícitos asignados a un responsable |
| Trazabilidad | 100% de lotes piloto con origen, fechas, cantidades/unidades y cambios atribuibles |
| Merma | Incidentes relevantes con causa/etapa/cantidad y evidencia o razón explícita de dato faltante |
| Comercial | Al menos un requerimiento comprador verificado, una oferta autorizada y decisión registrada |
| Ejecución | Una operación, entrega/recepción o cierre simulado con diferencias de cantidades documentadas |
| Aislamiento | El productor y comprador sólo ven lo que su rol/visibilidad autoriza |
| Valor | Cliente valida reducción de trabajo manual, menor incertidumbre de volumen o mejor conciliación; registrar minutos/errores antes y después |

Los umbrales pueden cambiar antes del piloto, pero no después de observar resultados sin dejar constancia del cambio.

## Proceso para obtener el primer contrato

1. Construir una lista corta de 20 organizaciones/personas con cultivo, zona y ciclo identificables. No usar extracción indiscriminada de datos personales.
2. Para cada prospecto, encontrar un problema observable: volumen no consolidado, diferencias de peso, merma sin causa, retraso de entrega, compra no cubierta o coordinación manual.
3. Abrir conversación alrededor de ese trabajo concreto y solicitar 20 minutos para mapear un ciclo de abastecimiento real.
4. En la reunión, no mostrar un catálogo. Pedir que describan un lote actual, el volumen esperado, cómo registran merma, qué comprador lo recibe y cómo concilian la entrega.
5. Proponer el piloto sólo cuando exista un responsable operativo, una contraparte compradora o una ruta comercial real y permiso para utilizar los datos.
6. Cobrar por configuración y acompañamiento del trabajo. Definir alcance, responsabilidades, confidencialidad, propiedad de datos, salida/exportación, atención, criterios de aceptación y límites del modelo.
7. Medir el primer resultado y convertir el proceso documentado en una instalación repetible para el siguiente cliente.

## Lo que el sistema debe automatizar y lo que sigue siendo humano

**Automático:** crear estructura del workspace; importar estadísticas oficiales con hash; cálculos y agregaciones; controles de unidades; alertas por campos faltantes; comparaciones de oferta/demanda; trazabilidad de cambios; informes y evaluación beta.

**Humano obligatorio:** verificar identidad y consentimiento; revisar diccionario oficial; confirmar superficie/siembra/cosecha física; aprobar publicación de oferta; validar calidad y precio; aceptar una orden, recepción o pago; confirmar si una señal climática amerita actuar.

## Métricas comerciales a conservar

- tiempo desde primera reunión hasta primer lote activo;
- tiempo de configuración por cliente;
- porcentaje de datos completos;
- cantidad de requerimientos verificados y ofertas autorizadas;
- tasa de oferta aceptada, orden completada y entrega conciliada;
- variación entre volumen planeado, reservado, embarcado y recibido;
- merma medida por etapa y motivo;
- horas de trabajo manual ahorradas o errores de conciliación evitados;
- conversión piloto→contrato recurrente y coste de servicio por cliente.

**Objetivo del primer cliente:** demostrar una instalación y una operación repetibles. No intentar lanzar todo el ecosistema nacional de una sola vez.
