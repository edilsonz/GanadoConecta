# Hoja de ruta de GanadoConecta

Los [requisitos originales](01-analisis-de-sistema/03-requisitos-funcionales.md), las [historias](01-analisis-de-sistema/02-historias-de-usuario.md) y los [actores](01-analisis-de-sistema/01-actores.md) definen el alcance. La [matriz](MATRIZ-DE-TRAZABILIDAD.md) sigue los 22 RF y 23 HU; la [rúbrica](RUBRICA-DE-EVALUACION.md) recoge las evidencias docentes.

La [auditoría funcional](AUDITORIA-FUNCIONAL.md) registra las verificaciones,
brechas y el orden recomendado para cerrar requisitos antes de rendimiento e infraestructura.

| Módulo | Incrementos disponibles | Trabajo pendiente |
|---|---|---|
| 1. Autenticación y perfiles | Registro, sesión y logout online. [SPEC-13](../specs/SPEC-13-identidad-cuentas/tasks.md) implementa perfil, verificación, recuperación, Google y SMTP. La Etapa 2 está integrada en develop. El responsable confirmó los cinco mensajes del piloto restringido. | Confirmar el mismo UUID con contraseña y con Google real después de autorizar la primera contraseña. En Etapa 7, remitente propio, configuración SMTP definitiva y autorización separada de la transición de cuentas. |
| 2. Ganaderías y acceso familiar | Creación, membresías, invitaciones de uso único, roles, revocación e historial familiar | Transferencia de titularidad si se aprueba. |
| 3. Registro individual y masivo de ganado | Alta individual, ficha y listado; lote online con resultados por fila | Edición de animales y política de conflictos de edición; formatos de importación si se aprueban. |
| 4. Sanidad, calendario y recordatorios | Vacunas, historial, calendario por período, recordatorios configurables y campañas confirmadas por animal | Captura de baños individuales en la interfaz y entrega externa EXT01. |
| 5. Reproducción, partos y genealogía | Eventos, gestaciones informadas, partos, parentescos y auditoría | Aprobar la regla de cálculo de fecha probable de parto antes de implementarla. La fecha manual sigue disponible. |
| 6. Peso e historial productivo | Peso histórico en kg, variación y gráfico | Definir los demás indicadores productivos con el responsable. |
| 7. Catálogo, anuncios y ventas | Catálogo, anuncios, fotos autorizadas, genealogía acotada, venta y moderación. La Etapa 3 incorpora búsqueda, PDP, favoritos, comparación por atributos y vista previa privada en su rama de revisión. El cierre visual reduce la carga inicial y conserva el funcionamiento PWA. | Etapa 3 aprobada para integración. Pendientes la política de reportes, el proveedor de fotos y la validación con volumen de producción en la Etapa 7. |
| 8. Administración de usuarios | Permiso de plataforma, consultas paginadas, estadísticas, suspensión y reactivación auditadas. Moderación conserva un permiso independiente. | Revisión operativa con datos de prueba de volumen representativo. |
| 9. Reportes y estadísticas | Reportes por fecha y animal, inventario, agregados sanitarios y reproductivos, peso, actividades y descargas privadas PDF y Excel. | Medición con volumen de producción e indicadores posteriores que se aprueben. |
| 10. Inteligencia artificial y alertas | [SPEC-12](../specs/SPEC-12-analisis-alertas-asistente/tasks.md): análisis descriptivo, avisos internos y conversación local de registros propios verificada con FastAPI y Qwen3 en Ollama. | Corpus de orientación general, análisis de patrones mediante modelo y reglas para alertas por tendencias. |

## Aspectos transversales

