# Recorridos HTTPS en Chrome

El arnés usa Node.js 22 y Chrome headless mediante DevTools. El navegador crea
la cuenta, ganadería y animales sintéticos. La prueba de paginación usa la
API privada para añadir 20 anuncios sintéticos al anuncio creado en pantalla.
Para probar el reintento de campaña se reenvían su ruta y cuerpo originales con
un CSRF vigente. Cada corrida usa un perfil temporal de Chrome.

## Ejecutar

Usa PostgreSQL Docker en estado saludable y las rutas externas de RSA y HTTPS
descritas en el [README principal](../../README.md). Prepara un directorio
privado vacío para las fotografías sintéticas. Los puertos 18082 y 15173
están reservados para este ejemplo de ejecución aislada.

En PowerShell, desde la raíz, crea la base dedicada si todavía no existe.

```powershell
$rolPostgres = (Get-Content .env | Where-Object { $_ -cmatch '^POSTGRES_USER=' } |
  Select-Object -First 1) -replace '^POSTGRES_USER=', ''
docker compose exec -T postgres createdb -U $rolPostgres ganadoconecta_e2e_local
```

Arranca Spring Boot en una terminal desde la raíz. Configura las rutas privadas
de esta prueba en el entorno de ese proceso.

```powershell
$env:POSTGRES_DB = 'ganadoconecta_e2e_local'
$env:SERVER_ADDRESS = '127.0.0.1'
$env:SERVER_PORT = '18082'
$env:GANADOCONECTA_ORIGEN_PERMITIDO = 'https://127.0.0.1:15173'
$env:GANADOCONECTA_JWT_PRIVATE_KEY_PATH = 'C:/ruta-temporal/jwt-privada.pem'
$env:GANADOCONECTA_JWT_PUBLIC_KEY_PATH = 'C:/ruta-temporal/jwt-publica.pem'
$env:GANADOCONECTA_FOTOS_DIRECTORIO = 'C:/ruta-temporal/fotos-e2e'
$env:GANADOCONECTA_REPORTES_PRUEBA_AUTENTICADA = 'false'
Set-Location backend
mvn.cmd spring-boot:run "-Dspring-boot.run.profiles=postgres"
```

Antes de lanzar Chrome, confirma en el arranque de Flyway que la base conectada
es `ganadoconecta_e2e_local`. El valor de `GC_E2E_DB` documenta el destino de
la prueba. Esta comprobación del servidor verifica la conexión efectiva.

Sirve la PWA compilada desde otra terminal abierta en la raíz.

```powershell
$env:DEV_HTTPS_CERT_PATH = 'C:/ruta-temporal/tls.pem'
$env:DEV_HTTPS_KEY_PATH = 'C:/ruta-temporal/tls.key'
$env:API_PROXY_TARGET = 'http://127.0.0.1:18082'
Set-Location frontend
npm.cmd run build
npm.cmd exec -- vite preview --host 127.0.0.1 --port 15173 --strictPort
```

Ejecuta los recorridos desde la raíz en una tercera terminal. Indica la ruta
del certificado público presentado por el puerto HTTPS. Chrome fija su clave
pública en el perfil temporal de pruebas.

```powershell
$env:GC_E2E_DB = 'ganadoconecta_e2e_local'
$env:GC_E2E_CERT = 'C:/ruta-temporal/certificado-publico.pem'
node tests/e2e/recorridos.mjs
```

Opcionalmente agrega el argumento `07`, `08`, `09` o `ux` para un solo
recorrido, o configura `GC_E2E_CHROME` si Chrome tiene otra ruta. El origen
aislado se puede cambiar con `GC_E2E_URL`. Las capturas y `resultado.json`
se guardan en `.cache/e2e/<id>/`, ruta ignorada por Git.

Para la auditoría de los flujos privados, con el mismo entorno aislado:

```powershell
node tests/e2e/auditoria-productor.mjs
```

El arnés crea cuentas de prueba y una ganadería por ejecución. Comprueba acceso,
invitaciones, roles, alta individual y por lote, campaña de desparasitación,
reproducción, pesajes, avisos de agenda y la cola nativa de IndexedDB. Simula la
desconexión mediante Chrome DevTools, reenvía el mismo registro a la API real y
vuelve a consultar tras la recarga. Usa `--familia` o `--alertas` para repetir el
caso indicado y su preparación. Guarda resultados y capturas en
`.cache/e2e-auditoria/<id>/`. Si ejecutas varios recorridos, usa el mismo directorio
privado previamente creado para las fotografías de prueba.

