<#
.SYNOPSIS
Inicia o detiene la instalación de demostración de AYP en este equipo Windows.
#>
[CmdletBinding(DefaultParameterSetName='Iniciar')]
param(
    [Parameter(ParameterSetName='Iniciar')][switch]$Recompilar,
    [Parameter(ParameterSetName='Iniciar')][switch]$RedLocal,
    [Parameter(ParameterSetName='Detener')][switch]$Detener
)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$datos = Join-Path $raiz '.ayp-local/pgdata'
$archivoPid = Join-Path $raiz '.ayp-local/demo.pid'
$next = [IO.Path]::GetFullPath((Join-Path $raiz 'node_modules/next/dist/bin/next'))
$base = 'http://127.0.0.1:3000'
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:COREPACK_ENABLE_NETWORK = '0'

Push-Location $raiz
try {
    if (-not (Test-Path '.env.local') -or -not (Test-Path (Join-Path $datos 'PG_VERSION'))) {
        throw 'Prepara primero el clúster y .env.local con sdd/desarrollo-local.md.'
    }
    $puertoPg = node --env-file=.env.local --input-type=module -e "import {localConnection} from './scripts/db.mjs';console.log(localConnection().port || 5432)"
    if ($LASTEXITCODE -ne 0 -or $puertoPg -notmatch '^\d+$') { throw 'Revisa la conexión local en .env.local.' }
    $proceso = $null
    if (Test-Path -LiteralPath $archivoPid) {
        $idAnterior = (Get-Content -LiteralPath $archivoPid -Raw).Trim()
        if ($idAnterior -match '^\d+$') {
            $candidato = Get-CimInstance Win32_Process -Filter "ProcessId = $idAnterior"
            if ($candidato -and $candidato.Name -eq 'node.exe' -and $candidato.CommandLine.Contains($next)) {
                $proceso = Get-Process -Id $idAnterior -ErrorAction SilentlyContinue
            }
        }
    }
    if ($proceso -and ($Detener -or $Recompilar)) {
        Stop-Process -Id $proceso.Id -ErrorAction Stop
        $proceso.WaitForExit()
        [IO.File]::Delete($archivoPid)
        $proceso = $null
    }
    & pg_ctl -D $datos status *> $null
    $pgActivo = $LASTEXITCODE -eq 0
    if ($Detener) {
        if ($pgActivo) {
            & pg_ctl -D $datos -m fast -w stop
            if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL no confirmó la detención.' }
        }
        Write-Output 'Ensayo local detenido. Los datos están guardados.'
        return
    }
    if (-not $proceso -and (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) {
        throw 'El puerto 3000 ya está ocupado por otro proceso. Revisa qué aplicación lo utiliza.'
    }
    if (-not $pgActivo) {
        & pg_ctl -D $datos -l (Join-Path $raiz '.ayp-local/postgres.log') -o "-h 127.0.0.1 -p $puertoPg" -w start
        if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL no inició.' }
    }
    if (-not $proceso) {
        & node --env-file=.env.local scripts/db.mjs migrate
        if ($LASTEXITCODE -ne 0) { throw 'No se completaron las migraciones.' }
        & node --env-file=.env.local scripts/db.mjs seed
        if ($LASTEXITCODE -ne 0) { throw 'No se publicaron los comercios de ensayo.' }
        if ($Recompilar -or -not (Test-Path '.next/BUILD_ID')) {
            & pnpm run build
            if ($LASTEXITCODE -ne 0) { throw 'La compilación requiere atención.' }
        }
        $hostEscucha = if ($RedLocal) { '0.0.0.0' } else { '127.0.0.1' }
        $proceso = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @(('"' + $next + '"'),'start','--hostname',$hostEscucha,'--port','3000') -WorkingDirectory $raiz -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $raiz '.ayp-local/demo.out.log') -RedirectStandardError (Join-Path $raiz '.ayp-local/demo.err.log')
        Set-Content -LiteralPath $archivoPid -Value $proceso.Id
    }
    for ($i = 0; $i -lt 50; $i++) {
        if ($proceso.HasExited) { throw 'La aplicación terminó. Consulta .ayp-local/demo.err.log.' }
        try { $salud = Invoke-RestMethod "$base/api/v1/salud" -TimeoutSec 2 } catch { $salud = $null }
        if ($salud.estado -eq 'disponible') {
            Write-Output "Aplicación local disponible en $base"
            if ($RedLocal) { & node (Join-Path $raiz 'scripts/acceso-telefono.mjs') }
            return
        }
        Start-Sleep -Milliseconds 300
    }
    throw 'La aplicación todavía no confirmó su conexión con PostgreSQL. Consulta .ayp-local/demo.err.log.'
} finally {
    Pop-Location
}
