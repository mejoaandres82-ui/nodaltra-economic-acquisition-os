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

## De captura a primera operación comercial

El flujo de incorporación de PowerShell puede crear productor, predio, temporada, lote y polígono. La verificación del productor es independiente de la creación: sólo owner/admin puede marcarlo como verificado después de revisar evidencia original. Un registro de datos no significa que el productor esté autorizado para publicar.

Para crear una primera oferta agrícola:

1. Registrar una cosecha física pesada, con documento/evidencia y balance de masa exacto: bruto = comercializable + rechazado + perdido.
2. El sistema suma la cantidad comercializable al inventario del lote y registra el evento de trazabilidad.
3. Sólo un productor verificado puede crear una oferta interna; su cantidad no puede exceder la existencia física disponible no reservada.
4. La oferta sólo se vuelve visible en la red B2B cuando el operador escribe `PUBLICAR-OFERTA-B2B` después de confirmar cantidad, unidad, precio y ventana.

Para un lote pecuario, el conteo físico y la disponibilidad comercial son campos separados. El usuario sólo puede marcar el lote `ready` con `CONFIRMAR-LOTE-LISTO` después de revisar el estado físico, sanitario y documental; el sistema no infiere disponibilidad por el simple hecho de contar animales.

Una demanda compradora permanece privada hasta que el comprador se ha verificado con evidencia y el operador confirma `PUBLICAR-REQUERIMIENTO`. Publicar una demanda no equivale a una orden ni a una compra comprometida.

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


## Prospección inicial verificada en Querétaro

La lista está basada en información pública revisada el **26 de diciembre de 2026**. Son prospectos no calificados: no hay relación con NODALTRA, interés confirmado, piloto aceptado ni compras comprometidas. Antes de contactar, confirma actividad, persona responsable, proceso actual, permiso para usar sus datos y problema prioritario.

| Organización | Rol posible | Evidencia pública de encaje | Primer paso de calificación |
|---|---|---|---|
| **Hortigen Produce** (Querétaro/Tlacote) | Primer productor agrícola candidato; cuenta de mayor valor y complejidad | La empresa indica 48 ha productivas de pimiento morrón, invernadero/hidroponía y control de la cadena desde semilla hasta cosecha, selección, empaque y exportación. <https://hortigen.mx/nosotros/> | Contactar recepción/ventas para conseguir al responsable de producción/operaciones. Preguntar cómo reconcilian superficie, cosecha comercializable, rechazos, merma, lotes y entregas; ofrecer un diagnóstico de un ciclo, no un reemplazo de su sistema completo. |
| **AGLOQ + Granja La Irreverencia** (Cadereyta) | Canal de entrada y piloto pecuario individual | AGLOQ publica un directorio de socios ovinos; Granja La Irreverencia aparece con Black Belly, Charollais y Romanov en Cadereyta. <https://agloq.mx/> | Solicitar a AGLOQ una introducción autorizada. Con el productor, validar si dispone de pesajes repetidos, consumo de alimento por lote y censo/mortalidad. Ofrecer primero trazabilidad y captura; no vender FCR/growth prediction. |
| **GRAMOSA Agroalimentos** (Colón) | Comprador/procesador y contraparte para validar demanda de granos/forrajes | Su sitio declara comercialización de materias primas y semiprocesados; refiere alianzas con agricultores nacionales y lista maíz, sorgo y otros insumos. <https://gramosaagroalimentos.com/> | Contactar para entender alta de proveedores, productos/spec, volúmenes mínimos, humedad/calidad, calendario, origen y recepción. No asumir que comprará producto de un piloto. |
| **Los Fertres** (Ezequiel Montes) | Comprador/procesador y posible socio de trazabilidad bovina | La empresa describe una cadena que incluye criadero, engorda/corral, procesamiento y distribución; menciona trabajo con ganaderos/proveedores. <https://losfertres.com/procesos/> | Preguntar qué necesita de sus proveedores de ganado: peso/edad, trazabilidad de lote, condición sanitaria, documentación, calendario y recepción. No ofrecer un pronóstico veterinario ni sustituir sistemas sanitarios. |
| **Grupo Agropecuario DAF** (El Marqués) | Cuenta alternativa / posible integrador agropecuario | Su sitio describe producción, transformación, comercialización, distribución y almacenamiento agrícola y pecuario, además de maquila/cribado. <https://grupoagropecuariodaf.com/> | Confirmar qué líneas opera actualmente, una sola necesidad concreta y si tiene autoridad presupuestal para un piloto. |

### Prioridad de contacto

1. **Hortigen**, para validar el caso agrícola de mayor valor: registro por lote, cosecha, clasificación, rechazo, empaque y cumplimiento de ventanas de entrega. Su tamaño hace que pueda requerir más integración y aprobación; no asumir que sea el ciclo de venta más corto.
2. **AGLOQ**, para conseguir una introducción a un productor ovino dispuesto a registrar peso, alimento, inventario y movimientos durante un lote real. Esto puede dar el piloto pecuario más acotado.
3. **GRAMOSA**, para mapear un requerimiento comprador real de maíz/sorgo/forraje y entender especificaciones/recepción; no crear oferta ni demanda ficticia.
4. **Los Fertres**, como interlocutor más exigente de la cadena bovina; validar su proceso y sólo después proponer colaboración.
5. **Grupo Agropecuario DAF**, como cuenta alternativa multiservicio.

### Contactos publicados (no son permiso de contacto ni confirmación de compra)

- Hortigen recepción: **442 500 0200**; página de contacto también publica teléfonos separados de compras y ventas. Usa el formulario oficial si no se publica una dirección de correo legible: <https://hortigen.mx/contacto/>.
- AGLOQ: **442 213 9892**, **contacto@agloq.mx**, Químicos 310, El Marqués, Querétaro. <https://agloq.mx/>.
- GRAMOSA: **442 278 1600**, **contacto@gramosa.com**, Ferroparque, Carretera Estatal 100, km 3.6, Colón. <https://gramosaagroalimentos.com/contacto/>.
- Los Fertres: **+52 833 217 8810 / +52 833 213 2584**, **info@losfertres.com**, Ezequiel Montes. <https://losfertres.com/contacto/>.
- Grupo Agropecuario DAF: **contacto@grupoagropecuariodaf.com**, Av. Monte Miranda 17-506 5, El Marqués (según su sitio). <https://grupoagropecuariodaf.com/>.

La evidencia pública apoya el encaje del segmento, no la calidad de sus datos, su disposición a pagar o la idoneidad final. El primer contacto debe ser una conversación de diagnóstico de 20 minutos, con un proceso/temporada real y un responsable operativo identificado.