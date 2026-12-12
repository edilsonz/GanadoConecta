# Matriz de trazabilidad de los 16 criterios de evaluación

**Estado:** revisión documental del 15 de noviembre de 2026. Se usa la rúbrica
transcrita en [ruta SDD](ruta-sdd-rubrica.md); no se dispuso de una fuente docente
adicional ni se verificó aprobación docente. «Disponible» significa documentación,
no software, despliegue ni prueba aprobada.

La [rúbrica vigente](../RUBRICA-DE-EVALUACION.md) enlaza las nuevas
[fuentes y vistas arquitectónicas](../02-arquitectura-software/diagramas/README.md)
y las [pruebas E2E](../../tests/e2e/README.md). La tabla siguiente conserva
la revisión histórica.

Rutas entre comillas invertidas relativas a la raíz del repositorio.
La [matriz de decisiones](../05-preparacion-implementacion/05-consolidacion-arquitectonica.md)
relaciona las 16 decisiones del producto, que son distintas de estos 16 criterios.

| N.º | Criterio | Referencia y trazabilidad | Evidencia disponible | Evidencia pendiente / riesgo |
|---|---|---|---|---|
| 1 | Problema y requerimientos | README; docs/01, RF01–RF22, HU01–HU23, AC01–AC09 | Descripción, actores y requisitos consolidados. | Validación del problema con usuarios y revisión de SPEC; no acreditar evaluación por mera documentación. |
| 2 | Análisis y diseño | docs/03; docs/05-preparacion-implementacion/02-modelo-datos-y-reglas.md; RF18/RF21/RF22 | Responsabilidades, entidades conceptuales y flujos. | Modelo físico, contratos y validaciones; modelo conceptual sigue propuesto. |
| 3 | Alto y bajo nivel | docs/02, docs/03 y docs/04; ADR-01–ADR-15 | Arquitectura y C4 textual consolidados; PNG originales. | Fuentes editables C4 ausentes, regeneración visual pendiente; clases/API/despliegue aún por diseñar. |
| 4 | SDD | specs/plantilla-spec.md; specs/SPEC-01-registro-ganado-offline/; RF01/RF02/RF17/RF21 | SPEC-01, DP01–DP08, plan y tareas aprobados documentalmente el 16 de noviembre de 2026, con rotación de renovación, 18 CA y pruebas trazables. | Fijar versiones, implementar acceso previo y flujo de animales, ejecutar pruebas y aportar evidencias; no declarar software ni SDD completo. |
| 5 | Unitarias e integración | AC04–AC07, EC04–EC07/EC12/EC13; SPEC-01 | Escenarios previstos de permisos, transacciones, adaptadores y sincronización. | Seleccionar herramientas y ejecutar pruebas sobre código real; sin resultados. |
| 6 | E2E | AC08/AC09, EC11–EC12; RF17/RF21 | Flujos de preparación, desconexión, reconexión y errores previstos. | Navegador y app ejecutables; Playwright figura como candidato de la ruta SDD, sin ejecución. |
| 7 | Interfaz y UX | AC08, DA07, RC01; docs/05-preparacion-implementacion/03-interfaces-y-navegacion.md | Español, «Mi ganado», responsividad y flujos propuestos. | Prototipo, accesibilidad y pruebas de tareas; paleta exacta y componentes siguen propuestos. |
| 8 | Escalabilidad frontend/backend | AC03, EC03, DA05, ADR-01/10 | Diseño modular y paginación previstos; PWA. | Mediciones de recursos, volumen, solicitudes y límites; diseño no demuestra escalabilidad. |
| 9 | Escalabilidad de BD | AC01/AC03, ADR-04/10, EC01/EC03 | Índices, relaciones y consultas descritos conceptualmente. | Migraciones, planes de consulta y cargas con crecimiento de datos. |
| 10 | Dominio, DNS y CDN | RC01/RC03; fase 5 de ruta SDD | Objetivo de despliegue y separación de recursos públicos/privados. | Hosting, dominio, HTTPS, DNS y CDN por seleccionar/configurar; sin despliegue. |
| 11 | Caché | RF13, AC01/02/04/05, ADR-11, EC09–EC10 | Redis público, caducidad, invalidación posterior y fallback documentados. | TTL, claves y protección de revocación por concretar; pruebas de acierto/ausencia/caducidad/fallo/reintento. |
| 12 | CI/CD | RC02, AC06; fase 1 de ruta SDD | GitHub Actions propuesto para automatización. | Workflows, entornos y logs de ejecución; no hay pipeline implementado. |
| 13 | Carga k6 | AC01, DA05, EC01–EC03 | Objetivo p95 ≤ 2 s con 100 concurrentes; caché vacía/poblada y fallo de Redis. | Confirmar herramienta k6 en plan, datos, duración y errores; scripts y resultados pendientes, IA/fotos excluidos. |
| 14 | Fuente y BD en GitHub | RC02, ADR-04; README | Repositorio local con documentación y organización SDD. | Código, migraciones, esquema y reproducción de instalación; no se verificó el remoto en esta revisión. |
| 15 | Informe final | docs/01–06 y esta matriz | Material base y registro de pendientes/limitaciones. | Informe final con resultados reales, entorno, métricas y conclusiones. |
| 16 | Presentación y dominio | fase 6 de ruta SDD; ADR y matriz de decisiones | Guion de demostración y decisiones explicadas. | Aplicación ejecutable, demostración, defensa y revisión docente. |

## Comprobaciones de esta revisión

Se revisan correspondencias de códigos, enlaces locales y estado de Git.
Las pruebas unitarias, integración, E2E, carga, seguridad ejecutable, CI/CD,
instalación y despliegue no se ejecutan porque esta tarea es documental.
La existencia de diagramas PNG no demuestra que reflejen las decisiones nuevas.

