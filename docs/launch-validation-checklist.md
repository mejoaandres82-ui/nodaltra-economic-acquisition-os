# Checklist de lanzamiento controlado

El código de la rama es un core funcional. Antes de anunciar un SaaS en producción, cada sección debe tener evidencia operativa:

## Evidencia ya completada en la rama / CI
- [x] npm audit --omit=dev sin vulnerabilidades reportadas en la ejecución más reciente de CI.
- [x] Syntax check y suite unitaria de dominio, operaciones, autenticación, HTTP, matching y CSV.
- [x] PostgreSQL 16: ambas migraciones aplicadas dos veces sin error (idempotencia).
- [x] PostgreSQL 16: prueba de tres tenants con RLS; recorrido oferta/demanda, matching, orden bilateral, reserva, confirmación, embarque, recepción, conciliación, liquidación y pago.

## Infraestructura y SaaS — pendiente en staging/producción
- [ ] PostgreSQL administrado provisionado con TLS; login de runtime miembro de nodaltra_app, no propietario, NOSUPERUSER y NOBYPASSRLS.
- [ ] MIGRATION_DATABASE_URL separado de DATABASE_URL runtime; migraciones verificadas en una base vacía y otra con datos reales/backups.
- [ ] JWT/bootstrap secrets generados, cargados en secret manager y procedimiento de rotación ejecutado.
- [ ] Cookie HttpOnly/Secure verificada en dominio HTTPS real; Origin/CSRF reprobados contra staging.
- [ ] Backup, restore y recuperación ante incidente ensayados.
- [ ] Rate limiting, alertas y monitorización de errores habilitados.
- [ ] Host, dominio, TLS y health check de producción desplegados y verificados.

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
