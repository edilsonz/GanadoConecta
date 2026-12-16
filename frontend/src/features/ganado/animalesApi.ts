import { codigoError, ErrorRegistro, esObjeto, leerJson, obtenerTokenCsrf } from '../cuenta/authApi'

export type SexoAnimal = 'MACHO' | 'HEMBRA'
export type CategoriaAnimal = 'TERNERA' | 'VAQUILLA' | 'VACA' | 'TERNERO' | 'TORETE' | 'TORO'
export type UbicacionIdentificacionTextil = 'IZQUIERDA' | 'DERECHA' | 'AMBAS'

export type Animal = {
  animalId: string
  ganaderiaId: string
  sexo: SexoAnimal
  nombre: string | null
  areteFrente: string | null
  areteReverso: string | null
  coloresIdentificacionTextil: string | null
  ubicacionIdentificacionTextil: UbicacionIdentificacionTextil | null
  raza: string | null
  fechaNacimiento: string | null
  nacimientoEstimado: boolean | null
  categoria: CategoriaAnimal | null
  observaciones: string | null
  estado: 'ACTIVO' | 'VENDIDO'
  version: number
  creadoEn: string
  fotoPrincipalId?: string
  ultimoPeso?: number
}

export type PaginaAnimales = {
  items: Animal[]
  siguienteCursor: string | null
  consultadoEn: string
}

export type SolicitudRegistroAnimal = {
  operationId: string
  animalId: string
  tipo: 'CREAR_ANIMAL'
  schemaVersion: 2
  baseVersion: 0
  sexo: SexoAnimal
  nombre?: string
  areteFrente?: string
  areteReverso?: string
  coloresIdentificacionTextil?: string
  ubicacionIdentificacionTextil?: UbicacionIdentificacionTextil
  raza?: string
  fechaNacimiento?: string
  nacimientoEstimado?: boolean
  categoria?: CategoriaAnimal
  observaciones?: string
}

export type SolicitudRegistroAnimalV1 = Omit<SolicitudRegistroAnimal,
  'schemaVersion' | 'coloresIdentificacionTextil' | 'ubicacionIdentificacionTextil'> & {
    schemaVersion: 1
    coloresIdentificacionTextil?: never
    ubicacionIdentificacionTextil?: never
  }

export type SolicitudRegistroAnimalCompatible =
  | SolicitudRegistroAnimal
  | SolicitudRegistroAnimalV1

export type ResultadoRegistroAnimal = {
  operationId: string
  animalId: string
  resultado: 'APLICADO' | 'REPROCESADO'
  versionCreada: 1
  confirmadoEn: string
  advertencias: Array<'ARETE_COINCIDENTE'>
}

export type TipoErrorAnimal =
  | 'validacion'
  | 'conflicto'
  | 'permiso'
  | 'seguridad'
  | 'limite'
  | 'sesion'
  | 'noEncontrado'
  | 'conexion'
  | 'servicio'

export class ErrorAnimal extends Error {
  constructor(
    public readonly tipo: TipoErrorAnimal,
    public readonly erroresPorCampo: Record<string, string> = {},
    public readonly retryAfterMs?: number,
  ) {
    super(tipo)
    this.name = 'ErrorAnimal'
  }
}

const MAXIMO_RETRY_AFTER_MS = 5 * 60_000

function leerRetryAfter(response: Response): number | undefined {
  const valor = response.headers?.get('Retry-After')?.trim()
  if (!valor) return undefined
  if (/^\d+$/.test(valor)) {
    return Math.min(Number(valor) * 1_000, MAXIMO_RETRY_AFTER_MS)
  }
  const fecha = Date.parse(valor)
  if (!Number.isFinite(fecha)) return undefined
  return Math.min(Math.max(0, fecha - Date.now()), MAXIMO_RETRY_AFTER_MS)
}

function esSexo(valor: unknown): valor is SexoAnimal {
  return valor === 'MACHO' || valor === 'HEMBRA'
}

function esCategoria(valor: unknown): valor is CategoriaAnimal {
  return valor === 'TERNERA' || valor === 'VAQUILLA' || valor === 'VACA'
    || valor === 'TERNERO' || valor === 'TORETE' || valor === 'TORO'
}

