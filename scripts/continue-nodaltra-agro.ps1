[CmdletBinding()]
param(
  [ValidateRange(2003,2025)][int]$SiapFromYear = 2003,
  [ValidateRange(2003,2025)][int]$SiapToYear = 2025,
  [string]$DataDirectory = "data/official/siap-agricola-2003-2025",
  [string]$MappingPath = "",
  [switch]$SkipTests,
  [switch]$RunLocalPostgresTests,
  [switch]$SkipSiapDownload,
  [switch]$SkipSiapImport,
  [switch]$IncludeLivestockData,
  [switch]$SkipDeployment,
  [switch]$BootstrapOwner,
  [switch]$CreatePilotFieldSeason,
  [switch]$CreatePilotLivestockLot,
  [switch]$ProcessSentinel2,
  [switch]$SkipPilotTemplates
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$InitialEnvironment = @{
  SUPABASE_ACCESS_TOKEN = $env:SUPABASE_ACCESS_TOKEN
  NODALTRA_SUPABASE_PROJECT_REF = $env:NODALTRA_SUPABASE_PROJECT_REF
  NODALTRA_TENANT_ID = $env:NODALTRA_TENANT_ID
  NODALTRA_FIELD_SEASON_ID = $env:NODALTRA_FIELD_SEASON_ID
}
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
    [pscustomobject]@{
      organization = "Hortigen Produce"
      segment = "protected_agriculture_producer"
      municipality = "Querétaro"
      role_fit = "candidate_first_customer_high_value"
      source_url = "https://hortigen.mx/nosotros/"
      public_phone = "+52 442 500 0200"
      public_email = ""
      source_basis = "48 productive ha of bell pepper; hydroponic greenhouses; seed-to-harvest, grading, packing and export chain publicly described."
      qualification_status = "unqualified"
      confirmed_products = ""
      actual_volume = ""
      decision_maker = ""
      consent_to_contact = ""
      last_touch = ""
      next_action = "Request production-operations discovery; map harvest grading, rejected loss, packing and delivery reconciliation."
    },
    [pscustomobject]@{
      organization = "Granja La Irreverencia"
      segment = "ovine_producer"
      municipality = "Cadereyta"
      role_fit = "candidate_first_customer_small_pilot"
      source_url = "https://agloq.mx/"
      public_phone = "+52 419 120 68 91"
      public_email = "cepi_ar@hotmail.com"
      source_basis = "Listed in AGLOQ producer directory with Black Belly, Charollais and Romanov breeds."
      qualification_status = "unqualified"
      confirmed_products = "Ovine; breeds listed by AGLOQ"
      actual_volume = ""
      decision_maker = ""
      consent_to_contact = ""
      last_touch = ""
      next_action = "Only via AGLOQ introduction/consent; ask whether one active flock/batch has repeatable weights, feed and census records."
    },
    [pscustomobject]@{
      organization = "Asociación Ganadera Local de Ovinocultores de Querétaro (AGLOQ)"
      segment = "producer_association"
      municipality = "Santiago de Querétaro"
      role_fit = "producer_channel"
      source_url = "https://agloq.mx/"
      public_phone = "+52 442 213 98 92"
      public_email = "contacto@agloq.mx"
      source_basis = "Official association site and member directory; sheep producers, services and monthly price-monitoring sections."
      qualification_status = "unqualified"
      confirmed_products = "Ovine members"
      actual_volume = ""
      decision_maker = ""
      consent_to_contact = ""
      last_touch = ""
      next_action = "Request a 20-minute diagnostic and an authorized introduction to one member producer."
    },
    [pscustomobject]@{
      organization = "GRAMOSA Agroalimentos"
      segment = "agroindustrial_buyer_processor"
      municipality = "Colón"
      role_fit = "buyer_and_sourcing_hypothesis"
      source_url = "https://gramosaagroalimentos.com/"
      public_phone = "+52 442 278 16 00"
      public_email = "contacto@gramosa.com"
      source_basis = "Official site describes trading of raw and semi-processed inputs, partnerships with national farmers and grain/sorghum catalog."
      qualification_status = "unqualified"
      confirmed_products = "Maize, sorghum, grains and feed-input products listed"
      actual_volume = ""
      decision_maker = ""
      consent_to_contact = ""
      last_touch = ""
      next_action = "Validate supplier onboarding, specifications, moisture/quality, minimum lots, delivery windows and procurement contact."
    },
    [pscustomobject]@{
      organization = "Los Fertres"
      segment = "bovine_buyer_processor"
      municipality = "Ezequiel Montes"
      role_fit = "livestock_buyer_and_traceability_hypothesis"
      source_url = "https://losfertres.com/procesos/"
      public_phone = "+52 833 217 8810"
      public_email = "info@losfertres.com"
      source_basis = "Official process page describes breeding, pasture, feedlot, processing and distribution; collaboration with cattle suppliers."
      qualification_status = "unqualified"
      confirmed_products = "Bovine chain"
      actual_volume = ""
      decision_maker = ""
      consent_to_contact = ""
      last_touch = ""
      next_action = "Validate live-animal supplier requirements, traceability, weights, health evidence and receiving criteria."
    },
    [pscustomobject]@{
      organization = "Grupo Agropecuario DAF"
      segment = "agri_livestock_integrator"
      municipality = "El Marqués"
      role_fit = "alternative_integrator_account"
      source_url = "https://grupoagropecuariodaf.com/"
      public_phone = ""
      public_email = "contacto@grupoagropecuariodaf.com"
      source_basis = "Official site lists agricultural/livestock production, processing, distribution and storage services."
      qualification_status = "unqualified"
      confirmed_products = "Agri/livestock services listed"
      actual_volume = ""
      decision_maker = ""
      consent_to_contact = ""
      last_touch = ""
      next_action = "Confirm active business lines, one current data/traceability problem and budget authority."
    }
  )
  $prospectHeader = 'organization,segment,municipality,role_fit,source_url,public_phone,public_email,source_basis,qualification_status,confirmed_products,actual_volume,decision_maker,consent_to_contact,last_touch,next_action'
  $prospectPath = Join-Path $folder "prospect-pipeline.csv"
  $prospectRows = [System.Collections.Generic.List[object]]::new()
  if (Test-Path $prospectPath) {
    foreach ($oldRow in @(Import-Csv -LiteralPath $prospectPath)) {
      $prospectRows.Add([pscustomobject]@{
        organization = [string]$oldRow.organization
        segment = [string]$oldRow.segment
        municipality = [string]$oldRow.municipality
        role_fit = [string]$oldRow.role_fit
        source_url = [string]$oldRow.source_url
        public_phone = [string]$oldRow.public_phone
        public_email = [string]$oldRow.public_email
        source_basis = [string]$oldRow.source_basis
        qualification_status = if ($oldRow.qualification_status) { [string]$oldRow.qualification_status } else { "unqualified" }
        confirmed_products = [string]$oldRow.confirmed_products
        actual_volume = [string]$oldRow.actual_volume
        decision_maker = [string]$oldRow.decision_maker
        consent_to_contact = [string]$oldRow.consent_to_contact
        last_touch = [string]$oldRow.last_touch
        next_action = [string]$oldRow.next_action
      })
    }
  }
  $knownProspects = @{}
  foreach ($existingProspect in $prospectRows) {
    $knownProspects[[string]$existingProspect.organization] = $true
  }
  foreach ($prospect in $prospects) {
    if (-not $knownProspects.ContainsKey([string]$prospect.organization)) {
      $prospectRows.Add($prospect)
      $knownProspects[[string]$prospect.organization] = $true
    }
  }
  $csvLines = @($prospectRows | ConvertTo-Csv -NoTypeInformation)
  $csvText = $csvLines -join [Environment]::NewLine
  if ($csvLines.Count -gt 0) { $csvText += [Environment]::NewLine }
  [System.IO.File]::WriteAllText($prospectPath,$csvText,[System.Text.UTF8Encoding]::new($false))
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
  Write-Host "Encabezados exactos detectados en ${CsvPath}:" -ForegroundColor Yellow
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
  $result = Invoke-RestMethod -Uri "$WorkerUrl/api/v1/auth/bootstrap" -Method Post -ContentType "application/json" -Headers @{ Origin = $WorkerUrl.TrimEnd("/") } -Body $body -SessionVariable NodaltraSession
  $body = $null
  $bootstrap = $null
  $password = $null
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

