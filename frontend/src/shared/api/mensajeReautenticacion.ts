import { ErrorSolicitudPrivada } from './solicitudPrivada'

export function mensajeReautenticacion(error: unknown): string | undefined {
  if (!(error instanceof ErrorSolicitudPrivada)) return
  if (error.codigo === 'CLAVE_ACTUAL_INCORRECTA') return 'La contraseña actual es incorrecta.'
  if (error.codigo === 'CLAVE_LOCAL_REQUERIDA') return 'Configura una contraseña en Mi cuenta para confirmar esta acción.'
  if (error.codigo === 'PRUEBA_ADMIN_REQUERIDA') return 'La autorización dejó de ser válida. Confirma con tu contraseña actual.'
  if (error.estado === 429) return 'Alcanzaste el límite de intentos. Inténtalo más tarde.'
}
