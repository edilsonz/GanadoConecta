param(
    [string]$Jar = 'backend/target/ganadoconecta-backend-0.1.0-SNAPSHOT.jar',
    [switch]$Cache,
    [switch]$Diagnostico,
    [switch]$Etapa7,
    [ValidateSet(3,5)][int]$Pool = 3
)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$temporal = (Resolve-Path '.cache/rendimiento-sprint2').Path
$env:DB_HOST = '127.0.0.1'
if ($Etapa7) {
    Get-Content -LiteralPath '.cache/etapa7/datos-local.env' | ForEach-Object {
        $clave, $valor = $_.Split('=', 2)
        if ($clave -in @('POSTGRES_DB','POSTGRES_USER','POSTGRES_PASSWORD','POSTGRES_PORT','REDIS_PORT')) {
            [Environment]::SetEnvironmentVariable($clave, $valor, 'Process')
        }
    }
    if ($env:POSTGRES_DB -ne 'ganadoconecta_etapa7' -or $env:POSTGRES_PORT -ne '15450' -or $env:REDIS_PORT -ne '16389') {
        throw 'No corresponde al PostgreSQL y Redis aislados de Etapa 7.'
    }
} else {
    $env:POSTGRES_DB = 'ganadoconecta_rendimiento_v4'
    $env:POSTGRES_USER = 'rendimiento'
    $env:POSTGRES_PASSWORD = [IO.File]::ReadAllText((Join-Path $temporal 'postgres.txt')).Trim()
    $env:POSTGRES_PORT = '15433'
    $env:REDIS_PORT = '16379'
}
$env:SERVER_ADDRESS = '127.0.0.1'
$env:SERVER_PORT = '18083'
$env:GANADOCONECTA_ORIGEN_PERMITIDO = 'http://127.0.0.1:18083'
$env:GANADOCONECTA_IA_ACTIVA = 'false'
$env:GANADOCONECTA_FOTOS_DIRECTORIO = (New-Item -ItemType Directory -Force (Join-Path $temporal 'fotos')).FullName
$env:GANADOCONECTA_REPORTES_PRUEBA_AUTENTICADA = 'false'
$env:GANADOCONECTA_JWT_PRIVATE_KEY_PATH = Join-Path $temporal 'jwt-privada.pem'
$env:GANADOCONECTA_JWT_PUBLIC_KEY_PATH = Join-Path $temporal 'jwt-publica.pem'
$env:GANADOCONECTA_CACHE_CATALOGO = $Cache.IsPresent.ToString().ToLowerInvariant()
$env:REDIS_HOST = '127.0.0.1'
$env:REDIS_USER = ''
$env:REDIS_PASSWORD = ''
$env:REDIS_TLS = 'false'
$env:REDIS_COMMAND_TIMEOUT = '100ms'
$env:REDIS_CONNECT_TIMEOUT = '150ms'
$env:GANADOCONECTA_CACHE_TTL_SEGUNDOS = '30'
$env:SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE = "$Pool"
$env:SPRING_CONFIG_LOCATION = 'classpath:/'
$env:SPRING_CONFIG_IMPORT = 'optional:file:.cache/rendimiento-sprint2/config.properties'
$jmx = if ($Diagnostico) {
    @('-Dspring.jmx.enabled=false','-Dserver.tomcat.mbeanregistry.enabled=true','-Dspring.datasource.hikari.register-mbeans=true')
}
java.exe -Xms256m -Xmx768m '-XX:ActiveProcessorCount=4' @jmx -jar $Jar --spring.profiles.active=postgres --debug=false --logging.level.root=INFO --logging.level.org.springframework.web=INFO
exit $LASTEXITCODE
