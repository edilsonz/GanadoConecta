# Matriz funcional de GanadoConecta

Esta matriz referencia los catálogos originales de [22 requisitos](01-analisis-de-sistema/03-requisitos-funcionales.md), [23 historias](01-analisis-de-sistema/02-historias-de-usuario.md) y [tres actores humanos](01-analisis-de-sistema/01-actores.md). ACT01 es productor e integrante autorizado según rol; ACT02, visitante o interesado; ACT03, administrador. EXT01 sigue siendo un sistema externo. «Evidencia» enlaza a las tareas de la SPEC, con enlaces al contrato y al plan en el [índice SDD](../specs/README.md).

La [consolidación de la interfaz](05-preparacion-implementacion/36-consolidacion-ux.md) aporta evidencia transversal de navegación para los flujos privados y el catálogo. Los contratos de la matriz conservan su alcance.

Los [criterios UX01–UX07](../specs/SPEC-01-registro-ganado-offline/experiencia-etapa-1.md) se vinculan con la [validación inicial](05-preparacion-implementacion/37-etapa-1-consolidacion-ux.md) y el [cierre aprobado de la Etapa 1](05-preparacion-implementacion/38-alta-fidelidad-ux.md#ajustes-finales-de-la-etapa-1). La evidencia cubre portada, acceso, registro, tablero, permisos, agenda, reportes, teclado y PWA en Chrome HTTPS. Queda pendiente la revisión con lector de pantalla y dispositivos físicos.

La [auditoría funcional](AUDITORIA-FUNCIONAL.md) complementa esta matriz con el
estado de cada RF y HU, evidencias ejecutadas y brechas observadas.
La [matriz de calidad del Sprint 2](07-sprint-2/matriz-calidad.md) relaciona
los escenarios EC01–EC13 con decisiones, pruebas y resultados.

| RF | HU asociadas | Actores | Evidencia o alcance pendiente |
|---|---|---|---|
| RF01 | HU01, HU22 | ACT01 | [SPEC-01](../specs/SPEC-01-registro-ganado-offline/tasks.md) y [SPEC-04](../specs/SPEC-04-acceso-familiar/tasks.md) cubren el acceso mínimo y familiar. [SPEC-13](../specs/SPEC-13-identidad-cuentas/tasks.md) cubre verificación, recuperación, perfil, sesiones, primera contraseña (CI08) y piloto SMTP (CI09) en la rama de Etapa 2. Recepción de cinco mensajes Resend confirmada por el responsable. Pendientes el dominio remitente y la activación de producción en Etapa 7, y la comparación de UUID con Google real tras la primera contraseña. |
| RF02 | HU02, HU21 | ACT01 | [SPEC-01](../specs/SPEC-01-registro-ganado-offline/tasks.md), [SPEC-06](../specs/SPEC-06-alta-masiva/tasks.md). Edición pendiente. |
| RF03 | HU03 | ACT01 | [Sanidad](../specs/SPEC-02-seguimiento-sanitario/tasks.md), [reproducción](../specs/SPEC-03-reproduccion-partos-genealogia/tasks.md), [peso](../specs/SPEC-05-historial-peso/tasks.md). Cobertura productiva parcial. |
| RF04 | HU04, HU23 | ACT01 | [SPEC-02](../specs/SPEC-02-seguimiento-sanitario/tasks.md) y [SPEC-07](../specs/SPEC-07-calendario-campanas/tasks.md). Baño individual en interfaz pendiente. |
| RF05 | HU05, HU19 | ACT01 | [SPEC-03](../specs/SPEC-03-reproduccion-partos-genealogia/tasks.md). Cálculo automático de parto pendiente. |
| RF06 | HU06 | ACT01 | [SPEC-05](../specs/SPEC-05-historial-peso/tasks.md). Otros indicadores pendientes. |
| RF07 | HU07 | ACT01 | [SPEC-07](../specs/SPEC-07-calendario-campanas/tasks.md). Calendario mensual, semanal y agenda; avisos internos configurables. Entrega externa pendiente. |
| RF08 | HU08, HU20 | ACT01 | [SPEC-12](../specs/SPEC-12-analisis-alertas-asistente/tasks.md). Análisis descriptivo de registros confirmados, con procedencia y fechas. Inferencia mediante modelo pendiente. |
| RF09 | HU09 | ACT01 | [SPEC-12](../specs/SPEC-12-analisis-alertas-asistente/tasks.md). Avisos internos de hoy y vencidos a partir de la agenda. Criterios por tendencias pendientes. |
| RF10 | HU10 | ACT01 | [SPEC-11](../specs/SPEC-11-reportes-ganaderos/tasks.md). Reportes sanitarios, reproductivos, de peso y de actividades. Inventario y exportaciones privadas con los mismos filtros. |
| RF11 | HU11 | ACT03 | [SPEC-10](../specs/SPEC-10-administracion-usuarios/tasks.md). Consultas, estadísticas, cambios de estado y permiso administrativo auditados. Protección del último administrador activo. |
| RF12 | HU12 | ACT01 | [SPEC-08](../specs/SPEC-08-catalogo-anuncios/tasks.md). Gestión privada, vista previa y almacenamiento local de fotos. |
| RF13 | HU13 | ACT02 | [SPEC-08](../specs/SPEC-08-catalogo-anuncios/tasks.md). Búsqueda, filtros y paginación públicos, PDP, galería, favoritos y comparación (CA08-05–09). Cierre visual con tabla por atributos, vistas adaptables y foco en diálogos. |
| RF14 | HU14 | ACT01 | [SPEC-08](../specs/SPEC-08-catalogo-anuncios/tasks.md). Publicar, pausar y retirar. |
| RF15 | HU15 | ACT01 | [SPEC-09](../specs/SPEC-09-ventas-moderacion/tasks.md). Venta y cierre transaccionales online. La lectura pública comprueba vigencia también en detalle, fotos, favoritos y selección de comparación. |
| RF16 | HU16, HU17 | ACT01, ACT02, ACT03 | [SPEC-09](../specs/SPEC-09-ventas-moderacion/tasks.md). Recepción deshabilitada mientras se aprueba la política; revisión autorizada y retiro auditado. |
| RF17 | HU18 | ACT01 | [SPEC-01](../specs/SPEC-01-registro-ganado-offline/tasks.md), [sincronización sanitaria](05-preparacion-implementacion/32-sincronizacion-sanitaria-offline.md). Alcance offline parcial. |
| RF18 | HU19, HU12 | ACT01, ACT02 | [SPEC-03](../specs/SPEC-03-reproduccion-partos-genealogia/tasks.md) y [SPEC-08](../specs/SPEC-08-catalogo-anuncios/tasks.md). Proyección pública limitada y optativa. |
| RF19 | HU20 | ACT01 | [SPEC-12](../specs/SPEC-12-analisis-alertas-asistente/tasks.md#fase-2--validación-local-de-rf19). Asistente local con Qwen3, registros propios y citas verificados en Chrome. Corpus de orientación general pendiente. |
| RF20 | HU21 | ACT01 | [SPEC-01](../specs/SPEC-01-registro-ganado-offline/tasks.md) y [SPEC-06](../specs/SPEC-06-alta-masiva/tasks.md). |
| RF21 | HU22 | ACT01 | [SPEC-04](../specs/SPEC-04-acceso-familiar/tasks.md) y [SPEC-01](../specs/SPEC-01-registro-ganado-offline/tasks.md). Acceso vigente en servidor y al sincronizar. |
| RF22 | HU23 | ACT01 | [SPEC-02](../specs/SPEC-02-seguimiento-sanitario/tasks.md) y [SPEC-07](../specs/SPEC-07-calendario-campanas/tasks.md). |


## Etapa 5 de la versión final

Relaciona el alcance de planificación y campañas con SPEC-07, la consulta y exportación de reportes con SPEC-11, el acceso familiar con SPEC-04, la administración de plataforma con SPEC-10 y la moderación con SPEC-09. [Mapa de contratos y verificación](06-evaluacion-sdd/matriz-trazabilidad.md#etapa-5-de-la-versión-final).
