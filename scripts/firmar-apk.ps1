# 040 B4 · Compila y firma el APK de release sin guardar claves en el repositorio.
param(
  [Parameter(Mandatory = $true)]
  [string]$ApiUrl,
  [Parameter(Mandatory = $true)]
  [string]$KeystorePath,
  [string]$KeyAlias = "qatu",
  [SecureString]$StorePass,
  [SecureString]$KeyPass,
  [string]$SalidaApk = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $KeystorePath)) {
  throw "No existe el keystore en: $KeystorePath"
}

if (-not $StorePass) { $StorePass = Read-Host -Prompt "Clave del keystore (storePassword)" -AsSecureString }
if (-not $KeyPass) { $KeyPass = Read-Host -Prompt "Clave de la llave (keyPassword)" -AsSecureString }

function Desproteger([SecureString]$s) {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

$raiz = Split-Path -Parent $PSScriptRoot
$movilDir = Join-Path $raiz "movil"
$keyProps = Join-Path $movilDir "android\key.properties"
$absKeystore = (Resolve-Path -LiteralPath $KeystorePath).Path

$flutterCmd = Get-Command flutter -ErrorAction SilentlyContinue
$flutter = if ($flutterCmd) { $flutterCmd.Source } elseif (Test-Path "F:\herramientas\flutter\bin\flutter.bat") { "F:\herramientas\flutter\bin\flutter.bat" } else { throw "No se encontró flutter." }

try {
  $sp = Desproteger $StorePass
  $kp = Desproteger $KeyPass
  $contenido = @(
    "storePassword=$sp"
    "keyPassword=$kp"
    "keyAlias=$KeyAlias"
    "storeFile=$($absKeystore -replace '\\','/')"
  ) -join "`n"
  Set-Content -LiteralPath $keyProps -Value $contenido -Encoding ASCII -NoNewline

  Push-Location $movilDir
  try {
    & $flutter build apk --release --dart-define="QATU_API=$ApiUrl"
    if ($LASTEXITCODE -ne 0) { throw "flutter build apk --release falló con código $LASTEXITCODE." }
  } finally {
    Pop-Location
  }

  $apkGenerado = Join-Path $movilDir "build\app\outputs\flutter-apk\app-release.apk"
  if (-not (Test-Path -LiteralPath $apkGenerado)) {
    throw "No se encontró el APK generado en $apkGenerado"
  }

  if ($SalidaApk) {
    $dirSalida = Split-Path -Parent $SalidaApk
    if ($dirSalida -and -not (Test-Path -LiteralPath $dirSalida)) { New-Item -ItemType Directory -Path $dirSalida -Force | Out-Null }
    Copy-Item -LiteralPath $apkGenerado -Destination $SalidaApk -Force
    Write-Output "APK firmado listo en: $SalidaApk"
  } else {
    Write-Output "APK firmado listo en: $apkGenerado"
  }
} finally {
  if (Test-Path -LiteralPath $keyProps) {
    Remove-Item -LiteralPath $keyProps -Force
  }
}