Con `--revocacion-offline`, el editor sintético prepara su dispositivo,
crea un pendiente real en IndexedDB y queda desconectado mientras el
propietario lo revoca. Al volver, «Sincronizar pendientes» avisa del cambio
de permiso sin intentar enviar el alta. La prueba reenvía el payload
exacto por separado y exige HTTP 403. Comprueba que el propietario no
encuentre el animal y que IndexedDB conserve la operación original.
[Informe de auditoría](../../docs/AUDITORIA-FUNCIONAL.md) ·
[Resultados E2E](evidencia/auditoria-2026-11-21/resultado.json).

## Evidencia del 21 de noviembre de 2026

**4/4 recorridos aprobados, 0 fallidos.** Chrome headless 158 y Node.js 22.19.0
ejecutaron la PWA compilada en `https://127.0.0.1:15173` contra Spring Boot
3.5.16 y una base nueva PostgreSQL 17.12 con Flyway V1–V16.

La selección versionada contiene solo pantallas con datos sintéticos y un
resumen del resultado sin identificadores locales del entorno.
[Resultado](evidencia/resultado.json) · [Campaña](evidencia/campana-parcial.png) ·
[Catálogo](evidencia/catalogo-pagina-2.png) ·
[Anuncios cerrados](evidencia/anuncios-cerrados.png) ·
[Ficha móvil](evidencia/ficha-movil.png).

| Recorrido | Resultado observado |
|---|---|
| SPEC-07 | Cierre parcial de campaña, persistencia tras recarga y repetición HTTP 200. PostgreSQL confirmó un evento vinculado a PRUEBA-LOTE-01 y cero a PRUEBA-LOTE-02. |
| SPEC-08 | Publicación con foto sintética, catálogo anónimo, filtros de ubicación y sexo, navegación entre dos páginas y salida tras pausar. La proyección omitió datos privados y el historial anónimo devolvió HTTP 401. |
| SPEC-09 | Venta sintética, dos anuncios cerrados y ausentes del catálogo, con historial privado conservado. Recepción de reportes desactivada y cero cuentas con permiso de moderación activo en la base. |
| UX/UI | Escritorio de 1440 px, tablet de 768 px y móvil de 360 px. Se recorrieron el menú, los campos principales y las seis pestañas. Se verificaron ancho, clics, foco por teclado y asociación ARIA de las pestañas. |

El certificado del puerto fue presentado por AVG en este entorno y su clave
pública se fijó en el perfil aislado. Las primeras corridas detectaron la
necesidad de renovar el CSRF en el arnés y de medir el ancho útil con la barra
vertical. Quedan pendientes moderación con cuenta autorizada, accesibilidad
con lector de pantalla, dispositivos físicos y E2E offline.

## Etapa 3 · catálogo y PDP

En el worktree de Etapa 3, usa PostgreSQL y Redis dedicados en loopback.
El lanzador espera los contenedores `gc-etapa3-pg` (15445, rol `etapa3`) y
`gc-etapa3-redis` (16384), ambos en estado saludable. La base de revisión
`ganadoconecta_e2e_etapa3` debe existir en ese PostgreSQL. El lanzador lee la
configuración local del contenedor, usa claves de desarrollo externas,
sirve el backend en 18094 y la PWA compilada en 15189. El correo y Google
están desactivados en este entorno sintético. Desde la raíz:

```powershell
mvn.cmd -f backend/pom.xml -DskipTests package
npm.cmd --prefix frontend run build
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/e2e/iniciar-catalogo-etapa3.ps1 -ApiDocs
$env:GC_E2E_DB = 'ganadoconecta_e2e_etapa3'
$env:GC_E2E_URL = 'https://127.0.0.1:15189'
$env:GC_E2E_CERT = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets/vite-local.crt'
node tests/e2e/recorridos.mjs etapa3
```

