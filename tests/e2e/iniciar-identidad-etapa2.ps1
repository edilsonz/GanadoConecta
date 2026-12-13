[CmdletBinding()]
param(
    [string]$Secretos = (Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets'),
    [string]$GoogleClientId = '',
    [string]$ArchivoDestinatarios = '',
    [switch]$Reiniciar,
    [switch]$Pruebas
)

$ErrorActionPreference = 'Stop'
if ($GoogleClientId -and $GoogleClientId -cnotmatch '^[A-Za-z0-9_-]{8,180}\.apps\.googleusercontent\.com$') {
    throw 'El Client ID de Google no tiene el formato de un cliente web'
}
$googleActivo = ([bool]$GoogleClientId).ToString().ToLowerInvariant()
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$base = if ($Pruebas) { 'ganadoconecta_etapa2_pruebas' } else { 'ganadoconecta_etapa2' }
$puertoBackend = if ($Pruebas) { 18093 } else { 18091 }
$puertoFrontend = if ($Pruebas) { 15188 } else { 15185 }
$origen = "https://127.0.0.1:$puertoFrontend"
$backend = Join-Path $raiz 'backend/target/ganadoconecta-backend-0.1.0-SNAPSHOT.jar'
$frontend = Join-Path $raiz 'frontend'
$viteJs = Join-Path $frontend 'node_modules/vite/bin/vite.js'
foreach ($archivo in @($backend, (Join-Path $frontend 'dist/index.html'),
        (Join-Path $Secretos 'jwt-public.pem'), (Join-Path $Secretos 'jwt-private.pem'),
        (Join-Path $Secretos 'vite-local.crt'), (Join-Path $Secretos 'vite-local.key'))) {
    if (!(Test-Path -LiteralPath $archivo -PathType Leaf)) { throw "Falta el artefacto local $archivo" }
}
foreach ($nombre in @('gc-etapa2-pg', 'gc-etapa2-mailpit')) {
    $estado = docker inspect --format '{{.State.Health.Status}}' $nombre
    if ($LASTEXITCODE -ne 0 -or $estado -ne 'healthy') { throw "$nombre no está healthy" }
}
$inspeccion = docker container inspect gc-etapa2-mailpit
if ($LASTEXITCODE -ne 0) { throw 'No se pudo verificar la configuración de Mailpit' }
$mailpit = @($inspeccion | ConvertFrom-Json)[0]
$publicados = @($mailpit.HostConfig.PortBindings.PSObject.Properties)
$debePublicar = @{ '1025/tcp' = '11025'; '8025/tcp' = '18025' }
if ($mailpit.Config.Image -notmatch '^(docker\.io/)?axllent/mailpit[:@]' -or
    $publicados.Count -ne $debePublicar.Count -or (@($mailpit.Config.Entrypoint) -join ' ') -ne '/mailpit' -or
    $mailpit.Config.Cmd -or $mailpit.Config.Env -match '^MP_(SMTP_(RELAY|FORWARD)|WEBHOOK)') {
    throw 'Se requiere el Mailpit local sin relay, reenvío, webhooks ni argumentos adicionales'
}
foreach ($puerto in $publicados) {
    $enlaces = @($puerto.Value)
    if ($enlaces.Count -ne 1 -or $enlaces[0].HostIp -ne '127.0.0.1' -or
        $enlaces[0].HostPort -ne $debePublicar[$puerto.Name]) {
        throw 'Los puertos de Mailpit deben estar publicados solo en loopback'
    }
}

$destinatarios = ''
if ($Pruebas -and ($GoogleClientId -or $ArchivoDestinatarios)) {
    throw 'El arnés aislado no admite Google real ni la lista privada de destinatarios'
}
if (!$ArchivoDestinatarios -and !$Pruebas) {
    $ArchivoDestinatarios = Join-Path $raiz '.cache/etapa2-local/mailpit-destinatarios.local.txt'
} elseif ($ArchivoDestinatarios -and !(Test-Path -LiteralPath $ArchivoDestinatarios -PathType Leaf)) {
    throw 'No existe el archivo local de destinatarios indicado'
}
if ($ArchivoDestinatarios -and (Test-Path -LiteralPath $ArchivoDestinatarios -PathType Leaf)) {
    $lineas = @(Get-Content -LiteralPath $ArchivoDestinatarios -Encoding UTF8)
    $omitidas = [System.Collections.Generic.List[int]]::new()
    $validas = for ($i = 0; $i -lt $lineas.Count; $i++) {
        $valor = $lineas[$i].Trim()
        if (!$valor -or $valor.StartsWith('#')) { continue }
        if ($valor -match '^[^\s\p{C},;<>@]{1,64}@[^\s\p{C},;<>@]{1,253}$' -and $valor.Length -le 254) {
            $valor
        } else {
            $omitidas.Add($i + 1)
        }
    }
    if ($omitidas.Count) {
        Write-Output "Aviso de Mailpit. Entradas sin formato de correo en las filas $($omitidas -join ', ')."
    }
    $destinatarios = $validas -join ','
}
$clavePostgres = docker exec gc-etapa2-pg printenv POSTGRES_PASSWORD
if ($LASTEXITCODE -ne 0 -or !$clavePostgres) { throw 'No está disponible la contraseña de la base aislada' }

$ruta = New-Item -ItemType Directory -Force (Join-Path $raiz '.cache/etapa2-local')
if ($Pruebas) { $ruta = New-Item -ItemType Directory -Force (Join-Path $ruta.FullName 'pruebas-aisladas') }
$archivoClave = Join-Path $ruta.FullName 'correo.dpapi'
if (!(Test-Path -LiteralPath $archivoClave)) {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 32
        $rng.GetBytes($bytes)
        ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force |
            ConvertFrom-SecureString | Set-Content -LiteralPath $archivoClave -Encoding ascii
        [Array]::Clear($bytes, 0, $bytes.Length)
    } finally {
        $rng.Dispose()
    }
}
$claveCorreo = [System.Net.NetworkCredential]::new('', (Get-Content -LiteralPath $archivoClave |
    ConvertTo-SecureString)).Password
