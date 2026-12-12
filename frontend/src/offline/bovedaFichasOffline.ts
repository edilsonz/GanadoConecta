import type { Animal } from '../features/ganado/animalesApi'
import { AlmacenContextosOfflineIndexedDb, HORAS_MAXIMAS_AUTORIZACION_OFFLINE, type ContextoOffline } from './contextosOfflineDb'
import type { CopiaPreparada } from './fichasPreparadas'
import { abrirBaseOffline, ALMACEN_CONTEXTOS, ALMACEN_FICHAS_PREPARADAS } from './indexedDbOffline'

import { cifrarJson, derivarClaveOffline, descifrarJson } from './cifradoOffline'
import { ALMACENES_COLA, CustodiaColaOffline, ErrorCustodiaCola, type CambioCustodia } from './custodiaColaOffline'
import { ALMACEN_LLAVES_COLA } from './indexedDbOffline'
const DURACION_MAXIMA = HORAS_MAXIMAS_AUTORIZACION_OFFLINE * 3_600_000
const codificador = new TextEncoder()
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type Cabecera = {
  clave: string
  usuarioId: string
  ganaderiaId: string
  creadaEn: string
  venceEn: string
  version: 1
  revision: string
}

type Sobre = Cabecera & { sal: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; cifrado: ArrayBuffer }

export type PerfilFichas = Pick<Cabecera, 'clave' | 'usuarioId' | 'ganaderiaId' | 'creadaEn' | 'venceEn' | 'revision'>
export type AccesoFichas = { perfil: PerfilFichas; nombreGanaderia: string; copia: CopiaPreparada; puedeEscribir?: boolean }
type Contenido = Omit<AccesoFichas, 'perfil'>

export class ErrorBovedaFichas extends Error {
  constructor(readonly codigo: 'FRASE_DEBIL' | 'NO_DISPONIBLE' | 'AUTORIZACION' | 'ESPERA' | 'FRASE_O_COPIA' | 'CAMBIO_CONCURRENTE') {
    super(codigo)
  }
}

export function fraseOfflineValida(frase: string): boolean {
  const caracteres = [...frase].length
  return caracteres >= 24 && caracteres <= 256 && frase.trim().split(/\s+/u).length >= 5
}

export function tituloFichaPreparada(ficha: CopiaPreparada['fichas'][number]): string {
  return ficha.nombre || ficha.areteFrente || 'Bovino sin nombre'
}

function datosAutenticados(s: Cabecera) {
  return ['ganadoconecta:fichas', s.version, s.clave, s.usuarioId, s.ganaderiaId, s.creadaEn, s.venceEn, s.revision]
}

function perfil(s: Sobre): PerfilFichas {
  const { clave, usuarioId, ganaderiaId, creadaEn, venceEn, revision } = s
  return { clave, usuarioId, ganaderiaId, creadaEn, venceEn, revision }
}

function esSobre(valor: unknown): valor is Sobre {
  if (typeof valor !== 'object' || valor === null) return false
  const s = valor as Sobre
  return s.version === 1 && uuid.test(s.usuarioId) && uuid.test(s.ganaderiaId)
    && s.clave === s.usuarioId + ':' + s.ganaderiaId && uuid.test(s.revision)
    && typeof s.creadaEn === 'string' && typeof s.venceEn === 'string'
    && s.sal instanceof Uint8Array && s.sal.length === 16
    && s.iv instanceof Uint8Array && s.iv.length === 12 && s.cifrado instanceof ArrayBuffer
}

async function abrir(sobre: Sobre, clave: CryptoKey): Promise<Contenido> {
  try {
    return await descifrarJson<Contenido>(clave, sobre, datosAutenticados(sobre))
  } catch {
    throw new ErrorBovedaFichas('FRASE_O_COPIA')
  }
}

async function sellar(cabecera: Cabecera, frase: string, datos: Contenido): Promise<Sobre> {
  if (!fraseOfflineValida(frase)) throw new ErrorBovedaFichas('FRASE_DEBIL')
  const sal = crypto.getRandomValues(new Uint8Array(16))
  const clave = await derivarClaveOffline(frase, sal)
  const texto = JSON.stringify(datos)
  const sobre = { ...cabecera, sal, ...await cifrarJson(clave, datos, datosAutenticados(cabecera)) }
  if (JSON.stringify(await abrir(sobre, clave)) !== texto) throw new ErrorBovedaFichas('FRASE_O_COPIA')
  return sobre
}