- **Offline.** Las fichas básicas elegidas se abren con una frase local. La cola cifrada cubre altas individuales, sanidad seleccionada y pesajes de animales confirmados. La edición de fichas sincronizadas, campañas, reproducción y lotes permanecen fuera de ese alcance offline.
- **Seguridad.** Mantener autorización por ganadería, revisión de exposición pública, permisos administrativos separados y operación de credenciales/secretos fuera de Git.
- **Infraestructura y despliegue.** Flyway y Compose para PostgreSQL y Redis local. GitHub Actions ejecuta integración continua. Pendientes proveedor de fotos, entrega EXT01, despliegue, dominio, DNS y CDN.
- **Interfaz.** Espacio del productor con navegación por módulo y ficha por pestañas. La [Etapa 1 aprobada](05-preparacion-implementacion/38-alta-fidelidad-ux.md) incorpora portada, vistas independientes de acceso y registro, selector, tablero con datos confirmados y formularios desplegables. Se verificó en Chrome HTTPS. Queda pendiente la revisión con lector de pantalla y dispositivos físicos. Las [etapas 2 a 6](05-preparacion-implementacion/38-alta-fidelidad-ux.md#plan-de-consolidación) conservan su alcance.
- **Pruebas.** La [auditoría](AUDITORIA-FUNCIONAL.md#pruebas-y-evidencias) registra resultados de PostgreSQL, frontend, PWA, FastAPI y Chrome aislados. El [Sprint 2](07-sprint-2/README.md) reúne planes SQL, evidencia Redis y estado de k6. Quedan pendientes escenarios offline adicionales.
- **Arquitectura.** Consultar las [vistas vigentes y fuentes Draw.io](02-arquitectura-software/diagramas/README.md) para el informe final.


## Etapa 5 en revisión

Calendario y avisos personales, reportes y descargas privadas, historial familiar y ciclo de vida de cuentas consolidan los módulos existentes en una rama de revisión. La transferencia de titularidad y la recepción pública de reportes continúan pendientes de aprobación. La entrega externa de avisos y el funcionamiento offline avanzado mantienen su alcance original. [Trazabilidad de la intervención](06-evaluacion-sdd/matriz-trazabilidad.md#etapa-5-de-la-versión-final).

Se completó el refinamiento visual y técnico para revisión. El [registro de pruebas](../specs/SPEC-11-reportes-ganaderos/tasks.md#cierre-técnico-del-refinamiento) enlaza la evidencia local. Siguen pendientes la política de titularidad y reportes públicos, Google real al repetir la primera contraseña, la revisión con cámara y otros dispositivos físicos, el lector de pantalla y el rendimiento con volumen de producción. El flujo administrativo valida sesión y permiso vigentes, exige motivo, confirmación y contraseña reciente y conserva auditoría. El retiro administrativo de publicaciones aplica la misma protección con el permiso de moderación. Las cuentas que solo usan Google pueden configurar una contraseña con el flujo de identidad aprobado antes de ejercer estas acciones.

## Cierre formal de la Etapa 6

El asistente usa FastAPI y Qwen3 en Ollama para preguntas sobre registros de la ganadería autorizada. Los dos bancos sintéticos sumaron 109 casos aprobados en sus ejecuciones finales, con 71 inferencias reales, 13 respuestas deterministas, 24 abstenciones y una denegación. El corpus general sigue desactivado. La cancelación detiene la espera en el cliente y descarta respuestas tardías. La interrupción de una inferencia iniciada en Ollama sigue sin verificarse. [Evidencia del asistente](../specs/SPEC-12-analisis-alertas-asistente/tasks.md#validación-etapa-6).

IndexedDB V5 cifra el contenido local por cuenta y ganadería mediante AES-256-GCM y PBKDF2-HMAC-SHA256 con 600 000 iteraciones. Con la autorización local de hasta 168 horas se preparan fichas y se pueden registrar altas, eventos sanitarios admitidos y pesajes de animales confirmados. Los pendientes conservan sus identificadores para sincronización, conciliación por recibo exacto o descarte explícito. Chrome verificó reapertura, rotación, suspensión, revocación, coordinación entre pestañas, interrupción de un envío y actualización de la PWA mientras se sincronizaba. [Validaciones offline](../specs/SPEC-01-registro-ganado-offline/tasks.md#validaciones-finales-de-etapa-6).

El cierre usa 236 pruebas Maven y 290 Vitest aprobadas y conserva evidencia previa de 11 Jest y 8 Python. Mantiene V1–V28. Los ámbitos históricos se cifran cuando su titular los migra. La pérdida de la única frase puede dejar inaccesibles sus registros locales y una suspensión o revocación remota se detecta al recuperar la conexión. No se logró reproducir el agotamiento real de cuota de IndexedDB en Chrome con un ensayo seguro. Quedan pendientes la validación externa y las pruebas de accesibilidad con dispositivos y ayudas reales.

## Base para la Etapa 7

- El piloto documentado usa una EC2 t4g.small ARM64 en Ohio y una ventana académica con cierre automático. El dominio DuckDNS, la emisión Let's Encrypt por DNS-01 y la renovación tienen procedimiento documentado. Antes de una nueva publicación se debe verificar el estado real de EC2, DNS, certificado, reglas de acceso y cierre de la exposición anterior. [Sprint 3](08-sprint-3/README.md) · [Publicación EC2](../infra/produccion/PUBLICACION-EC2.md).
- Compose y Nginx preparan Linux AMD64 y ARM64 con PostgreSQL 17.12 Trixie y Redis en redes privadas, persistencia de fotografías y secretos externos a Git. CI empaqueta ARM64, valida Flyway V1–V28 y prueba el arranque. Queda reevaluar el riesgo residual de PostgreSQL y escanear las imágenes elegidas por digest antes de publicar. [Producción](../infra/produccion/README.md) · [OCI ARM64](../infra/produccion/OCI-ARM64.md) · [Seguridad](../infra/produccion/SEGURIDAD-IMAGENES.md).
- Hay procedimientos de copia cifrada, restauración, rollback y comprobación de recursos. La evidencia k6 de Sprint 2 sirve como referencia. En el servidor definitivo quedan por comprobar capacidad, alertas, retención externa de respaldos y restauración periódica. [Recuperación](../infra/produccion/RESPALDO-Y-RECUPERACION.md) · [Sprint 2](07-sprint-2/README.md).
- La IA debe empezar desactivada hasta medir recursos en el servidor. En laboratorio Qwen3 residente informó 2,80 GB de VRAM, con contexto de 2048 tokens. Quedan configurar el dominio remitente y Resend para producción, autorizar el origen HTTPS en Google OAuth y decidir por separado la transición de cuentas heredadas. [Correo](../infra/produccion/CORREO.md) · [Identidad](../specs/SPEC-13-identidad-cuentas/tasks.md).
