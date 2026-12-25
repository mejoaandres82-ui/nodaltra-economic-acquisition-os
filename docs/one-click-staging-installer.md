# Instalador de un solo comando — NODALTRA Agro staging

El instalador aprovisiona el staging del código actual de Agro & Livestock OS. Está diseñado para Windows PowerShell y Node.js 22+. Ya no pide un API token de Cloudflare: usa OAuth de Wrangler desde el navegador.

## Qué automatiza

1. Comprueba la conexión a la base de staging Supabase.
2. Verifica el rol \`nodaltra_network_runtime\`: pertenencia a \`nodaltra_network_app\`, herencia, sin superusuario, sin \`BYPASSRLS\` y sin ownership de tablas.
3. Genera una contraseña aleatoria, habilita el rol con privilegios mínimos y crea/actualiza un Hyperdrive exclusivo \`nodaltra-agro-staging\` con caché SQL desactivada.
4. Construye el Worker desde el código de Agro, prepara su configuración temporal y sus assets.
5. Despliega \`nodaltra-network-os-staging\` y configura secretos SaaS aleatorios.
6. Verifica el health check de PostgreSQL/SaaS y que Agro y Network OS respondan HTTP 200.

No reutiliza \`nodaltra-postgres\`, no crea recursos R2, no modifica \`main\` ni despliega producción.

## Autorizaciones exactas

Sólo hay una creación manual de credencial: el token Supabase. Cloudflare se autoriza con el navegador.

### 1. Supabase — un token personal limitado a un proyecto

El instalador ya no abre la pantalla de creación de tokens ni solicita generar uno nuevo. Reutiliza el PAT limitado que ya creaste. Si aún no tienes uno, la página oficial es https://supabase.com/dashboard/account/tokens; no es necesario volver a crear un token que ya exista.

Cuando PowerShell lo solicite, pega el valor del PAT existente:

| Campo | Selección exacta |
|---|---|
| Nombre | \`NODALTRA Agro staging installer\` |
| Organización | La organización propietaria de \`nodaltra-staging\` |
| Proyecto | Sólo \`nodaltra-staging\` (\`xsiwxnjrfnnlujgfctsn\`) |
| Permiso | \`Database\` → \`Read and write\` |
| Otras categorías | Ninguna |

No selecciones un token Legacy ni Full access, ni permisos de Billing, Organization, Auth, Storage o Edge Functions. El endpoint de consulta SQL de Supabase exige el permiso Database Read and write; el token no necesita lectura de Project settings porque el instalador verifica el destino mediante una consulta SQL en el proyecto seleccionado.

Al crear el token, cópialo una vez. PowerShell lo recibirá mediante entrada oculta; no lo pegues como comando ni lo envíes por el chat. Supabase documenta que los PAT se crean desde el Dashboard y se limitan por proyecto y permisos: https://supabase.com/docs/guides/platform/personal-access-tokens

**Importante:** el token PAT de Supabase no se puede autoemitir desde PowerShell sin una credencial previa con permiso para crear tokens. Por eso el instalador abre la pantalla oficial y sólo pide copiar el token nuevo una vez.

### 2. Cloudflare — no crear API token manual

El instalador ejecuta `wrangler login --device --browser=false`, imprime una URL de verificación y un código, y espera la aprobación. Abre esa URL manualmente en **Opera**, inicia sesión en la cuenta de Cloudflare que contiene el proyecto y autoriza Wrangler. No se abre Edge ni se requiere un callback en localhost.

**Importante sobre permisos:** el flujo OAuth de Wrangler usa los permisos que ya tiene tu usuario en Cloudflare; no concede permisos granulares limitados a un Worker o a un recurso. Para esta instalación, tu usuario debe poder consultar/crear Hyperdrive (**Hyperdrive Write**) y crear el Worker nuevo (**Workers Admin** a nivel del producto Workers). Si prefieres una identidad de automatización de mínimo privilegio, la alternativa es un API token de Cloudflare propiedad de la cuenta con sólo esos permisos; este instalador no lo crea ni te lo pide.

La credencial OAuth se obtiene del almacén local de Wrangler y se mantiene en memoria para las llamadas a Cloudflare. No se solicita ni se imprime un API token de Cloudflare. Se utiliza Wrangler `4.119.0` fijado en el instalador; esa versión incorpora el flujo de autorización por dispositivo.
Documentación oficial:
- Login OAuth de Wrangler: https://developers.cloudflare.com/workers/wrangler/commands/general/
- Crear Hyperdrive con la API/CLI: https://developers.cloudflare.com/hyperdrive/get-started/

## Ejecución exacta desde Windows

1. Abre **Windows PowerShell** o **Windows Terminal** normal. No abras SQL Editor ni Supabase Studio.
2. Comprueba que Git y Node.js 22 o superior estén instalados:
   \`\`\`powershell
   git --version
   node --version
   \`\`\`
3. Copia y pega este bloque completo:

   \`\`\`powershell
   $ErrorActionPreference = 'Stop'
   $repo = Join-Path $HOME 'nodaltra-agro-staging-installer'

   if (-not (Test-Path $repo)) {
     git clone --depth 1 --branch feat/one-click-staging-installer https://github.com/mejoaandres82-ui/nodaltra-economic-acquisition-os.git $repo
   }

   Set-Location $repo
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-nodaltra-staging.ps1
   \`\`\`

4. PowerShell pedirá el PAT de Supabase existente mediante entrada oculta. Pégalo y presiona Enter. **No se abre el Dashboard de Supabase y no debes generar otro token.**
5. Regresa a PowerShell y pégalo cuando aparezca \`Pega aquí el token Supabase\`. No verás caracteres mientras escribes: es intencional. Presiona Enter.
6. Si Wrangler no está autorizado, PowerShell imprimirá una URL y un código. Abre la URL manualmente en **Opera**, introduce el código y pulsa **Approve / Authorize**. PowerShell continuará automáticamente cuando apruebes. No copies ni generes un API token.
7. El instalador continúa sin más configuración manual y, al terminar, muestra la URL y el secreto de bootstrap. Guarda ese secreto en tu gestor de contraseñas.

Si no tienes Node.js 22+, instálalo desde https://nodejs.org/ y vuelve al paso 1. No se necesita Docker para ejecutar el instalador.

### Volver a ejecutar después

\`\`\`powershell
git -C "$HOME\nodaltra-agro-staging-installer" pull
powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\nodaltra-agro-staging-installer\scripts\install-nodaltra-staging.ps1"
\`\`\`

En caso de que hayas usado la ruta predeterminada del instalador, la ruta correcta no contiene espacios:
\`\`$HOME\nodaltra-agro-staging-installer\`\`. Usa ese nombre literalmente.

## Controles de seguridad y límites

- Contraseña PostgreSQL generada aleatoriamente con 48 bytes; se envía a Supabase y Cloudflare desde memoria, nunca como argumento de consola ni como archivo.
- El token Supabase se solicita con entrada oculta; OAuth Cloudflare proviene del almacén local de Wrangler.
- No se guardan PAT, contraseña PostgreSQL, JWT ni secreto bootstrap en Git o archivos \`.env\`.
- Se valida el rol antes de habilitar LOGIN; el instalador no concede membresías, ownership, superusuario ni \`BYPASSRLS\`.
- Si ya existe un Hyperdrive con el nombre esperado y apunta a otro servidor o usuario, se detiene sin sustituirlo.
- El Worker se publica sólo como staging y usa el proyecto Supabase indicado arriba.
- El secreto de bootstrap se muestra una sola vez al final. Guárdalo para crear el primer workspace propietario.
- Supabase Database Query API está documentada como Management API; los permisos requeridos se deben conservar limitados al proyecto.

**Un health check HTTP 200 confirma conectividad y configuración técnica del staging. No sustituye las pruebas de aislamiento entre dos workspaces, restauración de backups, validación de campo ni los demás gates en \`docs/prelaunch-readiness.md\`.**
