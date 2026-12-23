# Despliegue de NODALTRA Agro & Livestock OS

El servicio activo de esta rama es una aplicación Node.js 22+ con PostgreSQL. El workflow usa PostgreSQL 16 para validar las migraciones y el recorrido multiempresa, incluidos el outbox contable y su aislamiento RLS. La aplicación no depende de Google Places, Gemini, Meta ni de los módulos históricos de comercio.

## Variables de entorno

**Runtime (servidor):**
- `DATABASE_URL`: conexión del usuario de aplicación con privilegios DML limitados. No debe ser superusuario, propietario de tablas ni tener `BYPASSRLS`.
- `SAAS_JWT_SECRET`: secreto aleatorio independiente, mínimo 32 caracteres.
- `SAAS_BOOTSTRAP_SECRET`: secreto aleatorio independiente, mínimo 32 caracteres, para inicializar el primer workspace.
- `NODE_ENV=production`.
- `PORT`: puerto asignado por el proveedor.
- `HOST=0.0.0.0` cuando el proveedor requiera escuchar en todas las interfaces.
- `PGSSL=true` cuando PostgreSQL exige TLS con certificado verificable.

**Migración (sólo tarea release/pre-deploy):**
- `MIGRATION_DATABASE_URL`: conexión privilegiada temporal para crear/extender esquema, índices, funciones y políticas. Se usa por `npm run db:migrate`. No se debe compartir con el proceso web.
- En desarrollo local y CI, si `MIGRATION_DATABASE_URL` no está definida, el migrador puede recurrir a `DATABASE_URL`. En `NODE_ENV=production` esa alternativa está bloqueada: `MIGRATION_DATABASE_URL` es obligatoria.

**Opcionales:**
- `SAAS_TENANT_REGISTRATION_SECRET`: habilita altas de nuevos workspaces. Si está vacío, el registro público permanece cerrado.
- `INEGI_API_TOKEN` y los IDs de series verificados en el catálogo oficial.
- `SIAP_IMPORT_DIR` para operaciones controladas de importación.
- `ACCOUNTANT_API_BASE_URL`: origen HTTPS del Worker NODALTRA Accountant (opcional).
- `ACCOUNTING_CONNECTOR_ENCRYPTION_KEY`: clave aleatoria Base64 de 32 bytes, sólo en el secret manager Agro; cifra las credenciales del puente contable.

Usa `.env.agri.example` como plantilla. Nunca guardes credenciales reales en Git, issues o mensajes.

## Roles PostgreSQL

Separa la identidad que aplica migraciones de la que ejecuta la aplicación. Una configuración típica es:

```sql
CREATE ROLE nodaltra_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE nodaltra_runtime LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD 'REEMPLAZAR_CON_SECRETO';
GRANT nodaltra_app TO nodaltra_runtime;

GRANT USAGE ON SCHEMA public TO nodaltra_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nodaltra_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO nodaltra_app;

-- Repetir para el rol que sea propietario de las tablas/migraciones.
ALTER DEFAULT PRIVILEGES FOR ROLE nodaltra_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nodaltra_app;
ALTER DEFAULT PRIVILEGES FOR ROLE nodaltra_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO nodaltra_app;
```

Crea `nodaltra_migrator` (o el equivalente del proveedor) con los permisos DDL necesarios y úsalo sólo en `MIGRATION_DATABASE_URL`. Verifica en el proveedor que `nodaltra_runtime` no sea propietario de tablas y que los atributos efectivos sigan siendo `NOSUPERUSER` y `NOBYPASSRLS`. El nombre de rol es ilustrativo; los permisos de extensión y roles administrados varían entre proveedores.

## Pasos de despliegue

1. Provisiona PostgreSQL 16 (o una versión soportada por el proveedor) y activa TLS.
2. Aplica el esquema con `MIGRATION_DATABASE_URL`:

   ```bash
   npm install
   npm run db:migrate
   ```