export class BovedaFichasOffline {
  private readonly contextos: AlmacenContextosOfflineIndexedDb
  private readonly custodia: CustodiaColaOffline
  private readonly intentos = new Map<string, { cantidad: number; hasta: number }>()

  constructor(private readonly factory = globalThis.indexedDB, private readonly nombre?: string,
    private readonly ahora = () => new Date(), private readonly monotono = () => performance.now()) {
    this.contextos = new AlmacenContextosOfflineIndexedDb({ indexedDB: factory, nombreBase: nombre, ahora })
    this.custodia = new CustodiaColaOffline(factory, nombre, () => ahora().getTime())
  }

  async perfiles(): Promise<PerfilFichas[]> {
    return (await this.leer()).filter(esSobre).map(perfil)
  }

  async preparar(contexto: ContextoOffline, nombreGanaderia: string, fecha: string,
    animales: Animal[], frase: string): Promise<AccesoFichas> {
    if (animales.length < 1 || animales.length > 30
      || animales.some(animal => animal.ganaderiaId !== contexto.ganaderiaId)) {
      throw new ErrorBovedaFichas('AUTORIZACION')
    }
    const fichas = animales.map(({ animalId, version, nombre, sexo, categoria, raza, fechaNacimiento, areteFrente, estado }) =>
      ({ animalId, version, nombre, sexo, categoria, raza, fechaNacimiento, areteFrente, estado }))
    const datos = { fecha, fichas }
    const contenido = {
      nombreGanaderia,
      copia: { ...datos, bytes: codificador.encode(JSON.stringify(datos)).length },
    }
    const cabecera: Cabecera = {
      version: 1, revision: crypto.randomUUID(),
      clave: contexto.usuarioId + ':' + contexto.ganaderiaId,
      usuarioId: contexto.usuarioId, ganaderiaId: contexto.ganaderiaId,
      creadaEn: contexto.observadoEnCliente, venceEn: contexto.autorizadoHastaCliente,
    }
    const anterior = (await this.leer()).find(s => (s as { clave?: string })?.clave === cabecera.clave)
    const nuevo = await sellar(cabecera, frase, contenido)
    const cambio = await this.custodia.preparar(contexto, frase)
    await this.guardar(nuevo, esSobre(anterior) ? anterior.revision : null, contexto.validadoEnServidor, cambio)
    if (cambio) this.custodia.activar(cambio)
    return { perfil: perfil(nuevo), ...contenido }
  }

  async desbloquear(clave: string, frase: string): Promise<AccesoFichas> {
    this.comprobarIntentos(clave)
    const sobre = await this.obtenerVigente(clave)
    const contenido = await abrir(sobre, await derivarClaveOffline(frase, sobre.sal))
    const vigente = await this.obtenerVigente(clave)
    if (vigente.revision !== sobre.revision) throw new ErrorBovedaFichas('CAMBIO_CONCURRENTE')
    const contexto = await this.contextos.obtener(sobre.usuarioId, sobre.ganaderiaId)
    if (contexto && contexto.rol !== 'LECTOR') {
      if (!await this.custodia.desbloquear(contexto, frase)) {
        const cambio = await this.custodia.preparar({ ...contexto, observadoEnCliente: sobre.creadaEn,
          autorizadoHastaCliente: sobre.venceEn }, frase)
        await this.guardar(sobre, sobre.revision, contexto.validadoEnServidor, cambio)
        if (cambio) this.custodia.activar(cambio)
      }
    }
    this.intentos.delete(clave)
    return { perfil: perfil(sobre), ...contenido, puedeEscribir: Boolean(contexto && contexto.rol !== 'LECTOR') }
  }

  async vigente(acceso: PerfilFichas): Promise<boolean> {
    try {
      const sobre = await this.obtenerVigente(acceso.clave)
      return sobre.revision === acceso.revision
    } catch {
      return false
    }
  }

  async cambiarFrase(clave: string, anterior: string, nueva: string): Promise<void> {
    if (!fraseOfflineValida(nueva)) throw new ErrorBovedaFichas('FRASE_DEBIL')
    this.comprobarIntentos(clave)
    const sobre = await this.obtenerVigente(clave)
    const datos = await abrir(sobre, await derivarClaveOffline(anterior, sobre.sal))
    const nuevo = await sellar({ ...perfil(sobre), version: 1, revision: crypto.randomUUID() }, nueva, datos)
    const contexto = await this.contextos.obtener(sobre.usuarioId, sobre.ganaderiaId)
    if (!contexto) throw new ErrorBovedaFichas('AUTORIZACION')
    const cambio = await this.custodia.preparar({ ...contexto, observadoEnCliente: sobre.creadaEn,
      autorizadoHastaCliente: sobre.venceEn }, anterior, nueva)
    await this.guardar(nuevo, sobre.revision, contexto.validadoEnServidor, cambio)
    if (cambio) this.custodia.activar(cambio)
    this.intentos.delete(clave)
  }

