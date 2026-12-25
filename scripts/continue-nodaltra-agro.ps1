[CmdletBinding()]
param(
  [ValidateRange(2003,2025)][int]$SiapFromYear = 2003,
  [ValidateRange(2003,2025)][int]$SiapToYear = 2025,
  [string]$DataDirectory = "data/official/siap-agricola-2003-2025",
  [string]$MappingPath = "",
  [switch]$SkipTests,
  [switch]$SkipSiapDownload,
  [switch]$SkipSiapImport,
  [switch]$IncludeLivestockData,
  [switch]$SkipDeployment,
  [switch]$BootstrapOwner,
  [switch]$SkipPilotTemplates
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

function Write-Step([string]$Text) {
  Write-Host ""
  Write-Host ("=" * 72) -ForegroundColor DarkCyan
  Write-Host $Text -ForegroundColor Cyan
  Write-Host ("=" * 72) -ForegroundColor DarkCyan
}
function Assert-Command([string]$Name) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Falta el comando '$Name'. Instálalo y vuelve a ejecutar el orquestador."
  }
}
function Invoke-External([string]$Command, [string[]]$Arguments) {
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$Command terminó con código $LASTEXITCODE. No se continuará al siguiente gate."
  }
}
function Convert-SecureStringToPlainText([System.Security.SecureString]$Value) {
  $pointer = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
  try { return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}
function Read-Secret([string]$Prompt) {
  $secure = Read-Host -Prompt $Prompt -AsSecureString
  return Convert-SecureStringToPlainText $secure
}
function Guess-Header([string[]]$Headers, [string[]]$Patterns) {
  foreach ($pattern in $Patterns) {
    $match = $Headers | Where-Object { $_ -match $pattern } | Select-Object -First 1
    if ($match) { return [string]$match }
  }
  return ""
}
function Read-HeaderMapping(
  [string]$Field,
  [string]$Description,
  [string[]]$Headers,
  [string[]]$Patterns,
  [switch]$Required
) {
  $guess = Guess-Header -Headers $Headers -Patterns $Patterns
  $suffix = if ($guess) { " [sugerido: $guess]" } else { "" }
  $value = Read-Host "$Field — $Description$suffix"
  if ([string]::IsNullOrWhiteSpace($value)) { $value = $guess }
  if ($value -and ($Headers -notcontains $value)) {
    throw "El encabezado '$value' para '$Field' no existe exactamente en el CSV."
  }
  if ($Required -and -not $value) {
    throw "El mapeo '$Field' es obligatorio. Revisa los encabezados y vuelve a intentarlo."
  }
  return $value
}
function New-SiapLivestockMapping([string]$CsvPath, [string]$ManifestPath, [string]$TargetPath) {
  $inspectText = & node "scripts/inspect-dataset.mjs" $CsvPath
  if ($LASTEXITCODE -ne 0) { throw "No se pudo inspeccionar el CSV pecuario SIAP." }
  $inspection = ($inspectText -join [Environment]::NewLine) | ConvertFrom-Json
  $headers = @($inspection.columns)
  Write-Host "Encabezados exactos del cierre pecuario:" -ForegroundColor Yellow
  $headers | ForEach-Object { Write-Host "  - $_" }
  $manifest = Get-Content -Raw $ManifestPath | ConvertFrom-Json
  $dictionarySha = [string]$manifest.dictionary.sha256
  $dictionaryPath = Join-Path (Split-Path $ManifestPath -Parent) ([string]$manifest.dictionary.path)
  if (-not $dictionarySha -or -not (Test-Path $dictionaryPath)) {
    throw "No existe el diccionario XLSX pecuario válido o falta su SHA-256."
  }
  try { Start-Process $dictionaryPath | Out-Null } catch { Write-Warning "No se pudo abrir automáticamente el XLSX pecuario." }

  $columns = [ordered]@{}
  $columns.referenceYear = Read-HeaderMapping "referenceYear" "año de referencia" $headers @("^(año|ano|anio|year)$","ejercicio|anio") -Required
  $columns.stateName = Read-HeaderMapping "stateName" "nombre del estado" $headers @("^estado$","entidad") -Required
  $columns.municipalityName = Read-HeaderMapping "municipalityName" "nombre del municipio" $headers @("^municipio$","nombre.*municipio") -Required
  $columns.commodityName = Read-HeaderMapping "commodityName" "especie/producto pecuario" $headers @("producto","especie","nombre.*producto") -Required
  $columns.productionKind = Read-HeaderMapping "productionKind" "clasificación por fila: livestock o animal_product (si existe)" $headers @("tipo.*produccion","tipo.*producto","clasificacion.*producto","clase.*producto")
  $columns.commodityCode = Read-HeaderMapping "commodityCode" "clave de especie/producto" $headers @("clave.*producto","cve.*producto","clave.*especie")
  $columns.varietyOrSpecies = Read-HeaderMapping "varietyOrSpecies" "especie (bovino, porcino, ave, etc.)" $headers @("especie","ganado","grupo.*producto")
  $columns.productionVolume = Read-HeaderMapping "productionVolume" "volumen anual de producción" $headers @("volumen.*produccion","produccion","producción")
  $columns.productionUnit = Read-HeaderMapping "productionUnit" "unidad del volumen" $headers @("unidad.*medida","unidad.*produccion","unidad")
  $columns.producerPriceMxn = Read-HeaderMapping "producerPriceMxn" "precio medio rural" $headers @("precio.*medio.*rural","^pmr$")
  $columns.productionValueMxn = Read-HeaderMapping "productionValueMxn" "valor de producción" $headers @("valor.*produccion","valor.*producción")
  $columns.headcount = Read-HeaderMapping "headcount" "inventario/existencias de animales (si existe)" $headers @("inventario","existencias","cabezas")
  $columns.slaughterCount = Read-HeaderMapping "slaughterCount" "animales sacrificados (si existe)" $headers @("sacrific","sacrificados")

  $defaultProductionKind = "livestock"
  if (-not $columns.productionKind) {
    $kindChoice = Read-Host "¿Todos los registros de este CSV son livestock o animal_product? Escribe exactamente uno (no mezcles categorías en un único mapeo)"
    if ($kindChoice -notin @("livestock","animal_product")) { throw "Clasificación pecuaria inválida; divide el archivo por categoría o mapea una columna de clasificación." }
    $defaultProductionKind = $kindChoice
  }
  $verification = Read-Host "Después de cotejar campos, clasificación y unidades con el diccionario pecuario oficial, escribe DICTIONARY-VERIFIED"
  $verified = $verification -ceq "DICTIONARY-VERIFIED"
  $mapping = [ordered]@{
    sourceCode = "SIAP_PECUARIO"
    datasetVersion = "SIAP Cierre pecuario municipal 2006-2025"
    sourceUrlTemplate = "https://nube.agricultura.gob.mx/index.php?ANIO={year}&view=E370DEBE-390827E8-72838350-94616860"
    sourceUrl = "https://nube.agricultura.gob.mx/datosAbiertos/Pecuario.php"
    geography = "municipal"
    productionKind = $defaultProductionKind
    dictionaryVerified = $verified
    dictionarySha256 = $dictionarySha
    dictionaryVerifiedAt = if ($verified) { (Get-Date).ToUniversalTime().ToString("o") } else { $null }
    dictionaryVerifiedBy = if ($verified) { [Environment]::UserName } else { $null }
    delimiter = "auto"
    decimalSeparator = "."
    thousandsSeparator = ","
    columns = $columns
    constants = @{ geographyLevel = "municipality"; productionKind = $defaultProductionKind }
  }
  [System.IO.File]::WriteAllText($TargetPath, ($mapping | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
  Write-Host "Mapeo pecuario guardado: $TargetPath" -ForegroundColor Green
  return $mapping
}

function New-PilotTemplates {
  $folder = Join-Path $RepoRoot "data/pilot-intake"
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  $templates = @{
    "producer-profile.csv" = "producer_name,legal_name,contact_name,email,phone,municipality,locality,verification_status,consent_to_share"
    "production-site.csv" = "producer_name,site_name,municipality,latitude,longitude,elevation_m,area_hectares,soil_type,water_source,irrigation_method"
    "field-season.csv" = "producer_name,site_name,season_code,crop,variety,cycle,production_system,area_hectares,irrigation_method,soil_type,planted_at,expected_harvest_start,expected_harvest_end"
    "harvest-outcome.csv" = "season_code,lot_code,harvested_at,gross_quantity,saleable_quantity,rejected_quantity,lost_quantity,unit,loss_cause,quality_grade,actual_price_mxn_per_unit,actual_buyer,delivery_date,evidence_reference"
    "buyer-requirement.csv" = "buyer_name,commodity,production_kind,quantity,unit,quality_specification,destination_municipality,destination_state,needed_from,needed_until,target_price_mxn,price_unit,verification_status"
    "field-observation.csv" = "season_code,observed_at,observation_type,rainfall_mm,min_temperature_c,max_temperature_c,soil_moisture_pct,irrigation_volume_m3,severity,affected_area_pct,notes,evidence_reference"
    "soil-profile.csv" = "boundary_id,sample_code,sampled_at,layer_top_cm,layer_bottom_cm,texture_class,sand_pct,silt_pct,clay_pct,bulk_density_g_cm3,field_capacity_v_v,wilting_point_v_v,saturated_hydraulic_conductivity_mm_day,organic_matter_pct,salinity_ec_ds_m,sampling_method,source_class,evidence_url"
    "livestock-batch.csv" = "producer_name,batch_code,species,breed,headcount,average_start_weight_kg,average_weight_date,feed_type,feed_quantity,feed_unit,water_source,health_event_date,health_event_type,mortality_count,final_weight_kg,slaughter_or_sale_date"
    "livestock-weight-observations.csv" = "production_lot_id,subject_type,animal_id,observed_at,weight_kg,measurement_method,source_class,evidence_url,notes"
    "livestock-feed-events.csv" = "production_lot_id,occurred_at,event_type,feed_name,feed_batch_number,quantity_kg,dry_matter_pct,crude_protein_pct,metabolizable_energy_mj_kg_dm,total_cost_mxn,source_class,evidence_url,notes"
    "livestock-census-observations.csv" = "production_lot_id,observed_at,head_count,deaths_since_previous,births_since_previous,entries_since_previous,exits_since_previous,source_class,evidence_url,notes"
  }
  foreach ($name in $templates.Keys) {
    $path = Join-Path $folder $name
    if (-not (Test-Path $path)) {
      [System.IO.File]::WriteAllText($path, $templates[$name] + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
    }
  }
  $prospects = @(
    'AgroProductores de Querétaro SPR DE CL,producer_organization,San Juan del Río,candidate_first_client,https://www.google.com/maps/search/?api=1&query=AgroProductores+de+Queretaro+SPR+DE+CL,unqualified,,,,,,verify_current_operation_and_products',
    'Asociación Ganadera Local de Ovinocultores de Querétaro,producer_association,Santiago de Querétaro,producer_channel,https://agloq.mx/,unqualified,,,,,,request_diagnostic_meeting_and_member_introduction',
    'GRAMOSA Agroalimentos,buyer_processor,Colón,buyer_hypothesis,https://gramosaagroalimentos.com/,unqualified,,,,,,verify_direct_procurement_and_specifications',
    'Los Fertres,buyer_processor,Querétaro,livestock_buyer_hypothesis,https://www.mexicanbeef.org/members/,unqualified,,,,,,verify_supplier_requirements_and_lot_traceability',
    'Grupo GANFER,protected_agriculture_producer,Querétaro,second_wave_account,https://www.google.com/maps/search/?api=1&query=Grupo+GANFER+Queretaro,unqualified,,,,,,verify_operating_site_and_regional_decision_maker'
  )
  $evidenceGuide = @"
# Captura de evidencia predictiva — NO usar datos inventados

## Límite de parcela
- Capturar un polígono GeoJSON EPSG:4326 del lote agrícola, no dibujar un rectángulo aproximado.
- Guardar coordenadas longitude/latitude, anillo cerrado y geometría real del predio. La API valida formato/rango; un administrador debe verificar la evidencia antes de habilitar extracción satelital.
- El área declarada y el área del polígono son dos campos diferentes. Registrar cómo se midió cada uno.

## Suelo
- Registrar cada muestra y profundidad por separado (por ejemplo, 0–30 cm y 30–60 cm).
- Campo, laboratorio y SoilGrids se identifican con source_class distinto; una estimación de SoilGrids nunca es un análisis de laboratorio.
- No completar capacidad de campo, punto de marchitez, densidad aparente o conductividad hidráulica sin medición/fuente.

## Cosecha
- Medir kg/t, cosecha bruta, comercializable, rechazada y perdida por lote; conservar fecha, método de pesaje, humedad/calidad y evidencia.
- Ausencia de registro no significa cero merma ni cero producción.

## Pecuario
- Pesar el mismo lote/animal con identificador estable y registrar fecha/método.
- Diferenciar alimento ofrecido, consumido y devuelto; conservar humedad/materia seca y evidencia del producto.
- Hacer censo físico de cabezas y registrar entradas, salidas, nacimientos y muertes en intervalos definidos.
- No calcular FCR sin consumo real de materia seca y ganancia de peso del mismo lote/periodo. No emitir diagnóstico o tratamiento veterinario.
"@
  $guidePath = Join-Path $folder "field-evidence-capture.md"
  if (-not (Test-Path $guidePath)) {
    [System.IO.File]::WriteAllText($guidePath, $evidenceGuide, [System.Text.UTF8Encoding]::new($false))
  }
  $prospectHeader = 'organization,segment,municipality,role_fit,source_url,qualification_status,confirmed_products,actual_volume,decision_maker,consent_to_contact,last_touch,next_action'
  $prospectPath = Join-Path $folder "prospect-pipeline.csv"
  if (-not (Test-Path $prospectPath)) {
    [System.IO.File]::WriteAllText($prospectPath, $prospectHeader + [Environment]::NewLine + ($prospects -join [Environment]::NewLine) + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
  }
  Write-Host "Plantillas de incorporación y pipeline inicial de prospectos creados en $folder (datos locales; no se suben a Git)." -ForegroundColor Green
}
function New-SiapMapping([string]$CsvPath, [string]$ManifestPath, [string]$TargetPath) {
  $inspectText = & node "scripts/inspect-dataset.mjs" $CsvPath
  if ($LASTEXITCODE -ne 0) { throw "No se pudo inspeccionar el CSV de SIAP." }
  $inspection = ($inspectText -join [Environment]::NewLine) | ConvertFrom-Json
  $headers = @($inspection.columns)
  Write-Host ""
  Write-Host "Encabezados exactos detectados en $CsvPath:" -ForegroundColor Yellow
  $headers | ForEach-Object { Write-Host "  - $_" }
  $manifest = Get-Content -Raw $ManifestPath | ConvertFrom-Json
  $dictionarySha = [string]$manifest.dictionary.sha256
  $dictionaryPath = Join-Path (Split-Path $ManifestPath -Parent) ([string]$manifest.dictionary.path)
  if (-not $dictionarySha -or -not (Test-Path $dictionaryPath)) {
    throw "No existe el diccionario XLSX válido o falta su SHA-256 en el manifiesto."
  }
  Write-Host ""
  Write-Host "Abriendo el diccionario oficial SIAP. Compara nombre, definición, tipo y unidad de cada columna." -ForegroundColor Yellow
  try { Start-Process $dictionaryPath | Out-Null } catch { Write-Warning "No se pudo abrir automáticamente el XLSX: $dictionaryPath" }
  Write-Host "No se marcará el diccionario como verificado automáticamente." -ForegroundColor Yellow

  $columns = [ordered]@{}
  $columns.referenceYear = Read-HeaderMapping "referenceYear" "año de referencia" $headers @("^(año|ano|anio|year)$","ejercicio|anio") -Required
  $columns.stateName = Read-HeaderMapping "stateName" "nombre del estado" $headers @("^estado$","entidad") -Required
  $columns.municipalityName = Read-HeaderMapping "municipalityName" "nombre del municipio" $headers @("^municipio$","nombre.*municipio") -Required
  $columns.commodityCode = Read-HeaderMapping "commodityCode" "clave oficial del cultivo" $headers @("clave.*cultivo","cve.*cultivo","cultivo.*clave") 
  $columns.commodityName = Read-HeaderMapping "commodityName" "nombre oficial del cultivo" $headers @("^cultivo$","nombre.*cultivo","producto") -Required
  $columns.varietyOrSpecies = Read-HeaderMapping "varietyOrSpecies" "variedad o especie" $headers @("variedad","especie","cultivar")
  $columns.cropCycle = Read-HeaderMapping "cropCycle" "ciclo agrícola PV/OI" $headers @("^ciclo$","ciclo.*agr")
  $columns.waterModality = Read-HeaderMapping "waterModality" "modalidad hídrica (temporal/riego)" $headers @("modalidad","temporal.*riego","riego")
  $columns.yieldValue = Read-HeaderMapping "yieldValue" "valor numérico de rendimiento" $headers @("rendimiento") -Required
  $columns.yieldUnit = Read-HeaderMapping "yieldUnit" "unidad del rendimiento (si viene en columna)" $headers @("unidad.*rendimiento","unidad.*medida")

  $optional = [ordered]@{
    stateCode = @("clave.*estado","cve_ent","cve.*entidad")
    municipalityCode = @("clave.*municipio","cve_mun","cve.*municipio")
    plantedAreaHa = @("superficie.*sembrada","sembrada")
    harvestedAreaHa = @("superficie.*cosechada","cosechada")
    damagedAreaHa = @("superficie.*siniestrada","siniestrada")
    productionVolume = @("^produccion$","producción","volumen.*produccion")
    productionUnit = @("unidad.*produccion","unidad.*medida")
    producerPriceMxn = @("precio.*medio.*rural","^pmr$")
    productionValueMxn = @("valor.*produccion")
    headcount = @("inventario.*ganadero")
    slaughterCount = @("sacrific")
  }
  foreach ($field in $optional.Keys) {
    $columns[$field] = Read-HeaderMapping $field "columna opcional; Enter para omitir" $headers $optional[$field]
  }

  $constants = [ordered]@{ geographyLevel = "municipality"; productionKind = "crop" }
  if (-not $columns.yieldUnit) {
    $unit = Read-Host "La unidad de rendimiento no viene en una columna. Escribe la unidad exacta del diccionario (por ejemplo t/ha) o deja vacío"
    if ($unit) { $constants.yieldUnit = $unit }
  }
  if (-not $columns.productionUnit) {
    $unit = Read-Host "Unidad exacta de producción según el diccionario (opcional; Enter para omitir)"
    if ($unit) { $constants.productionUnit = $unit }
  }
  $verification = Read-Host "Después de cotejar todos los encabezados y unidades con el XLSX, escribe DICTIONARY-VERIFIED para permitir importación"
  $verified = $verification -ceq "DICTIONARY-VERIFIED"
  $mapping = [ordered]@{
    sourceCode = "SIAP_AGRICULTURA"
    datasetVersion = "SIAP Cierre agrícola municipal 2003-2025"
    sourceUrlTemplate = "https://nube.agricultura.gob.mx/index.php?ANIO={year}&view=10AE434F-A2158368-A120BC5A-EDF4AFAA"
    sourceUrl = "https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php"
    geography = "municipal"
    productionKind = "crop"
    dictionaryVerified = $verified
    dictionarySha256 = $dictionarySha
    dictionaryVerifiedAt = if ($verified) { (Get-Date).ToUniversalTime().ToString("o") } else { $null }
    dictionaryVerifiedBy = if ($verified) { [Environment]::UserName } else { $null }
    delimiter = "auto"
    decimalSeparator = "."
    thousandsSeparator = ","
    columns = $columns
    constants = $constants
  }
  [System.IO.File]::WriteAllText($TargetPath, ($mapping | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
  Write-Host "Mapeo guardado: $TargetPath" -ForegroundColor Green
  if (-not $verified) {
    Write-Warning "No se verificó el diccionario. Se permitirá el dry-run, pero la importación real permanecerá bloqueada."
  }
  return $mapping
}
function Invoke-FirstWorkspaceBootstrap([string]$WorkerUrl) {
  Write-Step "Crear workspace propietario"
  Write-Host "Sólo ejecuta este paso cuando ya tengas los datos reales del primer cliente. El bootstrap es de una sola ejecución." -ForegroundColor Yellow
  $bootstrap = Read-Secret "Pega el secreto SAAS_BOOTSTRAP_SECRET recién mostrado por el instalador"
  if (-not $bootstrap) { throw "El secreto de bootstrap no fue proporcionado." }
  $tenantName = Read-Host "Nombre real de la empresa/organización"
  $tenantSlug = Read-Host "Identificador corto (3–48 caracteres: letras, números y guiones)"
  $displayName = Read-Host "Nombre del propietario"
  $email = Read-Host "Correo del propietario"
  $password = Read-Secret "Contraseña inicial del propietario"
  if (-not $tenantName -or -not $tenantSlug -or -not $displayName -or -not $email -or -not $password) {
    throw "Faltan datos requeridos del propietario; no se envió el bootstrap."
  }
  $body = @{
    bootstrapSecret = $bootstrap
    tenantName = $tenantName
    tenantSlug = $tenantSlug
    displayName = $displayName
    email = $email
    password = $password
  } | ConvertTo-Json -Compress
  $session = $null
  $result = Invoke-RestMethod -Uri "$WorkerUrl/api/v1/auth/bootstrap" -Method Post -ContentType "application/json" -Body $body -SessionVariable NodaltraSession
  if (-not $result.authenticated -or -not $result.tenant.id) {
    throw "El endpoint de bootstrap no confirmó la creación del workspace propietario."
  }
  $session = $NodaltraSession
  $catalogUrl = "$WorkerUrl/api/v1/predictive/municipalities"
  $catalog = Invoke-RestMethod -Uri $catalogUrl -Method Get -WebSession $session
  Write-Host "Workspace creado: $($result.tenant.name) · $($result.tenant.slug)" -ForegroundColor Green
  Write-Host ("Municipios disponibles en el motor: " + @($catalog.municipalities).Count)
  return @{ Session = $session; Tenant = $result.tenant }
}

function Invoke-BetaAssessment($Session, [string]$WorkerUrl) {
  Write-Step "Evaluación predictiva beta con datos SIAP importados"
  $municipality = Read-Host "Municipio de Querétaro para la evaluación beta (debe coincidir con el predio o zona)"
  $encoded = [Uri]::EscapeDataString($municipality)
  $catalog = Invoke-RestMethod -Uri "$WorkerUrl/api/v1/predictive/crop-catalog?municipality=$encoded" -Method Get -WebSession $Session
  $cohorts = @($catalog.cohorts)
  if ($cohorts.Count -eq 0) {
    Write-Warning "No hay cohortes SIAP compatibles. No se generará una estimación de rendimiento."
    return
  }
  for ($i = 0; $i -lt $cohorts.Count; $i++) {
    $item = $cohorts[$i]
    Write-Host ("[$i] " + $item.crop + " | clave " + $item.commodity_code + " | variedad " + $item.variety + " | ciclo " + $item.crop_cycle + " | " + $item.water_modality + " | años " + $item.annual_observations)
  }
  $choice = Read-Host "Selecciona el índice exacto de la cohorte que coincide con el cultivo del cliente"
  $index = 0
  if (-not [int]::TryParse($choice,[ref]$index) -or $index -lt 0 -or $index -ge $cohorts.Count) {
    Write-Warning "No se eligió una cohorte válida; la evaluación predictiva no se ejecutó."
    return
  }
  $cohort = $cohorts[$index]
  $payload = @{
    municipality = $municipality
    crop = $cohort.crop
    commodityCode = $cohort.commodity_code
    variety = $cohort.variety
    cropCycle = $cohort.crop_cycle
    waterModality = $cohort.water_modality
  } | ConvertTo-Json -Compress
  $assessment = Invoke-RestMethod -Uri "$WorkerUrl/api/v1/predictive/assess" -Method Post -ContentType "application/json" -Headers @{ Origin = $WorkerUrl } -Body $payload -WebSession $Session
  $yield = $assessment.model.yieldModel.result
  Write-Host ("Estado del modelo: " + $yield.status + " | releaseState: " + $yield.releaseState)
  if ($yield.prediction) {
    Write-Host ("Rendimiento esperado beta: " + $yield.prediction.expectedYieldKgHa + " kg/ha")
    Write-Host ("Modelo: " + $yield.selectedModelLabel + " | MAE: " + $yield.metrics.maeKgHa + " | R²: " + $yield.metrics.r2)
    Write-Host "No utilizar la salida como garantía ni prescripción parcelaria." -ForegroundColor Yellow
  } else {
    Write-Warning ($yield.reason ?? "El modelo no publicó una estimación.")
  }
}

try {
  Write-Step "NODALTRA Agro — ejecución completa hacia primer cliente"
  Assert-Command "git"
  Assert-Command "node"
  Assert-Command "npm"
  $nodeVersion = [version]((& node -p "process.versions.node").Trim())
  if ($nodeVersion.Major -lt 22) { throw "Node.js 22+ es obligatorio. Detectado: $nodeVersion" }
  if ($SiapFromYear -gt $SiapToYear) { throw "SiapFromYear no puede superar SiapToYear." }

  $branch = (& git branch --show-current).Trim()
  if ($branch -ne "feat/one-click-staging-installer") {
    throw "Ejecuta este orquestador en la rama feat/one-click-staging-installer. Rama actual: $branch"
  }
  $dirty = & git status --porcelain
  if ($dirty) {
    throw "El repositorio tiene cambios locales. No se sobreescribirán; guarda o aparta esos cambios antes de continuar."
  }
  Write-Host "Repositorio: $RepoRoot"
  Write-Host "Rama: $branch | Node: $nodeVersion"

  Write-Step "1/7 — Dependencias, seguridad, pruebas y build local"
  Invoke-External "npm.cmd" @("install")
  if (-not $SkipTests) {
    Invoke-External "npm.cmd" @("audit","--audit-level=high")
    Invoke-External "npm.cmd" @("run","check")
    Invoke-External "npm.cmd" @("test")
    if ($env:DATABASE_URL) {
      Invoke-External "npm.cmd" @("run","test:postgres")
    } else {
      Write-Host "Prueba PostgreSQL local omitida: GitHub CI ya ejecuta PostgreSQL/RLS real. No se inventará una DATABASE_URL." -ForegroundColor Yellow
    }
    Invoke-External "npm.cmd" @("run","build:worker")
  } else {
    Write-Warning "Se omitieron pruebas por -SkipTests."
  }

  $dataDir = Join-Path $RepoRoot $DataDirectory
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
  $manifestPath = Join-Path $dataDir "manifest.json"
  if (-not $SkipSiapDownload) {
    Write-Step "2/7 — Descargar históricos oficiales SIAP y diccionario"
    Invoke-External "node.exe" @(
      "scripts/download-siap-agricultural-history.mjs",
      "--from",$SiapFromYear.ToString(),
      "--to",$SiapToYear.ToString(),
      "--out-dir",$DataDirectory,
      "--concurrency","2"
    )
  } elseif (-not (Test-Path $manifestPath)) {
    throw "Se solicitó -SkipSiapDownload pero no existe $manifestPath."
  }

  $manifest = Get-Content -Raw $manifestPath | ConvertFrom-Json
  $available = @($manifest.annualFiles | Where-Object { $_.status -ne "failed" } | Sort-Object year)
  if ($available.Count -eq 0) { throw "SIAP no entregó ningún CSV anual utilizable." }
  $latest = $available[-1]
  $latestCsv = Join-Path $dataDir $latest.path
  if (-not (Test-Path $latestCsv)) { throw "No existe el CSV más reciente del manifiesto: $latestCsv" }
  $mappingFullPath = if ($MappingPath) { Join-Path $RepoRoot $MappingPath } else { Join-Path $dataDir "siap-agricola.mapping.json" }

  if (-not $SkipSiapImport) {
    Write-Step "3/7 — Mapear columnas y verificar diccionario oficial"
    if (-not (Test-Path $mappingFullPath)) {
      $null = New-SiapMapping -CsvPath $latestCsv -ManifestPath $manifestPath -TargetPath $mappingFullPath
    } else {
      Write-Host "Usando mapeo existente: $mappingFullPath" -ForegroundColor Yellow
    }
    $mapping = Get-Content -Raw $mappingFullPath | ConvertFrom-Json
    Write-Host "Diccionario verificado: $($mapping.dictionaryVerified) | SHA-256: $($mapping.dictionarySha256)"
    Write-Host "Cohorte predictiva requiere cultivo, código, variedad, ciclo, modalidad y unidad de rendimiento."
    Write-Step "4/7 — Dry-run de cada año (sin escribir en la base)"
    Invoke-External "node.exe" @(
      "scripts/import-siap-history.mjs",
      "--from",$SiapFromYear.ToString(),
      "--to",$SiapToYear.ToString(),
      "--dir",$DataDirectory,
      "--mapping",$mappingFullPath,
      "--dry-run"
    )
    if ($mapping.dictionaryVerified -ne $true) {
      Write-Warning "El diccionario no está verificado. No se realizará ninguna escritura."
    } else {
      $answer = Read-Host "Para escribir estadísticas públicas verificadas en nodaltra-staging, escribe IMPORTAR-SIAP"
      if ($answer -ceq "IMPORTAR-SIAP") {
        if (-not $env:SUPABASE_ACCESS_TOKEN) {
          $secureToken = Read-Host "Pega el PAT EXISTENTE de Supabase (Database Read/Write). No generes otro." -AsSecureString
          $env:SUPABASE_ACCESS_TOKEN = Convert-SecureStringToPlainText $secureToken
        }
        foreach ($yearFile in $available) {
          $year = [int]$yearFile.year
          if ($year -lt $SiapFromYear -or $year -gt $SiapToYear) { continue }
          $csv = Join-Path $dataDir $yearFile.path
          Write-Host "Importando SIAP $year — $($yearFile.path)"
          Invoke-External "node.exe" @(
            "scripts/import-siap-via-supabase-api.mjs",
            "--file",$csv,
            "--mapping",$mappingFullPath,
            "--manifest",$manifestPath,
            "--expected-year",$year.ToString(),
            "--project-ref","xsiwxnjrfnnlujgfctsn",
            "--write"
          )
        }
      } else {
        Write-Warning "Importación cancelada por el operador. El resto del flujo puede continuar."
      }
    }
  } else {
    Write-Warning "Se omitió la importación SIAP por -SkipSiapImport."
  }

  if ($IncludeLivestockData -and -not $SkipSiapImport) {
    Write-Step "Pecuario — descarga, diccionario y datos oficiales municipales"
    $livestockDir = Join-Path $RepoRoot "data/official/siap-pecuario-2006-2025"
    $livestockManifest = Join-Path $livestockDir "manifest.json"
    Invoke-External "node.exe" @(
      "scripts/download-siap-livestock-history.mjs",
      "--from","2006",
      "--to","2025",
      "--out-dir","data/official/siap-pecuario-2006-2025",
      "--concurrency","2"
    )
    $livestockData = Get-Content -Raw $livestockManifest | ConvertFrom-Json
    $livestockAvailable = @($livestockData.annualFiles | Where-Object { $_.status -ne "failed" } | Sort-Object year)
    if ($livestockAvailable.Count -eq 0) { throw "No se descargaron cierres pecuarios municipales válidos." }
    $livestockCsv = Join-Path $livestockDir $livestockAvailable[-1].path
    $livestockMappingPath = Join-Path $livestockDir "siap-pecuario.mapping.json"
    if (-not (Test-Path $livestockMappingPath)) {
      $null = New-SiapLivestockMapping -CsvPath $livestockCsv -ManifestPath $livestockManifest -TargetPath $livestockMappingPath
    }
    $livestockMapping = Get-Content -Raw $livestockMappingPath | ConvertFrom-Json
    foreach ($yearFile in $livestockAvailable) {
      $filePath = Join-Path $livestockDir $yearFile.path
      Write-Host "Dry-run pecuario SIAP $($yearFile.year)"
      Invoke-External "node.exe" @(
        "scripts/import-siap-via-supabase-api.mjs",
        "--file",$filePath,
        "--mapping",$livestockMappingPath,
        "--manifest",$livestockManifest,
        "--expected-year",([int]$yearFile.year).ToString(),
        "--project-ref","xsiwxnjrfnnlujgfctsn",
        "--dry-run"
      )
    }
    if ($livestockMapping.dictionaryVerified -eq $true) {
      $answer = Read-Host "Para escribir los cierres pecuarios públicos en nodaltra-staging, escribe IMPORTAR-SIAP-PECUARIO"
      if ($answer -ceq "IMPORTAR-SIAP-PECUARIO") {
        if (-not $env:SUPABASE_ACCESS_TOKEN) {
          $secureToken = Read-Host "Pega el PAT EXISTENTE de Supabase (Database Read/Write). No generes otro." -AsSecureString
          $env:SUPABASE_ACCESS_TOKEN = Convert-SecureStringToPlainText $secureToken
        }
        foreach ($yearFile in $livestockAvailable) {
          $filePath = Join-Path $livestockDir $yearFile.path
          Invoke-External "node.exe" @(
            "scripts/import-siap-via-supabase-api.mjs",
            "--file",$filePath,
            "--mapping",$livestockMappingPath,
            "--manifest",$livestockManifest,
            "--expected-year",([int]$yearFile.year).ToString(),
            "--project-ref","xsiwxnjrfnnlujgfctsn",
            "--write"
          )
        }
      } else {
        Write-Warning "Importación pecuaria cancelada por el operador."
      }
    } else {
      Write-Warning "El diccionario pecuario no se verificó; no se realizará importación real."
    }
    Write-Warning "Las estadísticas pecuarias municipales se muestran como contexto sectorial. No calibran ganancia de peso, conversión alimenticia, salud ni mortalidad de un hato individual."
  }

  if (-not $SkipPilotTemplates) {
    Write-Step "5/7 — Preparar paquete de incorporación del primer cliente"
    New-PilotTemplates
  }

  if (-not $SkipDeployment) {
    Write-Step "6/7 — Migrar evidencia predictiva con RLS, aprovisionar Hyperdrive y desplegar staging"
    if (-not $env:SUPABASE_ACCESS_TOKEN) {
      $secureToken = Read-Host "Pega el PAT EXISTENTE de Supabase (Database Read/Write). No generes otro." -AsSecureString
      $env:SUPABASE_ACCESS_TOKEN = Convert-SecureStringToPlainText $secureToken
    }
    Invoke-External "node.exe" @("scripts/provision-staging.mjs")
    $runtimePath = Join-Path $RepoRoot "data/official/nodaltra-staging-runtime.json"
    if (-not (Test-Path $runtimePath)) {
      throw "El instalador no generó el registro local de staging. Revisa su salida antes de continuar."
    }
    $runtime = Get-Content -Raw $runtimePath | ConvertFrom-Json
    $workerUrl = ([string]$runtime.workerUrl).TrimEnd("/")
    $health = Invoke-RestMethod -Uri "$workerUrl/api/health" -Method Get
    if ($health.status -ne "ok" -or -not $health.databaseConnected -or -not $health.saasConfigured) {
      throw "El health check remoto no confirmó PostgreSQL y SaaS."
    }
    Write-Host "Staging verificado: $workerUrl" -ForegroundColor Green
    Write-Host "La migración de límites de predio, suelo, Sentinel-2, pesos, alimento y censo fue aplicada y verificada antes del despliegue." -ForegroundColor Green
    Write-Host "PostgreSQL conectado: $($health.databaseConnected) | SaaS configurado: $($health.saasConfigured)"
  } else {
    Write-Warning "Se omitió el despliegue por -SkipDeployment."
    $runtimePath = Join-Path $RepoRoot "data/official/nodaltra-staging-runtime.json"
    if (Test-Path $runtimePath) {
      $runtime = Get-Content -Raw $runtimePath | ConvertFrom-Json
      $workerUrl = ([string]$runtime.workerUrl).TrimEnd("/")
    } else {
      $workerUrl = ""
    }
  }

  if ($BootstrapOwner) {
    if (-not $workerUrl) { $workerUrl = (Read-Host "URL HTTPS del Worker staging (workers.dev)").TrimEnd("/") }
    $bootstrapResult = Invoke-FirstWorkspaceBootstrap -WorkerUrl $workerUrl
    if (-not $SkipSiapImport) {
      Invoke-BetaAssessment -Session $bootstrapResult.Session -WorkerUrl $workerUrl
    }
  } else {
    Write-Host "No se creó workspace: usa -BootstrapOwner únicamente cuando tengas los datos reales del cliente." -ForegroundColor Yellow
  }

  Write-Step "7/7 — Resultado y próximos gates"
  Write-Host "Finalizado. El sistema sigue en STAGING; no se promovió a producción."
  Write-Host "Siguiente gate comercial: completar datos reales del productor, validar un requerimiento comprador y registrar una entrega/recepción."
  Write-Host "Los modelos de rendimiento permanecen BETA, con publicación bloqueada si no mejoran el baseline y superan la prueba temporal."
  Write-Host "No se habilitaron pagos bancarios, CFDI/Carta Porte ni integraciones oficiales no desplegadas."
}
catch {
  Write-Host ("ERROR: " + $_.Exception.Message) -ForegroundColor Red
  exit 1
}
finally {
  Remove-Item Env:SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
}
