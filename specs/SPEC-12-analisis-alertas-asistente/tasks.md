# Tareas · SPEC-12

- [x] CA12-01/03. Proyección de análisis, fechas inclusivas, resultados de peso y aislamiento en PostgreSQL.
- [x] CA12-02/03. Avisos internos, estados, ausencia de duplicados en consultas repetidas y segregación.
- [x] CA12-03/04. Navegación, estados de error y disponibilidad del asistente.
- [x] TypeScript, build PWA y Chrome con HTTPS y datos sintéticos.
- [x] CA12-05. Validar inferencia local, siempre de solo lectura, para registros propios autorizados.
- [ ] Aprobar y validar el corpus para la orientación general de RF19.
- [ ] RF09. Acordar qué tendencias requieren seguimiento y sus fuentes antes de generar avisos por tendencias.

## Evidencia del incremento

- PostgreSQL Docker 17.12, base nueva aislada, Flyway V1–V17. La regresión
  dirigida pasó 18 pruebas de integración (4 de análisis, 4 de reportes y
  10 de sanidad/agenda) y 2 unitarias de agenda. Se comprobaron 401 y 403,
  revocación, intervalos inclusivos, fechas en Lima, campañas colectivas sin
  alertas duplicadas y retiro del aviso al completar la actividad.
- React: 244 pruebas aprobadas en 37 archivos, incluidas las 4 nuevas.
  TypeScript y build PWA correctos. Tras ajustar el contraste, se repitieron
  compilación y Chrome.
- Chrome headless por HTTPS, con Spring Boot y la misma base aislada. Se
  comprobaron el filtro por animal, la diferencia de 15 kg entre los dos
  pesajes sintéticos, los datos confirmados, la actualización de alertas y
  el cambio a una ganadería vacía. Se guardaron capturas locales de 360,
  768 y 1440 px, sin desbordamiento horizontal y con contraste de las tarjetas
  comprobado. El asistente informó que no estaba disponible.
- La prueba de inferencia y la degradación del asistente se registran en la fase 2.

## Fase 2 · Validación local de RF19

- Python 3.14.5 y dependencias fijadas en un entorno virtual. `pip check`
  correcto. Ollama portable 0.40.17 y pesos oficiales `0edcdef34593` en la
  caché ignorada. Nube desactivada y servidor en loopback.
- Regresión dirigida de Spring con PostgreSQL 17.12 aislado: 21 pruebas
  aprobadas. Tras agrupar los dos pesajes se repitieron únicamente las 4 de
  RF19. Incluyeron referencias, CSRF, origen, aislamiento y revocación
  durante la inferencia con un motor controlado.
- FastAPI: 4 pruebas dirigidas aprobadas tras el cambio de selector, incluida
  salida inválida y demora controlada. La petición HTTP sin credencial produjo 401.
- React: 247 pruebas aprobadas y build PWA con TypeScript correcto.
- Chrome headless por HTTPS: el asistente comunicó indisponibilidad con
  FastAPI detenido mientras los 15 kg de diferencia siguieron accesibles
  por el análisis determinista en PostgreSQL. Se repitió con FastAPI activo
  y Ollama inaccesible. La interfaz no desbordó a 360, 768 ni 1440 px.
- El 21 de noviembre de 2026 se reanudó la prueba. Verificación SHA-256 de los
  seis componentes del modelo ya descargado. Ollama registró 2,61 GiB de VRAM
  para el modelo y ejecutó 37 de 37 capas en la RTX 2060. La
  primera consulta directa tardó 8,90 s, incluidos 7,35 s de carga. Las
  otras seis de ese ensayo tuvieron una mediana de 0,84 s. El ensayo inicial
  acertó 6/7 preguntas y devolvió un solo pesaje al pedir los dos.
- Tras separar el último pesaje, la pareja y la variación como hechos
  verificables, la selección de Ollama a través de FastAPI aprobó 8/8
  preguntas sintéticas en español. En caliente, 0,43 a 1,10 s y mediana de
  0,52 s según tiempos HTTP. La evaluación es funcional sobre esos casos.
- Chrome HTTPS recorrió React → Spring Boot → FastAPI → Ollama con PostgreSQL
  aislado. Verificó cinco preguntas con inferencia real, el rechazo de una
  instrucción ajena y la respuesta sin datos al cambiar de ganadería. El chat
  mostró los pesajes de 120 y 135 kg, la variación de +15 kg y sus dos fechas.
  Las seis consultas que invocaron al modelo tardaron 0,52 a 1,04 s desde el
  envío hasta el mensaje visible. Se guardaron capturas locales a 360, 768 y
  1440 px. Chrome fijó solo la huella del certificado original de Vite para
  conservar HTTPS, cookies seguras y CSRF.
