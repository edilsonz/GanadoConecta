import { solicitudPrivada } from '../../shared/api/solicitudPrivada'

const ruta = '/api/v1/administracion'

export type AccionCuenta = 'SUSPENDER' | 'REACTIVAR' | 'CONCEDER_ADMIN' | 'REVOCAR_ADMIN'
export type AuditoriaCuenta = { id: number; actorId: string; usuarioId: string; accion: AccionCuenta;
  motivo: string; aplicadoEn: string; actorCorreo?: string; usuarioCorreo?: string }

export async function cambiarCuenta(token: string, usuario: string, accion: AccionCuenta, motivo: string, contrasenaActual: string) {
  const acciones = ruta + '/usuarios/' + encodeURIComponent(usuario) + '/acciones'
  const { autorizacion } = await solicitudPrivada<{ autorizacion: string }>(
    acciones + '/reautenticacion', token, 'POST', { accion, motivo, contrasenaActual },
  )
  return solicitudPrivada<void>(acciones, token, 'POST', { accion, motivo, autorizacion })
}

export function consultarAcciones(token: string, antesDe?: number) {
  return solicitudPrivada<AuditoriaCuenta[]>(ruta + '/acciones' + (antesDe ? '?antesDe=' + antesDe : ''), token)
}

export type EstadoCuenta = 'ACTIVO' | 'INACTIVO'
export type UsuarioAdministrado = { id: string; correo: string; estado: EstadoCuenta; creadoEn: string; administrador?: boolean }
export type PaginaUsuarios = { items: UsuarioAdministrado[]; siguienteCursor: string | null }
export type EstadisticasPlataforma = { cuentas: number; cuentasActivas: number; ganaderias: number; ganaderiasActivas: number }
export type FiltrosUsuarios = { buscar: string; estado: EstadoCuenta | ''; cursor?: string }

export async function consultarPermisoAdministrativo(token: string) {
  return (await solicitudPrivada<{ permitido: boolean }>(ruta + '/acceso', token)).permitido === true
}

export function listarUsuarios(token: string, filtros: FiltrosUsuarios) {
  const query = new URLSearchParams()
  for (const [nombre, valor] of Object.entries(filtros)) if (valor) query.set(nombre, valor)
  return solicitudPrivada<PaginaUsuarios>(ruta + '/usuarios?' + query, token)
}

export function consultarEstadisticasPlataforma(token: string) {
  return solicitudPrivada<EstadisticasPlataforma>(ruta + '/estadisticas', token)
}
