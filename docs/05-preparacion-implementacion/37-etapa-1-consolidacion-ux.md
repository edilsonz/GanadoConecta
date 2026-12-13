# Consolidación de GanadoConecta · Etapa 1 UX/UI

La dirección V2 se concreta en la portada pública, vistas independientes de acceso y registro, selector y área de trabajo del productor. Los [criterios UX01–UX07](../../specs/SPEC-01-registro-ganado-offline/experiencia-etapa-1.md) vinculan el incremento con SPEC-01 y las consultas que ya existían. Esta es una etapa de la versión final para el curso teórico.

La [revisión de alta fidelidad](38-alta-fidelidad-ux.md) actualiza el espacio del productor y documenta la evidencia visual posterior. Los resultados de este documento corresponden a la primera implementación.

## Cambios y alcance

- Portada con marca, beneficios breves, acceso al catálogo vigente y escena sintética altoandina. Se conservan las opciones reales de instalación de PWA y el aviso sobre el alcance offline.
- Acceso en **/#iniciar-sesion** y registro en **/#crear-cuenta**. El botón de contraseña es reutilizable. Los errores de formulario se asocian con sus controles y el foco vuelve al primer campo inválido. La confirmación de registro enlaza al acceso.
- Las vistas de cuenta conservan la restauración de sesión, el cierre, JWT en memoria, cookies seguras y CSRF. Al restaurar se muestra «Cuenta verificada» conforme al contrato actual cuando la respuesta no incluye correo. No se añade acceso de Google, verificación, recuperación ni edición de perfil.
- Para un entorno con el registro cerrado, definir `VITE_REGISTRO_PUBLICO=false` al compilar Vite. La aplicación oculta el acceso al alta y explica el cierre al abrir su ruta directa. El control efectivo permanece en el servidor o su proxy. Los entornos locales de registro habilitado conservan su flujo.
- La navegación mantiene la ganadería seleccionada durante la sesión al visitar el catálogo o la cuenta. El cambio de ganadería reinicia el contexto de animales y resumen. La selección sigue en memoria y se vuelve a elegir al recargar.
- El resumen presenta alertas y agenda antes de los indicadores sanitarios y reproductivos del período. El gráfico usa la distribución devuelta por el reporte y presenta cifras como texto. Una consulta fallida se puede reintentar y un rechazo de permiso retira el resumen. La consulta de ganaderías distingue el vacío confirmado de un fallo.
- Se reutilizan tokens de color, foco, tipografía y bordes, controles de formulario y mensajes de estado. Las variantes WebP se ubican junto a los recursos que consume el frontend y los originales conservan su ruta. [Procedencia y recursos de marca](../../img/marca/README.md)

## Inicio local habitual