- En el entorno anterior hubo cargas en frío que agotaron el plazo e incluso
  una carga exitosa de 77 s. La prueba final reutilizó los pesos en una carpeta
  temporal de C:. Conviene precargar en el equipo de la sustentación. Quedan
  pendientes la orientación general y pruebas de calidad con un conjunto mayor.

## Validación Etapa 6
- Chrome HTTPS ejecutó 60 preguntas sintéticas definidas en el arnés. Los 42 casos que invocaron Qwen local acertaron hechos, cifras y referencias según lo esperado en ese conjunto. Los 10 casos de inventario fueron deterministas y las 8 abstenciones adversariales ocurrieron antes del modelo. El denominador de inferencia es 42. El banco usa paráfrasis y un conjunto pequeño de hechos.
- Ollama 0.40.17, `qwen3:4b-instruct-2507-q4_K_M`, seis componentes verificados con SHA-256, contexto 2048. Las latencias cálidas de extremo a extremo fueron p50 520 ms y p95 633 ms. La precarga respondió en 20,5 s y el modelo residente informó 2,80 GB en VRAM. Una primera carga sin precarga agotó la espera del recorrido inicial.
- En Chrome se comprobaron pesaje con fecha y referencias, seguimiento, cambio de animal y respuesta sin datos. Al detener FastAPI en el entorno aislado, Chrome verificó 503 para el asistente y 200 para análisis y alertas. FastAPI volvió a quedar activo. El chat se inspeccionó a 320, 390, 768, 1024, 1440 y 1920 px. Quedan pendientes la evaluación en campo y la matriz completa de caídas, concurrencia y accesibilidad con ayudas reales.

### Consolidación Etapa 6

- Chrome y la API REST ejecutaron un segundo banco independiente de 49 casos en tres ganaderías sintéticas. Se fijaron las expectativas con UUID de fuentes, fechas, unidades, cifras y hechos antes de consultar. Qwen intervino en 29 casos (29 correctos), con 3/3 deterministas, 16/16 abstenciones previas y 1/1 denegación por pertenencia. El primer ensayo detectó una expectativa errónea sobre una campaña cuyo animal sí era participante. Tras comprobar esa relación, se corrigió la expectativa, conservando el resultado inicial y repitiendo el banco sin ajustar el modelo.
- En la segunda ejecución, la latencia con Qwen fue p50 557 ms y p95 728 ms. El contexto era 2048 y el modelo `qwen3:4b-instruct-2507-q4_K_M` permanecía residente con 2,80 GB de VRAM asignada por Ollama. El ensayo mide escenarios sintéticos delimitados.
- El asistente tiene una vista independiente de Análisis y alertas. Los valores visuales del pesaje se obtienen de la misma evidencia confirmada y sus referencias. La cancelación detiene la espera en navegador. Sigue pendiente demostrar cancelación efectiva de la inferencia, además del corpus de orientación general todavía desactivado.

### Cierre del alcance de cancelación

React aborta la lectura y descarta una respuesta tardía. Spring Boot usa un adaptador síncrono acotado por plazo y concurrencia. Una desconexión del navegador no confirma que se haya interrumpido la llamada interna, y FastAPI y Ollama no exponen un recibo de cancelación de este contrato. Se mantiene la protección contra respuestas tardías y no se detiene Ollama para cancelar una consulta. Los bancos anteriores y el corpus desactivado se conservan.

Chrome HTTPS comprobó la etiqueta, el foco visible y la visibilidad del compositor a 320, 390, 768 y 1440 px con una altura de 620 px. El recorrido fue solo visual y no ejecutó inferencia ni evaluó un teclado virtual en un dispositivo físico.

En la revisión final se verificó que Spring Boot usa un permiso de concurrencia y lo libera en `finally`, con nueva validación de la sesión y el acceso antes de devolver la respuesta. El cliente HTTP de Spring Boot tiene 2 s para conectar y 30 s de plazo por solicitud. El adaptador local de FastAPI configura 25 s para su operación HTTP hacia Ollama. La regresión definitiva incluyó seis pruebas de integración del asistente, entre ellas el rechazo tras revocar la membresía durante la consulta. Vitest comprobó el descarte de respuestas después de cancelar en el cliente. El transporte síncrono no acredita que se interrumpa el trabajo ya iniciado en Ollama. Se conserva el modelo y no se repitieron los bancos.

### Resultado de los dos bancos

Las ejecuciones finales aprobaron 109/109 casos sintéticos. El primer banco obtuvo 42/42 inferencias, 10/10 respuestas deterministas y 8/8 abstenciones. El segundo obtuvo 29/29 inferencias, 3/3 deterministas, 16/16 abstenciones y 1/1 denegación. La inferencia sumó 71/71 casos; las otras 38 salidas se decidieron sin invocar a Qwen. Estos resultados se limitan a los datos, temas y preguntas de los bancos. El contrato CI de FastAPI y sus pruebas del adaptador son una evidencia distinta.