function Invoke-NodaltraSessionApi(
  [string]$WorkerUrl,
  $Session,
  [string]$Method,
  [string]$Path,
  $Body = $null
) {
  $uri = $WorkerUrl.TrimEnd("/") + $Path
  $parameters = @{
    Uri = $uri
    Method = $Method
    ErrorAction = "Stop"
    WebSession = $Session
  }
  if ($Method -in @("POST","PATCH","PUT","DELETE")) {
    $parameters.Headers = @{ Origin = $WorkerUrl.TrimEnd("/") }
    $parameters.ContentType = "application/json"
    if ($null -ne $Body) {
      $parameters.Body = $Body | ConvertTo-Json -Depth 15 -Compress
    }
  }
  return Invoke-RestMethod @parameters
}
function Invoke-CreateBuyerRequirement(
  [string]$WorkerUrl,
  $Session,
  [string]$DefaultCommodity,
  [string]$ProductionKind,
  [string]$DefaultMunicipality
) {
  Write-Step "Demanda B2B — sólo comprador real y autorizado"
  $choice = Read-Host "¿Hay un comprador real que haya confirmado este requerimiento y autorizó compartirlo? Escribe S para registrar o Enter para omitir"
  if ($choice -notin @("S","s","SI","Si","sí","Sí")) {
    Write-Host "No se creó demanda. Los prospectos no se consideran compradores ni pedidos." -ForegroundColor Yellow
    return $null
  }

  $legalName = Read-Host "Razón social/nombre legal del comprador"
  $displayName = Read-Host "Nombre visible del comprador"
  if (-not $legalName) { throw "La razón social del comprador es obligatoria." }
  if (-not $displayName) { $displayName = $legalName }
  $buyerType = Read-Host "Tipo: processor / wholesaler / retailer / distributor / exporter / institution / other [processor]"
  if (-not $buyerType) { $buyerType = "processor" }
  if ($buyerType -notin @("processor","wholesaler","retailer","distributor","exporter","institution","other")) { throw "buyerType inválido." }
  $buyerState = Read-Host "Estado del comprador/destino [Querétaro]"
  if (-not $buyerState) { $buyerState = "Querétaro" }
  $buyerMunicipality = Read-Host "Municipio del comprador/destino (Enter para usar $DefaultMunicipality)"
  if (-not $buyerMunicipality) { $buyerMunicipality = $DefaultMunicipality }
  $contactName = Read-Host "Contacto autorizado (opcional)"
  $email = Read-Host "Correo autorizado (opcional)"
  $phone = Read-Host "Teléfono autorizado (opcional)"
  $buyerResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $Session -Method "POST" -Path "/api/v1/buyers" -Body @{
    legalName = $legalName
    displayName = $displayName
    buyerType = $buyerType
    state = $buyerState
    municipality = $buyerMunicipality
    contactName = if ($contactName) { $contactName } else { $null }
    email = if ($email) { $email } else { $null }
    phone = if ($phone) { $phone } else { $null }
  }
  $buyerId = [string]$buyerResult.buyer.id
  if (-not $buyerId) { throw "NODALTRA no devolvió el ID del comprador." }

  $evidenceUrl = Read-Host "URL HTTPS de evidencia para verificar al comprador (Enter mantiene buyer unverified)"
  $verified = $false
  if ($evidenceUrl) {
    if ($evidenceUrl -notmatch "^https://") { throw "La evidencia de comprador debe ser una URL HTTPS." }
    $verifyChoice = Read-Host "Tras revisar la evidencia original y confirmar identidad, escribe VERIFICAR-COMPRADOR"
    if ($verifyChoice -ceq "VERIFICAR-COMPRADOR") {
      $verifiedResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $Session -Method "POST" -Path ("/api/v1/buyers/" + $buyerId + "/verify") -Body @{
        evidenceConfirmed = $true
        evidenceUrl = $evidenceUrl
      }
      $verified = ($verifiedResult.buyer.verification_status -eq "verified")
    }
  }
  if (-not $verified) {
    Write-Warning "El comprador quedó sin verificar. No se publicará ningún requerimiento."
  }

  $commodity = Read-Host "Producto/especie requerido [$DefaultCommodity]"
  if (-not $commodity) { $commodity = $DefaultCommodity }
  $quantity = Convert-UserNumber (Read-Host "Cantidad requerida confirmada por el comprador") "quantity" -Required
  if ($quantity -le 0) { throw "La cantidad requerida debe ser mayor que cero." }
  $unit = Read-Host "Unidad: kg / ton / piece / head / liter / box / crate / dozen / hive"
  if ($unit -notin @("kg","ton","piece","head","liter","box","crate","dozen","hive")) { throw "Unidad del requerimiento inválida." }
  $qualityInput = Read-Host "Calidad mínima 1–5 (opcional)"
  $minimumQuality = $null
  if ($qualityInput) {
    $qualityNumber = Convert-UserNumber $qualityInput "minimumQuality" -Required
    if ($qualityNumber -lt 1 -or $qualityNumber -gt 5 -or $qualityNumber -ne [math]::Truncate($qualityNumber)) { throw "minimumQuality debe ser entero de 1 a 5." }
    $minimumQuality = [int]$qualityNumber
  }
  $priceInput = Read-Host "Precio objetivo MXN/unidad confirmado (opcional)"
  $targetPrice = Convert-UserNumber $priceInput "targetPriceMxn"
  $neededFrom = Convert-UserDate (Read-Host "Fecha inicial requerida YYYY-MM-DD (opcional)") "neededFrom"
  $neededUntil = Convert-UserDate (Read-Host "Fecha final requerida YYYY-MM-DD (opcional)") "neededUntil"
  if ($neededFrom -and $neededUntil -and $neededUntil -lt $neededFrom) { throw "La fecha final del requerimiento es anterior a la inicial." }

  $requirementResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $Session -Method "POST" -Path "/api/v1/demand" -Body @{
    buyerId = $buyerId
    commodity = $commodity
    productionKind = $ProductionKind
    quantity = $quantity
    unit = $unit
    minimumQuality = $minimumQuality
    targetPriceMxn = $targetPrice
    neededFrom = $neededFrom
    neededUntil = $neededUntil
    destinationState = $buyerState
    destinationMunicipality = $buyerMunicipality
  }
  $requirementId = [string]$requirementResult.requirement.id
  if (-not $requirementId) { throw "NODALTRA no devolvió el ID del requerimiento comprador." }
  $published = $false
  if ($verified) {
    $publication = Read-Host "Para publicar este requerimiento verificado en la red B2B, escribe PUBLICAR-REQUERIMIENTO"
    if ($publication -ceq "PUBLICAR-REQUERIMIENTO") {
      $publishedResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $Session -Method "POST" -Path "/api/v1/marketplace/demands" -Body @{ requirementId = $requirementId }
      $published = ($publishedResult.demand.publication_status -eq "published")
    }
  }
  if ($published) {
    Write-Host "Demanda pública creada: $($publishedResult.demand.id). No equivale a orden ni compra confirmada." -ForegroundColor Green
  } else {
    Write-Host "Requerimiento guardado en el workspace, sin publicación pública." -ForegroundColor Yellow
  }
  return @{ BuyerId=$buyerId; RequirementId=$requirementId; Published=$published }
}