El arnés genera datos sintéticos por ejecución. Las imágenes en el recorrido
de Etapa 3 son recursos de marca generados con IA, identificados como
ilustraciones dentro de la publicación sintética. Las capturas van a
`.cache/etapa3-local/galeria-final/` y el arnés no hace envíos externos. Las capturas esperan a que las imágenes visibles estén decodificadas. El recorrido emula 320, 390, 768, 1024, 1440 y 1920 px.
`GC_E2E_GUARDAR_CUENTA=true` guarda las credenciales sintéticas de la última
validación exitosa dentro de `.cache/etapa3-local/`, con contraseña DPAPI.

Para revisar como propietario, en la misma sesión de Windows que ejecutó
el arnés, abre `https://127.0.0.1:15189/#iniciar-sesion`. Estos comandos
leen únicamente la cuenta sintética del worktree y copian la contraseña
al portapapeles sin imprimirla:

```powershell
$revision = Get-Content .cache/etapa3-local/cuenta-revision.local.json -Raw | ConvertFrom-Json
$revision.correo
$secreto = ConvertTo-SecureString $revision.claveDpapi
Set-Clipboard -Value ([System.Net.NetworkCredential]::new('', $secreto).Password)
```

Después de pegarla en Chrome, puedes limpiar el portapapeles con
`Set-Clipboard -Value ''`. Selecciona la ganadería E2E y abre la pestaña
Anuncios desde la ficha de un animal.


## Revisión de la Etapa 5

