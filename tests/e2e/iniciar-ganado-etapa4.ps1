param([string]$Secretos = (Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets'), [switch]$ApiDocs, [ValidateSet(4,5,6)][int]$Etapa = 4, [switch]$IaLocal)

$ErrorActionPreference = 'Stop'
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$frontend = Join-Path $raiz 'frontend'
$backend = Join-Path $raiz 'backend/target/ganadoconecta-backend-0.1.0-SNAPSHOT.jar'
$vite = Join-Path $frontend 'node_modules/vite/bin/vite.js'
$puertoWeb = 15191 + 2 * ($Etapa - 4)
$puertoApi = 18096 + 2 * ($Etapa - 4)
$puertoPg = 15447 + ($Etapa - 4)
$puertoRedis = 16386 + ($Etapa - 4)
if ($IaLocal -and $Etapa -ne 6) { throw 'La IA de revisión corresponde a la Etapa 6' }
$origen = "https://127.0.0.1:$puertoWeb"
$pg = "gc-etapa$Etapa-pg"
$redis = "gc-etapa$Etapa-redis"
foreach ($archivo in @($backend, $vite, (Join-Path $frontend 'dist/index.html'),
    (Join-Path $Secretos 'jwt-public.pem'), (Join-Path $Secretos 'jwt-private.pem'),
    (Join-Path $Secretos 'vite-local.crt'), (Join-Path $Secretos 'vite-local.key'))) {
    if (!(Test-Path -LiteralPath $archivo -PathType Leaf)) { throw "Falta $archivo" }
}
foreach ($nombre in @($pg, $redis)) {
    $estado = docker inspect --format '{{.State.Health.Status}}' $nombre
    if ($LASTEXITCODE -ne 0 -or $estado -ne 'healthy') { throw "$nombre debe estar healthy" }
}
foreach ($puerto in @($puertoWeb, $puertoApi)) {
    if (Get-NetTCPConnection -State Listen -LocalPort $puerto -ErrorAction SilentlyContinue) {
        throw "El puerto de Etapa $Etapa $puerto está ocupado"
    }
}
$local = New-Item -ItemType Directory -Force -Path (Join-Path $raiz ".cache/etapa$Etapa-local")
$fotos = New-Item -ItemType Directory -Force -Path (Join-Path $local.FullName 'fotos')
$jarEnUso = Join-Path $local.FullName 'backend-revision.jar'
Copy-Item -LiteralPath $backend -Destination $jarEnUso
$clave = docker exec $pg printenv POSTGRES_PASSWORD
if ($LASTEXITCODE -ne 0 -or !$clave) { throw 'Falta la configuración de PostgreSQL aislado' }
$perfiles = if ($ApiDocs) { 'postgres,openapi' } else { 'postgres' }
$opciones = @{
    DB_HOST = '127.0.0.1'; POSTGRES_PORT = "$puertoPg"; POSTGRES_DB = "ganadoconecta_e2e_etapa$Etapa"
    POSTGRES_USER = "etapa$Etapa"; POSTGRES_PASSWORD = $clave.Trim()
    REDIS_HOST = '127.0.0.1'; REDIS_PORT = "$puertoRedis"; GANADOCONECTA_CACHE_CATALOGO = 'true'
    SPRING_PROFILES_ACTIVE = $perfiles; SPRING_CONFIG_IMPORT = "optional:file:./sin-entorno-etapa$Etapa.properties"
    SERVER_ADDRESS = '127.0.0.1'; SERVER_PORT = "$puertoApi"
    GANADOCONECTA_ORIGEN_PERMITIDO = $origen; GANADOCONECTA_IA_ACTIVA = 'false'
    GANADOCONECTA_CUENTAS_MODO = 'desactivado'; GANADOCONECTA_CUENTAS_GOOGLE_ACTIVO = 'false'
    GANADOCONECTA_REPORTES_PRUEBA_AUTENTICADA = 'false'
    GANADOCONECTA_FOTOS_DIRECTORIO = $fotos.FullName
    GANADOCONECTA_JWT_PUBLIC_KEY_PATH = (Join-Path $Secretos 'jwt-public.pem')
    GANADOCONECTA_JWT_PRIVATE_KEY_PATH = (Join-Path $Secretos 'jwt-private.pem')
    DEV_HTTPS_CERT_PATH = (Join-Path $Secretos 'vite-local.crt')
    DEV_HTTPS_KEY_PATH = (Join-Path $Secretos 'vite-local.key')
    API_PROXY_TARGET = "http://127.0.0.1:$puertoApi"
}
if ($IaLocal) {
    $opciones.GANADOCONECTA_IA_ACTIVA = 'true'
    $opciones.GANADOCONECTA_IA_PUERTO = '18101'
    $opciones.GANADOCONECTA_IA_SECRETO = [IO.File]::ReadAllText((Join-Path $local.FullName 'ia.env.local'))
}
$anteriores = @{}
try {
    foreach ($par in $opciones.GetEnumerator()) {
        $anteriores[$par.Key] = [Environment]::GetEnvironmentVariable($par.Key, 'Process')
        [Environment]::SetEnvironmentVariable($par.Key, $par.Value, 'Process')
    }
    $java = Start-Process java.exe -ArgumentList '-jar', ('"' + $jarEnUso + '"') -WorkingDirectory $raiz -PassThru `
        -WindowStyle Hidden -RedirectStandardOutput "$local/boot.log" -RedirectStandardError "$local/boot.err"
    foreach ($variable in @('POSTGRES_PASSWORD','GANADOCONECTA_JWT_PRIVATE_KEY_PATH','GANADOCONECTA_IA_SECRETO')) {
        [Environment]::SetEnvironmentVariable($variable, $null, 'Process')
    }
    $web = Start-Process node.exe -ArgumentList ('"' + $vite + '"'), 'preview', '--host', '127.0.0.1',
        '--port', $puertoWeb, '--strictPort' -WorkingDirectory $frontend -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput "$local/vite.log" -RedirectStandardError "$local/vite.err"
    Write-Output "Backend $($java.Id) y Vite $($web.Id). Aplicación $origen"
} finally {
    foreach ($par in $anteriores.GetEnumerator()) {
        [Environment]::SetEnvironmentVariable($par.Key, $par.Value, 'Process')
    }
}
