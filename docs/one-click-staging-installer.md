# Instalador de un solo comando — NODALTRA Agro staging

El instalador aprovisiona el entorno de pruebas sobre los recursos ya existentes de NODALTRA Agro. Está diseñado para Windows PowerShell y Node.js 22+.

## Qué automatiza

1. Comprueba el acceso al proyecto Supabase de staging y a la cuenta Cloudflare.
2. Lee y valida el rol \`nodaltra_network_runtime\`: debe pertenecer a \`nodaltra_network_app\`, heredar permisos, no ser superusuario, no tener \`BYPASSRLS\` y no ser propietario de tablas.
3. Genera una contraseña aleatoria en memoria, crea o actualiza un Hyperdrive llamado \`nodaltra-agro-staging\` contra el endpoint PostgreSQL directo del proyecto y activa el rol runtime con privilegios limitados.
4. Construye el Worker desde el código de Agro de esta rama, copia los assets y genera un \`wrangler.toml\` temporal con el ID real de Hyperdrive.
5. Despliega \`nodaltra-network-os-staging\`, configura secretos aleatorios de SaaS y, opcionalmente, el correo de contacto MET Norway.
6. Comprueba \`/api/health\`, la página principal y \`/network.html\`.

No reutiliza el Hyperdrive legado \`nodaltra-postgres\`, no crea recursos R2, no fusiona ramas y no despliega producción.

## Requisitos de autorización (una sola vez)

El usuario sólo necesita generar dos tokens de API en sus respectivas cuentas. El instalador los solicita con entrada oculta; no se guardan en archivos ni se imprimen.

- **Supabase:** token personal con acceso de lectura al proyecto y permiso de escritura para Database Management API (\`database_write\`) sobre el proyecto \`xsiwxnjrfnnlujgfctsn\`. Se usa el endpoint Beta de Database Query de Supabase; si Supabase no habilita el endpoint o el scope, el instalador se detiene y muestra el error del proveedor.
  - Crear token: https://supabase.com/dashboard/account/tokens
- **Cloudflare:** token de API limitado a la cuenta \`3c070791c83beccd83e0a5cdaa05902e\`, con permiso de edición de Hyperdrive y Workers Scripts.
  - Crear token: https://dash.cloudflare.com/profile/api-tokens

El correo para MET Norway es opcional y se solicita por separado. También puede omitirse.

## Ejecución desde Windows

Abre PowerShell normal (no SQL Editor) y pega este bloque completo:

\`\`\`powershell
$ErrorActionPreference = 'Stop'
$repo = Join-Path $HOME 'nodaltra-agro-staging-installer'
if (-not (Test-Path $repo)) {
  git clone --depth 1 --branch feat/one-click-staging-installer https://github.com/mejoaandres82-ui/nodaltra-economic-acquisition-os.git $repo
}
Set-Location $repo
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-nodaltra-staging.ps1
\`\`\`

El instalador pedirá los dos tokens de forma oculta y ejecutará el flujo completo. No pegues los tokens en el chat, en PowerShell como argumentos, en SQL Editor ni en Git.

Para volver a ejecutarlo tras actualizar el repositorio:

\`\`\`powershell
git -C "$HOME\nodaltra-agro-staging-installer" pull
powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\nodaltra-agro-staging-installer\scripts\install-nodaltra-staging.ps1"
\`\`\`

## Controles de seguridad y límites

- Contraseña PostgreSQL generada aleatoriamente con 48 bytes; se envía directamente a Supabase y Cloudflare y no se conserva en disco.
- Tokens y secretos no se agregan al repositorio ni a archivos \`.env\`.
- Se valida la postura mínima del rol antes de habilitar LOGIN; no se conceden membresías, ownership ni privilegios adicionales.
- Si existe un Hyperdrive con el nombre esperado apuntando a otra base, el instalador se detiene sin sustituirlo.
- El Worker se publica únicamente como staging y usa el proyecto Supabase indicado arriba.
- El secreto de bootstrap se muestra una sola vez al final. Debe guardarse en un gestor de contraseñas para crear el primer workspace propietario.
- La creación/consulta de base de datos usa la Management API de Supabase, actualmente Beta. La API o los scopes pueden variar; un error produce una detención explícita, no un falso positivo.

**Una respuesta HTTP 200 del health check confirma conectividad y configuración técnica del staging; no sustituye las pruebas de aislamiento entre dos workspaces, restauración de backups, validación de campo ni los demás gates del piloto que están en \`docs/prelaunch-readiness.md\`.**
