import { ErrorSolicitudPrivada, solicitudPrivada } from '../../shared/api/solicitudPrivada'

import { ErrorAnimal } from '../ganado/animalesApi'
import type { SolicitudPesoLocal } from '../../offline/eventosSanitariosPendientesDb'
export type MedicionPeso = { id: string; kilos: number; fecha: string; observaciones: string | null }
export type HistorialPeso = { mediciones: MedicionPeso[]; ultimo: MedicionPeso | null }

export function rutaPesos(ganaderiaId: string, animalId: string) {
  return '/api/v1/ganaderias/' + encodeURIComponent(ganaderiaId) + '/animales/' + encodeURIComponent(animalId) + '/pesos'
}

export function consultarPesos(ganaderiaId: string, animalId: string, token: string) {
  return solicitudPrivada<HistorialPeso>(rutaPesos(ganaderiaId, animalId), token)
}

export async function enviarPesajeCola(ganaderiaId: string, animalId: string, token: string,
  payload: SolicitudPesoLocal, signal?: AbortSignal, reciboExacto = false) {
  const { eventId, operationId, kilos, fecha, observaciones } = payload
  const ruta = rutaPesos(ganaderiaId, animalId) + (reciboExacto ? '/recibo' : '')
  try {
    const recibo = await solicitudPrivada<{ id: string; resultado: 'APLICADO' | 'REPROCESADO'; confirmadoEn: string }>(
      ruta, token, 'POST', { id: eventId, kilos, fecha, observaciones }, signal)
    if (recibo?.id !== eventId || !Number.isFinite(Date.parse(recibo.confirmadoEn))
      || !['APLICADO', 'REPROCESADO'].includes(recibo.resultado)
      || (reciboExacto && recibo.resultado !== 'REPROCESADO')) throw new ErrorAnimal('servicio')
    return { operationId, eventId, resultado: recibo.resultado, confirmadoEn: recibo.confirmadoEn }
  } catch (error) {
    if (!(error instanceof ErrorSolicitudPrivada)) throw error
    if (error.estado === 401) throw new ErrorAnimal('sesion')
    if (error.estado === 403 && (error.codigo === 'CSRF_INVALIDO' || error.codigo === 'ORIGEN_NO_PERMITIDO')) {
      throw new ErrorAnimal('seguridad')
    }
    if (error.estado === 403) throw new ErrorAnimal('permiso')
    if (error.estado === 409) throw new ErrorAnimal('conflicto')
    if (error.estado === 404) throw new ErrorAnimal('noEncontrado')
    if (error.estado === 400 || error.estado === 422) throw new ErrorAnimal('validacion')
    throw new ErrorAnimal('servicio')
  }
}
