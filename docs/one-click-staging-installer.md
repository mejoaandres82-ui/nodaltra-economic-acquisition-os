# Instalador de un solo comando — NODALTRA Agro staging

El orquestador `scripts/continue-nodaltra-agro.ps1` prepara y valida el candidato de NODALTRA Agro, descarga SIAP agrícola 2003–2025, revisa el mapeo/diccionario, hace dry-run e importación auditada, y aprovisiona staging Supabase + Cloudflare. Está diseñado para Windows PowerShell y Node.js 22+. Reutiliza el PAT existente de Supabase y usa OAuth Device Flow de Wrangler en Opera; no pide un API token manual de Cloudflare.

## Qué automatiza

1. Ejecuta auditoría de dependencias, sintaxis, suite de pruebas y build del Worker.
2. Descarga los CSV anuales SIAP y el XLSX diccionario, crea un mapeo local y ejecuta dry-run sin escritura; el operador debe confirmar el diccionario y la importación.
3. Comprueba la conexión a la base de staging Supabase.
4. Verifica el rol \`nodaltra_network_runtime\`: pertenencia a \`nodaltra_network_app\`, herencia, sin superusuario, sin \`BYPASSRLS\` y sin ownership de tablas.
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

Usa el PAT scoped que ya generaste y copia su valor desde tu gestor de credenciales o desde donde lo guardaste. PowerShell lo recibirá mediante entrada oculta; no lo pegues como comando ni lo envíes por el chat. Supabase documenta que los PAT se crean desde el Dashboard y se limitan por proyecto y permisos: https://supabase.com/docs/guides/platform/personal-access-tokens

**Importante:** no necesitas crear otro PAT. El instalador no abre la pantalla de tokens ni intenta emitir credenciales; únicamente valida y utiliza el token existente.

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
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\continue-nodaltra-agro.ps1
   \`\`\`

4. El orquestador muestra los encabezados reales del CSV. Completa el mapeo con los nombres exactos y coteja cada unidad contra el XLSX; confirma con `DICTIONARY-VERIFIED` sólo después de revisarlo.
5. Revisa el dry-run por año. Para escribir las estadísticas públicas en `nodaltra-staging`, confirma explícitamente con `IMPORTAR-SIAP`. El PAT existente se solicita con entrada oculta; no se abre el Dashboard de Supabase ni necesitas generar otro token.
6. Si Wrangler no está autorizado, PowerShell imprimirá una URL y un código. Abre la URL manualmente en **Opera**, introduce el código y pulsa **Approve / Authorize**. PowerShell continuará automáticamente cuando apruebes. No copies ni generes un API token.
7. El orquestador guarda únicamente la URL y estado técnico de staging en `data/official/nodaltra-staging-runtime.json` (ruta ignorada por Git). El secreto bootstrap se muestra una sola vez; consérvalo en tu gestor de contraseñas. Sólo cuando existan datos reales del primer cliente, ejecuta con `-BootstrapOwner` para crear su workspace.

**Importante después de la primera instalación:** el aprovisionador vuelve a generar `SAAS_JWT_SECRET` y `SAAS_BOOTSTRAP_SECRET` cuando despliega. Eso invalida sesiones anteriores y cambia el secreto de bootstrap. No vuelvas a desplegar sólo para dar de alta a un cliente. En la misma copia local, usa `-SkipDeployment`; el orquestador recupera la URL del archivo ignorado local, valida `/api/health` y se niega a continuar si staging no está sano.

Ejemplo posterior, sin volver a rotar secretos ni repetir importación:

```powershell
.\scripts\continue-nodaltra-agro.ps1 -SkipTests -SkipSiapDownload -SkipSiapImport -SkipDeployment -BootstrapOwner -CreatePilotFieldSeason
```

Para un lote pecuario usa `-CreatePilotLivestockLot` en lugar de `-CreatePilotFieldSeason`. Conserva el secreto de bootstrap de la primera instalación en tu gestor de contraseñas; si se pierde, no intentes adivinarlo ni crear otro workspace. Una rotación intencional debe tratarse como operación de administración y probarse con sesiones/usuarios existentes.


Si no tienes Node.js 22+, instálalo desde https://nodejs.org/ y vuelve al paso 1. No se necesita Docker para ejecutar el instalador.

### Volver a ejecutar después

\`\`\`powershell
git -C "$HOME\nodaltra-agro-staging-installer" pull
powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\nodaltra-agro-staging-installer\scripts\continue-nodaltra-agro.ps1"
\`\`\`

En caso de que hayas usado la ruta predeterminada del instalador, la ruta correcta no contiene espacios:
\`\`$HOME\nodaltra-agro-staging-installer\`\`. Usa ese nombre literalmente.

## Controles de seguridad y límites

- Contraseña PostgreSQL generada aleatoriamente con 48 bytes; se envía a Supabase y Cloudflare desde memoria, nunca como argumento de consola ni como archivo.
- El PAT Supabase se reutiliza y se solicita con entrada oculta; OAuth Cloudflare proviene del almacén local de Wrangler.
- No se guardan PAT, contraseña PostgreSQL, JWT ni secreto bootstrap en Git o archivos \`.env\`.
- Se valida el rol antes de habilitar LOGIN; el instalador no concede membresías, ownership, superusuario ni \`BYPASSRLS\`.
- Si ya existe un Hyperdrive con el nombre esperado y apunta a otro servidor o usuario, se detiene sin sustituirlo.
- El Worker se publica sólo como staging y usa el proyecto Supabase indicado arriba.
- El secreto de bootstrap se muestra una sola vez al final. Guárdalo para crear el primer workspace propietario.
- Supabase Database Query API está documentada como Management API; los permisos requeridos se deben conservar limitados al proyecto.

**Un health check HTTP 200 confirma conectividad y configuración técnica del staging. No sustituye las pruebas de aislamiento entre dos workspaces, restauración de backups, validación de campo ni los demás gates en \`docs/prelaunch-readiness.md\`.**


## Orquestación hacia el primer cliente

La ruta completa y los parámetros están en `scripts/continue-nodaltra-agro.ps1`. Por defecto valida código, descarga e importa históricos agrícolas con revisión humana, crea plantillas locales de intake y despliega staging. Opcionalmente:

- `-IncludeLivestockData`: incorpora el cierre municipal pecuario separado.
- `-BootstrapOwner`: crea el primer workspace del cliente real usando el secreto de un solo uso.
- `-SkipTests`, `-SkipSiapDownload`, `-SkipSiapImport`, `-SkipDeployment`: omiten etapas explícitamente; no deben usarse para declarar un gate como validado.

El repositorio genera las plantillas de captura en `data/pilot-intake/`; el directorio está excluido de Git para impedir que datos del cliente se suban accidentalmente. La definición del servicio, datos mínimos y criterios de aceptación está en [`first-customer-pilot-playbook.md`](first-customer-pilot-playbook.md). Toda predicción de rendimiento se mantiene BETA según [`predictive-model-governance.md`](predictive-model-governance.md).

### Crear el primer espacio de operación (sólo con autorización del cliente)

- Agrícola: `.\scripts\continue-nodaltra-agro.ps1 -BootstrapOwner -CreatePilotFieldSeason`
- Agrícola + Sentinel-2: `.\scripts\continue-nodaltra-agro.ps1 -BootstrapOwner -CreatePilotFieldSeason -ProcessSentinel2`
- Pecuario: `.\scripts\continue-nodaltra-agro.ps1 -BootstrapOwner -CreatePilotLivestockLot`

El flujo agrícola crea productor, sitio, temporada y lote; pide un GeoJSON real EPSG:4326; guarda el límite como `pending`; sólo lo cambia a `verified` cuando el propietario confirma explícitamente `VERIFICAR-POLIGONO`. El Sentinel-2 consulta primero en modo dry-run y exige `IMPORTAR-INDICES-SATELITALES` para escribir índices y metadatos. Los archivos COG se leen desde Microsoft Planetary Computer por ventanas del predio; no se copian a R2 ni se almacenan las imágenes completas.

El flujo pecuario crea productor, rancho y lote con cabezas verificadas; registra censo físico inicial, peso promedio sólo si hay una medición real y consumo de alimento sólo si hay un dato real. No calcula crecimiento ni conversión alimenticia (FCR) en este alta inicial. Sus endpoints devuelven `recorded_not_model_calibrated`.

### Cosecha medida y oferta B2B

Durante el alta agrícola, el script solicita evidencia HTTPS del productor y sólo lo marca como `verified` cuando el owner revisa el documento y confirma `VERIFICAR-PRODUCTOR`. Si ya existe una cosecha física medida, el operador puede registrar kg brutos, comercializables, rechazados y perdidos con evidencia; el flujo bloquea el registro si la suma no cuadra con el bruto. El sistema actualiza el inventario mediante `POST /api/v1/harvest-events` y después permite crear una oferta interna únicamente hasta la cantidad comercializable disponible.

La oferta no aparece en el marketplace hasta escribir `PUBLICAR-OFERTA-B2B`. La API exige productor verificado, lote en estado `harvested`/ `ready`/ `stored`, y cantidad disponible no reservada. No se publica precio/cantidad sin confirmación del productor.

Para un lote pecuario, el inventario sólo puede pasar de `in_production` a `ready` si el operador confirma `CONFIRMAR-LOTE-LISTO` después de revisar estado físico, sanitario y documental. El conteo inicial por sí solo no publica una oferta.