function esUbicacionIdentificacionTextil(
  valor: unknown,
): valor is UbicacionIdentificacionTextil {
  return valor === 'IZQUIERDA' || valor === 'DERECHA' || valor === 'AMBAS'
}

function esNullable<T>(valor: unknown, comprobar: (dato: unknown) => dato is T): valor is T | null {
  return valor === null || comprobar(valor)
}

function esAnimal(valor: unknown): valor is Animal {
  return esObjeto(valor)
    && typeof valor.animalId === 'string'
    && typeof valor.ganaderiaId === 'string'
    && esSexo(valor.sexo)
    && esNullable(valor.nombre, dato => typeof dato === 'string')
    && esNullable(valor.areteFrente, dato => typeof dato === 'string')
    && esNullable(valor.areteReverso, dato => typeof dato === 'string')
    && esNullable(valor.coloresIdentificacionTextil, dato => typeof dato === 'string')
    && esNullable(valor.ubicacionIdentificacionTextil, esUbicacionIdentificacionTextil)
    && ((valor.coloresIdentificacionTextil === null)
      === (valor.ubicacionIdentificacionTextil === null))
    && esNullable(valor.raza, dato => typeof dato === 'string')
    && esNullable(valor.fechaNacimiento, dato => typeof dato === 'string')
    && esNullable(valor.nacimientoEstimado, dato => typeof dato === 'boolean')
    && esNullable(valor.categoria, esCategoria)
    && esNullable(valor.observaciones, dato => typeof dato === 'string')
    && (valor.estado === 'ACTIVO' || valor.estado === 'VENDIDO')
    && typeof valor.version === 'number'
    && Number.isInteger(valor.version)
    && typeof valor.creadoEn === 'string'
    && Number.isFinite(Date.parse(valor.creadoEn))
}

function erroresPorCampo(body: unknown): Record<string, string> {
  if (!esObjeto(body) || !esObjeto(body.erroresPorCampo)) return {}
  return Object.fromEntries(Object.entries(body.erroresPorCampo)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
}

export function convertirError(error: unknown): never {
  if (error instanceof ErrorAnimal) throw error
  if (error instanceof ErrorRegistro) {
    if (error.tipo === 'conexion') throw new ErrorAnimal('conexion')
    if (error.tipo === 'seguridad') throw new ErrorAnimal('seguridad')
    throw new ErrorAnimal('servicio')
  }
  throw new ErrorAnimal('conexion')
}

export function interpretarError(response: Response, body: unknown): never {
  if (response.status === 400 || response.status === 413 || response.status === 422) {
    throw new ErrorAnimal('validacion', erroresPorCampo(body))
  }
  if (response.status === 409) throw new ErrorAnimal('conflicto')
  if (response.status === 429) {
    throw new ErrorAnimal('limite', {}, leerRetryAfter(response))
  }
  if (response.status === 401) throw new ErrorAnimal('sesion')
  if (response.status === 403) {
    const codigo = codigoError(body)
    if (codigo === 'CSRF_INVALIDO' || codigo === 'ORIGEN_NO_PERMITIDO') {
      throw new ErrorAnimal('seguridad')
    }
    throw new ErrorAnimal('permiso')
  }
  if (response.status === 404) throw new ErrorAnimal('noEncontrado')
  throw new ErrorAnimal('servicio', {}, leerRetryAfter(response))
}

function esPagina(valor: unknown, ganaderiaId: string): valor is PaginaAnimales {
  return esObjeto(valor)
    && Array.isArray(valor.items)
    && valor.items.every(item => esAnimal(item) && item.ganaderiaId === ganaderiaId)
    && (valor.siguienteCursor === null || typeof valor.siguienteCursor === 'string')
    && typeof valor.consultadoEn === 'string'
    && Number.isFinite(Date.parse(valor.consultadoEn))
}

function esResultado(valor: unknown, solicitud: SolicitudRegistroAnimalCompatible): valor is ResultadoRegistroAnimal {
  return esObjeto(valor)
    && valor.operationId === solicitud.operationId
    && valor.animalId === solicitud.animalId
    && (valor.resultado === 'APLICADO' || valor.resultado === 'REPROCESADO')
    && valor.versionCreada === 1
    && typeof valor.confirmadoEn === 'string'
    && Number.isFinite(Date.parse(valor.confirmadoEn))
    && Array.isArray(valor.advertencias)
    && valor.advertencias.every(advertencia => advertencia === 'ARETE_COINCIDENTE')
}

export type FiltrosAnimales = { buscar?: string; raza?: string; sexo?: SexoAnimal | ''; categoria?: CategoriaAnimal | ''; estado?: Animal['estado'] | '' }

export async function listarAnimales(
  ganaderiaId: string,
  accessToken: string,
  cursor?: string,
  filtros?: FiltrosAnimales,
  limite = 20,
): Promise<PaginaAnimales> {
  try {
    const consulta = new URLSearchParams({ limit: String(limite) })
    if (cursor) consulta.set('cursor', cursor)
    for (const [clave, valor] of Object.entries(filtros ?? {})) if (valor) consulta.set(clave, valor)
    const response = await fetch(
      `/api/v1/ganaderias/${encodeURIComponent(ganaderiaId)}/animales?${consulta}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
      },
    )
    const body = await leerJson(response)
    if (response.ok && esPagina(body, ganaderiaId)) return body
    interpretarError(response, body)
  } catch (error) {
    convertirError(error)
  }
}

export async function consultarAnimal(
  ganaderiaId: string,
  animalId: string,
  accessToken: string,
): Promise<Animal> {
  try {
    const response = await fetch(
      `/api/v1/ganaderias/${encodeURIComponent(ganaderiaId)}/animales/${encodeURIComponent(animalId)}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
      },
    )
    const body = await leerJson(response)
    if (response.ok && esAnimal(body)
        && body.ganaderiaId === ganaderiaId && body.animalId === animalId) return body
    interpretarError(response, body)
  } catch (error) {
    convertirError(error)
  }
}

