# SPEC-09 — Ventas y moderación

ACT01/ACT03, HU15/HU16/HU17, RF15/RF16, AC04/AC05 y ADR-04/ADR-08. ACT02 participa en la propuesta de reportes públicos.

- El propietario autorizado registra la venta online. La venta conserva UUID e historiales, marca el animal como vendido y cierra anuncios publicados o pausados en una transacción. Un anuncio no puede publicarse si el animal está vendido. No se registra pago, comprador ni transferencia.
- Recibo de venta de una sola operación por animal. El mismo actor y UUID de operación recuperan el resultado original; cualquier otra operación para la venta ya registrada obtiene conflicto.
- Un administrador activo se habilita mediante un permiso de plataforma independiente de las membresías. Consulta reportes con motivo y el título o estado del anuncio, sin acceder a historiales privados. Puede desestimar o retirar. Se registra actor, momento y decisión.
- Los reportes admiten motivo de 5 a 1000 caracteres y se asocian a un anuncio publicado. **Pendiente de aprobación:** autenticación obligatoria para reportar. La recepción se mantiene deshabilitada en la configuración predeterminada. El modo autenticado queda como propuesta verificable en entorno aislado. Si se aprueba el modo público, requiere definir controles de abuso y privacidad antes de activarse.

| Criterio | Verificación |
|---|---|
| CA09-01 | La venta es transaccional, conserva ficha e historiales, y no se duplica. |
| CA09-02 | Roles de la ganadería no otorgan acceso a moderación ni el permiso administrativo da acceso a fichas. |
| CA09-03 | Retiro administrativo excluye anuncio y fotos, conserva decisión auditada y rechaza cambios incompatibles. |
| CA09-04 | El reporte requiere motivo y la política pendiente mantiene bloqueada su recepción predeterminada. |

La Etapa 3 reutiliza el estado fuente de SPEC-09. Los anuncios cerrados o
retirados no forman parte de la PDP pública, fotos, favoritos visibles,
comparación ni sugerencias. Su disponibilidad pública se comprueba
en PostgreSQL y el catálogo invalida su revisión en Redis. El permiso de
moderación sigue siendo independiente de la vista previa del propietario.


## Ampliación de la Etapa 5

CA09-05. El permiso de moderación autoriza un inventario limitado de anuncios e historial de decisiones. La recepción pública de reportes permanece desactivada mientras su política esté pendiente de aprobación. Se conservan la separación de permisos y el historial de venta.


## Refinamiento para el cierre

El inventario de moderación presenta separadamente los estados de los anuncios. La lista pendiente de reportes se muestra únicamente si la API confirma que la recepción está habilitada. Los moderadores conservan el historial de decisiones. La política pública continúa pendiente. Para retirar mediante un reporte, `POST /api/v1/moderacion/reportes/{id}/revision/reautenticacion` comprueba la contraseña actual y emite una autorización para ese reporte. La decisión `RETIRADO` requiere esa autorización y vuelve a comprobar el permiso de moderación antes de consumirla en la transacción. La decisión `DESESTIMADO` conserva el permiso, la auditoría y el flujo previo. La recepción pública sigue desactivada por defecto.
