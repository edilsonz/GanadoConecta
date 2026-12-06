import { solicitudPrivada } from '../../shared/api/solicitudPrivada'

export type MedicionPeso = { id: string; kilos: number; fecha: string; observaciones: string | null }
export type HistorialPeso = { mediciones: MedicionPeso[]; ultimo: MedicionPeso | null }

export function rutaPesos(ganaderiaId: string, animalId: string) {
  return '/api/v1/ganaderias/' + encodeURIComponent(ganaderiaId) + '/animales/' + encodeURIComponent(animalId) + '/pesos'
}

export function consultarPesos(ganaderiaId: string, animalId: string, token: string) {
  return solicitudPrivada<HistorialPeso>(rutaPesos(ganaderiaId, animalId), token)
}
