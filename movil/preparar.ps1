param([string]$FlutterSdk)
$ErrorActionPreference = 'Stop'
$raiz = $PSScriptRoot
if (-not $FlutterSdk) { $FlutterSdk = $env:FLUTTER_ROOT }
if (-not $FlutterSdk) {
    $comando = Get-Command flutter -ErrorAction SilentlyContinue
    if ($comando) { $FlutterSdk = Split-Path (Split-Path $comando.Source -Parent) -Parent }
}
if (-not $FlutterSdk) { throw 'Falta el SDK local de Flutter. Indica su carpeta con -FlutterSdk.' }
$esWindows = [IO.Path]::DirectorySeparatorChar -eq '\'
$dart = Join-Path $FlutterSdk $(if ($esWindows) { 'bin/cache/dart-sdk/bin/dart.exe' } else { 'bin/cache/dart-sdk/bin/dart' })
$herramienta = Join-Path $FlutterSdk 'bin/cache/flutter_tools.snapshot'
foreach ($archivo in @($dart,$herramienta)) {
    if (-not (Test-Path -LiteralPath $archivo -PathType Leaf)) { throw "Falta un componente precargado del SDK local: $archivo" }
}
$pendientes = @('android','ios') | Where-Object { -not (Test-Path -LiteralPath (Join-Path $raiz $_)) }
if (-not $pendientes) { Write-Output 'Android e iOS ya tienen proyecto. Se conservan sus archivos.'; return }
$generados = Join-Path (Join-Path $raiz '.dart_tool') ('plantilla-' + [guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($generados) | Out-Null
$proyecto = Join-Path $generados 'qatu_food'
# Aislar este proceso. El SDK debe traer sus plantillas, artefactos y herramientas.
$variables = @{
    FLUTTER_ROOT=$FlutterSdk; FLUTTER_SUPPRESS_ANALYTICS='true'; CI='true';
    HTTP_PROXY='http://127.0.0.1:9'; HTTPS_PROXY='http://127.0.0.1:9'; ALL_PROXY='http://127.0.0.1:9';
    NO_PROXY='127.0.0.1,localhost,::1'
}
$originales = @{}
try {
    foreach ($nombre in $variables.Keys) {
        $originales[$nombre] = [Environment]::GetEnvironmentVariable($nombre)
        [Environment]::SetEnvironmentVariable($nombre,$variables[$nombre])
    }
    & $dart $herramienta --suppress-analytics create --no-pub '--platforms=android,ios' --org pe.qatu --project-name qatu_food $proyecto
    if ($LASTEXITCODE -ne 0) { throw 'El SDK no pudo generar la plantilla local. Revisa sus cachés.' }
} finally {
    foreach ($nombre in $originales.Keys) { [Environment]::SetEnvironmentVariable($nombre,$originales[$nombre]) }
}
if ('android' -in $pendientes) {
    $debug = Join-Path $proyecto 'android/app/src/debug'
    $xml = Join-Path $debug 'res/xml'
    [IO.Directory]::CreateDirectory($xml) | Out-Null
    Copy-Item -LiteralPath (Join-Path $raiz 'configuracion/AndroidManifest-debug.xml') -Destination (Join-Path $debug 'AndroidManifest.xml') -Force
    Copy-Item -LiteralPath (Join-Path $raiz 'configuracion/ayp_red_local.xml') -Destination (Join-Path $xml 'ayp_red_local.xml')
}
if ('ios' -in $pendientes) {
    $plistOriginal = Join-Path $proyecto 'ios/Runner/Info.plist'
    $plistDebug = Join-Path $proyecto 'ios/Runner/Info-Debug.plist'
    $contenido = [IO.File]::ReadAllText($plistOriginal)
    $extras = @'
<key>NSAppTransportSecurity</key><dict>
  <key>NSExceptionDomains</key><dict>
    <key>localhost</key><dict><key>NSExceptionAllowsInsecureHTTPLoads</key><true/></dict>
    <key>127.0.0.1</key><dict><key>NSExceptionAllowsInsecureHTTPLoads</key><true/></dict>
  </dict>
</dict>
<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLSchemes</key><array><string>ayp-local</string></array></dict></array>
<key>FlutterDeepLinkingEnabled</key><true/>
</dict>
'@
    # Solo el plist de Debug recibe el esquema de ensayo y la excepción loopback.
    $nuevoPlist = [regex]::Replace($contenido,'</dict>\s*</plist>\s*$',($extras + [Environment]::NewLine + '</plist>'))
    if ($nuevoPlist -eq $contenido) { throw 'Plantilla Info.plist inesperada.' }
    [IO.File]::WriteAllText($plistDebug,$nuevoPlist)
    $xcode = Join-Path $proyecto 'ios/Runner.xcodeproj/project.pbxproj'
    $original = [IO.File]::ReadAllText($xcode)
    $patron = '(?ms)^\t\t[A-Fa-f0-9]+ /\* Debug \*/ = \{(?:(?!^\t\t\};).)*^\t\t\};'
    $revisado = [regex]::Replace($original,$patron,{
        param($bloque)
        $bloque.Value.Replace('INFOPLIST_FILE = Runner/Info.plist;', 'INFOPLIST_FILE = Runner/Info-Debug.plist;')
    })
    if ($revisado -eq $original) { throw 'Comprueba la plantilla de Xcode: no se encontró el ajuste de Info.plist para Debug.' }
    [IO.File]::WriteAllText($xcode,$revisado)
}
foreach ($plataforma in $pendientes) {
    Copy-Item -LiteralPath (Join-Path $proyecto $plataforma) -Destination (Join-Path $raiz $plataforma) -Recurse
}
if (-not (Test-Path -LiteralPath (Join-Path $raiz '.metadata'))) {
    Copy-Item -LiteralPath (Join-Path $proyecto '.metadata') -Destination (Join-Path $raiz '.metadata')
}
Write-Output 'Plataformas locales preparadas. Las fuentes de lib/ y test/ se conservan.'
