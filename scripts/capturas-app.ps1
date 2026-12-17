<#
.SYNOPSIS
Capturas de la app Flutter en el emulador para el rediseño: inicio, carta, carrito y seguimiento.
.EXAMPLE
powershell -File scripts/capturas-app.ps1 -Destino .ayp-local/rediseno/antes
#>
param([Parameter(Mandatory)][string]$Destino, [string]$Paquete = 'pe.ayp.ayp_compras')
$ErrorActionPreference = 'Continue'
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
New-Item -ItemType Directory -Force $Destino | Out-Null

function Capturar([string]$nombre) {
    Start-Sleep -Milliseconds 1200
    & $adb shell screencap -p /sdcard/ayp-captura.png
    & $adb pull /sdcard/ayp-captura.png (Join-Path $Destino "$nombre.png") | Out-Null
    Write-Output "captura $nombre"
}
function Leer-Pantalla {
    & $adb shell rm -f /sdcard/ayp-ui.xml 2>$null
    & $adb shell uiautomator dump /sdcard/ayp-ui.xml 2>$null | Out-Null
    $local = Join-Path $env:TEMP 'ayp-ui.xml'
    & $adb pull /sdcard/ayp-ui.xml $local 2>$null | Out-Null
    if (-not (Test-Path $local)) { return [xml]'<hierarchy/>' }
    try { $x = [xml](Get-Content $local -Raw -Encoding utf8) } catch { $x = [xml]'<hierarchy/>' }
    Remove-Item $local -ErrorAction SilentlyContinue
    $x
}
# Toca el primer nodo cuyo texto o descripción coincide; espera hasta $segundos.
function Tocar([string]$patron, [int]$segundos = 20) {
    $limite = (Get-Date).AddSeconds($segundos)
    while ((Get-Date) -lt $limite) {
        $xml = Leer-Pantalla
        $nodo = $xml.SelectNodes('//node') | Where-Object { $_.'content-desc' -match $patron -or $_.text -match $patron -or $_.hint -match $patron } | Select-Object -First 1
        if ($nodo) {
            $m = [regex]::Matches($nodo.bounds, '\d+') | ForEach-Object { [int]$_.Value }
            & $adb shell input tap ([int](($m[0] + $m[2]) / 2)) ([int](($m[1] + $m[3]) / 2))
            return
        }
        & $adb shell input swipe 360 1000 360 520 350
        Start-Sleep -Milliseconds 600
    }
    throw "No apareció en pantalla: $patron"
}
function Esperar([string]$patron, [int]$segundos = 30) {
    $limite = (Get-Date).AddSeconds($segundos)
    while ((Get-Date) -lt $limite) {
        $xml = Leer-Pantalla
        if ($xml.SelectNodes('//node') | Where-Object { $_.'content-desc' -match $patron -or $_.text -match $patron -or $_.hint -match $patron }) { return }
        Start-Sleep -Milliseconds 800
    }
    throw "No apareció en pantalla: $patron"
}

& $adb reverse tcp:3000 tcp:3000 | Out-Null
& $adb shell am force-stop $Paquete
& $adb shell pm clear $Paquete | Out-Null
& $adb shell monkey -p $Paquete -c android.intent.category.LAUNCHER 1 | Out-Null
Esperar 'Restaurantes' 60
Capturar 'app-01-inicio'
Tocar 'Poller.a Prueba'
Esperar 'Combo familiar'
Capturar 'app-02-carta'
Tocar 'Agregar una unidad de Combo familiar'
Start-Sleep 2
Capturar 'app-03-carta-con-carrito'
Tocar '^Revisar carrito$'
Esperar '^Nombre$'
Capturar 'app-04-carrito'
Tocar '^Nombre$'; & $adb shell input text 'Cliente%sde%sensayo'
Tocar '^Contacto$'; & $adb shell input text '900000456'
& $adb shell input keyevent 4
Tocar '^Confirmar pedido$'
Esperar 'Actualizar estado'
Capturar 'app-05-seguimiento'