function Convert-UserNumber([string]$Value, [string]$Field, [switch]$Required) {
  if ([string]::IsNullOrWhiteSpace($Value)) {
    if ($Required) { throw "El campo $Field es obligatorio." }
    return $null
  }
  $parsed = 0.0
  $style = [Globalization.NumberStyles]::Float
  $culture = [Globalization.CultureInfo]::InvariantCulture
  if (-not [double]::TryParse($Value,$style,$culture,[ref]$parsed) -or [double]::IsNaN($parsed) -or [double]::IsInfinity($parsed)) {
    throw "$Field debe ser un número decimal válido usando punto decimal."
  }
  return $parsed
}
function Convert-UserDate([string]$Value, [string]$Field, [switch]$Required) {
  if ([string]::IsNullOrWhiteSpace($Value)) {
    if ($Required) { throw "$Field es obligatorio." }
    return $null
  }
  $parsed = [datetime]::MinValue
  $culture = [Globalization.CultureInfo]::InvariantCulture
  if (-not [datetime]::TryParseExact($Value,"yyyy-MM-dd",$culture,[Globalization.DateTimeStyles]::AssumeUniversal,[ref]$parsed)) {
    throw "$Field debe tener formato YYYY-MM-DD."
  }
  return $parsed.ToUniversalTime().ToString("yyyy-MM-dd")
}
function Invoke-VerifyProducer($BootstrapResult,[string]$WorkerUrl,[string]$ProducerId) {
  $choice = Read-Host "¿El productor proporcionó documentación/evidencia original autorizada para verificación? Escribe S para revisar o Enter para mantenerlo unverified"
  if ($choice -notin @("S","s","SI","Si","sí","Sí")) {
    Write-Warning "El productor permanece unverified. No podrá publicar ofertas en la red."
    return $false
  }
  $evidenceUrl = Read-Host "URL HTTPS de evidencia original (no compartas documentos sensibles en Git)"
  if ($evidenceUrl -notmatch "^https://") { throw "La evidencia del productor debe ser una URL HTTPS." }
  $confirmation = Read-Host "Después de revisar el documento original y la identidad del productor, escribe VERIFICAR-PRODUCTOR"
  if ($confirmation -cne "VERIFICAR-PRODUCTOR") {
    Write-Warning "El productor permanece unverified."
    return $false
  }
  $result = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path ("/api/v1/producers/" + $ProducerId + "/verify") -Body @{
    evidenceConfirmed = $true
    evidenceUrl = $evidenceUrl
  }
  if ($result.producer.verification_status -ne "verified") {
    throw "El Worker no confirmó la verificación del productor."
  }
  Write-Host "Productor verificado con evidencia y revisión humana." -ForegroundColor Green
  return $true
}
function Invoke-CreateAndPublishOffer(
  $BootstrapResult,
  [string]$WorkerUrl,
  [string]$LotId,
  [string]$Commodity,
  [string]$Unit,
  [double]$MaximumQuantity,
  [bool]$ProducerVerified
) {
  if (-not $ProducerVerified) {
    Write-Warning "No se creará oferta: el productor no está verificado."
    return $null
  }
  if ($MaximumQuantity -le 0) {
    Write-Host "No hay cantidad física disponible para ofertar." -ForegroundColor Yellow
    return $null
  }
  $choice = Read-Host "¿El cliente autoriza crear una oferta interna para $Commodity? Escribe S o Enter para omitir"
  if ($choice -notin @("S","s","SI","Si","sí","Sí")) { return $null }
  $quantity = Convert-UserNumber (Read-Host ("Cantidad de " + $Unit + " que el cliente autoriza ofertar; máximo " + $MaximumQuantity)) "offerQuantity" -Required
  if ($quantity -le 0 -or $quantity -gt $MaximumQuantity) { throw "La cantidad ofertada debe ser mayor que cero y no superar la existencia física disponible." }
  $price = Convert-UserNumber (Read-Host ("Precio MXN por " + $Unit + " confirmado por el productor")) "unitPriceMxn" -Required
  if ($price -le 0) { throw "El precio por unidad debe ser mayor que cero." }
  $qualityInput = Read-Host "Calidad mínima 1–5 (opcional)"
  $minimumQuality = $null
  if ($qualityInput) {
    $quality = Convert-UserNumber $qualityInput "minimumQuality" -Required
    if ($quality -lt 1 -or $quality -gt 5 -or $quality -ne [math]::Truncate($quality)) { throw "minimumQuality debe ser entero de 1 a 5." }
    $minimumQuality = [int]$quality
  }
  $availableFrom = Convert-UserDate (Read-Host "Fecha inicial de disponibilidad YYYY-MM-DD (opcional)") "availableFrom"
  $availableUntil = Convert-UserDate (Read-Host "Fecha final de disponibilidad YYYY-MM-DD (opcional)") "availableUntil"
  if ($availableFrom -and $availableUntil -and $availableUntil -lt $availableFrom) { throw "La oferta termina antes de empezar." }
  $terms = Read-Host "Condiciones comerciales/entrega autorizadas (opcional)"
  $offerResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/offers" -Body @{
    productionLotId = $LotId
    quantity = $quantity
    unitPriceMxn = $price
    minimumQuality = $minimumQuality
    availableFrom = $availableFrom
    availableUntil = $availableUntil
    deliveryTerms = if ($terms) { $terms } else { $null }
  }
  $offerId = [string]$offerResult.offer.id
  if (-not $offerId) { throw "NODALTRA no devolvió el ID de la oferta interna." }
  Write-Host "Oferta interna creada: $offerId. No es pública todavía." -ForegroundColor Green
  $publication = Read-Host "Para publicar esta cantidad/precio en la red B2B, escribe PUBLICAR-OFERTA-B2B"
  if ($publication -ceq "PUBLICAR-OFERTA-B2B") {
    $publicResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/marketplace/offers" -Body @{ offerId = $offerId }
    if ($publicResult.offer.publication_status -ne "published") { throw "El Worker no confirmó la publicación de la oferta." }
    Write-Host "Oferta B2B publicada: $($publicResult.offer.id). Se comparte sólo la proyección comercial autorizada." -ForegroundColor Green
  } else {
    Write-Host "La oferta permanece interna; no se divulgó en el marketplace." -ForegroundColor Yellow
  }
  return @{ OfferId=$offerId; Quantity=$quantity; Published=($publication -ceq "PUBLICAR-OFERTA-B2B") }
}
function Invoke-RegisterCropHarvestAndOffer(
  $BootstrapResult,
  [string]$WorkerUrl,
  [string]$LotId,
  [string]$SeasonId,
  [string]$Crop,
  [bool]$ProducerVerified
) {
  $choice = Read-Host "¿Existe cosecha REAL ya pesada para este lote? Si aún no se cosecha, deja vacío"
  if ($choice -notin @("S","s","SI","Si","sí","Sí")) {
    Write-Host "No se registró cosecha ni se creó inventario comercial ficticio." -ForegroundColor Yellow
    return
  }
  $gross = Convert-UserNumber (Read-Host "Cosecha bruta medida en kg") "grossQuantity" -Required
  $saleable = Convert-UserNumber (Read-Host "Cantidad comercializable medida en kg") "saleableQuantity" -Required
  $rejected = Convert-UserNumber (Read-Host "Cantidad rechazada en kg (0 si se verificó que no hubo)") "rejectedQuantity" -Required
  $lost = Convert-UserNumber (Read-Host "Cantidad perdida/mermada en kg (0 si se verificó que no hubo)") "lostQuantity" -Required
  if ($gross -le 0 -or $saleable -lt 0 -or $rejected -lt 0 -or $lost -lt 0) { throw "Las cantidades de cosecha no son válidas." }
  if ([math]::Abs(($saleable + $rejected + $lost) - $gross) -gt 0.001) {
    throw "Balance de cosecha inválido: comercializable + rechazado + perdido debe ser igual a bruto."
  }
  $evidenceUrl = Read-Host "URL HTTPS de evidencia del pesaje/nota/báscula (obligatoria)"
  if ($evidenceUrl -notmatch "^https://") { throw "La evidencia de cosecha debe ser una URL HTTPS." }
  $method = Read-Host "Método de pesaje/registro (ej. báscula, ticket o registro de empaque)"
  $harvestResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/harvest-events" -Body @{
    productionLotId = $LotId
    seasonId = $SeasonId
    grossQuantity = $gross
    saleableQuantity = $saleable
    rejectedQuantity = $rejected
    lostQuantity = $lost
    unit = "kg"
    harvestMethod = if ($method) { $method } else { $null }
    evidenceUrl = $evidenceUrl
    notes = "Cosecha medida y reconciliada durante la incorporación del piloto."
  }
  if (-not $harvestResult.harvest.id) { throw "La API no confirmó el evento de cosecha." }
  Write-Host "Cosecha registrada y conciliada; disponible comercial actualizada por el sistema." -ForegroundColor Green
  return Invoke-CreateAndPublishOffer -BootstrapResult $BootstrapResult -WorkerUrl $WorkerUrl -LotId $LotId -Commodity $Crop -Unit "kg" -MaximumQuantity $saleable -ProducerVerified $ProducerVerified
}

