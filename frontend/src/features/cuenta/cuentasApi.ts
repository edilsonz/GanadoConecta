import { codigoError, leerJson, obtenerTokenCsrf } from './authApi'

export type CapacidadesCuenta = {
  cuentas: boolean; registro: boolean; googleClientId?: string | null; correoDePrueba?: boolean
  claveInicialPorCorreo?: boolean
}
export type PerfilCuenta = {
  usuarioId: string
  nombres: string | null; apellidos: string | null; telefono: string | null; correo: string
  correoVerificado: boolean; contrasenaLocal: boolean; googleVinculado: boolean; transicionHasta: string | null
}
export type SesionPropia = {
  id: string; actual: boolean; creadaEn: string; venceEn: string
  actividadEn: string | null; dispositivo: string | null
}

export class FalloCuenta extends Error {
  constructor(readonly estado: number, readonly codigo?: string, readonly reintentoEnSegundos?: number) {
    super('Operación de cuenta no completada')
  }
}

export async function cuentaApi<T>(ruta: string, metodo: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  payload?: object, token?: string, signal?: AbortSignal): Promise<T> {
  async function enviar() {
    const headers = new Headers({ Accept: 'application/json' })
    if (token) headers.set('Authorization', 'Bearer ' + token)
    if (metodo !== 'GET') headers.set('X-CSRF-TOKEN', await obtenerTokenCsrf(signal))
    if (payload) headers.set('Content-Type', 'application/json')
    const respuesta = await fetch('/api/v1' + ruta, {
      method: metodo, headers, body: payload ? JSON.stringify(payload) : undefined,
      credentials: 'same-origin', cache: 'no-store', signal,
    })
    return { respuesta, cuerpo: await leerJson(respuesta) }
  }
  let resultado = await enviar()
  if (resultado.respuesta.status === 403 && codigoError(resultado.cuerpo) === 'CSRF_INVALIDO' && metodo !== 'GET') {
    resultado = await enviar()
  }
  if (!resultado.respuesta.ok) {
    const segundos = Number(resultado.respuesta.headers?.get('Retry-After'))
    throw new FalloCuenta(resultado.respuesta.status, codigoError(resultado.cuerpo),
      Number.isSafeInteger(segundos) && segundos > 0 ? segundos : undefined)
  }
  return resultado.cuerpo as T
}

export function mensajeCuenta(error: unknown) {
  if (!(error instanceof FalloCuenta)) return 'No se pudo conectar. Comprueba tu conexión e inténtalo nuevamente.'
  if (error.codigo === 'CORREO_PENDIENTE') return 'Verifica el correo de tu cuenta para continuar.'
  if (error.codigo === 'CORREO_ENTORNO_PRUEBA') return 'Usa una dirección .invalid o autorizada en Mailpit local.'
  if (error.codigo === 'GOOGLE_REAUTENTICACION_NECESARIA') {
    return 'Google no acreditó un inicio reciente. Para configurar tu primera contraseña, usa el correo verificado si aparece esa opción.'
  }
  if (error.codigo === 'ENLACE_INVALIDO') return 'Este enlace es inválido, venció o ya fue utilizado.'
  if (error.estado === 429) {
    const espera = error.reintentoEnSegundos
    return 'Alcanzaste el límite temporal de solicitudes. ' + (espera === undefined
      ? 'Inténtalo más tarde.'
      : `Vuelve a intentarlo en ${espera} ${espera === 1 ? 'segundo' : 'segundos'}.`)
  }
  if (error.estado === 400 || error.estado === 422) return 'Revisa los campos ingresados.'
  if (error.estado === 401 || error.estado === 403) return 'No se pudo autorizar esta acción. Revisa el acceso o la contraseña actual.'
  if (error.estado === 409) return 'No se pudo completar la acción. Si ya tienes cuenta, entra con tu método habitual.'
  return 'Esta operación no está disponible en este momento. Inténtalo más tarde.'
}
