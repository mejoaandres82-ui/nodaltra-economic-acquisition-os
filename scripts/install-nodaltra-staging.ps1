$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  throw 'Falta Node.js. Instala Node.js 22 o superior desde https://nodejs.org/ y vuelve a ejecutar este instalador.'
}
$major = [int](& node -p "Number(process.versions.node.split('.')[0])")
if ($major -lt 22) {
  throw "NODALTRA requiere Node.js 22 o superior. Detectado: $(& node --version)"
}

Write-Host ''
Write-Host 'NODALTRA Agro — instalador automático de staging' -ForegroundColor Cyan
Write-Host 'Los tokens se solicitan con entrada oculta. No los pegues en SQL ni en archivos.' -ForegroundColor Yellow
Write-Host ''
& node (Join-Path $PSScriptRoot 'provision-staging.mjs')
if ($LASTEXITCODE -ne 0) {
  throw 'La instalación se detuvo. No se declaró el despliegue como exitoso.'
}