$opciones = @{
    DB_HOST = '127.0.0.1'
    POSTGRES_DB = $base
    POSTGRES_USER = 'etapa2'
    POSTGRES_PORT = '15443'
    POSTGRES_PASSWORD = $clavePostgres.Trim()
    SPRING_PROFILES_ACTIVE = 'postgres'
    SPRING_CONFIG_IMPORT = 'optional:file:./sin-entorno-etapa2.properties'
    SERVER_ADDRESS = '127.0.0.1'
    SERVER_PORT = "$puertoBackend"
    GANADOCONECTA_ORIGEN_PERMITIDO = $origen
    GANADOCONECTA_IA_ACTIVA = 'false'
    GANADOCONECTA_CUENTAS_GOOGLE_ACTIVO = $googleActivo
    GANADOCONECTA_CUENTAS_GOOGLE_CLIENT_ID = $GoogleClientId
    ETAPA2_GOOGLE_PREVIEW = $googleActivo
    GANADOCONECTA_CUENTAS_MODO = 'mailpit'
    GANADOCONECTA_CUENTAS_CLAVE_INICIAL_POR_CORREO = 'true'
    GANADOCONECTA_CUENTAS_MAILPIT_DESTINATARIOS = $destinatarios
    GANADOCONECTA_CUENTAS_SMTP_HOST = '127.0.0.1'
    GANADOCONECTA_CUENTAS_SMTP_PORT = '11025'
    GANADOCONECTA_CUENTAS_REMITENTE = 'notificaciones@ganadoconecta.invalid'
    GANADOCONECTA_CUENTAS_BASE_PUBLICA = $origen
    GANADOCONECTA_CUENTAS_CLAVE_CIFRADO = $claveCorreo
    GANADOCONECTA_JWT_PUBLIC_KEY_PATH = (Join-Path $Secretos 'jwt-public.pem')
    GANADOCONECTA_JWT_PRIVATE_KEY_PATH = (Join-Path $Secretos 'jwt-private.pem')
    DEV_HTTPS_CERT_PATH = (Join-Path $Secretos 'vite-local.crt')
    DEV_HTTPS_KEY_PATH = (Join-Path $Secretos 'vite-local.key')
    API_PROXY_TARGET = "http://127.0.0.1:$puertoBackend"
}
$procesosEtapa2 = @()
foreach ($puerto in @($puertoBackend, $puertoFrontend)) {
    $escucha = @(Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue)
    if (!$escucha) { continue }
    if (!$Reiniciar -or $escucha.Count -ne 1 -or $escucha[0].LocalAddress -ne '127.0.0.1') {
        throw "El puerto de Etapa 2 $puerto ya está ocupado"
    }
    $proceso = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $escucha[0].OwningProcess)
    $rutaEsperada = if ($puerto -eq $puertoBackend) { $backend } else { $viteJs }
    $nombreEsperado = if ($puerto -eq $puertoBackend) { 'java.exe' } else { 'node.exe' }
    $linea = ([string]$proceso.CommandLine).Replace('/', '\')
    if ($proceso.Name -ne $nombreEsperado -or
        $linea.IndexOf($rutaEsperada.Replace('/', '\'), [StringComparison]::OrdinalIgnoreCase) -lt 0) {
        throw "El proceso del puerto $puerto no pertenece a este worktree"
    }
    $procesosEtapa2 += $escucha[0].OwningProcess
}
if ($procesosEtapa2.Count) { Stop-Process -Id $procesosEtapa2 }
$anteriores = @{}
try {
    foreach ($opcion in $opciones.GetEnumerator()) {
        $anteriores[$opcion.Key] = [Environment]::GetEnvironmentVariable($opcion.Key, 'Process')
        [Environment]::SetEnvironmentVariable($opcion.Key, $opcion.Value, 'Process')
    }
    $argumentosJava = @()
    if ($GoogleClientId) {
        $argumentosJava += @('-Djavax.net.ssl.trustStoreType=Windows-ROOT', '-Djavax.net.ssl.trustStore=NONE')
    }
    $argumentosJava += @('-jar', ('"' + $backend + '"'))
    $java = Start-Process java.exe -ArgumentList $argumentosJava -WorkingDirectory $raiz -PassThru `
        -WindowStyle Hidden -RedirectStandardOutput "$ruta/boot.log" -RedirectStandardError "$ruta/boot.err"
    foreach ($variable in @('POSTGRES_PASSWORD','GANADOCONECTA_CUENTAS_CLAVE_CIFRADO',
            'GANADOCONECTA_JWT_PRIVATE_KEY_PATH','GANADOCONECTA_CUENTAS_MAILPIT_DESTINATARIOS')) {
        [Environment]::SetEnvironmentVariable($variable, $null, 'Process')
    }
    $vite = Start-Process node.exe -ArgumentList ('"' + $viteJs + '"'), 'preview', '--host', '127.0.0.1',
        '--port', "$puertoFrontend", '--strictPort' -WorkingDirectory $frontend -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput "$ruta/vite.log" -RedirectStandardError "$ruta/vite.err"
    Write-Output "Backend $($java.Id) y Vite $($vite.Id). Aplicación $origen"
} finally {
    foreach ($anterior in $anteriores.GetEnumerator()) {
        [Environment]::SetEnvironmentVariable($anterior.Key, $anterior.Value, 'Process')
    }
}
