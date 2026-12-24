# NODALTRA Agro OS — prelaunch release gates

**Estado:** integración de código validada en CI hasta el commit `3fbdb67d230d271557e687ad3bb3abb247631038`; los cambios posteriores de pruebas RLS deben pasar la nueva corrida antes de marcarse como validados. No declarar lanzamiento productivo mientras cualquier gate bloqueante permanezca abierto.

## Decisión de alcance del primer piloto

El piloto inicial cubre productores agrícolas y pecuarios en Querétaro: onboarding de workspace, predios, temporadas, lotes, observaciones, cosechas, mermas, inventario, compradores, ofertas/demandas publicadas, matching, órdenes, entregas, conciliación, liquidaciones, trazabilidad y planeación económica de cosecha. Network OS comparte perfiles sólo cuando el dueño lo autoriza.

No se deben presentar como conectados ni prometer en el piloto: pagos bancarios, CFDI/Carta Porte, validación automática en SAT/SENASICA/SINIIGA/REEMO/SINAMOPE, integraciones carrier/ruteo/ETA/mensajería, sensores de campo, diagnóstico fitosanitario, prescripción automática de riego ni predicción de rendimiento parcelaria.

Los cálculos económicos y señales de riesgo son apoyo para decidir, no garantías de cosecha, precios, crédito, rentabilidad ni sanidad.

## Gates y evidencia

| Gate | Estado verificado | Condición para cerrar |
|---|---|---|
| CI funcional | Aprobado en run `51637575310`, commit `3fbdb67` | Repetir después del cambio a la prueba RLS de escenarios (commit posterior). |
| Auditoría de dependencias | Aprobada en el run anterior | Mantener `npm audit --audit-level=high` sin hallazgos altos/críticos. |
| Pruebas unitarias, sintaxis y build Worker | Aprobadas en el run anterior | Suite completa verde en HEAD y artefacto descargable. |
| Migraciones/idempotencia/PostgreSQL RLS y marketplace | Aprobadas en el run anterior | Incluir prueba multi-tenant de `harvest_scenarios` y repetir migraciones dos veces. |
| Permisos CI | Corregido | Validación sólo `contents: read`; sólo job aislado de publicación obtiene `contents: write` después de `needs: validate`. |
| Artefacto Cloudflare | Rama `deploy/network-os-worker` publicada tras CI del run anterior | Verificar que incluya Worker y todos los assets de la versión aprobada. |
| Escenarios de cosecha | Implementación añadida | CI verde de la prueba PostgreSQL; lectura/escritura de la UI comprobada contra Worker real. |
| Migración de escenarios en staging | Aplicada a `nodaltra-staging`; RLS y FORCE RLS activos, una policy | Verificar permisos efectivos del rol runtime tras su activación y ejecutar lectura/escritura de prueba. |
| Rol runtime PostgreSQL | Bloqueado: `nodaltra_network_runtime` permanece `NOLOGIN` | Asignar contraseña nueva desde Supabase SQL Editor; mantener `NOSUPERUSER NOBYPASSRLS`, miembro de `nodaltra_network_app`, sin ownership de tablas. |
| Hyperdrive dedicado | Pendiente | Crear configuración nueva contra el endpoint PostgreSQL directo del proyecto `nodaltra-staging`; no reutilizar `nodaltra-postgres` legado; deshabilitar query cache y exigir TLS. |
| Worker de staging | No desplegado | Publicar como `nodaltra-network-os-staging` con bindings `ASSETS`, `HYPERDRIVE`, `AUTH_ACCOUNT_LIMITER`, `AUTH_EDGE_LIMITER`; secretos JWT/bootstrap guardados como Worker secrets. |
| Rate limiting | Implementado en Worker, bindings aún no aprovisionados | Configurar namespace 6101 (5/60s por identidad cuenta) y 6102 (30/60s por IP/colo); comprobar 429 y fail-closed 503 sin bindings. |
| Datos SIAP oficiales | No importados | Descargar CSV y diccionario XLSX de DGSIAP, conservar origen/hash, verificar encabezados/unidades, dry-run sin errores y después importar los años disponibles. No marcar `dictionaryVerified` sin cotejo real. |
| Pronóstico MET Norway | Adaptador listo; sin contacto corporativo | Configurar `METNO_CONTACT_EMAIL` real y monitoreado en secret manager. |
| INEGI | Opcional/no configurado | No mostrar inflación/series como activas hasta disponer de token e IDs de series confirmados. |
| Accountant OS | Conector opcional, no configurado | Desplegar ambos lados y probar token cifrado, deduplicación y borradores sin publicar como contabilidad aprobada. |
| Aislamiento real de empresas | Código y CI multi-tenant; staging sin usuarios/productores reales | Crear dos workspaces piloto y ejecutar pruebas negativas de lectura/escritura cruzada con datos sintéticos. |
| Copias de seguridad/restauración | Sin evidencia de restauración | Configurar backup conforme al plan del proveedor, ejecutar restore a base separada y documentar RPO/RTO. |
| Monitoreo/seguridad operacional | Parcial | Activar logs/alertas sin secretos; verificar respuesta 429, health degradation, backups y procedimiento de incidentes. |
| Validación de campo | Pendiente | Un productor y un comprador reales deben completar de punta a punta el flujo con cantidades, unidades, precios, documentación y recepción revisados por humanos. |
| Dominio y producción | Pendiente | Separar proyecto/DB/secretos productivos de staging, vincular dominio HTTPS y verificar health, cookies Secure, Origin, rate limit y rollback. |