  private comprobarIntentos(clave: string) {
    const anterior = this.intentos.get(clave)
    const ahora = this.monotono()
    if (anterior && anterior.hasta > ahora && anterior.cantidad >= 5) throw new ErrorBovedaFichas('ESPERA')
    this.intentos.set(clave, { cantidad: anterior && anterior.hasta > ahora ? anterior.cantidad + 1 : 1, hasta: ahora + 30_000 })
  }

  private async obtenerVigente(clave: string): Promise<Sobre> {
    const sobre = (await this.leer()).find(s => esSobre(s) && s.clave === clave)
    if (!esSobre(sobre)) throw new ErrorBovedaFichas('NO_DISPONIBLE')
    const permiso = await this.contextos.evaluarEscritura(sobre.usuarioId, sobre.ganaderiaId)
    if ((permiso.resultado !== 'AUTORIZADA_ESCRITURA' && permiso.resultado !== 'SOLO_LECTURA')
      || !vigente(sobre, permiso.contexto, this.ahora().getTime())) throw new ErrorBovedaFichas('AUTORIZACION')
    return sobre
  }

  private async leer(): Promise<unknown[]> {
    const db = await abrirBaseOffline(this.factory, this.nombre)
    try {
      return await new Promise<unknown[]>((resolve, reject) => {
        const tx = db.transaction(ALMACEN_FICHAS_PREPARADAS, 'readonly')
        const leer = tx.objectStore(ALMACEN_FICHAS_PREPARADAS).getAll()
        tx.oncomplete = () => resolve(leer.result)
        tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  }

  private async guardar(nuevo: Sobre, revision: string | null, validadoEn?: string, cambio?: CambioCustodia) {
    const db = await abrirBaseOffline(this.factory, this.nombre)
    try {
      await new Promise<void>((resolve, reject) => {
        let fallo: Error | undefined
        const tx = db.transaction([ALMACEN_CONTEXTOS, ALMACEN_FICHAS_PREPARADAS,
          ...(cambio ? [ALMACEN_LLAVES_COLA, ...ALMACENES_COLA] : [])], 'readwrite')
        const almacen = tx.objectStore(ALMACEN_FICHAS_PREPARADAS)
        const consultar = tx.objectStore(ALMACEN_CONTEXTOS).get(nuevo.clave)
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(fallo ?? tx.error)
        consultar.onsuccess = () => {
          const contexto = consultar.result as ContextoOffline | undefined
          if (!contexto || !vigente(nuevo, contexto, this.ahora().getTime())
            || (validadoEn && contexto.validadoEnServidor !== validadoEn)) {
            fallo = new ErrorBovedaFichas('AUTORIZACION')
            tx.abort()
            return
          }
          const leer = almacen.get(nuevo.clave)
          leer.onsuccess = () => {
            if ((esSobre(leer.result) ? leer.result.revision : null) !== revision) {
              fallo = new ErrorBovedaFichas('CAMBIO_CONCURRENTE')
              tx.abort()
              return
            }
            if (cambio && contexto.rol === 'LECTOR') {
              fallo = new ErrorCustodiaCola('BLOQUEADA')
              tx.abort()
              return
            }
            if (cambio) this.custodia.aplicar(tx, cambio, () => almacen.put(nuevo), error => {
              fallo = error
              tx.abort()
            })
            else almacen.put(nuevo)
          }
        }
      })
    } finally {
      db.close()
    }
  }
}

function vigente(sobre: Cabecera, contexto: ContextoOffline, ahora: number): boolean {
  const creada = Date.parse(sobre.creadaEn)
  const vence = Date.parse(sobre.venceEn)
  return contexto.usuarioId === sobre.usuarioId && contexto.ganaderiaId === sobre.ganaderiaId
    && contexto.estado === 'VIGENTE' && vence - creada <= DURACION_MAXIMA
    && ahora >= creada && ahora < vence && ahora >= Date.parse(contexto.ultimoComprobadoEnCliente)
    && ahora < Date.parse(contexto.autorizadoHastaCliente)
}

export const bovedaFichas = new BovedaFichasOffline()