function Invoke-CreatePilotFieldSeason($BootstrapResult, [string]$WorkerUrl, [switch]$RunSentinel2) {
  Write-Step "Alta guiada del primer productor, predio, temporada y lote"
  Write-Host "Registra datos reales autorizados por el cliente. Los campos desconocidos se dejan vacíos; nunca inventes superficie, fechas o coordenadas." -ForegroundColor Yellow

  $producerLegalName = Read-Host "Razón social/nombre legal del productor"
  $producerDisplayName = Read-Host "Nombre operativo del productor"
  if (-not $producerLegalName) { throw "La razón social/nombre legal del productor es obligatorio." }
  if (-not $producerDisplayName) { $producerDisplayName = $producerLegalName }
  $producerType = Read-Host "Tipo de productor: agricultural / livestock / mixed [agricultural]"
  if (-not $producerType) { $producerType = "agricultural" }
  if ($producerType -notin @("agricultural","mixed")) { throw "Este flujo crea una temporada agrícola. Para un hato/lote pecuario usa -CreatePilotLivestockLot." }
  $municipality = Read-Host "Municipio real del predio en Querétaro"
  $locality = Read-Host "Localidad (opcional)"
  $producerEmail = Read-Host "Correo de contacto autorizado (opcional)"
  $producerPhone = Read-Host "Teléfono de contacto autorizado (opcional)"
  if (-not $municipality) { throw "El municipio del predio es obligatorio." }

  $producerBody = @{
    legalName = $producerLegalName
    displayName = $producerDisplayName
    producerType = $producerType
    state = "Querétaro"
    municipality = $municipality
    locality = if ($locality) { $locality } else { $null }
    email = if ($producerEmail) { $producerEmail } else { $null }
    phone = if ($producerPhone) { $producerPhone } else { $null }
    notes = "Alta inicial de piloto; pendiente de validación documental."
  }
  $producerResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/producers" -Body $producerBody
  $producerId = [string]$producerResponse.producer.id
  if (-not $producerId) { throw "NODALTRA no devolvió el ID del productor." }
  Write-Host "Productor creado: $producerId" -ForegroundColor Green
  $producerVerified = Invoke-VerifyProducer -BootstrapResult $BootstrapResult -WorkerUrl $WorkerUrl -ProducerId $producerId

  $siteName = Read-Host "Nombre identificador del predio/unidad de producción"
  if (-not $siteName) { throw "El nombre del predio es obligatorio." }
  $siteType = Read-Host "Tipo de sitio: field / greenhouse / ranch / barn / apiary / other [field]"
  if (-not $siteType) { $siteType = "field" }
  if ($siteType -notin @("field","greenhouse","ranch","barn","apiary","packing","cold_storage","warehouse","other")) { throw "siteType inválido." }
  $latitudeInput = Read-Host "Latitud GPS real del predio (opcional; decimal)"
  $longitudeInput = Read-Host "Longitud GPS real del predio (opcional; decimal)"
  $elevationInput = Read-Host "Altitud medida en metros sobre el nivel del mar (opcional)"
  $latitude = Convert-UserNumber $latitudeInput "latitude"
  $longitude = Convert-UserNumber $longitudeInput "longitude"
  $elevation = $null
  if ($elevationInput) {
    $elevationValue = Convert-UserNumber $elevationInput "elevationM" -Required
    if ($elevationValue -ne [math]::Truncate($elevationValue)) { throw "elevationM debe ser entero." }
    $elevation = [int]$elevationValue
  }
  if (($null -eq $latitude) -xor ($null -eq $longitude)) { throw "Captura latitud y longitud juntas o deja ambas vacías." }
  $siteBody = @{
    producerId = $producerId
    name = $siteName
    siteType = $siteType
    state = "Querétaro"
    municipality = $municipality
    locality = if ($locality) { $locality } else { $null }
    latitude = $latitude
    longitude = $longitude
    elevationM = $elevation
  }
  $siteResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/production-sites" -Body $siteBody
  $siteId = [string]$siteResponse.site.id
  if (-not $siteId) { throw "NODALTRA no devolvió el ID del predio." }
  Write-Host "Predio creado: $siteId" -ForegroundColor Green

  $crop = Read-Host "Cultivo/especie real de la temporada"
  if (-not $crop) { throw "Cultivo/especie es obligatorio." }
  $variety = Read-Host "Variedad/cultivar/raza (opcional)"
  $seasonCode = Read-Host "Código de temporada o ciclo (identificador interno)"
  if (-not $seasonCode) { $seasonCode = "PILOT-" + (Get-Date -Format "yyyyMMdd-HHmm") }
  $cycle = Read-Host "Ciclo: spring_summer / autumn_winter / perennial / protected (opcional)"
  if ($cycle -and $cycle -notin @("spring_summer","autumn_winter","perennial","protected")) { throw "Cycle inválido." }
  $productionSystem = Read-Host "Sistema: open_field / greenhouse / shade_house / hydroponic / orchard / other [open_field]"
  if (-not $productionSystem) { $productionSystem = "open_field" }
  $areaInput = Read-Host "Superficie REAL sembrada del lote en hectáreas"
  $area = Convert-UserNumber $areaInput "areaHectares" -Required
  if ($area -le 0) { throw "areaHectares debe ser mayor que cero." }
  $irrigation = Read-Host "Modalidad: rainfed / gravity / drip / sprinkler / micro_sprinkler / other (opcional)"
  if ($irrigation -and $irrigation -notin @("rainfed","gravity","drip","sprinkler","micro_sprinkler","other")) { throw "irrigationMethod inválido." }
  $soilType = Read-Host "Tipo de suelo observado o reportado (opcional)"
  $plantedAt = Convert-UserDate (Read-Host "Fecha REAL de siembra YYYY-MM-DD (obligatoria para Sentinel-2)") "plantedAt" -Required:$RunSentinel2
  $harvestStart = Convert-UserDate (Read-Host "Fecha prevista de inicio de cosecha YYYY-MM-DD (opcional)") "expectedHarvestStart"
  $harvestEnd = Convert-UserDate (Read-Host "Fecha prevista de fin de cosecha YYYY-MM-DD (opcional)") "expectedHarvestEnd"
  $status = Read-Host "Estado: planned / planted / growing / harvesting / closed / cancelled [growing]"
  if (-not $status) { $status = "growing" }
  if ($status -notin @("planned","planted","growing","harvesting","closed","cancelled")) { throw "Status de temporada inválido." }

  $seasonBody = @{
    producerId = $producerId
    siteId = $siteId
    seasonCode = $seasonCode
    crop = $crop
    variety = if ($variety) { $variety } else { $null }
    cycle = if ($cycle) { $cycle } else { $null }
    productionSystem = $productionSystem
    areaHectares = $area
    irrigationMethod = if ($irrigation) { $irrigation } else { $null }
    soilType = if ($soilType) { $soilType } else { $null }
    plantedAt = $plantedAt
    expectedHarvestStart = $harvestStart
    expectedHarvestEnd = $harvestEnd
    status = $status
  }
  $seasonResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/field-seasons" -Body $seasonBody
  $seasonId = [string]$seasonResponse.season.id
  if (-not $seasonId) { throw "NODALTRA no devolvió el ID de la temporada." }
  Write-Host "Temporada creada: $seasonId" -ForegroundColor Green

  $lotCode = Read-Host "Código del lote de producción (Enter para generar uno)"
  if (-not $lotCode) { $lotCode = $seasonCode + "-LOT-01" }
  $lotBody = @{
    producerId = $producerId
    siteId = $siteId
    lotCode = $lotCode
    productionKind = "crop"
    commodity = $crop
    varietyOrBreed = if ($variety) { $variety } else { $null }
    unit = "kg"
    plannedQuantity = $null
    actualQuantity = 0
    availableQuantity = 0
    reservedQuantity = 0
    notes = "Lote inicial de temporada; las cantidades reales se registran con cosecha verificada."
  }
  $lotResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/lots" -Body $lotBody
  $lotId = [string]$lotResponse.lot.id
  if (-not $lotId) { throw "NODALTRA no devolvió el ID del lote." }
  $null = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path ("/api/v1/lots/" + $lotId + "/production-update") -Body @{ actualQuantity = 0; availableQuantity = 0; status = "in_production" }
  Write-Host "Lote de producción creado: $lotId (sin rendimiento ni inventario inventados)." -ForegroundColor Green

  Write-Step "Geometría real del predio — registro y revisión"
  Write-Host "Usa un GeoJSON Polygon/MultiPolygon EPSG:4326 capturado con GPS o levantamiento real. No dibujes un rectángulo aproximado para llenar este paso." -ForegroundColor Yellow
  $geoJsonPath = Read-Host "Ruta al archivo GeoJSON real del polígono"
  if (-not (Test-Path $geoJsonPath -PathType Leaf)) { throw "No existe el archivo GeoJSON especificado." }
  $geoDocument = Get-Content -Raw $geoJsonPath | ConvertFrom-Json
  $geometry = if ($geoDocument.type -eq "Feature") { $geoDocument.geometry } else { $geoDocument }
  if (-not $geometry -or $geometry.type -notin @("Polygon","MultiPolygon")) { throw "El GeoJSON debe contener Polygon o MultiPolygon." }
  $boundaryAreaInput = Read-Host "Área real del polígono en hectáreas (según levantamiento/GPS)"
  $boundaryArea = Convert-UserNumber $boundaryAreaInput "boundaryAreaHectares" -Required
  if ($boundaryArea -le 0) { throw "El área del polígono debe ser mayor que cero." }
  $sourceReference = Read-Host "Fuente del levantamiento/archivo (referencia, folio o URL; opcional)"
  $boundaryBody = @{
    fieldSeasonId = $seasonId
    areaHectares = $boundaryArea
    geometryGeojson = $geometry
    sourceClass = "producer_geojson"
    sourceReference = if ($sourceReference) { $sourceReference } else { $null }
  }
  $boundaryResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/predictive/field-boundaries" -Body $boundaryBody
  $boundaryId = [string]$boundaryResponse.boundary.id
  if (-not $boundaryId) { throw "NODALTRA no devolvió el ID de la geometría." }
  Write-Host "Polígono guardado como PENDING: $boundaryId" -ForegroundColor Yellow
  Write-Host "Revisa el archivo original y confirma que corresponde al predio y superficie del cliente." -ForegroundColor Yellow
  $boundaryReview = Read-Host "Para verificar la geometría real como propietario, escribe VERIFICAR-POLIGONO"
  if ($boundaryReview -cne "VERIFICAR-POLIGONO") {
    throw "El polígono permanece pendiente de revisión. No se consultarán escenas satelitales."
  }
  $reviewBody = @{
    status = "verified"
    evidenceConfirmed = $true
    reviewNote = "El propietario confirmó el archivo y la evidencia original durante la incorporación del piloto."
  }
  $verifiedBoundary = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "PATCH" -Path ("/api/v1/predictive/field-boundaries/" + $boundaryId + "/review") -Body $reviewBody
  if ($verifiedBoundary.boundary.review_status -ne "verified") { throw "La API no confirmó la verificación del polígono." }
  Write-Host "Polígono verificado por el propietario. El satélite puede procesarse en modo dry-run." -ForegroundColor Green
  $soilCsvPath = Join-Path $RepoRoot "data/pilot-intake/soil-profile.csv"
  if (Test-Path $soilCsvPath) {
    $soilRows = @(Import-Csv -LiteralPath $soilCsvPath)
    foreach ($soilRow in $soilRows) {
      if ([string]::IsNullOrWhiteSpace($soilRow.sample_code)) { continue }
      $soilBody = @{
        boundaryId = $boundaryId
        sampleCode = $soilRow.sample_code
        sampledAt = $soilRow.sampled_at
        layerTopCm = Convert-UserNumber $soilRow.layer_top_cm "layer_top_cm" -Required
        layerBottomCm = Convert-UserNumber $soilRow.layer_bottom_cm "layer_bottom_cm" -Required
        samplingMethod = $soilRow.sampling_method
        sourceClass = $soilRow.source_class
      }
      foreach ($field in @("texture_class","evidence_url")) {
        if (-not [string]::IsNullOrWhiteSpace($soilRow.$field)) {
          $key = if ($field -eq "texture_class") { "textureClass" } else { "evidenceUrl" }
          $soilBody[$key] = $soilRow.$field
        }
      }
      $soilFields = @{
        sand_pct = "sandPct"; silt_pct = "siltPct"; clay_pct = "clayPct"
        bulk_density_g_cm3 = "bulkDensityGcm3"; field_capacity_v_v = "fieldCapacityVv"
        wilting_point_v_v = "wiltingPointVv"
        saturated_hydraulic_conductivity_mm_day = "saturatedHydraulicConductivityMmDay"
        organic_matter_pct = "organicMatterPct"; salinity_ec_ds_m = "salinityEcDsM"
      }
      foreach ($sourceField in $soilFields.Keys) {
        if (-not [string]::IsNullOrWhiteSpace([string]$soilRow.$sourceField)) {
          $soilBody[$soilFields[$sourceField]] = Convert-UserNumber $soilRow.$sourceField $sourceField -Required
        }
      }
      $soilResult = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/predictive/soil-profiles" -Body $soilBody
      Write-Host ("Suelo guardado: " + $soilResult.soilProfile.sample_code + " · " + $soilResult.soilProfile.layer_top_cm + "–" + $soilResult.soilProfile.layer_bottom_cm + " cm") -ForegroundColor Green
    }
  }


  if ($RunSentinel2) {
    Invoke-Sentinel2ParcelProcessing -Session $BootstrapResult.Session -WorkerUrl $WorkerUrl -SeasonId $seasonId
  }
  $null = Invoke-RegisterCropHarvestAndOffer -BootstrapResult $BootstrapResult -WorkerUrl $WorkerUrl -LotId $lotId -SeasonId $seasonId -Crop $crop -ProducerVerified $producerVerified
  $null = Invoke-CreateBuyerRequirement -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -DefaultCommodity $crop -ProductionKind "crop" -DefaultMunicipality $municipality
  return @{
    ProducerId = $producerId
    SiteId = $siteId
    SeasonId = $seasonId
    LotId = $lotId
    BoundaryId = $boundaryId
    Municipality = $municipality
    Crop = $crop
  }
}
function Invoke-CreatePilotLivestockLot($BootstrapResult, [string]$WorkerUrl) {
  Write-Step "Alta guiada de productor pecuario, rancho y lote animal"
  Write-Host "Se registrarán datos reales. No se calcula FCR ni crecimiento con una sola medición." -ForegroundColor Yellow
  $legalName = Read-Host "Razón social/nombre legal del productor pecuario"
  $displayName = Read-Host "Nombre operativo"
  if (-not $legalName) { throw "El productor necesita nombre legal." }
  if (-not $displayName) { $displayName = $legalName }
  $municipality = Read-Host "Municipio del rancho/unidad pecuaria en Querétaro"
  if (-not $municipality) { throw "El municipio es obligatorio." }
  $locality = Read-Host "Localidad (opcional)"
  $email = Read-Host "Correo autorizado de contacto (opcional)"
  $phone = Read-Host "Teléfono autorizado (opcional)"
  $producerResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/producers" -Body @{
    legalName = $legalName; displayName = $displayName; producerType = "livestock"
    state = "Querétaro"; municipality = $municipality
    locality = if ($locality) { $locality } else { $null }
    email = if ($email) { $email } else { $null }
    phone = if ($phone) { $phone } else { $null }
    notes = "Alta inicial de piloto pecuario; estado documental pendiente de verificación."
  }
  $producerId = [string]$producerResponse.producer.id
  if (-not $producerId) { throw "No se creó el productor pecuario." }
  $producerVerified = Invoke-VerifyProducer -BootstrapResult $BootstrapResult -WorkerUrl $WorkerUrl -ProducerId $producerId

  $siteName = Read-Host "Nombre del rancho/establo"
  if (-not $siteName) { throw "El nombre del rancho/establo es obligatorio." }
  $siteType = Read-Host "Tipo: ranch / barn / apiary [ranch]"
  if (-not $siteType) { $siteType = "ranch" }
  if ($siteType -notin @("ranch","barn","apiary")) { throw "Tipo de sitio pecuario inválido." }
  $latitude = Convert-UserNumber (Read-Host "Latitud GPS real (opcional)") "latitude"
  $longitude = Convert-UserNumber (Read-Host "Longitud GPS real (opcional)") "longitude"
  if (($null -eq $latitude) -xor ($null -eq $longitude)) { throw "Captura latitud y longitud juntas o deja ambas vacías." }
  $elevation = $null
  $elevationInput = Read-Host "Altitud medida en metros (opcional)"
  if ($elevationInput) {
    $value = Convert-UserNumber $elevationInput "elevationM" -Required
    if ($value -ne [math]::Truncate($value)) { throw "elevationM debe ser entero." }
    $elevation = [int]$value
  }
  $siteResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/production-sites" -Body @{
    producerId = $producerId; name = $siteName; siteType = $siteType
    state = "Querétaro"; municipality = $municipality
    locality = if ($locality) { $locality } else { $null }
    latitude = $latitude; longitude = $longitude; elevationM = $elevation
  }
  $siteId = [string]$siteResponse.site.id
  if (-not $siteId) { throw "No se creó el sitio pecuario." }

  $species = Read-Host "Especie: bovine / porcine / ovine / caprine / poultry / turkey / bee / other"
  if ($species -notin @("bovine","porcine","ovine","caprine","poultry","turkey","bee","other")) { throw "Especie no soportada." }
  $commodity = Read-Host "Nombre comercial de la especie/lote (ej. Bovino)"
  if (-not $commodity) { throw "commodity es obligatorio." }
  $breed = Read-Host "Raza o línea genética (opcional)"
  $batchCode = Read-Host "Código del lote (Enter para generar uno)"
  if (-not $batchCode) { $batchCode = "LIV-" + (Get-Date -Format "yyyyMMdd-HHmm") }
  $headCount = Convert-UserNumber (Read-Host "Número REAL de cabezas en conteo físico") "headCount" -Required
  if ($headCount -le 0 -or $headCount -ne [math]::Truncate($headCount)) { throw "headCount debe ser entero y mayor que cero." }
  $availableHeads = Convert-UserNumber (Read-Host "Cabezas confirmadas como disponibles para comercialización (Enter = 0; no asumir que todo el hato está disponible)") "availableHeads"
  if ($null -eq $availableHeads) { $availableHeads = 0 }
  if ($availableHeads -lt 0 -or $availableHeads -gt $headCount -or $availableHeads -ne [math]::Truncate($availableHeads)) { throw "La disponibilidad debe ser un entero entre 0 y el conteo físico." }
  $averageWeight = Convert-UserNumber (Read-Host "Peso promedio real del lote en kg (opcional; sólo si se pesó)") "averageLiveWeightKg"
  $lotResponse = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/lots" -Body @{
    producerId = $producerId; siteId = $siteId; lotCode = $batchCode
    productionKind = "livestock"; commodity = $commodity
    varietyOrBreed = if ($breed) { $breed } else { $null }
    unit = "head"; plannedQuantity = $null; actualQuantity = $headCount
    availableQuantity = $availableHeads; reservedQuantity = 0
    notes = "Cantidad basada en el conteo inicial informado; registrar movimientos antes de usar como disponibilidad comercial."
    species = $species; outputType = "live_animal"; animalCount = [int]$headCount
    averageLiveWeightKg = $averageWeight
  }
  $lotId = [string]$lotResponse.lot.id
  if (-not $lotId) { throw "No se creó el lote pecuario." }
  $null = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path ("/api/v1/lots/" + $lotId + "/production-update") -Body @{ actualQuantity = $headCount; availableQuantity = $availableHeads; status = "in_production" }
  $null = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/livestock/census-observations" -Body @{
    productionLotId = $lotId; headCount = [int]$headCount
    sourceClass = "physical_count"; notes = "Conteo físico inicial del piloto."
  }

  if ($null -ne $averageWeight -and $averageWeight -gt 0) {
    $method = Read-Host "Método de pesaje: platform_scale / portable_scale / certified_scale / tape_estimate / producer_record"
    if ($method -notin @("platform_scale","portable_scale","certified_scale","tape_estimate","producer_record")) { throw "Método de pesaje inválido." }
    $weightSource = switch ($method) { "producer_record" { "producer_report" } "tape_estimate" { "estimated" } default { "measured" } }
    $null = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/livestock/weight-observations" -Body @{
      productionLotId = $lotId; subjectType = "batch_average"
      weightKg = $averageWeight; measurementMethod = $method
      sourceClass = $weightSource; notes = "Peso promedio inicial real del lote."
    }
  }

  $feedName = Read-Host "Nombre de alimento realmente consumido (Enter para omitir)"
  if ($feedName) {
    $feedQty = Convert-UserNumber (Read-Host "Kg realmente consumidos en el evento/periodo que se documenta") "feedQuantityKg" -Required
    if ($feedQty -le 0) { throw "La cantidad de alimento debe ser mayor que cero." }
    $dryMatter = Convert-UserNumber (Read-Host "Materia seca % según análisis/etiqueta (opcional)") "dryMatterPct"
    $feedSource = Read-Host "Fuente: measured / feed_label / supplier_certificate / producer_report / estimated"
    if ($feedSource -notin @("measured","feed_label","supplier_certificate","producer_report","estimated")) { throw "Fuente de alimento inválida." }
    $feedBody = @{
      productionLotId = $lotId; eventType = "consumed"; feedName = $feedName
      quantityKg = $feedQty; sourceClass = $feedSource
      notes = "Evento de consumo; no se usa para FCR hasta contar con ventana y ganancia de peso correspondientes."
    }
    if ($null -ne $dryMatter) { $feedBody.dryMatterPct = $dryMatter }
    $null = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path "/api/v1/livestock/feed-events" -Body $feedBody
  }
  if ($producerVerified -and $availableHeads -gt 0) {
    $readyChoice = Read-Host "Sólo si este lote está revisado física/sanitaria/documentalmente y listo para venta, escribe CONFIRMAR-LOTE-LISTO"
    if ($readyChoice -ceq "CONFIRMAR-LOTE-LISTO") {
      $null = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -Method "POST" -Path ("/api/v1/lots/" + $lotId + "/production-update") -Body @{
        actualQuantity = $headCount; availableQuantity = $availableHeads; status = "ready"
      }
      $null = Invoke-CreateAndPublishOffer -BootstrapResult $BootstrapResult -WorkerUrl $WorkerUrl -LotId $lotId -Commodity $commodity -Unit "head" -MaximumQuantity $availableHeads -ProducerVerified $producerVerified
    } else {
      Write-Warning "El lote pecuario permanece in_production; no puede ofrecerse en el marketplace."
    }
  } elseif (-not $producerVerified) {
    Write-Warning "El productor permanece unverified; no puede publicar ofertas."
  }
  Write-Host "Lote pecuario creado: $lotId. Pesos, alimento y censo quedan como evidencia; crecimiento/FCR siguen sin calibrar." -ForegroundColor Green
  $null = Invoke-CreateBuyerRequirement -WorkerUrl $WorkerUrl -Session $BootstrapResult.Session -DefaultCommodity $commodity -ProductionKind "livestock" -DefaultMunicipality $municipality
  return @{ ProducerId=$producerId; SiteId=$siteId; LotId=$lotId; Municipality=$municipality; Species=$species; Crop=$null; SeasonId=$null }
}

