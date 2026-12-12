# Modelo de datos conceptual y reglas — propuesta, no migraciones

> **Estado de consolidación:** las 16 decisiones aprobadas por el responsable
> del proyecto se integran en la [base consolidada](05-consolidacion-arquitectonica.md).
> Los detalles de este documento que no figuren como aprobados allí siguen
> siendo propuestas pendientes de SPEC. No hay implementación ni pruebas funcionales.

## Entidades centrales

| Entidad | Campos esenciales propuestos | Reglas |
|---|---|---|
| Usuario | id UUID, nombre, credenciales, estado | Cuenta individual, no compartir contraseñas |
| Ganaderia | id UUID, nombreVisible, propietarioUsuarioId, estado | Espacio de trabajo compartido |
| Membresia | id, ganaderiaId, usuarioId, rol, estado | `propietario`, `editor`, `lector`; revocación comprobada en backend |
| Animal | id UUID, ganaderiaId, sexo, nombreOpcional, areteTextoOpcional, razaOpcional, fechaNacimientoOpcional, categoria, estado, version | UUID es identificador; arete puede repetirse si no se valida, advertir duplicados dentro de ganadería |
| Parentesco | animalId, tipo (`madre`/`padre`), progenitorAnimalId o referenciaExterna, fuente, verificado | Referencia opcional; evitar ciclos, sexo incompatible y autocontención |
| Nacimiento | id, madreId, fecha, observaciones | Una madre y varias crías relacionadas; padre opcional |
| RegistroPeso | id UUID, animalId, fecha, valorKg, autorId, origen, estado | Fecha, unidad y rangos; advertencias de valores anómalos |
| CampanaSanitaria | id UUID, ganaderiaId, tipoActividad, fecha, descripción, responsable, estado | La campaña no implica que todos fueron atendidos |
| AplicacionSanitaria | id UUID, campanaId opcional, animalId, fecha, resultado, productoOpcional, dosisOpcional, viaOpcional, proximaFechaOpcional, observacionesOpcional | Registrar por animal efectivamente tratado, no asumir aplicación masiva automática |
| ActividadCalendario | id, ganaderiaId, alcance, fecha, tipo, estado | Alcance: individual, selección de animales o todos; registrar destinatarios |
| Anuncio | id, animalId, título, descripción, precioSolicitado, ubicacionGeneral, contactoAutorizado, mostrarGenealogia, estadoPublicacion, estadoModeracion | Proyección pública con campos permitidos; `mostrarGenealogia=false` por defecto |
| Foto | id, animalId o anuncioId, referenciaObjeto, propietario, permisoVisualizacion, tamaño, formato | Binario fuera de PostgreSQL, metadata adentro |
| OperacionSincronizacion | operationId UUID, actor, ganaderia, entidad, tipo, recibidoEn, resultado, hashPayload opcional | Dedupe server-side, manejo de conflictos |
| TareaPersistente | id, tipo, estado, intentos, reintentoEn | Ya prevista en ADR-09; análisis/notificaciones, no confundir con sync |
| FuenteConocimiento | id, título, URL/documento, organismo, fecha, revisadoEn, estado | Solo fuentes aprobadas para explicación general IA |

### Relación de genealogía

- Padre/madre pueden ser registros `Animal` de la misma ganadería o referencias externas controladas.
- La ascendencia puede estar incompleta. Indicar al usuario «No registrado».
- No representar como pedigrí certificado aquello declarado sin evidencia.
- El parentesco público puede requerir ocultar nombres/identificadores de terceros o información no autorizada; publicar solo una proyección explícita.

### Ciclo de vida de vacunos

- Estados principales: `ACTIVO`, `VENDIDO`, `FALLECIDO` (se pueden ampliar mediante especificación).
- `sexo`: `HEMBRA` o `MACHO` (otras necesidades de registro veterinario deberán discutirse si surgen).
- Categorías iniciales: `TERNERA`, `VAQUILLA`, `VACA`, `TERNERO`, `TORETE`, `TORO` (respetar las denominaciones de la interfaz).
- Evitar avance automático basado solo en edad: `VACA` exige registro de primer parto o confirmación con respaldo según regla definida; `TORO` requiere condición de reproductor reconocida.
- Animal sin fecha de nacimiento podrá tener categoría declarada o quedar `SIN_CLASIFICAR` hasta confirmación.
- Venta actualiza estado y cierra anuncios activos en **una transacción**, conserva registros históricos (ADR-04/08).

## Reglas de acceso iniciales

| Operación | Propietario | Editor familiar | Lector familiar |
|---|---|---|---|
| Ver animales e historiales privados de la ganadería | Sí | Sí | Sí |
| Registrar peso, vacunación, nacimiento | Sí | Sí | No |
| Gestionar miembros | Sí | No | No |
| Publicar anuncio/cerrar venta | Sí | No | No |

## Decisiones para implementación SDD

1. Prevenir códigos de arete duplicados detectables dentro de una ganadería, sin rechazar animales sin arete; un solo código familiar como «H.P.» puede representar marca de propiedad y no identificación individual.
2. Elegir cómo modelar el nombre frontal y marca posterior del arete sin confundirlos con `Animal.nombre` ni la `Ganaderia`: campos opcionales `areteFrente`, `areteReverso`, `codigoArete` solo si son relevantes. No imponer número de arete obligatorio.
3. En carga CSV definir máximo de filas, previsualización, errores por fila, idempotencia y confirmación antes de guardar.
4. En campañas colectivas confirmar animales aplicados, no aplicados y pendientes; el editor puede registrar los hechos, pero no definir tratamientos médicos mediante IA.
5. En venta offline advertir la demora pública; limitar publicación de anuncios a conexión en primera entrega si es necesario.