## Configuración manual que no debe pasar por Git

1. En el proyecto Supabase `nodaltra-staging`, abre SQL Editor y asigna una contraseña aleatoria fuerte generada en tu gestor de contraseñas (no la pegues en chat ni Git):
   ```sql
   ALTER ROLE nodaltra_network_runtime
     WITH LOGIN PASSWORD 'REEMPLAZA_CON_UN_SECRETO_ALEATORIO_LARGO'
     NOSUPERUSER NOBYPASSRLS;
   ```
   Verifica atributos, membresía y ownership antes de conectar:
   ```sql
   SELECT r.rolcanlogin, r.rolsuper, r.rolbypassrls,
          pg_has_role('nodaltra_network_runtime','nodaltra_network_app','MEMBER') AS member_of_app,
          (SELECT count(*) FROM pg_tables
           WHERE schemaname='public'
             AND tableowner='nodaltra_network_runtime') AS owned_tables
   FROM pg_roles r
   WHERE r.rolname='nodaltra_network_runtime';
   ```
   Valores esperados: `rolcanlogin=true`, `rolsuper=false`, `rolbypassrls=false`, `member_of_app=true`, `owned_tables=0`. Conserva la contraseña sólo en Supabase/Cloudflare secret managers.
2. Crear un Hyperdrive independiente llamado `nodaltra-agro-staging` que use el endpoint PostgreSQL directo del proyecto de staging (no el pooler de transacciones); habilitar TLS y desactivar caché de consultas. No apuntarlo al proyecto legado.
3. Desplegar `worker.mjs` desde `deploy/network-os-worker` y el contenido de `public/` como assets. Configurar el binding `HYPERDRIVE`, los Rate Limiting bindings y guardar `SAAS_JWT_SECRET`, `SAAS_BOOTSTRAP_SECRET` y el correo de MET Norway como secretos del Worker.
4. Probar `GET /api/health` (HTTP 200, DB conectada, SaaS configurado), alta única del primer workspace, login/logout, cookie HttpOnly/Secure, Origin, 429 al exceder límites, UI de escenarios y dos workspaces aislados.
5. Importar datos oficiales sólo después de verificar el diccionario y conservar los archivos fuente con sus hashes. Los cierres SIAP son históricos y no significan disponibilidad actual en campo.

## Criterios de no lanzamiento

No mover a producción ni invitar a productores a registrar información real mientras:
- health del Worker no responda 200 desde una URL HTTPS controlada;
- el runtime DB siga sin LOGIN o use un rol privilegiado/propietario/BYPASSRLS;
- falte Hyperdrive separado de la base antigua;
- no se haya probado RLS entre dos workspaces en el servicio desplegado;
- el restore de una copia no haya sido probado;
- haya fallas de alta severidad en CI o tests de regresión;
- las pantallas muestren datos históricos/referenciales como inventario o cotizaciones actuales;
- no exista una contraparte humana que valide el primer ciclo comercial completo.

## Fuentes oficiales

- SIAP agrícola y diccionario: https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php
- NASA POWER Daily API: https://power.larc.nasa.gov/docs/services/api/temporal/daily/
- FAO-56 ET0: https://www.fao.org/4/x0490e/x0490e00.htm
- Cloudflare Hyperdrive + Supabase: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/
- Cloudflare Rate Limiting binding: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
