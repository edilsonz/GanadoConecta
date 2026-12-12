param([ValidateSet('A','B')][string]$Version = 'B')

$ErrorActionPreference = 'Stop'
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$frontend = Join-Path $raiz 'frontend'
$vite = Join-Path $frontend 'node_modules/vite/bin/vite.js'
$local = Join-Path $raiz '.cache/etapa6-local'
$anterior = if ($env:GC_E2E_ETAPA6_ENVIO_PWA -eq 'true') { 'pwa-a-cierre' } else { 'pwa-a' }
$dist = if ($Version -eq 'A') { Join-Path $local $anterior } else { Join-Path $frontend 'dist' }
$secretos = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets'
$certificado = Join-Path $secretos 'vite-local.crt'
$clave = Join-Path $secretos 'vite-local.key'
foreach ($necesario in @($certificado, $clave, $vite, (Join-Path $dist 'sw.js'))) {
    if (!(Test-Path -LiteralPath $necesario -PathType Leaf)) { throw 'Falta una compilación PWA o la configuración TLS local' }
}

$puerto = 15195
$p = Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue
if ($p) {
    $instancia = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.OwningProcess)"
    $orden = $instancia.CommandLine -replace '\\','/'
    $viteNormalizado = $vite -replace '\\','/'
    if (!$orden -or $instancia.Name -ne 'node.exe' -or !$orden.Contains($viteNormalizado) -or
        $orden -notmatch '\bpreview\b.*--port\s+15195\b') {
        throw 'El puerto está ocupado por un proceso distinto de Vite Preview de la Etapa 6'
    }
    Stop-Process -Id $p.OwningProcess
    Wait-Process -Id $p.OwningProcess -ErrorAction SilentlyContinue
}

$env:DEV_HTTPS_CERT_PATH = $certificado
$env:DEV_HTTPS_KEY_PATH = $clave
$env:API_PROXY_TARGET = 'http://127.0.0.1:18100'
$web = Start-Process node.exe -WorkingDirectory $frontend -ArgumentList ('"' + $vite + '"'),
    'preview','--host','127.0.0.1','--port',$puerto,'--strictPort','--outDir',('"' + $dist + '"') -PassThru -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $local "pwa-version-$Version.log") -RedirectStandardError (Join-Path $local "pwa-version-$Version.err")
$limite = [DateTime]::UtcNow.AddSeconds(15)
do {
    if ($web.HasExited) { throw 'Vite Preview se cerró antes de abrir el puerto HTTPS' }
    if (Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue) {
        Write-Output "PWA $Version activa en https://127.0.0.1:$puerto/"
        return
    }
    Start-Sleep -Milliseconds 250
} while ([DateTime]::UtcNow -lt $limite)
throw 'Vite Preview no abrió el puerto HTTPS'
