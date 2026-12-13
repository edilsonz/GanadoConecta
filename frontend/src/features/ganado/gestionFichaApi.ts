import { codigoError, leerJson, obtenerTokenCsrf } from '../cuenta/authApi'
import { convertirError, interpretarError } from './animalesApi'
import type { FormularioAnimal } from './formularioAnimal'

export type FotoFicha = { id: string; principal: boolean; posicion: number }
type Hecho = { tipo: string; fecha: string; detalle: string | null }
export type ResumenFicha = {
  pesos: Array<{ kilos: number; fecha: string }>
  sanidad: Hecho[]
  reproduccion: Hecho[]
  agenda: Hecho[]
  parentescos: Hecho[]
  actividad: Hecho[]
}
export const rutaFicha = (animalId: string) => '#animal/' + encodeURIComponent(animalId)
export const animalDeRuta = (hash: string) =>
  /^#animal\/([0-9a-f]{8}(?:-[0-9a-f]{4}){2}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(hash)?.[1]

export type AccesoFicha = { ganaderiaId: string; animalId: string; token: string }
const baseFicha = ({ ganaderiaId, animalId }: AccesoFicha) =>
  '/ganaderias/' + encodeURIComponent(ganaderiaId) + '/animales/' + encodeURIComponent(animalId)

async function solicitud(ruta: string, token: string, metodo = 'GET', cuerpo?: BodyInit, tipo?: string, signal?: AbortSignal) {
  try {
    async function enviar() {
      const headers = new Headers({ Authorization: 'Bearer ' + token })
      if (tipo) headers.set('Content-Type', tipo)
      if (metodo !== 'GET') headers.set('X-CSRF-TOKEN', await obtenerTokenCsrf(signal))
      return fetch('/api/v1' + ruta, { method: metodo, headers, body: cuerpo, cache: 'no-store',
        credentials: 'same-origin', signal })
    }
    let respuesta = await enviar()
    if (metodo !== 'GET' && respuesta.status === 403
        && codigoError(await leerJson(respuesta.clone())) === 'CSRF_INVALIDO') respuesta = await enviar()
    if (respuesta.ok) return respuesta
    interpretarError(respuesta, await leerJson(respuesta))
  } catch (e) { convertirError(e) }
}

async function json<T>(ruta: string, token: string, signal?: AbortSignal): Promise<T> {
  return (await solicitud(ruta, token, 'GET', undefined, undefined, signal)).json()
}

export function localizarFicha(animalId: string, token: string, signal?: AbortSignal) {
  return json<{ animalId: string; ganaderiaId: string }>('/animales/localizacion/' + encodeURIComponent(animalId), token, signal)
}

export function resumenFicha(ficha: AccesoFicha, signal?: AbortSignal) {
  return json<ResumenFicha>(baseFicha(ficha) + '/resumen', ficha.token, signal)
}

export function listarFotos(ficha: AccesoFicha, signal?: AbortSignal) {
  return json<FotoFicha[]>(baseFicha(ficha) + '/fotos', ficha.token, signal)
}

export async function fotoFicha(ficha: AccesoFicha, id: string, miniatura: boolean, signal?: AbortSignal) {
  return (await solicitud(baseFicha(ficha) + '/fotos/' + encodeURIComponent(id) + '?miniatura=' + miniatura,
    ficha.token, 'GET', undefined, undefined, signal)).blob()
}

export async function cargarFoto(ficha: AccesoFicha, archivo: File) {
  await solicitud(baseFicha(ficha) + '/fotos', ficha.token, 'POST', archivo, archivo.type)
}

export async function principalFoto(ficha: AccesoFicha, id: string) {
  await solicitud(baseFicha(ficha) + '/fotos/' + encodeURIComponent(id) + '/principal', ficha.token, 'PUT')
}

export async function borrarFoto(ficha: AccesoFicha, id: string) {
  await solicitud(baseFicha(ficha) + '/fotos/' + encodeURIComponent(id), ficha.token, 'DELETE')
}

export async function qrFicha(ficha: AccesoFicha, signal?: AbortSignal) {
  return (await solicitud(baseFicha(ficha) + '/qr', ficha.token, 'GET', undefined, undefined, signal)).blob()
}

export async function actualizarFicha(ficha: AccesoFicha, version: number, form: FormularioAnimal): Promise<{
  version: number; advertencias: string[]
}> {
  const texto = (valor: string) => valor.normalize('NFC').trim() || null
  const cuerpo = {
    version, nombre: texto(form.nombre), areteFrente: texto(form.areteFrente),
    areteReverso: texto(form.areteReverso), raza: texto(form.raza), categoria: form.categoria || null,
    coloresIdentificacionTextil: texto(form.coloresIdentificacionTextil),
    ubicacionIdentificacionTextil: form.ubicacionIdentificacionTextil || null,
    fechaNacimiento: form.fechaNacimiento || null,
    nacimientoEstimado: form.fechaNacimiento ? form.nacimientoEstimado : null,
    observaciones: texto(form.observaciones),
  }
  return (await solicitud(baseFicha(ficha), ficha.token, 'PUT', JSON.stringify(cuerpo), 'application/json')).json()
}
