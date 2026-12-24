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
6. Configura los bindings `AUTH_ACCOUNT_LIMITER` y `AUTH_EDGE_LIMITER`; comprueba que login responde 429 tras superar los límites y que, si se retira un binding, el endpoint falla cerrado con 503.
7. Verifica `GET /api/health`: devuelve 200 sólo cuando PostgreSQL responde y los secretos SaaS están configurados; devuelve 503 si está degradado.
8. Inicializa el primer workspace mediante `POST /api/v1/auth/bootstrap`, después rota o restringe el secreto de bootstrap según el procedimiento operativo.
9. Prueba login, logout, cookie Secure, Origin y operación con dos workspaces reales.
10. Habilita backups, restauración probada, logs/alertas y monitoreo antes de importar información real.

## CI que sí está validado

GitHub Actions corre Node 22 y PostgreSQL 16: auditoría de dependencias, sintaxis, pruebas unitarias, ambas migraciones dos veces y una integración RLS de tres tenants con oferta/demanda pública, matching, orden bilateral, reserva, confirmación, embarque, recepción, conciliación, liquidación y pago.

Este resultado prueba el código y el esquema en CI. No significa que exista una base PostgreSQL administrada, dominio, backups, proveedor de hosting ni secretos de producción conectados a esta rama.

## No conectados todavía

El puente opcional a NODALTRA Accountant está implementado en la rama, pero requiere configurar el Worker Accountant, su URL y la clave AES del entorno Agro. No se declara activo ningún conector de SNIIM, SENASICA/SINIIGA/REEMO/SINAMOPE, SAT CFDI/Carta Porte, transportistas, rutas/ETA, sensores, mensajería ni pasarela bancaria. La app puede guardar sus referencias y evidencias internas; no sustituye validaciones o autorizaciones del emisor.


## Cloudflare Workers — NODALTRA Agro & Network OS

La publicación de Cloudflare se genera únicamente desde un push validado a `feat/queretaro-agro-intelligence-integrated`. GitHub Actions produce el bundle `worker.mjs`, conserva el directorio `public/` y actualiza la rama aislada `deploy/network-os-worker`. La ejecución de `pull_request` valida y construye, pero no publica esa rama.

### Worker y bindings

- Nombre de staging: `nodaltra-network-os-staging`. No se debe publicar como producción mientras apunte a la base `nodaltra-staging`.
- Módulo: `worker.mjs` de `deploy/network-os-worker`.
- Configuración de publicación: `wrangler.toml.example` se incluye en la rama de artefactos; cópiala como `wrangler.toml` y sustituye `REPLACE_WITH_DEDICATED_STAGING_HYPERDRIVE_ID` por el ID de la configuración Hyperdrive de staging recién creada. El template ya declara ASSETS, Node compatibility, los dos Rate Limiting bindings y logs persistentes con redacción de query strings.
- Despliegue tras configurar Hyperdrive y secretos: ejecuta `npx wrangler deploy --config wrangler.toml` desde la rama de artefactos. Nunca agregues secretos al TOML ni al repositorio; usa `npx wrangler secret put SAAS_JWT_SECRET`, `SAAS_BOOTSTRAP_SECRET` y `METNO_CONTACT_EMAIL`.
- `HYPERDRIVE`: configuración PostgreSQL dedicada a `nodaltra-staging`; no reutilizar `nodaltra-postgres` del Worker legado.
- `ASSETS`: recursos estáticos de `public/`; `/` sirve Agro OS y `/network.html` sirve Network OS.
- Compatibilidad: fecha igual o posterior a `2026-08-04`, Node.js compatibility y `process.env` poblado para que los módulos existentes lean los secretos SaaS.
- Hyperdrive: usar la conexión PostgreSQL **directa** de Supabase, no el pooler de transacciones. Desactivar el query cache para que las lecturas de negocio no queden obsoletas. Limitar el pool de origen a cinco conexiones para el piloto.
- TLS: exigir verificación del certificado del origen (`verify-full`) cuando el endpoint y certificado del proveedor lo permitan.

### Identidad de base de datos

El rol de aplicación debe ser `nodaltra_network_runtime`, miembro de `nodaltra_network_app`, con `LOGIN`, `NOSUPERUSER`, `NOBYPASSRLS` y sin propiedad de tablas. Las credenciales se crean y guardan directamente en Supabase y Cloudflare; nunca en Git ni en el navegador. El rol NOLOGIN de staging no puede conectarse por Hyperdrive hasta que se active una contraseña segura.

### Secretos del Worker

Configura como secretos independientes:

- `SAAS_JWT_SECRET`: aleatorio, mínimo 32 caracteres.
- `SAAS_BOOTSTRAP_SECRET`: aleatorio, mínimo 32 caracteres.
- `METNO_CONTACT_EMAIL`: correo corporativo monitoreado para solicitar el pronóstico global de MET Norway.

### Controles de autenticación en Cloudflare

El Worker requiere dos Rate Limiting bindings, configurados en la versión publicada:

- `AUTH_ACCOUNT_LIMITER`: namespace único `6101`, límite 5 solicitudes por 60 segundos; la clave se deriva mediante SHA-256 de ruta, workspace y correo.
- `AUTH_EDGE_LIMITER`: namespace único `6102`, límite 30 solicitudes por 60 segundos por IP en el punto de presencia local.

Los endpoints protegidos son login, bootstrap inicial y alta de workspaces. El Worker falla cerrado con 503 si faltan los bindings y responde 429 al superar el límite. Cloudflare documenta que estos límites son aproximados y locales por centro de datos; constituyen una capa antiabuso, no un control global estricto ni sustituyen monitoreo de credenciales.

No se requiere R2 ni almacenamiento binario externo para el piloto. Accountant, INEGI e importación SIAP siguen siendo integraciones opcionales hasta completar sus respectivas credenciales y verificaciones.

### Criterios de aceptación en producción

1. `GET /api/health` devuelve 200, `databaseConnected=true` y `saasConfigured=true`.
2. `/` y `/network.html` cargan desde los assets de la misma versión del bundle.
3. Bootstrap crea el primer workspace propietario una sola vez; el secreto se rota o restringe después.
4. Login y operaciones funcionan en dos workspaces independientes, incluyendo lecturas/escrituras negativas de RLS.
5. Logs del Worker no revelan connection strings, contraseñas, JWT ni tokens de Accountant.
6. Antes de importar información real se verifican backups, restauración, alertas y monitoreo del proyecto de staging.

El estado verde de GitHub Actions valida CI; no constituye evidencia de un Worker desplegado ni de una conexión Hyperdrive de producción.
