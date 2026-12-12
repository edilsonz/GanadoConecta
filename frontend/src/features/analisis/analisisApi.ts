import { solicitudPrivada } from '../../shared/api/solicitudPrivada'
import type { TipoActividad } from '../calendario/agendaSanitariaApi'
import type { FiltrosReporte, MedicionReporte, ReporteGanadero } from '../reportes/reportesApi'

export type Analisis = Pick<ReporteGanadero, 'sanidad' | 'reproduccion'> & {
  periodo: { desde: string; hasta: string }; pesajes: MedicionReporte[]
}
export type Alertas = {
  fechaCorte: string
  avisos: { actividadId: string; tipo: TipoActividad; descripcion: string;
    fechaPrevista: string; estado: 'PENDIENTE' | 'VENCIDA' | 'PROXIMA' }[]
}

export type TemaAsistente = 'PESO' | 'SANIDAD' | 'REPRODUCCION' | 'AGENDA' | 'INVENTARIO'
export type SeguimientoAsistente = 'PESAJE_CONFIRMADO'
type MedicionAsistente = { fecha: string; kilos: number }
export type RespuestaAsistente = {
  estado: 'RESPUESTA' | 'INSUFICIENTE'
  texto: string
  seguimiento?: SeguimientoAsistente | null
  origen?: 'MODELO_LOCAL' | 'REGISTROS' | null
  fuentes: { registroId: string; tipo: string; fecha: string }[]
  pesaje?: { ultimo: MedicionAsistente; anterior?: MedicionAsistente | null; variacionKilos?: number | null } | null
}

const ruta = (ganaderiaId: string) => `/api/v1/ganaderias/${encodeURIComponent(ganaderiaId)}`

export function consultarAnalisis(ganaderiaId: string, token: string, { desde, hasta, animalId }: FiltrosReporte) {
  const query = new URLSearchParams({ desde, hasta })
  if (animalId) query.set('animalId', animalId)
  return solicitudPrivada<Analisis>(`${ruta(ganaderiaId)}/analisis?${query}`, token)
}

export function consultarAlertas(ganaderiaId: string, token: string) {
  return solicitudPrivada<Alertas>(`${ruta(ganaderiaId)}/alertas`, token)
}

export function preguntarAsistente(ganaderiaId: string, token: string, pregunta: string, tema: TemaAsistente,
  { desde, hasta, animalId }: FiltrosReporte, opciones?: { signal: AbortSignal; seguimiento?: SeguimientoAsistente }) {
  return solicitudPrivada<RespuestaAsistente>(`${ruta(ganaderiaId)}/asistente`, token, 'POST', {
    pregunta, tema, desde, hasta, ...(animalId && tema !== 'INVENTARIO' ? { animalId } : {}),
    ...(opciones?.seguimiento ? { seguimiento: opciones.seguimiento } : {}),
  }, opciones?.signal)
}