## Resultados de la comprobación documental

- 42 enlaces locales comprobados, sin destinos ausentes.
- Tablas Markdown comprobadas por número de columnas, sin inconsistencias.
- Códigos RF/HU/AC/RC/DA/ADR citados en ambas matrices encontrados en sus documentos de definición.
- Ambas matrices contienen exactamente las filas 1–16, sin omisiones ni duplicados.
- Inspección visual de los PNG C4 niveles 1–3: reflejan el alcance original; no incluyen todavía las ampliaciones de colaboración, PWA/sincronización e IA conversacional.
- Búsqueda de fuentes editables en el árbol del repositorio: no se encontraron archivos asociados a esos PNG.
- git diff --check sin errores. Índice sin cambios preparados; rama develop, HEAD y main conservados.
- No se ejecutaron pruebas unitarias, de integración, E2E ni de carga. No hay cambios en imágenes ni código.

### Etapa 4 de la versión final

| Alcance | Trazabilidad |
|---|---|
| Listado y ficha privada, roles y continuidad de altas | SPEC-14 CA01, CA02, CA05, CA07 y CA08. SPEC-01, SPEC-04, SPEC-06 y SPEC-13 |
| Edición versionada, auditoría y fotos | SPEC-14 CA02–CA05. SPEC-08 y SPEC-09 para la proyección pública y venta |
| QR, genealogía e historiales | SPEC-14 CA06 y CA07. SPEC-02, SPEC-03, SPEC-05 y SPEC-07 |

[Contratos y aceptación](../../specs/SPEC-14-gestion-ganadera-avanzada/spec.md) · [Plan](../../specs/SPEC-14-gestion-ganadera-avanzada/plan.md) · [Tareas](../../specs/SPEC-14-gestion-ganadera-avanzada/tasks.md)

- El cierre visual y técnico cubre SPEC-14 CA01–CA08. [Regresión y evidencia de permisos, navegación y presentación](../../specs/SPEC-14-gestion-ganadera-avanzada/tasks.md).


### Etapa 5 de la versión final

| Alcance | Contrato y verificación |
|---|---|
| Agenda mensual, semanal e individual; campañas y avisos internos | [SPEC-07](../../specs/SPEC-07-calendario-campanas/spec.md) · integración PostgreSQL de sanidad y pruebas React de agenda |
| Inventario, agregados, PDF y Excel | [SPEC-11](../../specs/SPEC-11-reportes-ganaderos/spec.md) · integración PostgreSQL y lectura del PDF/XLSX generado |
| Integrantes, invitaciones y auditoría | [SPEC-04](../../specs/SPEC-04-acceso-familiar/spec.md) · integración de roles y revocación; transferencia pendiente de aprobación |
| Administración y moderación | [SPEC-10](../../specs/SPEC-10-administracion-usuarios/spec.md) · [SPEC-09](../../specs/SPEC-09-ventas-moderacion/spec.md) · [pruebas de reautenticación, roles y revocación](../../specs/SPEC-10-administracion-usuarios/tasks.md#cierre-de-seguridad); recepción pública de reportes pendiente |

Los contratos expuestos por Spring se describen en [OpenAPI](../07-sprint-2/openapi/README.md).

El [cierre técnico de la Etapa 5](../../specs/SPEC-11-reportes-ganaderos/tasks.md#cierre-técnico-del-refinamiento) reúne la regresión y los recorridos en Chrome HTTPS. La evidencia cubre atención parcial e idempotente, preferencias personales, coherencia entre filtros y exportaciones, permisos separados, suspensión con revocación y auditoría. El caso de primera contraseña se verificó con Mailpit local y una identidad sintética. Se conservan pendientes Google real y las comprobaciones con dispositivos físicos.

### Etapa 6 de la versión final

| Alcance | Contrato y evidencia |
|---|---|
| RF08, RF09 y RF19 | [SPEC-12](../../specs/SPEC-12-analisis-alertas-asistente/tasks.md#validación-etapa-6). Asistente contextual con FastAPI y Ollama, 109 casos sintéticos en dos bancos, 71 de inferencia. Se conserva desactivado el corpus general. |
| RF17 y SPEC-01 CA04–CA16 aplicables | [Validaciones offline](../../specs/SPEC-01-registro-ganado-offline/tasks.md#validaciones-finales-de-etapa-6). Copia privada y cola V5, migración por ámbito, alta provisional, descartes y recibos exactos. Chrome verificó caducidad, rotación, suspensión, revocación, cambio de cuenta y ganadería, reintento entre pestañas y actualización PWA con un envío en curso. |
| Sanidad y peso | [SPEC-02](../../specs/SPEC-02-seguimiento-sanitario/tasks.md#consolidación-etapa-6) · [SPEC-05](../../specs/SPEC-05-historial-peso/tasks.md#pesajes-offline-de-la-etapa-6). La cola compartida conserva sobres y recibos. Los registros pendientes no se agregan a resultados confirmados. |
| Seguridad y regresión | 236 pruebas Maven con PostgreSQL y Redis aislados y 290 Vitest. TypeScript, build PWA, OpenAPI y Compose verificados. Se conserva la evidencia previa de 11 Jest y 8 Python. Permanece intacto Flyway V1–V28. |

La matriz cubre escenarios acotados. Quedan la cuota real de IndexedDB, la evaluación de accesibilidad con dispositivos y ayudas reales y la validación externa. La inferencia local no se exige en CI. Los ámbitos históricos pendientes de migración mantienen su formato anterior.
