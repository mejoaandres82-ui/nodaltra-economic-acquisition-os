# Integraciones de datos y operación

Este repositorio ejecuta NODALTRA Agro & Livestock OS. No se requieren claves de Google Places, Gemini ni Meta para iniciar el servidor de esta rama; esos conectores pertenecen a un flujo histórico fuera del runtime activo.

## SIAP — producción agrícola y pecuaria

1. Descarga los CSV oficiales desde los portales SIAP indicados en `docs/agri-data-sources.md`.
2. Conserva el archivo original, periodo, URL, fecha de descarga y SHA-256.
3. Ejecuta `npm run data:inspect -- ./ruta/archivo.csv` para obtener encabezados y muestras.
4. Completa el mapping exacto a partir de encabezados reales; no se permiten nombres supuestos.
5. Ejecuta `npm run data:import:siap -- --file ./ruta/archivo.csv --mapping ./config/mapping.json` o la forma documentada en README y revisa filas omitidas/duplicadas.

Los cierres SIAP son históricos. No son existencias actuales de un productor. Las unidades y la geografía originales deben conservarse.

## INEGI — inflación y precios al consumidor

1. Registra una aplicación/token en el servicio oficial de indicadores de INEGI.
2. Busca cada serie en el constructor/catálogo oficial y verifica unidad, frecuencia, geografía y periodo.
3. Configura `INEGI_API_TOKEN` y sólo los IDs comprobados: `INEGI_INPC_SERIES_ID`, `INEGI_AGRO_SERIES_ID`, `INEGI_FRUITS_VEGETABLES_SERIES_ID`, `INEGI_LIVESTOCK_SERIES_ID`.
4. Ejecuta la consulta desde el servidor y contrasta una observación y su fecha de publicación con el portal oficial.

No se deben adivinar IDs ni tratar el INPC como precio a pie de parcela.

## SNIIM — precio mayorista de referencia

Las observaciones manuales pueden almacenarse como `SNIIM_WHOLESALE_REFERENCE` con mercado, producto, unidad, fecha, URL y precio observado. En esta rama no se declara una API automatizada de SNIIM. No se presenta una referencia mayorista como precio garantizado al productor ni como pronóstico.

## SENASICA, SINIIGA, REEMO y SINAMOPE

NODALTRA almacena números de identificación, movimientos y evidencia documental. No emite ni valida automáticamente registros oficiales. Para cada integración futura se requiere acceso autorizado del organismo, documentación/API vigente, acuerdo de uso y pruebas con referencias reales. La revisión humana contra el sistema emisor permanece obligatoria.

## SAT, CFDI y Complemento Carta Porte

El módulo puede relacionar folios, URLs y estados de revisión con órdenes y embarques. No timbra CFDI, no genera Carta Porte certificada ni consulta en automático la validez fiscal. La integración debe usar los mecanismos oficiales vigentes y credenciales del contribuyente/proveedor autorizado.

## Transportistas, ruteo, sensores, notificaciones y pagos

No hay claves reales o cuentas de transportistas, mapas/rutas/ETA, IoT, SMS/correo ni procesador bancario configurados en esta rama. Los formularios actuales capturan eventos, evidencias, temperaturas, referencias de pago y conciliaciones manuales. La conexión productiva requiere cuenta, API, pruebas de sandbox, términos y aceptación del proveedor. No se debe marcar una transferencia como pagada sólo por tener un número de referencia sin evidencia y conciliación.

Consulta `docs/agri-data-sources.md` y `docs/launch-validation-checklist.md` para las limitaciones y criterios de salida.
