import {
  ServicioAutorizacionOffline,
  type ResultadoAutorizacionOffline,
} from './autorizacionOffline'
import {
  AlmacenEventosSanitariosPendientesIndexedDb,
  type AmbitoSanitarioLocal,
  type ConfirmacionSanitariaLocal,
  type EventoSanitarioPendienteLocal,
  type SolicitudSanitariaLocal,
} from './eventosSanitariosPendientesDb'

import { ErrorAnimal } from '../features/ganado/animalesApi'
import { enviarPesajeCola } from '../features/produccion/pesosApi'
import { ErrorSolicitudPrivada, solicitudPrivada } from '../shared/api/solicitudPrivada'

type Autorizador = Pick<ServicioAutorizacionOffline, 'evaluarEscrituraLocal'>
type Almacen = Pick<AlmacenEventosSanitariosPendientesIndexedDb,
  'guardarPendiente' | 'listarPendientes'>

export class ServicioRegistroSanidadOffline {
  constructor(
    private readonly autorizador: Autorizador = new ServicioAutorizacionOffline(),
    private readonly almacen: Almacen = new AlmacenEventosSanitariosPendientesIndexedDb(),
  ) {}

  async guardar(
    ambito: AmbitoSanitarioLocal,
    animalId: string,
    payload: SolicitudSanitariaLocal,
  ): Promise<{
    autorizacion: ResultadoAutorizacionOffline['estado']
    operacion: EventoSanitarioPendienteLocal | null
  }> {
    const resultado = await this.autorizador.evaluarEscrituraLocal(
      ambito.usuarioId,
      ambito.ganaderiaId,
    )
    if (resultado.estado !== 'AUTORIZADA_ESCRITURA') {
      return { autorizacion: resultado.estado, operacion: null }
    }
    return {
      autorizacion: resultado.estado,
      operacion: await this.almacen.guardarPendiente(ambito, animalId, payload),
    }
  }

  async listar(ambito: AmbitoSanitarioLocal): Promise<{
    autorizacion: ResultadoAutorizacionOffline['estado']
    operaciones: EventoSanitarioPendienteLocal[]
  }> {
    const resultado = await this.autorizador.evaluarEscrituraLocal(
      ambito.usuarioId,
      ambito.ganaderiaId,
    )
    if (resultado.estado !== 'AUTORIZADA_ESCRITURA') {
      return { autorizacion: resultado.estado, operaciones: [] }
    }
    return {
      autorizacion: resultado.estado,
      operaciones: await this.almacen.listarPendientes(ambito),
    }
  }
}

const almacenProtegido = new AlmacenEventosSanitariosPendientesIndexedDb()
const servicio = new ServicioRegistroSanidadOffline(undefined, almacenProtegido)

export const guardarEventoSanitarioPendienteAutorizado = (
  ambito: AmbitoSanitarioLocal,
  animalId: string,
  payload: SolicitudSanitariaLocal,
) => servicio.guardar(ambito, animalId, payload)

export const listarEventosSanitariosPendientesAutorizados = (
  ambito: AmbitoSanitarioLocal,
) => servicio.listar(ambito)

export async function confirmarReciboEventoLocal(ambito: AmbitoSanitarioLocal, recibo: ConfirmacionSanitariaLocal): Promise<void> {
  await almacenProtegido.confirmarReciboExacto(ambito, recibo.operationId, recibo)
}

export async function consultarReciboEventoLocal(operacion: EventoSanitarioPendienteLocal, token: string) {
  const { ganaderiaId, animalId, payload } = operacion
  if ('tipo' in payload && payload.tipo === 'REGISTRAR_PESO') {
    return enviarPesajeCola(ganaderiaId, animalId, token, payload, undefined, true)
  }
  const prefijo = '/api/v1/ganaderias/' + encodeURIComponent(ganaderiaId) + '/animales/' + encodeURIComponent(animalId)
  const tipo = operacion.clase === 'VACUNACION' ? 'vacunaciones' : 'eventos-sanitarios'
  try {
    const recibo = await solicitudPrivada<ConfirmacionSanitariaLocal>(prefijo + '/' + tipo + '/recibo', token, 'POST', payload)
    if (recibo?.operationId !== operacion.operationId || recibo?.eventId !== operacion.eventId
      || recibo.resultado !== 'REPROCESADO' || !Number.isFinite(Date.parse(recibo.confirmadoEn))) {
      throw new Error('Recibo no válido')
    }
    return recibo
  } catch (error) {
    if (error instanceof ErrorSolicitudPrivada) {
      if (error.estado === 404) return null
      if (error.estado === 401) throw new ErrorAnimal('sesion')
      if (error.estado === 403 && error.codigo !== 'CSRF_INVALIDO' && error.codigo !== 'ORIGEN_NO_PERMITIDO') {
        throw new ErrorAnimal('permiso')
      }
    }
    throw error
  }
}