Abrir dos terminales PowerShell. Usar las claves y el certificado externos existentes, y las variables de PostgreSQL del .env local conforme al [README](../../README.md#variables-de-entorno).

```powershell
# Terminal 1 · PostgreSQL y Spring Boot
Set-Location D:\GanadoConecta
docker compose up -d postgres
Set-Location backend
$tls = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets'
$env:GANADOCONECTA_JWT_PUBLIC_KEY_PATH = Join-Path $tls 'jwt-public.pem'
$env:GANADOCONECTA_JWT_PRIVATE_KEY_PATH = Join-Path $tls 'jwt-private.pem'
$env:GANADOCONECTA_ORIGEN_PERMITIDO = 'https://127.0.0.1:5173'
$env:SPRING_PROFILES_ACTIVE = 'postgres'
mvn.cmd spring-boot:run
```

```powershell
# Terminal 2 · React HTTPS y PWA
Set-Location D:\GanadoConecta
$tls = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets'
$env:DEV_HTTPS_CERT_PATH = Join-Path $tls 'vite-local.crt'
$env:DEV_HTTPS_KEY_PATH = Join-Path $tls 'vite-local.key'
$env:API_PROXY_TARGET = 'http://127.0.0.1:8080'
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run preview:pwa
```

Abrir **https://127.0.0.1:5173/** en Chrome. En modo de edición rápida reemplazar preview:pwa por dev. El Service Worker se comprueba con la versión compilada.

## Entorno dedicado a la repetición de E2E

Las pruebas escriben exclusivamente en una base sintética independiente. No se debe apuntar el puerto dedicado al backend normal. Ejecutar desde la raíz en la primera terminal. La contraseña de la base se genera para el proceso y no se imprime.

```powershell
# Terminal 1 · Base y API de prueba en loopback
Set-Location D:\GanadoConecta
$env:POSTGRES_DB = 'gc_etapa1_ux'
$env:POSTGRES_USER = 'ux_runner'
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$contenedorUx = 'gc-etapa1-ux-' + [guid]::NewGuid().ToString('N').Substring(0,8)
docker run -d --name $contenedorUx -e POSTGRES_USER -e POSTGRES_PASSWORD -e POSTGRES_DB -p '127.0.0.1:15439:5432' --health-cmd 'pg_isready -U ux_runner -d gc_etapa1_ux' --health-interval 2s --health-retries 20 postgres:17.12
docker inspect --format '{{.State.Health.Status}}' $contenedorUx
# Continuar cuando el estado sea healthy.
$tls = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets'
$env:SPRING_CONFIG_IMPORT = 'optional:file:./sin-entorno-ux.properties'
$env:SPRING_PROFILES_ACTIVE = 'postgres'
$env:DB_HOST = '127.0.0.1'
$env:POSTGRES_PORT = '15439'
$env:SERVER_PORT = '18089'
$env:GANADOCONECTA_ORIGEN_PERMITIDO = 'https://127.0.0.1:15179'
$env:GANADOCONECTA_JWT_PUBLIC_KEY_PATH = Join-Path $tls 'jwt-public.pem'
$env:GANADOCONECTA_JWT_PRIVATE_KEY_PATH = Join-Path $tls 'jwt-private.pem'
$env:IA_ACTIVA = 'false'
Set-Location backend
mvn.cmd spring-boot:run
```

```powershell
# Terminal 2 · Compilación PWA en el origen aislado
Set-Location D:\GanadoConecta
$tls = Join-Path $env:USERPROFILE '.ganadoconecta/dev-secrets'
$env:DEV_HTTPS_CERT_PATH = Join-Path $tls 'vite-local.crt'
$env:DEV_HTTPS_KEY_PATH = Join-Path $tls 'vite-local.key'
$env:API_PROXY_TARGET = 'http://127.0.0.1:18089'
$env:VITE_REGISTRO_PUBLICO = 'true'
npm.cmd --prefix frontend run build
Set-Location frontend
node .\node_modules\vite\bin\vite.js preview --host 127.0.0.1 --port 15179 --strictPort
```

```powershell
# Terminal 3 · Chrome headless
Set-Location D:\GanadoConecta
node tests/e2e/etapa-1-ux.mjs
```

La prueba usa un perfil temporal de Chrome, un certificado local, una cuenta sintética y datos preparados mediante la API real. No se conecta al entorno habitual ni a AWS. La galería definitiva local, en `.cache/etapa-1-ux-final/comparacion.html`, conserva las comparaciones seleccionadas de portada, inicio de sesión, registro y del espacio privado. Los resultados de las capturas reproducidas por el arnés quedan como temporales fuera de Git.

## Validación y límites

- Chrome headless sobre HTTPS local, Spring Boot y PostgreSQL 17.12 aislado: 390, 768 y 1440 px, con registro real, validación y foco en el primer campo inválido, contraseña incorrecta, inicio de sesión, catálogo y retorno a la ganadería, cambio de ganadería, datos de agenda y reporte, resumen vacío, interrupción de la consulta de reportes y reintento, recarga de sesión, logout y Service Worker activo. El enlace para saltar al contenido y el control de contraseña se activaron con teclado. Se comprobó ausencia de desbordamiento horizontal en las cuatro pantallas principales.
- Pruebas de frontend: 253 Vitest y 11 Jest aprobadas en la regresión del incremento. Tras los ajustes finales de presentación se repitieron 48 pruebas dirigidas de aplicación, cuenta y ganaderías, todas aprobadas. TypeScript y build PWA correctos con 12 recursos en el precaché. El backend se empaquetó con Maven en modo offline y se usó en la prueba Chrome. La suite de backend no era necesaria para este cambio.
- La evidencia seleccionada se conserva en la galería definitiva. La prueba del resumen recuperable queda registrada en la validación anterior. Quedan por validar con personas un recorrido completo con lector de pantalla y la experiencia en dispositivos físicos.
- El resumen se limita a consultas existentes. Quedan para sus etapas los indicadores que necesiten un agregado adicional, el catálogo renovado y la PDP, y las otras funciones de identidad.
- El 4 de diciembre de 2026 la consulta externa al endpoint de salud académico agotó el tiempo de conexión y no hubo respuesta HTTP. La excepción documentada venció a las 13:58:56, hora de Lima. El perfil de AWS CLI moderno indicó sesión caducada al intentar leer EC2. Queda pendiente revisar el grupo de seguridad de la instancia con una sesión autorizada y retirar la regla académica de entrada TCP 443 si sigue presente. [Ventana académica y cierre](../08-sprint-3/README.md)
