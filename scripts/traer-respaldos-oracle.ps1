<#
041 §3.9 · Copia diaria de respaldos cifrados desde la VM de Oracle a la PC local.
Uso:
  powershell -NoProfile -File ./scripts/traer-respaldos-oracle.ps1 -HostIp <IP> -KeyPath <RUTA_LLAVE>
  powershell -NoProfile -File ./scripts/traer-respaldos-oracle.ps1 -HostIp <IP> -KeyPath <RUTA_LLAVE> -RegistrarTarea
#>
param(
  [Parameter(Mandatory = $true)][string]$HostIp,
  [Parameter(Mandatory = $true)][string]$KeyPath,
  [string]$User = "ubuntu",
  [string]$RemoteDir = "/opt/qatu/respaldos",
  [string]$LocalDir = "F:\PROYECTOS\AYP\.ayp-local\respaldos-oracle",
  [switch]$RegistrarTarea
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $KeyPath)) {
  throw "No se encontró la llave SSH en: $KeyPath"
}

if ($RegistrarTarea) {
  $scriptPath = (Resolve-Path $MyInvocation.MyCommand.Path).Path
  $args = "-NoProfile -WindowStyle Hidden -File `"$scriptPath`" -HostIp `"$HostIp`" -KeyPath `"$KeyPath`" -User `"$User`" -RemoteDir `"$RemoteDir`" -LocalDir `"$LocalDir`""
  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $args
  $trigger = New-ScheduledTaskTrigger -Daily -At 03:30AM
  Register-ScheduledTask -TaskName "QatuFood-TraerRespaldosOracle" -Action $action -Trigger $trigger -Description "Copia diaria de respaldos cifrados desde Oracle VM" -Force | Out-Null
  Write-Output "Tarea programada registrada: QatuFood-TraerRespaldosOracle (03:30 diario)."
  exit 0
}

New-Item -ItemType Directory -Path $LocalDir -Force | Out-Null

$remoto = "${User}@${HostIp}:${RemoteDir}/*"
& scp -i $KeyPath -o StrictHostKeyChecking=accept-new -o BatchMode=yes -r $remoto $LocalDir
if ($LASTEXITCODE -ne 0) {
  throw "Error al copiar respaldos por scp desde ${User}@${HostIp}:${RemoteDir}"
}

$archivos = Get-ChildItem -Path $LocalDir -Recurse -File | Where-Object { $_.Name -like "*.sha256" }
foreach ($shaFile in $archivos) {
  $contenido = (Get-Content -Raw -LiteralPath $shaFile.FullName).Trim()
  if ($contenido -match "^([0-9a-fA-F]{64})\s+(.+)$") {
    $esperado = $Matches[1].ToLowerInvariant()
    $destino = Join-Path $shaFile.DirectoryName $Matches[2].Trim()
    if (Test-Path -LiteralPath $destino) {
      $actual = (Get-FileHash -LiteralPath $destino -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($actual -ne $esperado) {
        throw "SHA-256 inválido en respaldo descargado: $destino"
      }
    }
  }
}

$total = (Get-ChildItem -Path $LocalDir -Recurse -File).Count
Write-Output "Respaldos sincronizados en $LocalDir ($total archivos)."