function Invoke-Sentinel2ParcelProcessing($Session,[string]$WorkerUrl,[string]$SeasonId) {
  Write-Step "Sentinel-2 L2A — procesamiento autenticado por polígono"
  $encodedSeason = [Uri]::EscapeDataString($SeasonId)
  $evidence = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $Session -Method "GET" -Path ("/api/v1/predictive/field-evidence?seasonId=" + $encodedSeason)
  $verifiedBoundaries = @($evidence.boundaries | Where-Object { $_.review_status -eq "verified" })
  if ($verifiedBoundaries.Count -eq 0) {
    throw "La temporada no tiene un polígono verificado visible para este tenant."
  }
  if ($verifiedBoundaries.Count -gt 1) {
    for ($i = 0; $i -lt $verifiedBoundaries.Count; $i++) {
      Write-Host ("[$i] Boundary " + $verifiedBoundaries[$i].id + " · " + $verifiedBoundaries[$i].boundary_area_ha + " ha · " + $verifiedBoundaries[$i].created_at)
    }
    $choice = Read-Host "Selecciona el polígono verificado que corresponde al lote"
    $index = 0
    if (-not [int]::TryParse($choice,[ref]$index) -or $index -lt 0 -or $index -ge $verifiedBoundaries.Count) {
      throw "No se seleccionó un límite verificado válido."
    }
    $boundary = $verifiedBoundaries[$index]
  } else {
    $boundary = $verifiedBoundaries[0]
  }
  $folder = Join-Path $RepoRoot "data/pilot-intake"
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  $boundaryPath = Join-Path $folder ("sentinel2-boundary-" + $SeasonId + ".json")
  $outputPath = Join-Path $folder ("sentinel2-results-" + $SeasonId + ".json")
  $boundaryPackage = @{ boundary = $boundary; fieldSeason = $evidence.fieldSeason }
  [System.IO.File]::WriteAllText(
    $boundaryPath,
    ($boundaryPackage | ConvertTo-Json -Depth 30),
    [System.Text.UTF8Encoding]::new($false)
  )

  $dryOutput = & node.exe "scripts/ingest-sentinel2-field-evidence.mjs" --boundary-file $boundaryPath --output $outputPath --max-items 20 --max-cloud-pct 30 --min-valid-pixel-pct 50 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw ("Sentinel-2 dry-run falló. No se escribió la base. " + ($dryOutput | Out-String))
  }
  if (-not (Test-Path $outputPath -PathType Leaf)) {
    throw "El procesador Sentinel-2 no produjo el paquete JSON esperado."
  }
  try {
    $dry = ($dryOutput | Out-String) | ConvertFrom-Json
    $payload = Get-Content -Raw -LiteralPath $outputPath | ConvertFrom-Json
  } catch {
    throw ("La salida Sentinel-2 no pudo leerse como JSON: " + $_.Exception.Message)
  }
  Write-Host ("Escenas recibidas: " + $dry.scenesReturned + " | Procesadas: " + $dry.scenesProcessed + " | Escrituras DB: false")
  foreach ($item in @($dry.results)) {
    Write-Host ("  " + $item.status + " | " + $item.itemId + " | píxel válido " + $item.validPixelPct + "% | NDVI " + $item.ndviMean)
  }
  if ([int]$dry.scenesProcessed -le 0 -or @($payload.observations).Count -le 0) {
    Write-Warning "No hay escenas con cobertura suficiente. No se envía ninguna observación al Worker."
    return
  }
  Write-Host "El procesador sólo leyó COG públicos y escribió un paquete local. La base no ha cambiado." -ForegroundColor Yellow
  $confirmation = Read-Host "Para guardar los índices agregados mediante la sesión autenticada del tenant, escribe IMPORTAR-INDICES-SATELITALES"
  if ($confirmation -cne "IMPORTAR-INDICES-SATELITALES") {
    Write-Warning "Importación satelital cancelada. El dry-run no modificó la base."
    return
  }
  $saved = Invoke-NodaltraSessionApi -WorkerUrl $WorkerUrl -Session $Session -Method "POST" -Path "/api/v1/predictive/satellite-observations" -Body @{
    boundaryId = [string]$payload.boundaryId
    seasonId = [string]$payload.seasonId
    observations = @($payload.observations)
  }
  Write-Host ("Sentinel-2 guardado mediante Worker: " + $saved.inserted + " nuevas, " + $saved.duplicates + " duplicadas.") -ForegroundColor Green
  Write-Host "No se utilizó PAT privilegiado en el procesador satelital; los permisos provienen de la sesión y del tenant." -ForegroundColor Green
}

