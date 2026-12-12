# Tareas — SPEC-10

- [x] CA10-01 Permiso de plataforma y controles de acceso.
- [x] CA10-02 Consultas y pantalla independiente.
- [x] CA10-03 Auditoría y enlace a moderación.
- [x] Pruebas dirigidas. 14 pruebas Java contra PostgreSQL 17.12 aislado con Flyway V17 (3 de administración, 7 de esquema y 4 de catálogo/moderación). 12 pruebas React y TypeScript sin fallos. [Validación conjunta en Chrome](../SPEC-11-reportes-ganaderos/tasks.md#evidencia-conjunta).
- [x] [Validación funcional final en Chrome](../../tests/e2e/evidencia/validacion-spec-10-11.md). Paginación, filtros, totales y auditoría contrastados con PostgreSQL. Permisos de plataforma y moderación verificados por separado.

Para un ensayo aislado, registra una cuenta sintética, localiza su UUID en
la base de pruebas y habilita su fila en `identidad.permiso_administracion`.
Abre «Administración» después de iniciar sesión. La bandeja de moderación
requiere además `identidad.permiso_moderacion` y conserva su auditoría.

En la base aislada, sustituye el marcador por el UUID sintético registrado.

```sql
INSERT INTO identidad.permiso_administracion (usuario_id, habilitado)
VALUES ('UUID_DE_CUENTA_SINTETICA', true);
```


## Incremento de la Etapa 5

- [x] Añadir suspensión, reactivación, alta y revocación del permiso administrativo con auditoría.
- [x] Comprobar revocación de sesiones, permisos separados y protección transaccional del último administrador activo en PostgreSQL. Chrome HTTPS verificó suspensión, reactivación y consulta del historial.
- [ ] Verificar dispositivos físicos y accesibilidad con tecnología asistiva durante la validación externa.

### Cierre de seguridad

- [x] Verificar contraseña local, emitir una prueba de cinco minutos y consumirla en la mutación autorizada. Se conserva la confirmación de la cuenta, el motivo y la auditoría. El retiro de un anuncio exige el permiso independiente de moderación y una prueba vinculada al reporte.
- [x] 33 pruebas Java dirigidas aprobadas, incluyendo integración con PostgreSQL aislado y OpenAPI. Comprueban contraseña correcta e incorrecta, prueba ausente, vencida, usada, de otra cuenta, sesión, acción, objetivo o motivo, y pérdida del permiso después de emitirla. Cubren suspensión, revocación de sesiones, reactivación, membresías preservadas, protección concurrente del último administrador y bloqueo de la cuenta sintética sin contraseña local.
- [x] Chrome HTTPS, dos grupos con cuentas sintéticas. Se verificaron la suspensión con contraseña incorrecta y correcta, la revocación de la sesión anterior, la reactivación, el historial y el rechazo de acceso a los reportes privados. Se comprobó el retiro por API desde Chrome con recepción pública desactivada y un reporte sintético precargado. Vitest aprobó los cinco casos dirigidos, incluido el diálogo de moderación con una bandeja habilitada de ensayo. TypeScript, build PWA y la validación de los contratos OpenAPI en vivo y versionado terminaron correctamente.
- [ ] El flujo privilegiado de una cuenta solo Google requiere configurar primero una contraseña local mediante SPEC-13. El cierre no empleó cuentas Google reales.