3. Crea el usuario de runtime sin ownership ni `BYPASSRLS`; asigna la conexión de ese usuario a `DATABASE_URL`.
4. Configura los secretos SaaS en el secret manager del host.
5. Despliega Node.js 22+ y ejecuta `npm start`.
6. Verifica `GET /api/health`: devuelve 200 sólo cuando PostgreSQL responde y los secretos SaaS están configurados; devuelve 503 si está degradado.
7. Inicializa el primer workspace mediante `POST /api/v1/auth/bootstrap`, después rota o restringe el secreto de bootstrap según el procedimiento operativo.
8. Prueba login, logout, cookie Secure, Origin y operación con dos workspaces reales.
9. Habilita backups, restauración probada, logs/alertas, rate limiting y monitoreo antes de importar información real.

## CI que sí está validado

GitHub Actions corre Node 22 y PostgreSQL 16: auditoría de dependencias, sintaxis, pruebas unitarias, ambas migraciones dos veces y una integración RLS de tres tenants con oferta/demanda pública, matching, orden bilateral, reserva, confirmación, embarque, recepción, conciliación, liquidación y pago.

Este resultado prueba el código y el esquema en CI. No significa que exista una base PostgreSQL administrada, dominio, backups, proveedor de hosting ni secretos de producción conectados a esta rama.

## No conectados todavía

El puente opcional a NODALTRA Accountant está implementado en la rama, pero requiere configurar el Worker Accountant, su URL y la clave AES del entorno Agro. No se declara activo ningún conector de SNIIM, SENASICA/SINIIGA/REEMO/SINAMOPE, SAT CFDI/Carta Porte, transportistas, rutas/ETA, sensores, mensajería ni pasarela bancaria. La app puede guardar sus referencias y evidencias internas; no sustituye validaciones o autorizaciones del emisor.


## Cloudflare Workers — Network OS

La versión Workers de esta rama usa un Worker independiente llamado `nodaltra-network-os`. No modifica ni reutiliza el Worker legado `nodaltra-api`.

- Runtime: Node.js compatibility + `pg@8.16.3` sobre Hyperdrive.
- Datos: PostgreSQL directo de un proyecto Supabase de staging; Hyperdrive usa un límite de conexiones de cinco y caché de consultas desactivada.
- Sitio: Workers Static Assets desde `public/`; `/` abre Agro OS y `/network.html` abre Network OS.
- Secretos: `SAAS_JWT_SECRET` y `SAAS_BOOTSTRAP_SECRET` se configuran como secretos del Worker; nunca se guardan en Git.
- La CI construye `dist/worker.mjs` como artefacto `network-os-worker-<commit>`, que se publica junto con los recursos estáticos.
- La migración de Network OS se aplica junto al esquema Agro, con rol de runtime independiente y sin permisos sobre tablas del producto heredado.

### Despliegue inicial

1. Ejecutar las cuatro migraciones Agro en el proyecto Supabase de staging: SaaS, operaciones, puente contable y Network OS.
2. Crear `nodaltra_network_app` (NOLOGIN/NOBYPASSRLS) y `nodaltra_network_runtime` (LOGIN/NOBYPASSRLS), con permisos sólo sobre el esquema de esta aplicación.
3. Crear un Hyperdrive dedicado sobre el endpoint PostgreSQL directo del proyecto staging; límite 5, `caching.disabled=true`.
4. Publicar el bundle de la CI y `public/` como assets del Worker, con bindings `HYPERDRIVE` y `ASSETS`.
5. Establecer `SAAS_JWT_SECRET` y `SAAS_BOOTSTRAP_SECRET` mediante el secret manager del Worker. El alta inicial del owner es un paso de bootstrap, no un registro público.
6. Verificar `GET /api/health`, login/bootstrap y `/network.html` antes de importar contactos reales.

No se despliega R2, no se reutiliza el Worker de Koffein ni se expone el esquema de la vertical de restaurantes.