### Gestión privada avanzada (SPEC-14)

Flyway V26 habilita versiones positivas en `ganado.animal` y mantiene las versiones de los comprobantes de alta. Una edición conserva sexo, UUID, ganadería, creador, fecha de creación y estado comercial. La auditoría privada `ganado.edicion_animal` registra solo los campos que cambiaron, con actor, instante y versión.

`ganado.foto_ficha` reserva cinco posiciones por animal y una sola principal. El JPEG y su miniatura se almacenan en `fichas/` bajo el directorio de fotografías configurado. El adaptador compensa una escritura revertida y registra retiros confirmados en `ganado.foto_ficha_retirada` para reintentar su eliminación en operaciones posteriores. Un cierre abrupto puede dejar un archivo de carga huérfano sin referencia. La revisión operativa debe comparar sus UUID con PostgreSQL antes de retirarlo. Las fotos comerciales conservan su ciclo independiente.

El QR codifica HTTPS más el UUID opaco del animal. La resolución consulta membresía vigente. La etiqueta local funciona desde los dispositivos con acceso al origen configurado.

El refinamiento visual de SPEC-14 conserva V26 y los DTO existentes. El dato de identificación elegido para imprimir una etiqueta se conserva en memoria mientras el diálogo permanece abierto. No pasa al almacenamiento ni al contenido del QR.


## Extensiones de la Etapa 5

- **V27.** `sanidad.actividad_agenda` conserva identidad, participantes y estado clínico. Admite versiones consecutivas y cancelación auditada con fecha y actor, mutuamente excluyente de la finalización. `sanidad.preferencia_recordatorio` asocia una anticipación de 0 a 30 días a cada usuario y ganadería.
- **V28.** `identidad.auditoria_ciclo_cuenta` registra acciones administrativas, actor, cuenta afectada, motivo y fecha. Se conserva la bitácora de consultas previa. La suspensión usa el estado inactivo existente y revoca las sesiones.
- Los documentos exportados son proyecciones bajo demanda. No se guardan en PostgreSQL, Redis, IndexedDB, Service Worker ni volúmenes de fotografías. La pantalla y la descarga comparten filtros y reglas de agregación. Una modificación concurrente de los datos puede reflejarse en una descarga posterior.
- El refinamiento conserva V27 y V28. La auditoría administrativa identifica al actor y a la cuenta afectada con sus UUID y resuelve sus correos actuales al consultar. La suspensión conserva titularidad, membresías, invitaciones, pendientes e historiales. Los anuncios mantienen su estado de publicación y se gestionan con el permiso independiente de moderación.
- El cierre de seguridad reutiliza `identidad.prueba_cuenta` con finalidad `REAUTENTICAR`. El registro conserva la huella, el actor, la versión de seguridad, la sesión y el ámbito estable de la mutación. Las acciones de cuenta incluyen la huella del motivo normalizado. El consumo se confirma junto con la mutación y su auditoría. V1–V28 permanecen sin cambios.

## Persistencia de Etapa 6
La conversación vive en memoria. La base PostgreSQL mantiene V28. IndexedDB V4 incorpora una proyección básica y revocable por cuenta y ganadería en `fichasPreparadas`, independiente de los sobres pendientes, los recibos y el almacenamiento de fotografías.

### IndexedDB V4 — Fichas cifradas

El almacén `fichasPreparadas` admite sobres de formato 1, con ámbito usuario/ganadería, fecha de preparación, vencimiento y revisión autenticados. El contenido cifrado contiene el nombre de la ganadería y únicamente los campos básicos de las fichas seleccionadas. Sal e IV se conservan con el sobre. La frase y la clave de descifrado permanecen fuera de IndexedDB. Los almacenes previos se mantienen, incluidos los recibos. La marca opcional `archivadaEnLocal` excluye conflictos y rechazos de validación de la cola activa sin borrar ni modificar el sobre original. PostgreSQL permanece en V28.

### IndexedDB V5 — Cola cifrada

`llavesColaOffline` conserva únicamente el envoltorio AES-GCM de la clave de datos por ámbito. El almacén de altas y el almacén histórico de sanidad conservan los índices técnicos. El segundo admite el discriminante `PESAJE` y aplica las mismas reglas de lease. El cuerpo y el recibo tienen sobres separados y datos asociados por ámbito, operación, recurso y tipo. El cifrado y la comprobación del contenido ocurren fuera de la transacción. La transacción compara el original, el contexto y la revisión de la clave antes de sustituir los registros del ámbito. Los registros descartados conservan tanto su sobre como la marca de archivo. V1–V28 de PostgreSQL permanecen intactas. Los recibos exactos reutilizan las filas ya confirmadas.

La frase privada es independiente de la contraseña. PBKDF2-HMAC-SHA256 con 600 000 iteraciones y sal aleatoria deriva la clave que envuelve el material de datos. AES-256-GCM protege los contenidos con IV aleatorios y datos asociados. La rotación comprueba la revisión y el acceso antes de confirmar la copia y su clave envuelta. Los ámbitos antiguos mantienen su formato hasta la migración autorizada. Perder la única frase puede dejar inaccesibles los sobres originales; expiración, logout y revocación no los borran.
