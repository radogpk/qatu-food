<#
.SYNOPSIS
Abre el emulador Android local con la app Flutter de compradores conectada al servidor de demostración (127.0.0.1:3000).

.DESCRIPTION
1. Inicia PostgreSQL y la web local con scripts/servicio-local.ps1 (migraciones, seed ficticio y compilación si falta).
2. Arranca el emulador AypLocal guardado en .ayp-local/android-evaluacion y espera a que termine de iniciar.
3. Reenvía el puerto 3000 del teléfono emulado al equipo (adb reverse), de modo que la app usa 127.0.0.1:3000.
4. Abre la app: por defecto con `flutter run` (recarga en caliente; cierra con q). Con -SoloInstalar compila el APK
   de depuración, lo instala y lo abre sin dejar la consola ocupada.

Todo es local: no se publica nada ni se usan cuentas.

.EXAMPLE
powershell -ExecutionPolicy Bypass -File scripts/emulador.ps1
.EXAMPLE
powershell -ExecutionPolicy Bypass -File scripts/emulador.ps1 -SoloInstalar -RutaInicial /r/polleria
.EXAMPLE
powershell -ExecutionPolicy Bypass -File scripts/emulador.ps1 -Detener
#>
[CmdletBinding()]
param(
    [switch]$SoloInstalar,
    [switch]$SinVentana,
    [switch]$Detener,
    [string]$RutaInicial = '/',
    [string]$FlutterSdk = 'F:\herramientas\flutter'
)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$env:ANDROID_HOME = $sdk
$env:ANDROID_AVD_HOME = Join-Path $raiz '.ayp-local\android-evaluacion'
$adb = Join-Path $sdk 'platform-tools\adb.exe'
$emulador = Join-Path $sdk 'emulator\emulator.exe'
$flutter = Join-Path $FlutterSdk 'bin\flutter.bat'
foreach ($archivo in @($adb, $emulador, $flutter)) {
    if (-not (Test-Path -LiteralPath $archivo)) { throw "No se encontró $archivo. Revisa sdd/desarrollo-local.md (Flutter y Android)." }
}

function Get-Emulador {
    (& $adb devices) -split "`n" | Where-Object { $_ -match '^(emulator-\d+)\s+device' } | ForEach-Object { $Matches[1] } | Select-Object -First 1
}

if ($Detener) {
    $id = Get-Emulador
    if ($id) {
        & $adb -s $id reverse --remove tcp:3000 2>$null | Out-Null
        & $adb -s $id emu kill | Out-Null
        Write-Output "Emulador $id apagado."
    } else { Write-Output 'No hay un emulador encendido.' }
    return
}

# 1. Servidor local.
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $raiz 'scripts\servicio-local.ps1')
if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar la demostración local.' }

# 2. Emulador.
$id = Get-Emulador
if (-not $id) {
    # Arranque en frío y renderizado por software: con instantáneas guardadas la ventana podía quedar en negro.
    # Comprobado el 6 dic 2026 en Windows 11 con WHPX disponible (emulator -accel-check).
    $argumentos = @('-avd', 'AypLocal', '-no-snapshot-load', '-no-snapshot-save', '-no-boot-anim', '-gpu', 'swiftshader_indirect')
    if ($SinVentana) { $argumentos += '-no-window' }
    Start-Process -FilePath $emulador -ArgumentList $argumentos -WindowStyle Minimized `
        -RedirectStandardOutput (Join-Path $raiz '.ayp-local\android-evaluacion\arranque.log') `
        -RedirectStandardError (Join-Path $raiz '.ayp-local\android-evaluacion\error.log') | Out-Null
    Write-Output 'Arrancando el emulador AypLocal (la primera vez puede tardar unos minutos)…'
    for ($i = 0; $i -lt 180 -and -not $id; $i++) { Start-Sleep -Seconds 2; $id = Get-Emulador }
    if (-not $id) { throw 'El emulador no apareció en adb. Revisa .ayp-local/android-evaluacion/error.log.' }
}
for ($i = 0; $i -lt 180; $i++) {
    if ((& $adb -s $id shell getprop sys.boot_completed 2>$null) -match '1') { break }
    Start-Sleep -Seconds 2
}
& $adb -s $id shell input keyevent 82 | Out-Null   # desbloquear pantalla
& $adb -s $id reverse tcp:3000 tcp:3000 | Out-Null
Write-Output "Emulador $id listo. El teléfono usa http://127.0.0.1:3000 del equipo."

# 3. App Flutter.
Push-Location (Join-Path $raiz 'movil')
try {
    $definicion = "--dart-define=QATU_RUTA_INICIAL=$RutaInicial"
    if ($SoloInstalar) {
        & $flutter --suppress-analytics build apk --debug $definicion
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar el APK de depuración.' }
        & $adb -s $id install -r 'build\app\outputs\flutter-apk\app-debug.apk' | Out-Null
        & $adb -s $id shell monkey -p pe.ayp.ayp_compras -c android.intent.category.LAUNCHER 1 | Out-Null
        Write-Output 'App instalada y abierta en el emulador. Para apagarlo: scripts/emulador.ps1 -Detener'
    } else {
        Write-Output 'Abriendo la app con flutter run (r = recargar, q = salir)…'
        & $flutter --suppress-analytics run --debug -d $id $definicion
    }
} finally {
    Pop-Location
}
