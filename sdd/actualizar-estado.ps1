<#
.SYNOPSIS
Actualiza el cuadro de tareas del estado del proyecto o comprueba su vigencia.
#>
[CmdletBinding(DefaultParameterSetName = 'Actualizar')]
param(
    [Parameter(ParameterSetName = 'Comprobar')][switch]$Comprobar,
    [Parameter(ParameterSetName = 'Actualizar')][switch]$GuardarCorte
)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$rutaEstado = Join-Path $raiz 'ESTADO_DEL_PROYECTO.md'
$texto = [IO.File]::ReadAllText($rutaEstado)
$salto = if ($texto.Contains("`r`n")) { "`r`n" } else { "`n" }
$inicio = '<!-- sdd:progreso-inicio -->'
$fin = '<!-- sdd:progreso-fin -->'
$patronBloque = '(?ms)^' + [regex]::Escape($inicio) + '\r?\n.*?^' + [regex]::Escape($fin) + '(?=\r?$)'
if ([regex]::Matches($texto, [regex]::Escape($inicio)).Count -ne 1 -or
    [regex]::Matches($texto, [regex]::Escape($fin)).Count -ne 1 -or
    -not [regex]::IsMatch($texto, $patronBloque)) {
    throw 'Se necesita un único bloque de progreso delimitado en ESTADO_DEL_PROYECTO.md.'
}

$lineas = @($inicio, '| Entrega | Tareas completadas | IDs completados | Primera abierta |',
    '| --- | --- | --- | --- |')
$entregas = Get-ChildItem -LiteralPath (Join-Path $raiz 'specs') -Directory |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'spec.md') -PathType Leaf } |
    Sort-Object Name
foreach ($entrega in $entregas) {
    $carpeta = $entrega.Name
    $tareas = Join-Path $entrega.FullName 'tasks.md'
    if (-not (Test-Path -LiteralPath $tareas -PathType Leaf)) {
        $lineas += "| [$carpeta](specs/$carpeta/spec.md) | En especificación | — | Preparar tareas |"
        continue
    }
    $casillas = [regex]::Matches([IO.File]::ReadAllText($tareas),
        '(?m)^[ \t]*[-+*][ \t]+\[([ xX])\][ \t]+(T[0-9]+)(?=[ \t]|\r?$)')
    if ($casillas.Count -eq 0) { throw "No se encontraron tareas con identificador en $tareas." }
    $ids = @($casillas | ForEach-Object { $_.Groups[2].Value })
    if (@($ids | Sort-Object -Unique).Count -ne $ids.Count) { throw "Hay identificadores repetidos en $tareas." }
    $cerradas = @($casillas | Where-Object { $_.Groups[1].Value -ieq 'x' } |
        ForEach-Object { $_.Groups[2].Value })
    $siguiente = $casillas | Where-Object { $_.Groups[1].Value -eq ' ' } | Select-Object -First 1
    $primera = if ($siguiente) { $siguiente.Groups[2].Value } else { 'Todas cerradas' }
    $lista = if ($cerradas.Count) { $cerradas -join ', ' } else { '—' }
    $lineas += "| [$carpeta](specs/$carpeta/tasks.md) | $($cerradas.Count) de $($casillas.Count) | $lista | $primera |"
}
$bloque = ($lineas + $fin) -join $salto
$coincidencia = [regex]::Match($texto, $patronBloque)
$nuevoTexto = $texto.Remove($coincidencia.Index, $coincidencia.Length).Insert($coincidencia.Index, $bloque)
if ($nuevoTexto -ceq $texto) {
    Write-Output 'El cuadro de tareas está al día.'
} else {
    if ($Comprobar) {
        [Console]::Error.WriteLine('El cuadro está desactualizado. Ejecuta sdd/actualizar-estado.ps1 para recalcularlo.')
        exit 1
    }
    # Preparar el archivo completo antes de sustituir el original. La bitácora es manual.
    $temporal = Join-Path $raiz ([IO.Path]::GetRandomFileName())
    try {
        [IO.File]::WriteAllText($temporal, $nuevoTexto, [Text.UTF8Encoding]::new($false))
        if ([IO.File]::ReadAllText($rutaEstado) -cne $texto) {
            throw 'El estado cambió durante el cálculo. Vuelve a ejecutar para conservar la edición.'
        }
        [IO.File]::Replace($temporal, $rutaEstado, [System.Management.Automation.Language.NullString]::Value)
    } finally {
        if ([IO.File]::Exists($temporal)) { [IO.File]::Delete($temporal) }
    }
    Write-Output 'Estado actualizado a partir de las tareas locales.'
}
if ($GuardarCorte) {
    $historial = Join-Path $PSScriptRoot 'historial'
    [IO.Directory]::CreateDirectory($historial) | Out-Null
    $id = (Get-FileHash -LiteralPath $rutaEstado -Algorithm SHA256).Hash.Substring(0, 16).ToLowerInvariant()
    $nombre = 'estado-{0}-{1}.txt' -f (Get-Date -Format 'yyyy-MM-dd'), $id
    $copia = Join-Path $historial $nombre
    if (-not [IO.File]::Exists($copia)) { [IO.File]::Copy($rutaEstado, $copia) }
    Write-Output "Corte local disponible en sdd/historial/$nombre"
}