async function enviarRegistro(
  ganaderiaId: string,
  solicitud: SolicitudRegistroAnimalCompatible,
  accessToken: string,
  tokenCsrf: string,
  signal?: AbortSignal,
  consultarRecibo = false,
) {
  return fetch(`/api/v1/ganaderias/${encodeURIComponent(ganaderiaId)}/animales${consultarRecibo ? '/recibo' : ''}`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-CSRF-TOKEN': tokenCsrf,
    },
    body: JSON.stringify(solicitud),
    signal,
  })
}

async function solicitarRegistro(
  ganaderiaId: string,
  solicitud: SolicitudRegistroAnimalCompatible,
  accessToken: string,
  signal?: AbortSignal,
  consultarRecibo = false,
): Promise<ResultadoRegistroAnimal | null> {
  try {
    let tokenCsrf = await obtenerTokenCsrf(signal)
    let response = await enviarRegistro(ganaderiaId, solicitud, accessToken, tokenCsrf, signal, consultarRecibo)
    let body = await leerJson(response)
    if (response.status === 403 && codigoError(body) === 'CSRF_INVALIDO') {
      tokenCsrf = await obtenerTokenCsrf(signal)
      response = await enviarRegistro(ganaderiaId, solicitud, accessToken, tokenCsrf, signal, consultarRecibo)
      body = await leerJson(response)
    }
    if (consultarRecibo && response.status === 404) return null
    if ((response.status === 200 || (!consultarRecibo && response.status === 201)) && esResultado(body, solicitud)
      && (!consultarRecibo || body.resultado === 'REPROCESADO')) {
      return body
    }
    interpretarError(response, body)
  } catch (error) {
    convertirError(error)
  }
}

export async function registrarAnimal(ganaderiaId: string, solicitud: SolicitudRegistroAnimalCompatible,
  accessToken: string, signal?: AbortSignal): Promise<ResultadoRegistroAnimal> {
  const resultado = await solicitarRegistro(ganaderiaId, solicitud, accessToken, signal)
  if (!resultado) throw new ErrorAnimal('servicio')
  return resultado
}

export function consultarReciboAnimal(ganaderiaId: string, solicitud: SolicitudRegistroAnimalCompatible,
  accessToken: string, signal?: AbortSignal): Promise<ResultadoRegistroAnimal | null> {
  return solicitarRegistro(ganaderiaId, solicitud, accessToken, signal, true)
}
