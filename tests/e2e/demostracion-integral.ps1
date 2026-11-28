param(
  [Parameter(Mandatory)][ValidateSet('datos','api','web','ollama','ia','permisos')]
  [string]$Servicio
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$db = 'ganadoconecta_e2e_integral'
$compose = 'tests/rendimiento/compose.yaml'
$local = (New-Item -ItemType Directory -Force '.cache/demostracion-integral').FullName
if ($Servicio -in 'datos','api','permisos') {
  $env:GC_RENDIMIENTO_PASSWORD = (Get-Content .cache/rendimiento-sprint2/postgres.txt -Raw).Trim()
}
switch ($Servicio) {
  datos {
    docker compose -f $compose up -d --wait
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    $existe = docker compose -f $compose exec -T postgres psql -XAt -U rendimiento -d postgres -c "SELECT 1 FROM pg_database WHERE datname = '$db'"
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    if ($existe -ne '1') { docker compose -f $compose exec -T postgres createdb -U rendimiento $db }
    exit $LASTEXITCODE
  }
  permisos {
    # La aplicación no tiene un endpoint de asignación de permisos de plataforma.
    # Alta explícita del operador local, limitada a dos correos sintéticos y a esta base.
    $sql = @'
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'ganadoconecta_e2e_integral' THEN RAISE EXCEPTION 'Base no autorizada'; END IF;
  IF (SELECT count(*) FROM identidad.usuario WHERE email_normalizado IN ('integral-admin@example.invalid','integral-moderador@example.invalid')) <> 2 THEN
    RAISE EXCEPTION 'Primero carga las cuentas sintéticas mediante la API';
  END IF;
END $$;
INSERT INTO identidad.permiso_administracion(usuario_id, habilitado)
SELECT id, true FROM identidad.usuario WHERE email_normalizado = 'integral-admin@example.invalid'
ON CONFLICT (usuario_id) DO UPDATE SET habilitado = EXCLUDED.habilitado;
INSERT INTO identidad.permiso_moderacion(usuario_id, habilitado)
SELECT id, true FROM identidad.usuario WHERE email_normalizado = 'integral-moderador@example.invalid'
ON CONFLICT (usuario_id) DO UPDATE SET habilitado = EXCLUDED.habilitado;
COMMIT;
'@
    $sql | docker compose -f $compose exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U rendimiento -d $db
    exit $LASTEXITCODE
  }
  api {
    $env:SPRING_CONFIG_IMPORT = 'optional:file:.cache/demostracion-integral/ausente.properties'
    $env:POSTGRES_DB = $db
    $env:POSTGRES_USER = 'rendimiento'
    $env:POSTGRES_PASSWORD = $env:GC_RENDIMIENTO_PASSWORD
    $env:DB_HOST = '127.0.0.1'
    $env:POSTGRES_PORT = '15433'
    $env:SERVER_ADDRESS = '127.0.0.1'
    $env:SERVER_PORT = '18085'
    $env:GANADOCONECTA_ORIGEN_PERMITIDO = 'https://127.0.0.1:15175'
    $env:GANADOCONECTA_JWT_PRIVATE_KEY_PATH = (Resolve-Path .cache/sprint2-tls/jwt-privada.pem).Path
    $env:GANADOCONECTA_JWT_PUBLIC_KEY_PATH = (Resolve-Path .cache/sprint2-tls/jwt-publica.pem).Path
    $env:GANADOCONECTA_FOTOS_DIRECTORIO = (New-Item -ItemType Directory -Force (Join-Path $local 'fotos')).FullName
    $env:GANADOCONECTA_REPORTES_PRUEBA_AUTENTICADA = 'false'
    $env:GANADOCONECTA_CACHE_CATALOGO = 'true'
    $env:REDIS_HOST = '127.0.0.1'
    $env:REDIS_PORT = '16379'
    $env:SPRING_DATA_REDIS_DATABASE = '7'
    $env:GANADOCONECTA_IA_ACTIVA = 'true'
    $env:GANADOCONECTA_IA_PUERTO = '18081'
    $env:GANADOCONECTA_IA_SECRETO = (Get-Content .cache/rf19-secreto -Raw).Trim()
    java.exe -Xms128m -Xmx512m '-XX:ActiveProcessorCount=2' -jar backend/target/ganadoconecta-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=postgres,openapi --debug=false
  }
  web {
    $env:DEV_HTTPS_CERT_PATH = (Resolve-Path .cache/sprint2-tls/local.pem).Path
    $env:DEV_HTTPS_KEY_PATH = (Resolve-Path .cache/sprint2-tls/local.key).Path
    $env:API_PROXY_TARGET = 'http://127.0.0.1:18085'
    Set-Location frontend
    npm.cmd exec -- vite preview --host 127.0.0.1 --port 15175 --strictPort
  }
  ollama {
    $env:OLLAMA_HOST = '127.0.0.1:11439'
    $env:OLLAMA_NO_CLOUD = '1'
    $env:OLLAMA_NUM_PARALLEL = '1'
    $env:OLLAMA_MAX_LOADED_MODELS = '1'
    $pesos = Join-Path $env:TEMP 'ganadoconecta-rf19-modelos-0edcdef34593'
    $env:OLLAMA_MODELS = if (Test-Path $pesos) { $pesos } else { Join-Path $env:LOCALAPPDATA 'GanadoConecta/ollama-modelos' }
    & ./.cache/ollama-0.40.17/ollama.exe serve
  }
  ia {
    $env:GANADOCONECTA_IA_SECRETO = (Get-Content .cache/rf19-secreto -Raw).Trim()
    $env:GANADOCONECTA_OLLAMA_PUERTO = '11439'
    Set-Location servicio-ia
    & ../.cache/rf19-venv/Scripts/python.exe -m uvicorn ganadoconecta_ia.api:crear_app --factory --host 127.0.0.1 --port 18081 --no-access-log --no-proxy-headers
  }
}
exit $LASTEXITCODE
