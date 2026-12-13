# Demostración integral de GanadoConecta

La demostración parte de `145c4c3` y usa exclusivamente la base PostgreSQL
`ganadoconecta_e2e_integral` del Compose aislado. La aplicación usa el
catálogo de prueba, Redis en el puerto 16379 (base lógica 7) y almacenamiento
local separado para imágenes. La fecha de referencia del inventario es
el 28 de noviembre de 2026 en Lima.

## Abrir la aplicación y acceder con cuentas sintéticas

Abre [https://127.0.0.1:15175/](https://127.0.0.1:15175/) y selecciona
**Ganadería Demo GanadoConecta**. Usa un perfil de Chrome dedicado a la demo.
Si el certificado de pruebas no es de confianza, el procedimiento de la
[guía HTTPS](GUIA-DE-SUSTENTACION.md#t4--frontend-https-y-pwa) permite abrir
un perfil independiente fijando su huella pública. Sustituye allí el puerto
por `15175` y usa `.cache/demostracion-integral/chrome` como carpeta de perfil.
Comprueba la vigencia del certificado antes de presentar.

| Perfil | Correo sintético | Qué permite comprobar |
|---|---|---|
| Propietario | `integral-propietario@example.invalid` | Todos los recorridos de la ganadería y gestión familiar. |
| Editor | `integral-editor@example.invalid` | Consultar y registrar. El arnés creó el toro Ébano con este rol. |
| Lector | `integral-lector@example.invalid` | Consultar los 30 vacunos. La API devolvió 403 al intentar un alta válida. |
| Visitante | Sin inicio de sesión | Consultar exclusivamente el catálogo público. |
| Administrador | `integral-admin@example.invalid` | Listar usuarios y ver estadísticas. La API rechazó su acceso a moderación. |
| Moderador | `integral-moderador@example.invalid` | Consultar la cola de moderación. Los reportes públicos siguen desactivados. |

Las claves aleatorias se generan en el archivo ignorado
`.cache/demostracion-integral/cuentas.json`. En una terminal **sin proyectar**,
copia al portapapeles solo la clave del perfil necesario, pégala en
Chrome y limpia el portapapeles al terminar.

```powershell
$perfil = 'propietario'
$demo = Get-Content -LiteralPath .cache/demostracion-integral/cuentas.json -Raw | ConvertFrom-Json
Set-Clipboard -Value $demo.claves.$perfil
Remove-Variable demo
# Tras pegar la clave en Chrome
Set-Clipboard -Value ' '
```

## Arranque y recarga

Abre las terminales desde `D:\GanadoConecta`. Reutiliza los certificados,
las claves RSA, las dependencias y el entorno Python ya preparados según
la [guía de sustentación](GUIA-DE-SUSTENTACION.md#ensayo-y-demostración-en-powershell).

| Terminal | Comando y orden |
|---|---|
| T0 · PostgreSQL y Redis | `./tests/e2e/demostracion-integral.ps1 -Servicio datos`. Si Docker Desktop está apagado, inicia primero con `docker desktop start`. |
| T1 · Ollama | `./tests/e2e/demostracion-integral.ps1 -Servicio ollama`. |
| T2 · FastAPI | `./tests/e2e/demostracion-integral.ps1 -Servicio ia`. |
| T3 · Spring Boot | `./tests/e2e/demostracion-integral.ps1 -Servicio api`. Espera que Flyway confirme la base dedicada y `http://127.0.0.1:18085/api/health` responda `UP`. |
| T4 · PWA HTTPS | `./tests/e2e/demostracion-integral.ps1 -Servicio web`. Abre la URL indicada arriba. |

Si aún faltan compilados, genera primero el JAR con
`mvn.cmd -f backend/pom.xml -B -ntp -DskipTests package` y ejecuta
`npm.cmd --prefix frontend run build`. Antes de abrir el asistente,
precarga el modelo en T0.

```powershell
$carga = @{
  model = 'qwen3:4b-instruct-2507-q4_K_M'
  keep_alive = '20m'
  options = @{ num_ctx = 2048; num_batch = 64 }
} | ConvertTo-Json -Depth 4
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:11439/api/generate `
  -ContentType 'application/json' -Body $carga -TimeoutSec 180 | Out-Null
```

Con la API lista, la primera carga usa estos comandos en T0. La creación de
cuentas, membresías y registros funcionales pasa por la API REST. Los
permisos de plataforma se dan de alta por el operador local, mediante los
dos registros de aplicación previstos para ese propósito. El comando
`permisos` valida el nombre de la base y los dos correos sintéticos antes
de escribir. Los roles de ganadería se crean con invitaciones reales.

```powershell
$env:GC_DEMO_BASE = 'ganadoconecta_e2e_integral'
node tests/e2e/demostracion-integral.mjs --solo-cuentas
./tests/e2e/demostracion-integral.ps1 -Servicio permisos
node tests/e2e/demostracion-integral.mjs
```

Para repetir la carga, conserva el archivo local de cuentas y ejecuta el
último comando. Los UUID y la fecha base se conservan. El arnés reenvía
los contratos idempotentes con sus mismos identificadores y consulta los
estados de publicaciones y agenda antes de crear. La recarga se comprobó
contra la misma base, sin duplicar altas ni registros clínicos. Para repetir
las capturas usa `node tests/e2e/demostracion-integral-chrome.mjs`. El
arnés pasa a un contexto nuevo por perfil y guarda evidencia en el directorio
de demostración. Si el alta del ensayo offline ya existe, verifica una sola
copia y conserva la captura original del pendiente.

## Inventario y comprobaciones

| Módulo | Datos contrastados con la API o PostgreSQL aislado |
|---|---|
| Ganado | 30 vacunos en la ganadería principal, cinco por raza. 26 activos y cuatro vendidos. El listado de Chrome cargó los 30 en dos páginas. Hay un alta adicional de ensayo en **Ganadería Demo Offline**. |
| Sanidad | 31 eventos, con siete vacunaciones, seis desparasitaciones, seis baños, seis tratamientos y seis revisiones. Todos son demostrativos. |
| Reproducción y genealogía | Seis montas, 12 evaluaciones, seis partos y 12 enlaces madre/padre. Las fechas probables fueron proporcionadas como datos sintéticos. |
| Peso | 72 mediciones, seis por cada uno de 12 animales. Lucero registró 470, 475, 480, 485, 490 y 495 kg entre junio y noviembre. |
| Agenda y alertas | Siete actividades, tres colectivas, dos completadas y cinco pendientes en PostgreSQL. Se observó una campaña completada con solo un participante confirmado y una actividad ordinaria completada. El tablero y las alertas usan los datos confirmados. |
| Catálogo y ventas | Ocho anuncios, tres publicados, uno pausado y cuatro cerrados por venta. Las cuatro ventas conservaron las seis mediciones de cada animal vendido. La segunda página del filtro sintético quedó vacía con ese volumen y el catálogo solo mostró campos públicos. Se verificó la lectura de caché en Redis y la desaparición de anuncios tras vender. |
| Identidad | Cinco cuentas y cuatro membresías, tres en la ganadería principal y una en la de ensayo offline. La API aplicó separación entre administración y moderación, lectura y escritura, y denegó a una cuenta ajena el acceso a la ganadería. |
| Offline | Chrome registró un alta pendiente en IndexedDB y la sincronizó al recuperar conexión. PostgreSQL conservó una única alta en la ganadería de ensayo. La PWA reabrió la portada sin red. |

### Inventario para ilustraciones de animales

El [inventario de los 30 vacunos](../../tests/e2e/evidencia/demostracion-integral/inventario.json)
incluye UUID, arete, nombre, raza, sexo, categoría, fecha de nacimiento,
edad en días en la fecha de referencia, estado y relaciones conocidas.
Incluye color orientativo, destino posible de la ilustración y un texto
sugerido por animal para generar la imagen con ChatGPT. Los colores son
instrucciones visuales del inventario. Las futuras imágenes deberán
identificarse como ilustraciones de vacunos sintéticos.

### Inferencia real

Chrome consultó **Lucero** en **Análisis y alertas → Asistente** con
Spring Boot, FastAPI y Qwen3 local. Los pesos y las fechas se contrastaron
con PostgreSQL. El [registro del navegador](../../tests/e2e/evidencia/demostracion-integral/chrome.json)
conserva las respuestas y fechas de origen.

| Pregunta enviada | Respuesta comprobada |
|---|---|
| ¿Cuánto cambió el peso entre sus últimos pesajes? | +5 kg entre el 14 de octubre y el 13 de noviembre. |
| ¿Cuáles son los dos últimos pesos registrados de Lucero? | 490 y 495 kg, con ambas fechas. |
| ¿Qué registros sanitarios constan para Lucero? | Seis registros fechados, incluidas las dos vacunaciones. |
| ¿Qué eventos reproductivos constan para Lucero? | Evaluación confirmada del 3 de marzo y monta del 2 de enero. |

El cambio entre el primer y el último pesaje de Lucero es +25 kg y se
puede mostrar en el historial. Para el asistente, usa preguntas sobre un
tema y un animal. El resumen libre de varios módulos y la orientación
general quedan fuera de este recorrido.

### Índice de capturas

Los nombres se refieren a
[tests/e2e/evidencia/demostracion-integral](../../tests/e2e/evidencia/demostracion-integral/).

| Archivos | Vista |
|---|---|
| `01-portada.png` a `04-ficha.png` | Portada, tablero, listado y ficha. |
| `05-sanidad.png` a `09-agenda.png` | Historial sanitario, reproducción, genealogía, peso y campañas. |
| `10-catalogo.png` a `13-reportes.png` | Catálogo, venta, familia y reportes. |
| `14-asistente.png` y `15-administracion.png` | Inferencia con fuentes y administración. |
| `16-offline-pendiente.png` a `18-pwa-sin-red.png` | Pendiente local, confirmación y reapertura sin red. |

### Límites de esta demostración

- La agenda rechaza programar una fecha pasada. La actividad de hoy puede
  mostrarse como vencida después de su fecha según el calendario de Lima.
- Las ilustraciones individuales se producirán después. El catálogo usa
  la presentación existente para anuncios sin foto. Con tres anuncios
  públicos cabe una sola página poblada y se comprobó el final de lista.
- La cola de moderación queda vacía con los reportes públicos
  desactivados. Se verificó el permiso de consulta del moderador.
- El ensayo de ventas verificó el resultado de cuatro transacciones
  exitosas y la conservación del historial. La reversión ante un fallo
  de cierre está documentada en [EC05](matriz-calidad.md#evidencia-y-límites).
- El recorrido offline muestra altas soportadas y validación de acceso.
  La edición con resolución de conflictos versionados sigue pendiente.
