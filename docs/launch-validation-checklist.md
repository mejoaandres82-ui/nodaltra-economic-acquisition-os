# Checklist de lanzamiento controlado

El código de la rama es un core funcional. Antes de anunciar un SaaS en producción, cada sección debe tener evidencia operativa:

## Infraestructura y SaaS
- [ ] PostgreSQL provisionado con TLS, rol no privilegiado y RLS probado con dos tenants.
- [ ] Migraciones aplicadas en una base limpia y en una base con datos existentes.
- [ ] JWT/bootstrap secrets generados y guardados en secret manager.
- [ ] Cookie HttpOnly/Secure verificada en HTTPS real; Origin y CSRF test.
- [ ] Backup y restauración de prueba.
- [ ] Rate limiting y monitorización de errores habilitados.

## Datos productivos
- [ ] Productor y sitio revisados.
- [ ] Identificadores y documentos oficiales cuando correspondan.
- [ ] Temporada/lote con unidad, fechas, variedad/especie y cantidad.
- [ ] Inventario físico verificado, no estimado.
- [ ] Reglas de calidad, vida útil y almacenamiento configuradas por producto.
- [ ] Forecast marcado insufficient_data si falta historia.
- [ ] Merma física con etapa, causa, cantidad, valor y disposición.

## Pecuario
- [ ] Hato/lote y animales identificados según el nivel/regla aplicable.
- [ ] Movimientos y permisos validados con SENASICA y autoridad local.
- [ ] Eventos sanitarios revisados por médico veterinario; no diagnóstico de software.
- [ ] Lotes de alimento/medicamento, retiro y trazabilidad.
- [ ] Cadena fría y control de producto animal.
- [ ] Documentación de planta/inspección verificada cuando aplique.

## Comercial
- [ ] Comprador verificado.
- [ ] Requerimiento con cantidad, unidad, calidad, destino y ventana.
- [ ] Cotización de productor y precio objetivo con vigencia.
- [ ] Oferta pública aprobada por el tenant y campos privados ocultos.
- [ ] Orden aceptada por vendedor y confirmada por comprador.
- [ ] Reservas de vendedor y comprador reconciliadas.
- [ ] Política de cancelación/disputa probada.

## Logística
- [ ] Transportista y capacidad verificados.
- [ ] Ruta, coste, ETA y condiciones de recepción.
- [ ] Carta Porte/CFDI y documentos aplicables verificados con SAT y transportista.
- [ ] Embarque, eventos, temperatura y evidencia.
- [ ] Recepción/disposición del comprador.
- [ ] Conciliación de lote y stock por el vendedor.

## Pago
- [ ] Liquidación neta validada.
- [ ] Pago(s) con referencia/evidencia.
- [ ] No se marca paid hasta que los pagos confirmados cubren el neto.
- [ ] Conciliación bancaria y fiscal fuera del sistema verificada.

## Datos oficiales y predicción
- [ ] Mapping SIAP hecho con encabezados reales y hash del CSV.
- [ ] Filas rechazadas/duplicadas/missing units revisadas.
- [ ] SNIIM guardado como referencia, no cotización de productor.
- [ ] Series INEGI y token probados con valor/periodo oficial y fecha de publicación.
- [ ] Histórico de producción y pérdidas con resultados etiquetados.
- [ ] Forecast validado con split temporal y error publicado.
- [ ] Ninguna métrica heurística se presenta como probabilidad.

## Criterio de salida

No se habilita una transacción pagada hasta completar identidad, lote, calidad, cantidad, precio vigente, términos, ruta, entrega, evidencia y política de disputa. No se afirma "trazabilidad oficial completa" ni "predicción precisa" sólo por tener tablas o formularios.
