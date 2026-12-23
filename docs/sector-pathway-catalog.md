# Catálogo integral del pathway agropecuario y pecuario

## 1. Unidad de operación y actores

NODALTRA modela una cadena productiva como una sucesión de objetos verificables, no como una libreta de contactos:

\`Tenant → Productor → Sitio → Temporada/Ciclo → Lote o Hato → Observaciones → Producción real → Calidad/Merma → Inventario → Oferta/Demanda → Orden bilateral → Embarque → Recepción → Liquidación → Trazabilidad\`

Actores:
- Productor agrícola, pecuario o mixto.
- Responsable de campo, rancho, establo, empaque o almacén.
- Técnico agrónomo, veterinario o responsable de calidad.
- Proveedor de insumos, alimento, empaque, almacenamiento o transporte.
- Comprador, centro de acopio, procesador, mayorista, distribuidor, exportador o institución.
- Transportista / operador logístico.
- Administrador y operadores de cada empresa SaaS.
- Autoridades y emisores documentales externos.

## 2. Problemas estructurales detectados

La Encuesta Nacional Agropecuaria 2025 (INEGI, resultados publicados el 7 de octubre de 2026) registra una combinación de riesgos productivos y comerciales, no un único problema de "falta de tecnología":

- 58.2% de las unidades de producción reportó pérdidas climáticas; la sequía fue el factor más señalado (36.8%), seguida por vientos (19.1%), inundaciones (14.0%), heladas (7.7%) y granizo (7.3%).
- 36.8% reportó pérdidas biológicas; plagas y enfermedades figuran entre los principales factores.
- 91.8% declaró al menos un problema de otra índole. Entre los más mencionados: alto costo de insumos/servicios (76.1%), fertilidad del suelo (32.1%), comercialización/intermediarios (28.7%), falta de mano de obra (20.7%), inseguridad (20.2%) y dificultades de transporte (17.4%).
- En las unidades pecuarias, el alimento y suplementos representan la mayor parte del gasto reportado (88.3% en el desglose publicado); sanidad y servicios veterinarios son un coste distinto y medible.
- La gestión de agua, infraestructura de riego, almacenamiento, frío y transporte cambia radicalmente el riesgo de cada región y producto. No debe tratarse a todos los productores como si tuvieran las mismas capacidades.

Fuentes: INEGI, ENA 2025, https://www.inegi.org.mx/programas/ena/2025/ y publicación de resultados https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2026/ena/ENA2025_Resultados.pdf

## 3. Pathway agrícola: de insumos a cobro

| Etapa | Entradas | Automatización/decisión | Control y evidencia | Salida |
|---|---|---|---|---|
| Planeación | Cultivo, variedad, superficie, ubicación, ciclo, historial | Baseline histórico por cultivo/región y calendario | Distinguir dato real, plan y supuesto | Temporada/ciclo |
| Insumos | Semilla, fertilizante, fitosanitarios, combustible, agua, mano de obra | Consumo y coste por hectárea/lote; alerta de faltantes | Proveedor, factura/nota, lote/insumo, unidad, fecha y coste | Libro de insumos |
| Siembra | Fecha, superficie, densidad, variedad, lote de semilla | Comparación contra plan | Registro por sitio y temporada | Observación de siembra |
| Desarrollo | Lluvia, temperatura, riego, plagas, fertilidad, labores | Riesgo por clima/biología e hitos de fenología | Fuente, hora, ubicación, responsable; alertas no diagnósticas | Historial del cultivo |
| Proyección | Superficie, avance, rendimiento histórico comparable | Banda de producción esperada y fecha de disponibilidad | Si no hay temporadas comparables suficientes: insufficient_data | Forecast versionado |
| Cosecha | Cantidad bruta, vendible, rechazo, pérdida | Balance de masa y rendimiento | La suma vendible + rechazo + pérdida debe reconciliar con bruto | Evento de cosecha |
| Poscosecha | Clasificación, empaque, temperatura, almacenamiento, vida útil | Riesgo de caducidad, sobrecapacidad y rotación | FIFO/FEFO cuando aplique; capacidad real; incidencias | Inventario disponible |
| Comercialización | Cantidad, calidad, precio, zona, ventana | Matching de oferta/demanda | No publicar forecast como stock confirmado | Oferta B2B |
| Entrega | Pedido, ruta, vehículo, cadena fría | ETA/alerta de retraso cuando exista conector | Evidencia de salida, checkpoints, temperatura y recepción | Entrega trazada |
| Cobro | Precio, deducciones, logística, pago | Saldo pendiente y conciliación | Pago confirmado + referencia + evidencia | Liquidación |

## 4. Pathway pecuario: de hato a producto vendible

La unidad de análisis puede ser animal individual, lote/batch o tanque/lote de producto. La elección debe responder a la obligación legal y a la práctica productiva; no se debe forzar seguimiento individual donde el producto se gestiona por lote.

| Etapa | Entradas | Automatización/decisión | Control y evidencia | Salida |
|---|---|---|---|---|
| Registro de hato | Especie, raza, sexo, nacimiento/ingreso, identificador oficial | Conciliación de cabezas y movimientos | Identificación oficial/SINIIGA cuando aplique | Animal/lote registrado |
| Alimentación | Ración, lote de alimento, consumo, cobertura, coste | Días de cobertura y desviación de consumo | No inferir conversión alimenticia sin pesos/periodos fiables | Libro de alimentación |
| Sanidad | Vacunación, tratamiento, diagnóstico externo, mortalidad, retiro | Recordatorios y señales de desviación | No diagnosticar; escalar al médico veterinario; registrar retiro/periodo de espera | Evento sanitario |
| Reproducción | Servicio, gestación, parto, nacimiento, bajas | Seguimiento por etapa y tasa | Evidencia y validación de responsable | Evento reproductivo |
| Producción | Leche, huevo, miel, lana, peso vivo, crecimiento | Tendencias por animal/lote | Unidad, periodo, frecuencia, peso y método | Lote de producto |
| Movilización | Origen, destino, motivo, animales/cabezas, fecha | Reglas de documentos y ruta | Validar ante SENASICA y sistema oficial aplicable | Movimiento |
| Sacrificio/proceso | Recepción, peso, inspección, rendimiento, subproductos | Conciliación de entrada/salida y mermas | Planta autorizada, inspección y lote; conexión oficial pendiente | Lote procesado |
| Cadena fría | Temperatura, tiempo, empaque, ruta | Excursiones y alertas | Límites definidos por producto y autoridad/contrato | Producto apto/retener |
| Comercialización | Especie/producto, cantidad, calidad, fecha, destino | Matching contra demanda | No mezclar unidad cabeza, kg, litro, docena sin conversión validada | Oferta/orden |

Referencias regulatorias para validar antes de operar: SENASICA/SINIIGA, REEMO, SINAMOPE, documentos de movilización y NOM aplicables. NODALTRA almacena evidencia y eventos; no reemplaza registros ni autorizaciones oficiales.

## 5. Motor de mermas y riesgo

### Señales de riesgo v1
- Producto agrícola o animal perecedero: días a caducidad/vida útil.
- Capacidad de almacenamiento disponible frente al volumen.
- Cobertura de demanda confirmada.
- Retraso logístico y tiempo de tránsito.
- Pecuario: días de cobertura de alimento y mortalidad reportada en 30 días.
- Índices externos opcionales de clima y volatilidad, siempre con fuente y timestamp.

### Merma física
La merma sólo se registra cuando existe una cantidad observada, causa/etapa y disposición. Las categorías mínimas son:
- Campo: plaga, enfermedad, clima, daño mecánico, manejo.
- Cosecha: corte, clasificación, rechazo, daño durante recolección.
- Poscosecha: temperatura, humedad, almacenamiento, empaque, plaga.
- Transporte: retraso, ruptura, temperatura, daño, robo, rechazo en recepción.
- Pecuario: mortalidad, enfermedad, baja productiva, retiro sanitario, pérdida de peso, rechazo de producto.

### Reglas contra falsa precisión
- \`rules-v1\` es score heurístico, no probabilidad.
- El forecast requiere historial real etiquetado y backtesting temporal.
- No entrenar con inventario histórico sin distinguir estimado, disponible, reservado, vendido y perdido.
- No inferir pérdida física desde un score de riesgo.
- No dar indicaciones veterinarias ni fitosanitarias de diagnóstico.

## 6. Inventario y disponibilidad

Estados separados:
- Planificado / en producción.
- Estimado (forecast), nunca ofertable como físico sin etiqueta.
- Cosechado/producido.
- Verificado disponible.
- Reservado.
- En almacenamiento.
- En tránsito.
- Entregado.
- Vendido/consumido.
- Perdido / cuarentena / rechazo / cerrado.

Invariante: \`reservado <= disponible\`. La orden de vendedor reserva físicamente el lote; recepción aceptada y conciliación de vendedor descuentan la cantidad una sola vez.

## 7. Proveedores, compradores y mercado B2B

- El proveedor/productor no se convierte en "verificado" sólo por registrarse.
- Un comprador tampoco es verificado por añadir su nombre.
- Publicar es una acción deliberada. El read model público sólo comparte datos comerciales: productor/empresa visible, producto, volumen, unidad, calidad, precio, zona, ventana y condiciones.
- Datos privados —RFC, contactos personales, notas, documentos, costes, historial de insumos y otros compradores— permanecen dentro del tenant.
- Orden cruzada identifica seller_tenant y buyer_tenant. El comprador solicita; el vendedor acepta y reserva; el comprador confirma; la entrega y la liquidación se registran por cada parte.
- Matching sólo convierte kg↔ton automáticamente. Cajas, tarimas, cabezas, litros, docenas y otros equivalentes requieren reglas explícitas del producto.

## 8. Logística, transporte y trazabilidad

Por embarque:
- Orden/lote, transportista, vehículo, origen, destino, hora planeada, salida, ETA y entrega.
- Evento de carga, salida, checkpoint, retraso, incidente y recepción.
- Temperatura y límites cuando el producto lo exige.
- Evidencia URL/documento y usuario responsable.
- Calidad al recibir: aceptado, rechazado o cuarentena.
- Si hay excursión térmica, daño, discrepancia o rechazo, retener conciliación y abrir incidencia/disputa.

Para transporte de mercancías en México, revisar el supuesto específico de CFDI/Carta Porte con SAT y transportista. La aplicación no emite ni valida por sí sola CFDI ni Carta Porte.

## 9. Inteligencia económica y de precios

| Fuente | Qué aporta | Qué no debe afirmar |
|---|---|---|
| SIAP agrícola | Volumen, superficie, rendimiento, valor, PMR y series por cultivo/región/municipio | Inventario físico en tiempo real |
| SIAP pecuario | Volumen, valor, precio y variables de producción pecuaria | Cabezas disponibles de una unidad específica |
| SNIIM | Referencias mayoristas observadas por producto/mercado | Precio oficial garantizado al productor o forecast |
| INEGI INPC | Presión inflacionaria general y componentes | Precio de compra/venta de una operación |
| Cotización productor | Precio/volumen/calidad/fecha y vigencia de una oferta real | Precio del mercado nacional |
| Cotización comprador | Cantidad, calidad, destino, precio objetivo y ventana | Demanda contratada hasta aceptación |

Toda observación debe conservar código de fuente, URL, tipo de evidencia, fecha observada, fecha publicada, unidad, geografía, rango/precio y timestamp de importación.

## 10. Controles de aceptación por proceso

1. No publicar lotes sin productor verificado, lote físicamente disponible y unidad explícita.
2. No reservar más volumen del disponible.
3. No aceptar orden sin comprador verificado y revalidación del vendedor.
4. No crear embarque sin orden aceptada y confirmada por comprador.
5. No confirmar entrega sin evento del comprador y disposición de calidad explícita.
6. No descontar inventario hasta conciliación de entrega; una sola vez.
7. No liquidar antes de entrega conciliada.
8. No marcar pagado sin registros de pagos confirmados que cubran el neto.
9. No modificar ni borrar eventos/auditoría; registrar correcciones compensatorias.
10. No compartir campos privados por publicar una oferta/demanda.
11. Toda tabla tenant debe operar con RLS; probar con tenant A y B.
12. Ningún forecast debe ocultar insuficiencia de datos.

## 11. Métricas y KPIs

- Rendimiento: toneladas/ha, kg/unidad, error de forecast, % lotes con historial suficiente.
- Merma: kg por etapa/causa, valor, % sobre producción, % recuperado/valorizado.
- Calidad: % lote aprobado, rechazo en origen/destino, incidencias por causa.
- Comercial: oferta publicada, cobertura de demanda, tiempo a primera oferta, fill rate, tasa de aceptación, precio neto al productor.
- Logística: coste/kg, puntualidad, tiempo tránsito, excursiones térmicas, entregas rechazadas.
- Caja: días a cobro, liquidaciones parciales, pagos vencidos, cash conversion.
- SaaS: tenant isolation tests, errores de autorización, sesiones expiradas, imports rechazados, trazabilidad completa.

## 12. Fases de madurez

- **M0 — Registro verificable:** captura de productor, sitio, lote, oferta, demanda, pedido, evento y merma.
- **M1 — Reglas y automatización:** matching, reservas, score de riesgo, alertas, conciliaciones.
- **M2 — Conectores oficiales y operativos:** SIAP, INEGI, SNIIM, autoridades de sanidad/movilización, CFDI/Carta Porte, transportistas y sensores; cada integración requiere pruebas de credenciales y términos.
- **M3 — Predicción calibrada:** histórico multi-temporada, variables validadas, outcomes reales, backtesting y monitoreo de drift.
- **M4 — Red de cadenas:** datos de agregación consentidos y compartidos; liquidación y trazabilidad entre organizaciones.

No se debe presentar M2–M4 como operativos hasta completar los conectores y validaciones correspondientes.
