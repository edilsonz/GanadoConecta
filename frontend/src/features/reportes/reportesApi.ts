import { ErrorSolicitudPrivada, solicitudPrivada } from '../../shared/api/solicitudPrivada'

export type FiltrosReporte = { desde: string; hasta: string; animalId: string }
export type MedicionReporte = { id: string; fecha: string; kilos: number; variacion: number | null }
export type ReporteGanadero = {
  inventario?: { total: number; activos: number; vendidos: number; categorias: { tipo: string; total: number }[] }
  actividades?: { total: number; campanas: number; estados: { tipo: string; total: number }[];
    estadosCampanas: { tipo: string; total: number }[] }
  sanidad: { total: number; porTipo: { tipo: string; total: number }[] }
  reproduccion: { montas: number; inseminaciones: number; evaluaciones: number; confirmadas: number;
    noConfirmadas: number; indeterminadas: number; partos: number; crias: number }
  peso: { total: number; ultimo: MedicionReporte | null; mediciones: MedicionReporte[] }
}

export type AnimalDeResumen = { animalId: string; nombre: string | null; areteFrente: string | null }
export type ResumenGanadero = {
  totalBovinos: number; activos: number; vendidos: number; categorias: { tipo: string; total: number }[]
  tieneSanidad: boolean; animalConPeso: AnimalDeResumen | null
  actividadesAbiertas?: number; actividadesPrioritarias?: number; campanasAbiertas?: number
}

export function consultarResumen(ganaderiaId: string, token: string) {
  return solicitudPrivada<ResumenGanadero>(`/api/v1/ganaderias/${encodeURIComponent(ganaderiaId)}/reportes/resumen`, token)
}

export function consultarReporte(ganaderiaId: string, token: string, filtros: FiltrosReporte) {
  return solicitudPrivada<ReporteGanadero>(rutaReportes(ganaderiaId) + '?' + parametros(filtros), token)
}

const rutaReportes = (ganaderiaId: string) => `/api/v1/ganaderias/${encodeURIComponent(ganaderiaId)}/reportes`

function parametros(filtros: FiltrosReporte) {
  const query = new URLSearchParams({ desde: filtros.desde, hasta: filtros.hasta })
  if (filtros.animalId) query.set('animalId', filtros.animalId)
  return query
}

export async function descargarReporte(ganaderiaId: string, token: string, filtros: FiltrosReporte, formato: 'pdf' | 'xlsx') {
  const respuesta = await fetch(rutaReportes(ganaderiaId) + '/exportaciones/' + formato + '?' + parametros(filtros), {
    cache: 'no-store', credentials: 'same-origin', headers: { Authorization: `Bearer ${token}` },
  })
  if (!respuesta.ok) throw new ErrorSolicitudPrivada(respuesta.status)
  const url = URL.createObjectURL(await respuesta.blob())
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = `GanadoConecta-reporte-${filtros.desde}-${filtros.hasta}.${formato}`
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