function Invoke-BetaAssessment($Session, [string]$WorkerUrl, [string]$FieldSeasonId = "", [string]$ExpectedCrop = "", [string]$ExpectedMunicipality = "") {
  Write-Step "Evaluación predictiva beta con datos SIAP importados"
  $municipality = if ($ExpectedMunicipality) { $ExpectedMunicipality } else { Read-Host "Municipio de Querétaro para la evaluación beta (debe coincidir con el predio o zona)" }
  $encoded = [Uri]::EscapeDataString($municipality)
  $catalog = Invoke-RestMethod -Uri "$WorkerUrl/api/v1/predictive/crop-catalog?municipality=$encoded" -Method Get -WebSession $Session
  $cohorts = @($catalog.cohorts)
  if ($ExpectedCrop) { $cohorts = @($cohorts | Where-Object { [string]$_.crop -eq $ExpectedCrop }) }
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
  }
  if ($FieldSeasonId) { $payload.fieldSeasonId = $FieldSeasonId }
  $payload = $payload | ConvertTo-Json -Compress
  $assessment = Invoke-RestMethod -Uri "$WorkerUrl/api/v1/predictive/assess" -Method Post -ContentType "application/json" -Headers @{ Origin = $WorkerUrl } -Body $payload -WebSession $Session
  $yield = $assessment.model.yieldModel.result
  Write-Host ("Estado del modelo: " + $yield.status + " | releaseState: " + $yield.releaseState)
  if ($yield.prediction) {
    Write-Host ("Rendimiento esperado beta: " + $yield.prediction.expectedYieldKgHa + " kg/ha")
    Write-Host ("Modelo: " + $yield.selectedModelLabel + " | MAE: " + $yield.metrics.maeKgHa + " | R²: " + $yield.metrics.r2)
    Write-Host "No utilizar la salida como garantía ni prescripción parcelaria." -ForegroundColor Yellow
  } else {
    if ($yield.reason) { Write-Warning $yield.reason } else { Write-Warning "El modelo no publicó una estimación." }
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
  if (($CreatePilotFieldSeason -or $CreatePilotLivestockLot) -and -not $BootstrapOwner) { throw "La configuración inicial del piloto requiere -BootstrapOwner." }
  if ($CreatePilotFieldSeason -and $CreatePilotLivestockLot) { throw "Selecciona flujo agrícola o pecuario, no ambos en el primer alta." }
  if ($ProcessSentinel2 -and -not $CreatePilotFieldSeason) { throw "-ProcessSentinel2 requiere -CreatePilotFieldSeason en esta ejecución." }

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
    if ($RunLocalPostgresTests) {
      $localDatabaseUrl = Read-Secret "DATABASE_URL de una base PostgreSQL LOCAL y desechable (localhost/127.0.0.1/::1); nunca uses producción/staging"
      $localUri = $null
      if (-not [Uri]::TryCreate($localDatabaseUrl,[UriKind]::Absolute,[ref]$localUri) -or $localUri.Scheme -notin @("postgres","postgresql") -or $localUri.Host -notin @("localhost","127.0.0.1","::1")) {
        throw "La integración PostgreSQL sólo puede ejecutarse contra una base local; el host proporcionado no está permitido."
      }
      $confirmLocalDb = Read-Host "Confirma que esta base es desechable y exclusiva para tests. Escribe RUN-ISOLATED-POSTGRES-TESTS"
      if ($confirmLocalDb -cne "RUN-ISOLATED-POSTGRES-TESTS") { throw "Pruebas PostgreSQL locales canceladas." }
      $previousDatabaseUrl = $env:DATABASE_URL
      $previousPgSsl = $env:PGSSL
      try {
        $env:DATABASE_URL = $localDatabaseUrl
        $env:PGSSL = "false"
        Invoke-External "npm.cmd" @("run","test:postgres")
      } finally {
        if ($null -eq $previousDatabaseUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue } else { $env:DATABASE_URL = $previousDatabaseUrl }
        if ($null -eq $previousPgSsl) { Remove-Item Env:PGSSL -ErrorAction SilentlyContinue } else { $env:PGSSL = $previousPgSsl }
      }
    } else {
      Write-Host "Prueba PostgreSQL local omitida: GitHub CI ejecuta migraciones idempotentes y RLS contra PostgreSQL 16 efímero. No se usará ninguna DATABASE_URL heredada." -ForegroundColor Yellow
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
    Write-Warning "Se omitió el despliegue por -SkipDeployment. No se rotarán secretos ni credenciales runtime."
    $runtimePath = Join-Path $RepoRoot "data/official/nodaltra-staging-runtime.json"
    if (Test-Path $runtimePath) {
      $runtime = Get-Content -Raw $runtimePath | ConvertFrom-Json
      $workerUrl = ([string]$runtime.workerUrl).TrimEnd("/")
    } else {
      $workerUrl = ""
    }
    if (-not $workerUrl -and $BootstrapOwner) {
      $workerUrl = (Read-Host "URL HTTPS del Worker staging ya instalado (workers.dev)").TrimEnd("/")
    }
    if ($workerUrl) {
      if ($workerUrl -notmatch "^https://[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$") {
        throw "La URL de staging debe ser un origen HTTPS workers.dev válido."
      }
      $health = Invoke-RestMethod -Uri "$workerUrl/api/health" -Method Get
      if ($health.status -ne "ok" -or -not $health.databaseConnected -or -not $health.saasConfigured) {
        throw "El staging existente no superó el health check; no se hará bootstrap ni alta de cliente."
      }
      Write-Host "Staging existente verificado, sin rotar credenciales: $workerUrl" -ForegroundColor Green
    } elseif ($BootstrapOwner) {
      throw "No se encontró URL de staging local ni se proporcionó una URL HTTPS."
    }
  }

  if ($BootstrapOwner) {
    if (-not $workerUrl) { throw "No hay una URL staging verificada para crear el workspace." }
    $bootstrapResult = Invoke-FirstWorkspaceBootstrap -WorkerUrl $workerUrl
    if ($CreatePilotFieldSeason) {
      $pilot = Invoke-CreatePilotFieldSeason -BootstrapResult $bootstrapResult -WorkerUrl $workerUrl -RunSentinel2:$ProcessSentinel2
      if (-not $SkipSiapImport) {
        Invoke-BetaAssessment -Session $bootstrapResult.Session -WorkerUrl $workerUrl -FieldSeasonId $pilot.SeasonId -ExpectedCrop $pilot.Crop -ExpectedMunicipality $pilot.Municipality
      }
      Write-Host ("Piloto agrícola creado: Producer " + $pilot.ProducerId + " · Site " + $pilot.SiteId + " · Season " + $pilot.SeasonId + " · Lot " + $pilot.LotId + " · Boundary " + $pilot.BoundaryId) -ForegroundColor Green
    } elseif ($CreatePilotLivestockLot) {
      $pilot = Invoke-CreatePilotLivestockLot -BootstrapResult $bootstrapResult -WorkerUrl $workerUrl
      Write-Host ("Piloto pecuario creado: Producer " + $pilot.ProducerId + " · Site " + $pilot.SiteId + " · Lot " + $pilot.LotId) -ForegroundColor Green
    } elseif (-not $SkipSiapImport) {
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
  foreach ($name in $InitialEnvironment.Keys) {
    $value = $InitialEnvironment[$name]
    if ($null -eq $value) {
      Remove-Item ("Env:" + $name) -ErrorAction SilentlyContinue
    } else {
      Set-Item ("Env:" + $name) $value
    }
  }
}