El lanzador reutiliza claves y certificados de desarrollo externos y requiere los contenedores `gc-etapa5-pg` (PostgreSQL 15448) y `gc-etapa5-redis` (Redis 16387). La revisión se sirve en `https://127.0.0.1:15193/` con Spring Boot en 18098. Desde la raíz del worktree, con los contenedores existentes saludables y tras compilar:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/e2e/iniciar-ganado-etapa4.ps1 -Etapa 5 -ApiDocs
$env:GC_E2E_ETAPA5_AISLADO='true'
$env:GC_E2E_CERT=Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets/vite-local.crt'
node tests/e2e/etapa5-chrome.mjs
```

Chrome genera cuentas y códigos efímeros y usa la base sintética `ganadoconecta_e2e_etapa5`. La habilitación de los permisos del administrador de prueba se limita a esa base y al UUID del usuario sintético creado por el arnés. Las pruebas no envían correo externo. Las imágenes y descargas quedan en `.cache/etapa5-local/`. La galería publicada para revisión omite logs, perfiles, códigos y credenciales.

## Revisión HTTPS de Etapa 6
El entorno aislado usa los contenedores `gc-etapa6-pg` (15449), `gc-etapa6-redis` (16388) y `gc-etapa6-mailpit` (11026 y 18026). PostgreSQL usa la base `ganadoconecta_e2e_etapa6`. Spring Boot escucha en 18100 y Vite en [HTTPS 15195](https://127.0.0.1:15195/). El mismo lanzador acepta `-Etapa 6 -ApiDocs -IaLocal` después de compilar.
Ollama 0.40.17 escucha en 127.0.0.1:11436. Reutiliza el almacén de modelos verificado con `OLLAMA_MODELS` y permanece local con `OLLAMA_NO_CLOUD=1`. Configura el mismo secreto privado en FastAPI y en `.cache/etapa6-local/ia.env.local`, ignorado por Git. En `servicio-ia`, arranca el entorno Python existente con `python -m uvicorn ganadoconecta_ia.api:crear_app --factory --host 127.0.0.1 --port 18101 --no-access-log`, `GANADOCONECTA_OLLAMA_PUERTO=11436` y `GANADOCONECTA_OLLAMA_PLAZO=25`. El certificado de Vite y las claves JWT siguen fuera de Git.

Con `GC_E2E_ETAPA6_AISLADO=true` y `GC_E2E_CERT` apuntando al certificado existente, `node tests/e2e/etapa6-chrome.mjs` crea datos sintéticos, ejecuta las preguntas definidas y guarda la evaluación y capturas en la caché local. `GC_E2E_ETAPA6_SOLO_UI=true` conserva los resultados de inferencia disponibles al repetir el recorrido visual. Usa una precarga para separar la carga del modelo del tiempo por consulta.

### Etapa 6 — Consolidación local

Con PostgreSQL sintético `ganadoconecta_e2e_etapa6`, servicios de revisión activos y el certificado público del entorno:

```powershell
$env:GC_E2E_ETAPA6_AISLADO = 'true'
$env:GC_E2E_CERT = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets/vite-local.crt'
$env:GC_E2E_ETAPA6_CIERRE = 'true'
node tests/e2e/etapa6-chrome.mjs
```

El modo de cierre usa un perfil sintético persistente para poder cerrar Chrome y volver a abrir el mismo almacenamiento, sin mezclar las sesiones del usuario. `GC_E2E_ETAPA6_SOLO_OFFLINE` omite la comprobación visual del modelo en ese recorrido. `GC_E2E_ETAPA6_BANCO` ejecuta el segundo banco y guarda casos y resultados separados.

Para la prueba A→B, el directorio ignorado `.cache/etapa6-local/pwa-a` contiene la compilación anterior completa, con un `sw.js` distinto del generado en `frontend/dist`. Con Spring Boot activo, se ejecuta `tests/e2e/etapa6-version-pwa.ps1 -Version A` y luego el arnés con `GC_E2E_ETAPA6_ACTUALIZACION=true`. El arnés cambia solo Vite Preview a la compilación B. Si se interrumpe, `tests/e2e/etapa6-version-pwa.ps1 -Version B` recupera el servicio previsto. Ambas compilaciones usan el mismo origen HTTPS. El arnés no comparte sesiones ni almacenamientos con perfiles personales.

### Cierre offline con cola cifrada

Con los servicios y certificado del apartado anterior, ejecuta `node tests/e2e/etapa6-offline-seguro.mjs`. El recorrido usa perfiles y datos sintéticos. Deja los JSON y PNG en `.cache/etapa6-local/evidencia-cierre/`. La variante `GC_E2E_ETAPA6_PERMISOS=true` verifica logout offline, degradación y revocación desde otra sesión. La variante `GC_E2E_ETAPA6_ENVIO_PWA=true` prueba la actualización durante un envío real y el reintento en dos pestañas. `GC_E2E_ETAPA6_COMPOSITOR=true` verifica etiqueta, foco y área visible del asistente sin ejecutar inferencia. `GC_E2E_ETAPA6_INTERRUPCION=true` usa un fallo controlado del renderer, deshabilita Web Locks en la página sintética y espera el vencimiento real del lease para comprobar su recuperación. Guarda los resultados del ensayo en `.cache/etapa6-local/evidencia-interrupcion/`.

Para preparar A en esa última variante, compila con `VITE_REGISTRO_PUBLICO=false`, copia el `dist` completo a `.cache/etapa6-local/pwa-a-cierre/` y recompila B con la configuración de revisión normal. Ejecuta `tests/e2e/etapa6-version-pwa.ps1 -Version A` antes del recorrido. Si el recorrido se interrumpe, recupera B con el mismo lanzador y `-Version B`. Conserva los límites de autenticación y deja caducar `Retry-After` antes de repetir si el entorno devuelve 429.

### Validación final de Etapa 6

Usa el entorno HTTPS aislado del apartado anterior y las mismas variables `GC_E2E_ETAPA6_AISLADO` y `GC_E2E_CERT`. Ejecuta `node tests/e2e/etapa6-offline-seguro.mjs` con una sola variante por proceso.

- `GC_E2E_ETAPA6_FINAL=true` comprueba renovación entre pestañas, cambio de ámbito y cuenta, cierre offline, suspensión, vencimiento local, migración por titular, descarte y accesibilidad dirigida.
- `GC_E2E_ETAPA6_TARDIA=true` difiere la entrega de una respuesta de identidad real para comprobar que React no restaure una sesión cerrada.
- `GC_E2E_ETAPA6_CUOTA=true` aplica un límite por origen mediante DevTools en un perfil desechable. Si Chrome admite la escritura, el caso se registra como bloqueado y se conserva la prueba automatizada de error de cuota sin llenar el disco.
- `GC_E2E_ETAPA6_ROTACION=true` enfrenta dos rotaciones de frase sobre la misma copia y comprueba qué versión queda confirmada.

Los JSON quedan en `.cache/etapa6-local/evidencia-validacion-final/`. Los casos emplean cuentas y ganaderías sintéticas y respetan el límite de registro y `Retry-After`.
