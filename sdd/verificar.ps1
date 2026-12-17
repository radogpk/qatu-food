<#
.SYNOPSIS
Verifica la trazabilidad documental de la función activa de Spec Kit.
.EXAMPLE
./sdd/verificar.ps1
.DESCRIPTION
Lee feature_directory de .specify/feature.json sin cambiar la selección.
Devuelve 0 si los documentos se enlazan correctamente y 1 si hay incidencias.
#>

[CmdletBinding()]
param([ValidatePattern('^[0-9]{3}-[a-z0-9-]+$')][string]$Entrega)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$archivoSeleccion = Join-Path $raiz '.specify/feature.json'
$prerrequisitos = Join-Path $raiz '.specify/scripts/powershell/check-prerequisites.ps1'

function Registrar-Identificador($definiciones, $id, $ubicacion) {
    if ($definiciones.Contains($id)) {
        $incidencias.Add("Identificador duplicado ${id}: $ubicacion y $($definiciones[$id]).")
    } else {
        $definiciones[$id] = $ubicacion
    }
}

try {
    if (-not (Test-Path -LiteralPath $archivoSeleccion -PathType Leaf)) {
        throw 'Falta .specify/feature.json. Selecciona primero la función activa.'
    }
    if (-not (Test-Path -LiteralPath $prerrequisitos -PathType Leaf)) {
        throw 'Falta el comprobador oficial de prerrequisitos de Spec Kit.'
    }

    $seleccion = Get-Content -LiteralPath $archivoSeleccion -Raw -Encoding UTF8 | ConvertFrom-Json
    $rutaSeleccionada = $seleccion.feature_directory
    if ($Entrega) { $rutaSeleccionada = Join-Path 'specs' $Entrega }
    if ($rutaSeleccionada -isnot [string] -or [string]::IsNullOrWhiteSpace($rutaSeleccionada)) {
        throw 'Define feature_directory en .specify/feature.json.'
    }
    if (-not [IO.Path]::IsPathRooted($rutaSeleccionada)) {
        $rutaSeleccionada = Join-Path $raiz $rutaSeleccionada
    }

    $nombreConsola = if ($PSVersionTable.PSEdition -eq 'Desktop') { 'powershell.exe' }
        elseif ($env:OS -eq 'Windows_NT') { 'pwsh.exe' }
        else { 'pwsh' }
    $consola = Join-Path $PSHOME $nombreConsola

    # Conservar la selección del archivo frente a posibles overrides de la sesión.
    $entornoOriginal = @{}
    foreach ($nombre in @('SPECIFY_INIT_DIR', 'SPECIFY_FEATURE_DIRECTORY', 'SPECIFY_FEATURE_NO_PERSIST')) {
        $entornoOriginal[$nombre] = [Environment]::GetEnvironmentVariable($nombre)
    }
    try {
        $env:SPECIFY_INIT_DIR = $raiz
        $env:SPECIFY_FEATURE_DIRECTORY = if ($Entrega) { $rutaSeleccionada } else { $null }
        $env:SPECIFY_FEATURE_NO_PERSIST = '1'
        $ErrorActionPreference = 'Continue'
        $PSNativeCommandUseErrorActionPreference = $false
        $salida = & $consola -NoProfile -NonInteractive -File $prerrequisitos -Json -RequireSpec -RequireTasks -IncludeTasks 2>&1
        $codigo = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = 'Stop'
        foreach ($nombre in $entornoOriginal.Keys) {
            [Environment]::SetEnvironmentVariable($nombre, $entornoOriginal[$nombre])
        }
    }

    if ($codigo -ne 0) {
        $faltantes = foreach ($nombre in @('spec.md', 'plan.md', 'tasks.md')) {
            $ruta = Join-Path $rutaSeleccionada $nombre
            if (-not (Test-Path -LiteralPath $ruta -PathType Leaf) -or (Get-Item -LiteralPath $ruta).Length -eq 0) {
                $nombre
            }
        }
        if ($faltantes) {
            throw "Spec Kit no confirmó los prerrequisitos. Documentos ausentes o vacíos en ${rutaSeleccionada}: $($faltantes -join ', ')."
        }
        throw "La comprobación oficial de Spec Kit terminó con código $codigo para $rutaSeleccionada."
    }

    $contexto = ($salida -join "`n") | ConvertFrom-Json
    $directorio = $contexto.FEATURE_DIR
    if (-not $directorio -or 'tasks.md' -notin $contexto.AVAILABLE_DOCS) {
        throw 'Spec Kit no devolvió el directorio activo y la lista de tareas esperados.'
    }
    $aceptacion = Join-Path $directorio 'aceptacion.md'
    if (-not (Test-Path -LiteralPath $aceptacion -PathType Leaf)) {
        throw "Falta el documento de escenarios de aceptación en $aceptacion."
    }

    $incidencias = [System.Collections.Generic.List[string]]::new()
    $requisitos = [ordered]@{}
    $escenarios = [ordered]@{}
    $tareas = [ordered]@{}
    $referencias = [System.Collections.Generic.List[object]]::new()
    $requisitosEnEscenarios = [System.Collections.Generic.HashSet[string]]::new()
    $idsEnTareas = [System.Collections.Generic.HashSet[string]]::new()
    $patronRequisito = '^\s*(?:\|\s*|[-+*]\s+|\d+[.)]\s+|#{1,6}\s+)?[*_`]*(FR-[0-9]+)[*_`]*\s*(?=\||[:–—-])'
    $patronEscenario = '^\s*(#{1,6})\s+[*_`]*(AC-[0-9]+)[*_`]*(?=$|[^\w-])'
    $patronTarea = '^\s*[-+*]\s+\[[ xX]\]\s+(T[0-9]+)(?=\s|$)'
    $patronReferencia = '(?<![\w-])(?:(?:FR|AC)-[0-9]+|T[0-9]+)(?![\w-])'

    foreach ($nombre in @('spec.md', 'aceptacion.md', 'tasks.md')) {
        $numeroLinea = 0
        $nivelEscenario = 0
        foreach ($linea in Get-Content -LiteralPath (Join-Path $directorio $nombre) -Encoding UTF8) {
            $numeroLinea++
            $ubicacion = "${nombre}:$numeroLinea"
            $esTarea = $false

            if ($nombre -eq 'spec.md' -and $linea -cmatch $patronRequisito) {
                Registrar-Identificador $requisitos $Matches[1] $ubicacion
            } elseif ($nombre -eq 'aceptacion.md' -and $linea -cmatch $patronEscenario) {
                Registrar-Identificador $escenarios $Matches[2] $ubicacion
                $nivelEscenario = $Matches[1].Length
            } elseif ($nombre -eq 'aceptacion.md' -and $linea -match '^\s*(#{1,6})\s+' -and $Matches[1].Length -le $nivelEscenario) {
                $nivelEscenario = 0
            } elseif ($nombre -eq 'tasks.md' -and $linea -cmatch $patronTarea) {
                Registrar-Identificador $tareas $Matches[1] $ubicacion
                $esTarea = $true
            }

            foreach ($coincidencia in [regex]::Matches($linea, $patronReferencia)) {
                $id = $coincidencia.Value
                $referencias.Add(@{ Id = $id; Ubicacion = $ubicacion })
                if ($nivelEscenario -gt 0 -and $id.StartsWith('FR-')) {
                    $null = $requisitosEnEscenarios.Add($id)
                }
                if ($esTarea) {
                    $null = $idsEnTareas.Add($id)
                }
            }
        }
    }

    foreach ($grupo in @(
        @{ Prefijo = 'FR-'; Definiciones = $requisitos; Archivo = 'spec.md' },
        @{ Prefijo = 'AC-'; Definiciones = $escenarios; Archivo = 'aceptacion.md' },
        @{ Prefijo = 'T'; Definiciones = $tareas; Archivo = 'tasks.md' }
    )) {
        if ($grupo.Definiciones.Count -eq 0) {
            $incidencias.Add("No se encontraron identificadores $($grupo.Prefijo) definidos en $($grupo.Archivo).")
        }
        foreach ($referencia in $referencias) {
            if ($referencia.Id.StartsWith($grupo.Prefijo) -and -not $grupo.Definiciones.Contains($referencia.Id)) {
                $incidencias.Add("$($referencia.Ubicacion) hace referencia a $($referencia.Id), sin definición en $($grupo.Archivo).")
            }
        }
    }

    foreach ($id in $requisitos.Keys) {
        if (-not $requisitosEnEscenarios.Contains($id)) {
            $incidencias.Add("$id no figura dentro de un escenario de aceptacion.md.")
        }
    }
    foreach ($id in @($requisitos.Keys) + @($escenarios.Keys)) {
        if (-not $idsEnTareas.Contains($id)) {
            $incidencias.Add("$id no figura en una tarea con identificador T en tasks.md.")
        }
    }

    if ($incidencias.Count -gt 0) {
        [Console]::Error.WriteLine("Se encontraron incidencias de trazabilidad en $directorio")
        foreach ($incidencia in $incidencias) {
            [Console]::Error.WriteLine("- $incidencia")
        }
        exit 1
    }

    Write-Output "Trazabilidad documental válida para $directorio"
    Write-Output "$($requisitos.Count) requisitos, $($escenarios.Count) escenarios y $($tareas.Count) tareas. Este comando comprueba la documentación. Consultar los resultados del producto en el acta de la entrega."
    exit 0
} catch {
    [Console]::Error.WriteLine("No se pudo verificar la documentación: $($_.Exception.Message)")
    exit 1
}
